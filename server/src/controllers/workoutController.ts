import type { Request, Response } from "express";
import pool from "../db.js";
import {
    createWorkoutSchema,
    deleteWorkoutExercisesSchema,
    updateWorkoutExerciseSetsSchema,
    updateWorkoutSchema,
    workoutExerciseSchema,
    workoutExerciseSetsParamSchema,
    workoutIdParamSchema,
    reorderWorkoutExercisesSchema,
    replaceWorkoutSchema,
} from "../schemas/workoutSchema.js";
import AppError from "../utils/AppError.js";
import sendResponse from "../utils/sendResponse.js";
import type {
    CreatedWorkout,
    WorkoutDetailResponse,
    WorkoutDetailRow,
    WorkoutSummary,
} from "../types/workout.js";
import {
    syncWorkoutExerciseSets,
    deleteWorkoutExercises,
    reorderWorkoutExercises,
    replaceWorkout,
} from "../services/workoutService.js";

const createWorkout = async (req: Request, res: Response) => {
    const validatedData = createWorkoutSchema.safeParse(req.body);

    if (!validatedData.success) {
        throw validatedData.error;
    }

    const { name, difficulty, exercises } = validatedData.data;
    const userId = req.user!.id;

    const client = await pool.connect();

    let createdWorkout: CreatedWorkout;

    try {
        await client.query("BEGIN");

        const exerciseIds = exercises.map((exercise) => exercise.exerciseId);

        const exerciseQuery = `
            SELECT id FROM exercises
            WHERE id = ANY($1::uuid[])
            AND (user_id IS NULL OR user_id = $2)
        `;

        const { rows: exerciseRows } = await client.query(exerciseQuery, [
            exerciseIds,
            userId,
        ]);

        if (exerciseRows.length !== exerciseIds.length) {
            throw new AppError("One or more exercises not found", 404);
        }

        const query = `
            INSERT INTO workouts (name, difficulty, user_id)
            VALUES ($1, $2, $3)
            RETURNING id, name, difficulty, created_at, updated_at
        `;
        const { rows: workoutRows } = await client.query(query, [
            name,
            difficulty,
            userId,
        ]);

        const workoutId = workoutRows[0].id;

        const exerciseValues: unknown[] = [];

        const exercisePlaceholders = exercises.map((exercise, index) => {
            const position = index + 1;
            const offset = index * 3;

            exerciseValues.push(workoutId, exercise.exerciseId, position);

            return `($${offset + 1}, $${offset + 2}, $${offset + 3})`;
        });

        const exerciseInsertQuery = `
            INSERT INTO workout_exercises (workout_id, exercise_id, position)
            VALUES ${exercisePlaceholders.join(", ")}
            RETURNING id, exercise_id
        `;

        const { rows: workoutExerciseRows } = await client.query(
            exerciseInsertQuery,
            exerciseValues,
        );

        const workoutExerciseMap = new Map(
            workoutExerciseRows.map((row) => [row.exercise_id, row.id]),
        );

        const setValues: unknown[] = [];
        const setPlaceholders: string[] = [];

        for (const exercise of exercises) {
            const workoutExerciseId = workoutExerciseMap.get(
                exercise.exerciseId,
            );

            if (!workoutExerciseId) {
                throw new Error("Workout exercise ID not found");
            }

            for (const [index, set] of exercise.sets.entries()) {
                const offset = setValues.length;

                setValues.push(
                    workoutExerciseId,
                    index + 1,
                    set.reps,
                    set.weight ?? null,
                );

                setPlaceholders.push(
                    `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4})`,
                );
            }
        }

        const setInsertQuery = `
            INSERT INTO workout_sets (
            workout_exercise_id,
            set_number,
            reps,
            weight
            )
            VALUES ${setPlaceholders.join(", ")}
        `;

        await client.query(setInsertQuery, setValues);

        createdWorkout = workoutRows[0];

        await client.query("COMMIT");
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch (rollbackError) {
            console.error("Rollback failed", rollbackError);
        }

        throw error;
    } finally {
        client.release();
    }

    return sendResponse(res, {
        statusCode: 201,
        data: createdWorkout,
        message: "Workout created successfully",
    });
};

const getAllWorkouts = async (req: Request, res: Response) => {
    const userId = req.user?.id;

    const query = userId
        ? `SELECT id, name, difficulty, created_at, updated_at,
              CASE WHEN user_id = $1 THEN TRUE ELSE FALSE END AS is_owner
       FROM workouts
       WHERE user_id IS NULL OR user_id = $1
       ORDER BY created_at DESC`
        : `SELECT id, name, difficulty, created_at, updated_at,
              FALSE AS is_owner
       FROM workouts
       WHERE user_id IS NULL
       ORDER BY created_at DESC`;

    const result = userId
        ? await pool.query<WorkoutSummary>(query, [userId])
        : await pool.query(query);

    return sendResponse(res, {
        statusCode: 200,
        data: result.rows,
        message: "Workouts fetched successfully",
    });
};

