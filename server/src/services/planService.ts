import pool from "../db.js";
import AppError from "../utils/AppError.js";
import type {
    WorkoutDayResponse,
    WorkoutSetResponse,
} from "../types/workout.js";
import type { ReplaceWorkoutInput } from "../types/workout.js";
import { insertWorkoutExercises, validateWorkoutExercises } from "./workoutPersistence.js";

type PlanSummary = {
    id: string;
    name: string;
    description: string | null;
    duration_days: number;
    scheduled_workouts: number;
    is_owner: boolean;
};

type ScheduledWorkoutSummary = {
    day_number: number;
    plan_workout_id: string;
    workout_id: string | null;
    workout_name: string | null;
};

type PlanDay = {
    day_number: number;
    workout: {
        plan_workout_id: string;
        id: string;
        name: string;
    } | null;
};

type PlanDetails = {
    id: string;
    name: string;
    description: string | null;
    duration_days: number;
    is_owner: boolean;
    days: PlanDay[];
};

type PlanDayDetail = {
    plan: { id: string; name: string; duration_days: number; is_owner: boolean };
    day_number: number;
    is_rest_day: boolean;
    plan_workout_id: string | null;
    workout: WorkoutDayResponse | null;
};

type PlanDayDetailRow = {
    plan_id: string;
    plan_name: string;
    duration_days: number;
    is_owner: boolean;
    plan_workout_id: string | null;
    workout_id: string | null;
    workout_name: string | null;
    difficulty: "easy" | "medium" | "hard" | null;
    created_at: Date | null;
    updated_at: Date | null;
    total_exercises: number;
    visible_exercises: number;
    workout_exercise_id: string | null;
    exercise_id: string | null;
    exercise_name: string | null;
    exercise_description: string | null;
    position: number | null;
    set_id: string | null;
    set_number: number | null;
    reps: number | null;
    weight: string | null;
};

type CreatePlanData = {
    name: string;
    description?: string;
    duration_days: number;
};

type CreatedPlan = {
    id: string;
    name: string;
    description: string | null;
    duration_days: number;
};

type UpdatePlanData = {
    name?: string;
    description?: string;
    duration_days?: number;
};

type UpdatedPlan = {
    id: string;
    name: string;
    description: string | null;
    duration_days: number;
};

type CopiedPlan = {
    id: string;
    name: string;
    description: string | null;
    duration_days: number;
    source_plan_id: string | null;
};

type PlanCopySource = {
    id: string;
    name: string;
    description: string | null;
    duration_days: number;
};

type ScheduledWorkout = {
    id: string;
    plan_id: string;
    workout_id: string;
    day_number: number;
};

type ScheduleWorkoutInput = {
    workout_id: string;
    day_number: number;
};

type UpdatedScheduledWorkout = {
    id: string;
    plan_id: string;
    workout_id: string;
    day_number: number;
};

type RemovedScheduledWorkout = {
    id: string;
    plan_id: string;
    workout_id: string;
    day_number: number;
};

const getPlansService = async (
    userId: string | null,
): Promise<PlanSummary[]> => {
    const query = `
        SELECT
            p.id,
            p.name,
            p.description,
            p.duration_days,
            CASE WHEN p.user_id = $1 THEN TRUE ELSE FALSE END AS is_owner,
            COUNT(pw.id)::INTEGER AS scheduled_workouts
        FROM plans p
        LEFT JOIN plan_workouts pw
            ON pw.plan_id = p.id
        WHERE
            p.user_id IS NULL
            OR p.user_id = $1
        GROUP BY p.id
        ORDER BY p.created_at DESC;
    `;

    const result = await pool.query<PlanSummary>(query, [userId]);

    return result.rows;
};

