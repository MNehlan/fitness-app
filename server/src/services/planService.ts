import pool from "../db.js";
import AppError from "../utils/AppError.js";

type PlanSummary = {
    id: string;
    name: string;
    description: string | null;
    duration_days: number;
    scheduled_workouts: number;
};

type ScheduledWorkoutSummary = {
    day_number: number;
    workout_id: string;
    workout_name: string;
};

type PlanDay = {
    day_number: number;
    workout: {
        id: string;
        name: string;
    } | null;
};

type PlanDetails = {
    id: string;
    name: string;
    description: string | null;
    duration_days: number;
    days: PlanDay[];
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
    // 1. Check whether the plan exists and is accessible.
    const planResult = await pool.query<Omit<PlanDetails, "days">>(
        `
            SELECT
                id,
                name,
                description,
                duration_days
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
    const workoutsResult = await pool.query<ScheduledWorkoutSummary>(
        `
            SELECT
                pw.day_number,
                w.id AS workout_id,
                w.name AS workout_name
            FROM plan_workouts pw
            JOIN workouts w
                ON w.id = pw.workout_id
            WHERE pw.plan_id = $1
            ORDER BY pw.day_number;
        `,
        [planId],
    );

    // 3. Index scheduled workouts by day number.
    const workoutsByDay = new Map(
        workoutsResult.rows.map((workout) => [
            workout.day_number,
            {
                id: workout.workout_id,
                name: workout.workout_name,
            },
        ]),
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

    // 5. Return the complete plan structure.
    return {
        ...plan,
        days,
    };
};

export { getPlansService, getPlanByIdService };