const getWorkoutById = async (req: Request, res: Response) => {
    const validatedData = workoutIdParamSchema.safeParse(req.params);

    if (!validatedData.success) {
        throw validatedData.error;
    }

    const { id } = validatedData.data;
    const userId = req.user?.id;

    const query = userId
        ? `
        SELECT
            w.id AS workout_id,
            w.name AS workout_name,
            w.difficulty,
            w.created_at,
            w.updated_at,
            CASE WHEN w.user_id = $2 THEN TRUE ELSE FALSE END AS is_owner,

            we.id AS workout_exercise_id,
            we.exercise_id,
            we.position,

            e.name AS exercise_name,
            e.description AS exercise_description,

            ws.id AS set_id,
            ws.set_number,
            ws.reps,
            ws.weight

        FROM workouts w

        LEFT JOIN (
            workout_exercises we
            INNER JOIN exercises e
                ON e.id = we.exercise_id
                AND (e.user_id IS NULL OR e.user_id = $2)
        )
            ON we.workout_id = w.id

        LEFT JOIN workout_sets ws
            ON ws.workout_exercise_id = we.id

        WHERE w.id = $1
            AND (w.user_id IS NULL OR w.user_id = $2)

        ORDER BY we.position, ws.set_number
    `
        : `
        SELECT
            w.id AS workout_id,
            w.name AS workout_name,
            w.difficulty,
            w.created_at,
            w.updated_at,
            FALSE AS is_owner,

            we.id AS workout_exercise_id,
            we.exercise_id,
            we.position,

            e.name AS exercise_name,
            e.description AS exercise_description,

            ws.id AS set_id,
            ws.set_number,
            ws.reps,
            ws.weight

        FROM workouts w

        LEFT JOIN (
            workout_exercises we
            INNER JOIN exercises e
                ON e.id = we.exercise_id
                AND e.user_id IS NULL
        )
            ON we.workout_id = w.id

        LEFT JOIN workout_sets ws
            ON ws.workout_exercise_id = we.id

        WHERE w.id = $1

        ORDER BY we.position, ws.set_number
    `;

    const values = userId ? [id, userId] : [id];

    const { rows } = await pool.query<WorkoutDetailRow>(query, values);

    const workoutMap = new Map<string, WorkoutDetailResponse>();

    for (const row of rows) {
        if (!workoutMap.has(row.workout_id)) {
            workoutMap.set(row.workout_id, {
                id: row.workout_id,
                name: row.workout_name,
                difficulty: row.difficulty,
                created_at: row.created_at,
                updated_at: row.updated_at,
                is_owner: row.is_owner,
                exercises: [],
            });
        }

        if (!row.workout_exercise_id) {
            continue;
        }

        if (!row.exercise_id || !row.exercise_name || row.position === null) {
            throw new Error("Invalid workout exercise data");
        }

        const workout = workoutMap.get(row.workout_id);

        if (!workout) {
            throw new Error("Workout aggregation failed");
        }

        let exercise = workout.exercises.find(
            (item) => item.workoutExerciseId === row.workout_exercise_id,
        );

        if (!exercise) {
            exercise = {
                workoutExerciseId: row.workout_exercise_id,
                id: row.exercise_id,
                name: row.exercise_name,
                description: row.exercise_description,
                position: row.position,
                sets: [],
            };

            workout.exercises.push(exercise);
        }

        if (row.set_id) {
            if (row.set_number === null || row.reps === null) {
                throw new Error("Invalid workout set data");
            }

            exercise.sets.push({
                id: row.set_id,
                set_number: row.set_number,
                reps: row.reps,
                weight: row.weight,
            });
        }
    }

    const workout = workoutMap.get(id);

    if (!workout) {
        throw new AppError("Workout not found", 404);
    }

    return sendResponse(res, {
        statusCode: 200,
        message: "Workout fetched successfully",
        data: workout,
    });
};