const getPlanByIdService = async (
    planId: string,
    userId: string | null,
): Promise<PlanDetails> => {
    const client = await pool.connect();
    try {
        await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");

        // 1. Check whether the plan exists and is accessible.
        const planResult = await client.query<Omit<PlanDetails, "days">>(
            `
            SELECT
                id,
                name,
                description,
                duration_days,
                CASE WHEN user_id = $2 THEN TRUE ELSE FALSE END AS is_owner
            FROM plans
            WHERE id = $1
                AND (user_id IS NULL OR user_id = $2);
        `,
            [planId, userId],
        );

        const plan = planResult.rows[0];

        if (!plan) {
            throw new AppError("Plan not found", 404);
        }

        // 2. Fetch scheduled workouts belonging to this plan.
        const workoutsResult = await client.query<ScheduledWorkoutSummary>(
            `
            SELECT
                pw.day_number,
                pw.id AS plan_workout_id,
                w.id AS workout_id,
                w.name AS workout_name
            FROM plan_workouts pw
            LEFT JOIN workouts w
                ON w.id = pw.workout_id
                AND (w.user_id IS NULL OR w.user_id = $2)
            WHERE pw.plan_id = $1
            ORDER BY pw.day_number;
        `,
            [planId, userId],
        );

        // 3. Reject plans containing inaccessible scheduled workouts.
        const hasInaccessibleWorkout = workoutsResult.rows.some(
            (workout) => workout.workout_id === null,
        );

        if (hasInaccessibleWorkout) {
            throw new AppError("Workout not found", 404);
        }


        // 3. Index scheduled workouts by day number.
        const workoutsByDay = new Map(
            workoutsResult.rows.map((workout) => {
                if (workout.workout_id === null || workout.workout_name === null) {
                    throw new AppError("Workout not found", 404);
                }
                
                return [
                    workout.day_number,
                    {
                        plan_workout_id: workout.plan_workout_id,
                        id: workout.workout_id,
                        name: workout.workout_name,
                    },
                ];
    }       ),
        );

        // 4. Generate every day and attach its workout, if one exists.
        const days: PlanDay[] = Array.from(
            { length: plan.duration_days },
            (_, index) => {
                const dayNumber = index + 1;

                return {
                    day_number: dayNumber,
                    workout: workoutsByDay.get(dayNumber) ?? null,
                };
            },
        );

        await client.query("COMMIT");

        // 5. Return the complete plan structure.
        return {
            ...plan,
            days,
        };
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
};

const getPlanDayService = async (
    planId: string,
    dayNumber: number,
    userId: string | null,
): Promise<PlanDayDetail> => {
    const result = await pool.query<PlanDayDetailRow>(
        `
            SELECT
                p.id AS plan_id,
                p.name AS plan_name,
                p.duration_days,
                CASE WHEN p.user_id = $3 THEN TRUE ELSE FALSE END AS is_owner,
                pw.id AS plan_workout_id,
                w.id AS workout_id,
                w.name AS workout_name,
                w.difficulty,
                w.created_at,
                w.updated_at,
                (
                    SELECT COUNT(*)::INTEGER
                    FROM workout_exercises count_we
                    WHERE count_we.workout_id = w.id
                ) AS total_exercises,
                (
                    SELECT COUNT(*)::INTEGER
                    FROM workout_exercises visible_we
                    JOIN exercises visible_e
                        ON visible_e.id = visible_we.exercise_id
                    WHERE visible_we.workout_id = w.id
                        AND (visible_e.user_id IS NULL OR visible_e.user_id = $3)
                ) AS visible_exercises,
                we.id AS workout_exercise_id,
                e.id AS exercise_id,
                e.name AS exercise_name,
                e.description AS exercise_description,
                we.position,
                ws.id AS set_id,
                ws.set_number,
                ws.reps,
                ws.weight
            FROM plans p
            LEFT JOIN plan_workouts pw
                ON pw.plan_id = p.id
                AND pw.day_number = $2
            LEFT JOIN workouts w
                ON w.id = pw.workout_id
                AND (w.user_id IS NULL OR w.user_id = $3)
            LEFT JOIN workout_exercises we
                ON we.workout_id = w.id
            LEFT JOIN exercises e
                ON e.id = we.exercise_id
                AND (e.user_id IS NULL OR e.user_id = $3)
            LEFT JOIN workout_sets ws
                ON ws.workout_exercise_id = we.id
            WHERE p.id = $1
                AND (p.user_id IS NULL OR p.user_id = $3)
            ORDER BY we.position, ws.set_number;
        `,
        [planId, dayNumber, userId],
    );

    const firstRow = result.rows[0];
    if (!firstRow) {
        throw new AppError("Plan not found", 404);
    }
    if (dayNumber > firstRow.duration_days) {
        throw new AppError("Plan day not found", 404);
    }

    const plan = {
        id: firstRow.plan_id,
        name: firstRow.plan_name,
        duration_days: firstRow.duration_days,
        is_owner: firstRow.is_owner,
    };

    if (!firstRow.plan_workout_id) {
        return {
            plan,
            day_number: dayNumber,
            is_rest_day: true,
            plan_workout_id: null,
            workout: null,
        };
    }

    // The schedule row exists, so a missing visible workout is not a rest day.
    if (
        !firstRow.workout_id ||
        !firstRow.workout_name ||
        !firstRow.difficulty ||
        !firstRow.created_at ||
        !firstRow.updated_at
    ) {
        throw new AppError("Plan day not found", 404);
    }
    if (firstRow.total_exercises !== firstRow.visible_exercises) {
        throw new AppError("Plan day not found", 404);
    }

    const workout: WorkoutDayResponse = {
        id: firstRow.workout_id,
        name: firstRow.workout_name,
        difficulty: firstRow.difficulty,
        created_at: firstRow.created_at,
        updated_at: firstRow.updated_at,
        exercises: [],
    };
    const exerciseMap = new Map<
        string,
        WorkoutDayResponse["exercises"][number]
    >();

    for (const row of result.rows) {
        if (!row.workout_exercise_id) continue;
        if (!row.exercise_id || !row.exercise_name || row.position === null) {
            throw new Error("Invalid visible workout exercise data");
        }

        let exercise = exerciseMap.get(row.workout_exercise_id);
        if (!exercise) {
            exercise = {
                workoutExerciseId: row.workout_exercise_id,
                id: row.exercise_id,
                name: row.exercise_name,
                description: row.exercise_description,
                position: row.position,
                sets: [],
            };
            exerciseMap.set(row.workout_exercise_id, exercise);
            workout.exercises.push(exercise);
        }

        if (row.set_id) {
            if (row.set_number === null || row.reps === null) {
                throw new Error("Invalid workout set data");
            }
            const set: WorkoutSetResponse = {
                id: row.set_id,
                set_number: row.set_number,
                reps: row.reps,
                weight: row.weight,
            };
            exercise.sets.push(set);
        }
    }

    return {
        plan,
        day_number: dayNumber,
        is_rest_day: false,
        plan_workout_id: firstRow.plan_workout_id,
        workout,
    };
};

const replacePlanDayWorkoutService = async (
    planId: string,
    dayNumber: number,
    userId: string,
    workout: ReplaceWorkoutInput,
) => {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const planResult = await client.query<{ id: string; duration_days: number }>(
            `SELECT id, duration_days FROM plans WHERE id = $1 AND user_id = $2 FOR UPDATE`,
            [planId, userId],
        );
        const plan = planResult.rows[0];
        if (!plan) throw new AppError("Plan not found", 404);
        if (dayNumber > plan.duration_days) throw new AppError("Plan day not found", 404);

        const scheduledResult = await client.query<{ plan_workout_id: string; workout_id: string }>(
            `SELECT pw.id AS plan_workout_id, w.id AS workout_id
             FROM plan_workouts pw
             JOIN workouts w ON w.id = pw.workout_id
             WHERE pw.plan_id = $1 AND pw.day_number = $2
               AND (w.user_id IS NULL OR w.user_id = $3)
               AND NOT EXISTS (
                    SELECT 1
                    FROM workout_exercises existing_we
                    JOIN exercises existing_e ON existing_e.id = existing_we.exercise_id
                    WHERE existing_we.workout_id = w.id
                      AND existing_e.user_id IS NOT NULL
                      AND existing_e.user_id <> $3
               )
             FOR UPDATE OF pw, w`,
            [planId, dayNumber, userId],
        );
        const scheduled = scheduledResult.rows[0];
        if (!scheduled) throw new AppError("Scheduled workout not found", 404);

        await validateWorkoutExercises(client, userId, workout.exercises);
        const created = await client.query<{ id: string }>(
            `INSERT INTO workouts (name, difficulty, user_id) VALUES ($1, $2, $3) RETURNING id`,
            [workout.name, workout.difficulty, userId],
        );
        const newWorkoutId = created.rows[0]?.id;
        if (!newWorkoutId) throw new AppError("Failed to create workout", 500);
        await insertWorkoutExercises(client, newWorkoutId, workout.exercises);
        await client.query(
            `UPDATE plan_workouts SET workout_id = $1 WHERE id = $2 AND plan_id = $3`,
            [newWorkoutId, scheduled.plan_workout_id, planId],
        );
        await client.query("COMMIT");
        return { id: newWorkoutId, plan_workout_id: scheduled.plan_workout_id, workout_id: newWorkoutId, day_number: dayNumber };
    } catch (error) {
        try { await client.query("ROLLBACK"); } catch (rollbackError) { console.error("Transaction rollback failed:", rollbackError); }
        throw error;
    } finally {
        client.release();
    }
};

