import type { Request, Response } from "express";
import sendResponse from "../utils/sendResponse.js";
import { getPlanByIdService, getPlansService } from "../services/planService.js";
import { planIdParamSchema } from "../schemas/planSchema.js";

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

export { getPlans, getPlanById };
