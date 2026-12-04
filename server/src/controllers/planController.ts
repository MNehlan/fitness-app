import type { Request, Response } from "express";
import sendResponse from "../utils/sendResponse.js";
import {
    createPlanService,
    getPlanByIdService,
    getPlanDayService,
    getPlansService,
    updatePlanService,
    deletePlanService,
    copyPlanService,
    addWorkoutsToPlanService,
    updateScheduledWorkoutService,
    removeScheduledWorkoutService,
    replacePlanDayWorkoutService,
} from "../services/planService.js";
import {
    createPlanSchema,
    planIdParamSchema,
    planDayParamsSchema,
    updatePlanSchema,
    scheduleWorkoutsSchema,
    scheduledWorkoutParamsSchema,
    updateScheduledWorkoutSchema,
} from "../schemas/planSchema.js";
import { replaceWorkoutSchema } from "../schemas/workoutSchema.js";

const getPlans = async (req: Request, res: Response) => {
    const userId = req.user?.id ?? null;

    const plans = await getPlansService(userId);

    return sendResponse(res, {
        statusCode: 200,
        message: "Plans fetched successfully",
        data: plans,
    });
};

const getPlanById = async (req: Request, res: Response) => {
    const { id } = planIdParamSchema.parse(req.params);

    const userId = req.user?.id ?? null;

    const plan = await getPlanByIdService(id, userId);

    return sendResponse(res, {
        statusCode: 200,
        message: "Plan fetched successfully",
        data: plan,
    });
};

const getPlanDay = async (req: Request, res: Response) => {
    const { id, dayNumber } = planDayParamsSchema.parse(req.params);
    const userId = req.user?.id ?? null;
    const planDay = await getPlanDayService(id, dayNumber, userId);

    return sendResponse(res, {
        statusCode: 200,
        message: "Plan day fetched successfully",
        data: planDay,
    });
};

const replacePlanDayWorkout = async (req: Request, res: Response) => {
    const { id, dayNumber } = planDayParamsSchema.parse(req.params);
    const workout = replaceWorkoutSchema.parse(req.body);
    const result = await replacePlanDayWorkoutService(id, dayNumber, req.user!.id, workout);
    return sendResponse(res, {
        statusCode: 200,
        message: "Plan day workout updated successfully",
        data: result,
    });
};

const createPlan = async (req: Request, res: Response) => {
    const data = createPlanSchema.parse(req.body);

    const userId = req.user!.id;

    const plan = await createPlanService(userId, data);

    return sendResponse(res, {
        statusCode: 201,
        message: "Plan create successfully",
        data: plan,
    });
};

const updatePlan = async (req: Request, res: Response) => {
    const { id: planId } = planIdParamSchema.parse(req.params);

    const userId = req.user!.id;

    const data = updatePlanSchema.parse(req.body);

    const plan = await updatePlanService(planId, userId, data);

    return sendResponse(res, {
        statusCode: 200,
        message: "Plan updated successfully",
        data: plan,
    });
};

const deletePlan = async (req: Request, res: Response) => {
    const { id } = planIdParamSchema.parse(req.params);
    const userId = req.user!.id;

    await deletePlanService(id, userId);

    return sendResponse(res, {
        statusCode: 200,
        message: "Plan deleted successfully",
    });
};

const copyPlan = async (req: Request, res: Response) => {
    const { id } = planIdParamSchema.parse(req.params);
    const userId = req.user!.id;

    const plan = await copyPlanService(id, userId);

    return sendResponse(res, {
        statusCode: 201,
        message: "Plan copied successfully",
        data: plan,
    });
};

const addWorkoutsToPlan = async (req: Request, res: Response) => {
    const { id } = planIdParamSchema.parse(req.params);
    const { workouts } = scheduleWorkoutsSchema.parse(req.body);

    const userId = req.user!.id;

    const scheduledWorkouts = await addWorkoutsToPlanService(
        id,
        userId,
        workouts,
    );

    return sendResponse(res, {
        statusCode: 201,
        message: "Workouts scheduled successfully",
        data: scheduledWorkouts,
    });
};

const updateScheduledWorkout = async (req: Request, res: Response) => {
    const { id, planWorkoutId } = scheduledWorkoutParamsSchema.parse(
        req.params,
    );

    const { day_number } = updateScheduledWorkoutSchema.parse(req.body);

    const userId = req.user!.id;

    const scheduledWorkout = await updateScheduledWorkoutService(
        id,
        planWorkoutId,
        userId,
        day_number,
    );

    return sendResponse(res, {
        statusCode: 200,
        message: "Scheduled workout updated successfully",
        data: scheduledWorkout,
    });
};

const removeScheduledWorkout = async (req: Request, res: Response) => {
    const { id, planWorkoutId } = scheduledWorkoutParamsSchema.parse(
        req.params,
    );

    const userId = req.user!.id;

    const removedWorkout = await removeScheduledWorkoutService(
        id,
        planWorkoutId,
        userId,
    );

    return sendResponse(res, {
        statusCode: 200,
        message: "Scheduled workout removed successfully",
        data: removedWorkout,
    });
};

export {
    getPlans,
    getPlanById,
    getPlanDay,
    replacePlanDayWorkout,
    createPlan,
    updatePlan,
    deletePlan,
    copyPlan,
    addWorkoutsToPlan,
    updateScheduledWorkout,
    removeScheduledWorkout
};