const createPlanService = async (
    userId: string,
    data: CreatePlanData,
): Promise<CreatedPlan> => {
    const result = await pool.query<CreatedPlan>(
        `
            INSERT INTO plans (
                user_id,
                name,
                description,
                duration_days
            )
            VALUES ($1, $2, $3, $4)
            RETURNING
                id,
                name,
                description,
                duration_days;
        `,
        [userId, data.name, data.description ?? null, data.duration_days],
    );

    const createdPlan = result.rows[0];

    if (!createdPlan) {
        throw new AppError("Failed to create plan", 500);
    }

    return createdPlan;
};

const updatePlanService = async (
    planId: string,
    userId: string,
    data: UpdatePlanData,
): Promise<UpdatedPlan> => {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // 1. Check ownership and lock the plan.
        const planResult = await client.query<UpdatedPlan>(
            `
                SELECT
                    id,
                    name,
                    description,
                    duration_days
                FROM plans
                WHERE id = $1
                    AND user_id = $2
                FOR UPDATE;
            `,
            [planId, userId],
        );

        const plan = planResult.rows[0];

        if (!plan) {
            throw new AppError("Plan not found", 404);
        }

        // 2. Identify fields that actually changed.
        const changes: Partial<UpdatePlanData> = {};

        if (data.name !== undefined && data.name !== plan.name) {
            changes.name = data.name;
        }

        if (
            data.description !== undefined &&
            data.description !== plan.description
        ) {
            changes.description = data.description;
        }

        if (
            data.duration_days !== undefined &&
            data.duration_days !== plan.duration_days
        ) {
            changes.duration_days = data.duration_days;
        }

        // 3. Nothing changed: avoid an unnecessary UPDATE.
        if (Object.keys(changes).length === 0) {
            await client.query("COMMIT");
            return plan;
        }

        // 4. Validate the new duration against the existing schedule.
        if (changes.duration_days !== undefined) {
            const scheduleResult = await client.query<{
                last_scheduled_day: number | null;
            }>(
                `
                    SELECT MAX(day_number) AS last_scheduled_day
                    FROM plan_workouts
                    WHERE plan_id = $1;
                `,
                [planId],
            );

            const lastScheduledDay = scheduleResult.rows[0]?.last_scheduled_day;

            if (
                lastScheduledDay !== null &&
                lastScheduledDay !== undefined &&
                changes.duration_days < lastScheduledDay
            ) {
                throw new AppError(
                    "Plan duration cannot be shorter than its last scheduled workout day",
                    409,
                );
            }
        }

        // 5. Build the UPDATE using only changed fields.
        const setClauses: string[] = [];
        const values: (string | number)[] = [];

        if (changes.name !== undefined) {
            values.push(changes.name);
            setClauses.push(`name = $${values.length}`);
        }

        if (changes.description !== undefined) {
            values.push(changes.description);
            setClauses.push(`description = $${values.length}`);
        }

        if (changes.duration_days !== undefined) {
            values.push(changes.duration_days);
            setClauses.push(`duration_days = $${values.length}`);
        }

        setClauses.push("updated_at = NOW()");

        // 6. Add ownership conditions to the UPDATE.
        values.push(planId);
        const planIdPosition = values.length;

        values.push(userId);
        const userIdPosition = values.length;

        const updateResult = await client.query<UpdatedPlan>(
            `
                UPDATE plans
                SET ${setClauses.join(", ")}
                WHERE id = $${planIdPosition}
                    AND user_id = $${userIdPosition}
                RETURNING
                    id,
                    name,
                    description,
                    duration_days;
            `,
            values,
        );

        const updatedPlan = updateResult.rows[0];

        if (!updatedPlan) {
            throw new AppError("Plan not found", 404);
        }

        // 7. Commit and return the updated plan.
        await client.query("COMMIT");

        return updatedPlan;
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
};

