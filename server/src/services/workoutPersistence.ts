import type { PoolClient } from "pg";
import AppError from "../utils/AppError.js";
import type { ReplaceWorkoutInput } from "../types/workout.js";

export const validateWorkoutExercises = async (
    client: PoolClient,
    userId: string,
    exercises: ReplaceWorkoutInput["exercises"],
) => {
    const ids = exercises.map(({ exerciseId }) => exerciseId);
    const result = await client.query(
        `SELECT id FROM exercises WHERE id = ANY($1::uuid[]) AND (user_id IS NULL OR user_id = $2)`,
        [ids, userId],
    );
    if (result.rows.length !== ids.length) {
        throw new AppError("One or more exercises not found", 404);
    }
};

export const insertWorkoutExercises = async (
    client: PoolClient,
    workoutId: string,
    exercises: ReplaceWorkoutInput["exercises"],
) => {
    const values: unknown[] = [];
    const associations = exercises.map((exercise, index) => {
        const offset = values.length;
        values.push(workoutId, exercise.exerciseId, index + 1);
        return `($${offset + 1}, $${offset + 2}, $${offset + 3})`;
    });
    const associationResult = await client.query<{ id: string; exercise_id: string }>(
        `INSERT INTO workout_exercises (workout_id, exercise_id, position) VALUES ${associations.join(", ")} RETURNING id, exercise_id`,
        values,
    );
    const associationIds = new Map(associationResult.rows.map((row) => [row.exercise_id, row.id]));
    const setValues: unknown[] = [];
    const setRows: string[] = [];
    for (const exercise of exercises) {
        const associationId = associationIds.get(exercise.exerciseId);
        if (!associationId) throw new Error("Workout exercise ID not found");
        for (const [index, set] of exercise.sets.entries()) {
            const offset = setValues.length;
            setValues.push(associationId, index + 1, set.reps, set.weight ?? null);
            setRows.push(`($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4})`);
        }
    }
    await client.query(
        `INSERT INTO workout_sets (workout_exercise_id, set_number, reps, weight) VALUES ${setRows.join(", ")}`,
        setValues,
    );
};
