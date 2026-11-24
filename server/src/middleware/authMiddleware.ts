import type { Request, Response, NextFunction } from "express";
import authenticateUser from "../utils/authenticateUser.js";
import AppError from "../utils/AppError.js";

const authMiddleware = async (
    req: Request,
    _res: Response,
    next: NextFunction,
) => {
    const authorization = req.get("Authorization");

    if (!authorization) {
        throw new AppError("Authentication required", 401);
    }

    const user = await authenticateUser(authorization);

    req.user = {
        id: user.id,
    };

    next();
};

export default authMiddleware;