const updateWorkout = async (req: Request, res: Response) => {
    const paramResult = workoutIdParamSchema.safeParse(req.params);

    if (!paramResult.success) {
        throw paramResult.error;
    }

    const { id } = paramResult.data;

    const bodyResult = updateWorkoutSchema.safeParse(req.body);

    if (!bodyResult.success) {
        throw bodyResult.error;
    }

    const { data } = bodyResult;
    const userId = req.user!.id;

    const client = await pool.connect();
    let updated: CreatedWorkout;
    try {
        await client.query("BEGIN");
        const locked = await client.query(
            `SELECT id FROM workouts WHERE id = $1 AND user_id = $2 FOR UPDATE`,
            [id, userId],
        );
        if (locked.rows.length === 0) throw new AppError("Workout not found", 404);

        const fields: string[] = [];
        const values: unknown[] = [];
        Object.entries(data).forEach(([key, value]) => {
            fields.push(`${key} = $${values.length + 1}`);
            values.push(value);
        });
        values.push(id, userId);
        const result = await client.query<CreatedWorkout>(
            `UPDATE workouts SET ${fields.join(", ")}, updated_at = now() WHERE id = $${values.length - 1} AND user_id = $${values.length} RETURNING id, name, difficulty, created_at, updated_at`,
            values,
        );
        updated = result.rows[0]!;
        await client.query("COMMIT");
    } catch (error) {
        try { await client.query("ROLLBACK"); } catch (rollbackError) { console.error("Transaction rollback failed:", rollbackError); }
        throw error;
    } finally {
        client.release();
    }

    return sendResponse(res, {
        statusCode: 200,
        data: updated,
        message: "Workout updated successfully",
    });
};

const replaceWorkoutState = async (req: Request, res: Response) => {
    const paramResult = workoutIdParamSchema.safeParse(req.params);
    if (!paramResult.success) throw paramResult.error;
    const bodyResult = replaceWorkoutSchema.safeParse(req.body);
    if (!bodyResult.success) throw bodyResult.error;

    const data = await replaceWorkout({
        workoutId: paramResult.data.id,
        userId: req.user!.id,
        workout: bodyResult.data,
    });
    return sendResponse(res, {
        statusCode: 200,
        data,
        message: "Workout updated successfully",
    });
};

const deleteWorkout = async (req: Request, res: Response) => {
    const paramResult = workoutIdParamSchema.safeParse(req.params);

    if (!paramResult.success) {
        throw paramResult.error;
    }

    const { id } = paramResult.data;
    const userId = req.user!.id;

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // 1. Verify ownership and lock the workout.
        const workoutResult = await client.query(
            `
            SELECT id
            FROM workouts
            WHERE id = $1 AND user_id = $2
            FOR UPDATE
            `,
            [id, userId],
        );

        if (workoutResult.rows.length === 0) {
            throw new AppError("Workout not found", 404);
        }

        // 2. Delete workout associations from plans.
        await client.query(
            `
            DELETE FROM plan_workouts
            WHERE workout_id = $1
            `,
            [id],
        );

        // 3. Delete sets belonging to this workout.
        await client.query(
            `
            DELETE FROM workout_sets
            WHERE workout_exercise_id IN (
                SELECT id
                FROM workout_exercises
                WHERE workout_id = $1
            )
            `,
            [id],
        );

        // 4. Delete exercise associations.
        await client.query(
            `
            DELETE FROM workout_exercises
            WHERE workout_id = $1
            `,
            [id],
        );

        // 5. Delete the workout itself.
        await client.query(
            `
            DELETE FROM workouts
            WHERE id = $1 AND user_id = $2
            `,
            [id, userId],
        );

        await client.query("COMMIT");
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch (rollbackError) {
            console.error("Transaction rollback failed:", rollbackError);
        }

        throw error;
    } finally {
        client.release();
    }

    return sendResponse(res, {
        statusCode: 200,
        message: "Workout deleted successfully",
    });
};