const deletePlanService = async (
    planId: string,
    userId: string,
): Promise<void> => {
    const result = await pool.query(
        `
            DELETE FROM plans
            WHERE id = $1
                AND user_id = $2
            RETURNING id;
        `,
        [planId, userId],
    );

    if (result.rowCount === 0) {
        throw new AppError("Plan not found", 404);
    }
};

const copyPlanService = async (
    planId: string,
    userId: string,
): Promise<CopiedPlan> => {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // 1. Validate source plan visibility
        const sourceResult = await client.query<PlanCopySource>(
            `
                SELECT
                    id,
                    name,
                    description,
                    duration_days
                FROM plans
                WHERE id = $1
                    AND (user_id IS NULL OR user_id = $2)
                FOR UPDATE;
            `,
            [planId, userId],
        );

        const sourcePlan = sourceResult.rows[0];

        if (!sourcePlan) {
            throw new AppError("Plan not found", 404);
        }

        // 2. Create the copied plan.
        // If the user already copied this plan, return the existing copy.
        const copiedPlanResult = await client.query<CopiedPlan>(
            `
                INSERT INTO plans (
                    user_id,
                    source_plan_id,
                    name,
                    description,
                    duration_days
                )
                VALUES ($1, $2, $3, $4, $5)
                ON CONFLICT (user_id, source_plan_id) DO NOTHING
                RETURNING
                    id,
                    name,
                    description,
                    duration_days,
                    source_plan_id;
            `,
            [
                userId,
                sourcePlan.id,
                sourcePlan.name,
                sourcePlan.description,
                sourcePlan.duration_days,
            ],
        );

        let copiedPlan = copiedPlanResult.rows[0];

        // Duplicate copy: return the existing copy
        if (!copiedPlan) {
            const existingCopyResult = await client.query<CopiedPlan>(
                `
                    SELECT
                        id,
                        name,
                        description,
                        duration_days,
                        source_plan_id
                    FROM plans
                    WHERE user_id = $1
                        AND source_plan_id = $2;
                `,
                [userId, sourcePlan.id],
            );

            copiedPlan = existingCopyResult.rows[0];

            if (!copiedPlan) {
                throw new AppError("Failed to copy plan", 500);
            }

            await client.query("COMMIT");

            return copiedPlan;
        }

        // 3. Fetch the original schedule
        const scheduleResult = await client.query<{
            day_number: number;
            workout_id: string;
        }>(
            `
                SELECT
                    day_number,
                    workout_id
                FROM plan_workouts
                WHERE plan_id = $1
                ORDER BY day_number;
            `,
            [sourcePlan.id],
        );

        const sourceWorkoutIds = [
            ...new Set(
                scheduleResult.rows.map(
                    (scheduledWorkout) => scheduledWorkout.workout_id,
                ),
            ),
        ];

        // Empty plan: no workouts to copy
        if (sourceWorkoutIds.length === 0) {
            await client.query("COMMIT");
            return copiedPlan;
        }

        // 4. Bulk copy distinct workouts
        const copiedWorkoutsResult = await client.query<{
            id: string;
            source_workout_id: string;
        }>(
            `
                INSERT INTO workouts (
                    user_id,
                    source_workout_id,
                    name,
                    difficulty
                )
                SELECT
                    $1,
                    w.id,
                    w.name,
                    w.difficulty
                FROM workouts w
                WHERE w.id = ANY($2::uuid[])
                  AND (w.user_id IS NULL OR w.user_id = $3)
                RETURNING
                    id,
                    source_workout_id;
            `,
            [userId, sourceWorkoutIds, userId],
        );

        const workoutIdMap = new Map<string, string>();

        for (const copiedWorkout of copiedWorkoutsResult.rows) {
            workoutIdMap.set(copiedWorkout.source_workout_id, copiedWorkout.id);
        }

        if (workoutIdMap.size !== sourceWorkoutIds.length) {
            throw new AppError("One or more workouts were not found", 404);
        }

        // Convert the mapping to JSON for PostgreSQL bulk operations
        const workoutMapping = JSON.stringify(
            [...workoutIdMap.entries()].map(
                ([sourceWorkoutId, copiedWorkoutId]) => ({
                    source_workout_id: sourceWorkoutId,
                    copied_workout_id: copiedWorkoutId,
                }),
            ),
        );

        // 5. Bulk copy workout_exercises
        await client.query(
            `
                INSERT INTO workout_exercises (
                    workout_id,
                    exercise_id,
                    position
                )
                SELECT
                    mapping.copied_workout_id,
                    we.exercise_id,
                    we.position
                FROM jsonb_to_recordset($1::jsonb) AS mapping(
                    source_workout_id UUID,
                    copied_workout_id UUID
                )
                JOIN workout_exercises we
                    ON we.workout_id = mapping.source_workout_id;
            `,
            [workoutMapping],
        );

        // 6. Bulk copy workout_sets
        await client.query(
            `
                INSERT INTO workout_sets (
                    workout_exercise_id,
                    set_number,
                    reps,
                    weight
                )
                SELECT
                    copied_we.id,
                    ws.set_number,
                    ws.reps,
                    ws.weight
                FROM jsonb_to_recordset($1::jsonb) AS mapping(
                    source_workout_id UUID,
                    copied_workout_id UUID
                )
                JOIN workout_exercises source_we
                    ON source_we.workout_id = mapping.source_workout_id
                JOIN workout_exercises copied_we
                    ON copied_we.workout_id = mapping.copied_workout_id
                    AND copied_we.exercise_id = source_we.exercise_id
                    AND copied_we.position = source_we.position
                JOIN workout_sets ws
                    ON ws.workout_exercise_id = source_we.id;
            `,
            [workoutMapping],
        );

        // 7. Bulk copy the plan schedule
        const copiedSchedule = scheduleResult.rows.map((scheduledWorkout) => {
            const copiedWorkoutId = workoutIdMap.get(
                scheduledWorkout.workout_id,
            );

            if (!copiedWorkoutId) {
                throw new AppError("Copied workout not found", 500);
            }

            return {
                workout_id: copiedWorkoutId,
                day_number: scheduledWorkout.day_number,
            };
        });

        await client.query(
            `
                INSERT INTO plan_workouts (
                    plan_id,
                    workout_id,
                    day_number
                )
                SELECT
                    $1,
                    schedule.workout_id,
                    schedule.day_number
                FROM jsonb_to_recordset($2::jsonb) AS schedule(
                    workout_id UUID,
                    day_number INTEGER
                );
            `,
            [copiedPlan.id, JSON.stringify(copiedSchedule)],
        );

        // 8. Commit everything
        await client.query("COMMIT");

        return copiedPlan;
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
};

