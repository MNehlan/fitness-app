
import * as z from "zod";

const createPlanSchema = z.strictObject({
    name: z.string().trim().min(3).max(255),
    description: z.string().trim().optional(),
    duration_days: z.number().int().min(1).max(365).default(30),
});

const planDayParamsSchema = z.strictObject({
    id: z.uuid(),
    dayNumber: z.coerce.number().int().min(1).max(365),
});

const updatePlanSchema = createPlanSchema
    .omit({ duration_days: true })
    .extend({
        duration_days: z.number().int().min(1).max(365).optional(),
    })
    .partial()
    .refine((data) => Object.keys(data).length > 0, {
        message: "At least one field must be provided",
    });

const planIdParamSchema = z.strictObject({
    id: z.uuid(),
});

const scheduleWorkoutsSchema = z.strictObject({
    workouts: z.array(
        z.strictObject({
            workout_id: z.uuid(),
            day_number: z.number().int().min(1).max(365),
        }),
    )
        .min(1)
        .max(365)
        .superRefine((workouts, ctx) => {
            const seenDays = new Set<number>();

            workouts.forEach((workout, index) => {
                if (seenDays.has(workout.day_number)) {
                    ctx.addIssue({
                        code: "custom",
                        path: [index, "day_number"],
                        message: "A workout is already assigned to this day in the request",
                    });
                }

                seenDays.add(workout.day_number);
            });
        }),
});

const updateScheduledWorkoutSchema = z.strictObject({
    day_number: z.number().int().min(1).max(365),
});

const scheduledWorkoutParamsSchema = z.strictObject({
    id: z.uuid(),
    planWorkoutId: z.uuid(),
});

export {
    createPlanSchema,
    planDayParamsSchema,
    updatePlanSchema,
    planIdParamSchema,
    scheduleWorkoutsSchema,
    updateScheduledWorkoutSchema,
    scheduledWorkoutParamsSchema,
};
