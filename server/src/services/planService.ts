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

export {
    getPlansService,
    getPlanByIdService,
    createPlanService,
    updatePlanService,
    deletePlanService,
};