const addWorkoutsToPlanService = async (
    planId: string,
    userId: string,
    workouts: ScheduleWorkoutInput[],
): Promise<ScheduledWorkout[]> => {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // 1. Lock and validate the plan.
        const planResult = await client.query<{
            id: string;
            duration_days: number;
        }>(
            `
                SELECT id, duration_days
                FROM plans
                WHERE id = $1 AND user_id = $2
                FOR UPDATE;
            `,
            [planId, userId],
        );

        const plan = planResult.rows[0];

        if (!plan) {
            throw new AppError("Plan not found", 404);
        }

        // 2. Validate requested day numbers against plan duration.
        const invalidDays = workouts.filter(
            (workout) => workout.day_number > plan.duration_days,
        );

        if (invalidDays.length > 0) {
            throw new AppError(
                "One or more day numbers exceed the plan duration",
                400,
            );
        }

        // 3. Validate workout ownership in one query.
        const workoutIds = [
            ...new Set(workouts.map((workout) => workout.workout_id)),
        ];

        const availableWorkoutsResult = await client.query<{
            id: string;
        }>(
            `
                SELECT id
                FROM workouts
                WHERE id = ANY($1::uuid[])
                  AND (user_id IS NULL OR user_id = $2);
            `,
            [workoutIds, userId],
        );

        if (availableWorkoutsResult.rowCount !== workoutIds.length) {
            throw new AppError("One or more workouts were not found", 404);
        }

        // 4. Check whether requested days are already occupied.
        const requestedDays = workouts.map((workout) => workout.day_number);

        const occupiedDaysResult = await client.query<{
            day_number: number;
        }>(
            `
                SELECT day_number
                FROM plan_workouts
                WHERE plan_id = $1
                  AND day_number = ANY($2::int[]);
            `,
            [planId, requestedDays],
        );

        if (occupiedDaysResult.rows.length > 0) {
            throw new AppError(
                "One or more days already have a scheduled workout",
                409,
            );
        }

        // 5. Insert all scheduled workouts in one query.
        const insertResult = await client.query<ScheduledWorkout>(
            `
                INSERT INTO plan_workouts (
                    plan_id,
                    workout_id,
                    day_number
                )
                SELECT
                    $1,
                    item.workout_id,
                    item.day_number
                FROM jsonb_to_recordset($2::jsonb) AS item(
                    workout_id UUID,
                    day_number INTEGER
                )
                RETURNING id, plan_id, workout_id, day_number;
            `,
            [planId, JSON.stringify(workouts)],
        );

        await client.query("COMMIT");

        return insertResult.rows;
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
};