const addExerciseToWorkout = async (req: Request, res: Response) => {
    const paramResult = workoutIdParamSchema.safeParse(req.params);

    if (!paramResult.success) {
        throw paramResult.error;
    }

    const bodyResult = workoutExerciseSchema.safeParse(req.body);

    if (!bodyResult.success) {
        throw bodyResult.error;
    }

    const { id: workoutId } = paramResult.data;
    const { exerciseId, sets } = bodyResult.data;
    const userId = req.user!.id;

    const client = await pool.connect();

    let createdExercise: {
        workoutExerciseId: string;
        exerciseId: string;
        position: number;
        sets: {
            set_number: number;
            reps: number;
            weight: number | null;
        }[];
    };

    try {
        await client.query("BEGIN");

        const workoutQuery = `
            SELECT id FROM workouts
            WHERE id = $1 AND user_id = $2
            FOR UPDATE
        `;

        const { rows: workoutRows } = await client.query(workoutQuery, [
            workoutId,
            userId,
        ]);

        if (workoutRows.length === 0) {
            throw new AppError("Workout not found", 404);
        }

        const exerciseQuery = `
            SELECT id FROM exercises
            WHERE id = $1
            AND (user_id IS NULL OR user_id = $2)
        `;

        const { rows: exerciseRows } = await client.query(exerciseQuery, [
            exerciseId,
            userId,
        ]);

        if (exerciseRows.length === 0) {
            throw new AppError("Exercise not found", 404);
        }

        const duplicateQuery = `
            SELECT id FROM workout_exercises
            WHERE workout_id = $1 AND exercise_id = $2
        `;

        const { rows: duplicateRows } = await client.query(duplicateQuery, [
            workoutId,
            exerciseId,
        ]);

        if (duplicateRows.length > 0) {
            throw new AppError("Exercise already exists in this workout", 409);
        }

        const positionQuery = `
            SELECT COALESCE(MAX(position), 0) + 1 AS next_position
            FROM workout_exercises
            WHERE workout_id = $1
        `;

        const { rows: positionRows } = await client.query(positionQuery, [
            workoutId,
        ]);

        const position = positionRows[0].next_position;

        const insertExerciseQuery = `
            INSERT INTO workout_exercises (
                workout_id,
                exercise_id,
                position
            )
            VALUES ($1, $2, $3)
            RETURNING id
        `;

        const { rows: insertedExerciseRows } = await client.query(
            insertExerciseQuery,
            [workoutId, exerciseId, position],
        );

        const workoutExerciseId = insertedExerciseRows[0].id;

        const setValues: unknown[] = [];
        const setPlaceholders: string[] = [];

        for (const [index, set] of sets.entries()) {
            const offset = setValues.length;

            setValues.push(
                workoutExerciseId,
                index + 1,
                set.reps,
                set.weight ?? null,
            );

            setPlaceholders.push(
                `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4})`,
            );
        }

        const insertSetsQuery = `
            INSERT INTO workout_sets (
                workout_exercise_id,
                set_number,
                reps,
                weight
            )
            VALUES ${setPlaceholders.join(", ")}
        `;

        await client.query(insertSetsQuery, setValues);

        createdExercise = {
            workoutExerciseId,
            exerciseId,
            position,
            sets: sets.map((set, index) => ({
                set_number: index + 1,
                reps: set.reps,
                weight: set.weight ?? null,
            })),
        };

        await client.query("COMMIT");
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch (rollbackError) {
            console.error("Rollback failed", rollbackError);
        }

        throw error;
    } finally {
        client.release();
    }

    return sendResponse(res, {
        statusCode: 201,
        data: createdExercise,
        message: "Exercise added to workout successfully",
    });
};

const updateWorkoutExerciseSets = async (req: Request, res: Response) => {
    const paramResult = workoutExerciseSetsParamSchema.safeParse(req.params);

    if (!paramResult.success) {
        throw paramResult.error;
    }

    const bodyResult = updateWorkoutExerciseSetsSchema.safeParse(req.body);

    if (!bodyResult.success) {
        throw bodyResult.error;
    }

    const { id: workoutId, workoutExerciseId } = paramResult.data;
    const { sets } = bodyResult.data;
    const userId = req.user!.id;

    const updatedExercise = await syncWorkoutExerciseSets({
        workoutId,
        workoutExerciseId,
        userId,
        sets,
    });

    return sendResponse(res, {
        statusCode: 200,
        data: updatedExercise,
        message: "Workout exercise sets updated successfully",
    });
};

const removeExercisesFromWorkout = async (req: Request, res: Response) => {
    const paramResult = workoutIdParamSchema.safeParse(req.params);

    if (!paramResult.success) {
        throw paramResult.error;
    }

    const bodyResult = deleteWorkoutExercisesSchema.safeParse(req.body);

    if (!bodyResult.success) {
        throw bodyResult.error;
    }

    const { id: workoutId } = paramResult.data;
    const { workoutExerciseIds } = bodyResult.data;
    const userId = req.user!.id;

    const result = await deleteWorkoutExercises({
        workoutId,
        userId,
        workoutExerciseIds,
    });

    return sendResponse(res, {
        statusCode: 200,
        data: result,
        message: "Exercises removed from workout successfully",
    });
};

const reorderExercisesInWorkout = async (req: Request, res: Response) => {
    const paramResult = workoutIdParamSchema.safeParse(req.params);

    if (!paramResult.success) {
        throw paramResult.error;
    }

    const bodyResult = reorderWorkoutExercisesSchema.safeParse(req.body);

    if (!bodyResult.success) {
        throw bodyResult.error;
    }

    const { id: workoutId } = paramResult.data;
    const { workoutExerciseIds } = bodyResult.data;
    const userId = req.user!.id;

    const result = await reorderWorkoutExercises({
        workoutId,
        userId,
        workoutExerciseIds,
    });

    return sendResponse(res, {
        statusCode: 200,
        data: result,
        message: "Workout exercises reordered successfully",
    });
};

export {
    addExerciseToWorkout,
    createWorkout,
    getAllWorkouts,
    getWorkoutById,
    updateWorkout,
    replaceWorkoutState,
    deleteWorkout,
    updateWorkoutExerciseSets,
    removeExercisesFromWorkout,
    reorderExercisesInWorkout
};