const updateScheduledWorkoutService = async (
    planId: string,
    planWorkoutId: string,
    userId: string,
    dayNumber: number,
): Promise<UpdatedScheduledWorkout> => {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // 1. Verify ownership and lock the plan.
        const planResult = await client.query<{
            id: string;
            duration_days: number;
        }>(
            `
                SELECT id, duration_days
                FROM plans
                WHERE id = $1 AND user_id = $2
                FOR UPDATE;
            `,
            [planId, userId],
        );

        const plan = planResult.rows[0];

        if (!plan) {
            throw new AppError("Plan not found", 404);
        }

        // 2. Verify that the scheduled workout belongs to this plan.
        const scheduledResult = await client.query<UpdatedScheduledWorkout>(
            `
                SELECT id, plan_id, workout_id, day_number
                FROM plan_workouts
                WHERE id = $1 AND plan_id = $2
                FOR UPDATE;
            `,
            [planWorkoutId, planId],
        );

        const scheduledWorkout = scheduledResult.rows[0];

        if (!scheduledWorkout) {
            throw new AppError("Scheduled workout not found", 404);
        }

        // 3. Validate the destination day against plan duration.
        if (dayNumber > plan.duration_days) {
            throw new AppError("Day number exceeds the plan duration", 400);
        }

        // 4. Avoid unnecessary database updates.
        if (scheduledWorkout.day_number === dayNumber) {
            await client.query("COMMIT");
            return scheduledWorkout;
        }

        // 5. Check whether the destination day is occupied.
        const occupiedResult = await client.query(
            `
                SELECT id
                FROM plan_workouts
                WHERE plan_id = $1
                  AND day_number = $2
                  AND id <> $3;
            `,
            [planId, dayNumber, planWorkoutId],
        );

        if (occupiedResult.rows.length > 0) {
            throw new AppError("This day already has a scheduled workout", 409);
        }

        // 6. Update the scheduled workout.
        const updateResult = await client.query<UpdatedScheduledWorkout>(
            `
                UPDATE plan_workouts
                SET day_number = $1
                WHERE id = $2 AND plan_id = $3
                RETURNING id, plan_id, workout_id, day_number;
            `,
            [dayNumber, planWorkoutId, planId],
        );

        await client.query("COMMIT");

        return updateResult.rows[0];
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
};

const removeScheduledWorkoutService = async (
    planId: string,
    planWorkoutId: string,
    userId: string,
): Promise<RemovedScheduledWorkout> => {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const planResult = await client.query(
            `
                SELECT id
                FROM plans
                WHERE id = $1 AND user_id = $2
                FOR UPDATE;
            `,
            [planId, userId],
        );

        if (planResult.rows.length === 0) {
            throw new AppError("Plan not found", 404);
        }

        const deleteResult = await client.query(
            `
                DELETE FROM plan_workouts
                where id = $1 AND plan_id = $2
                RETURNING id, plan_id, workout_id, day_number;
            `,
            [planWorkoutId, planId],
        );

        const removedWorkout = deleteResult.rows[0];

        if (!removedWorkout) {
            throw new AppError("Scheduled Workout not found", 404);
        }

        await client.query("COMMIT");

        return removedWorkout;
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
};

export {
    getPlansService,
    getPlanByIdService,
    getPlanDayService,
    createPlanService,
    updatePlanService,
    deletePlanService,
    copyPlanService,
    addWorkoutsToPlanService,
    updateScheduledWorkoutService,
    removeScheduledWorkoutService,
    replacePlanDayWorkoutService,
};
