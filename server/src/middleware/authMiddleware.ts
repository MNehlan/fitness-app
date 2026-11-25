import type { Request, Response, NextFunction } from "express";
import authenticateUser from "../utils/authenticateUser.js";
import AppError from "../utils/AppError.js";

const authMiddleware = async (
    req: Request,
    _res: Response,
    next: NextFunction,
) => {
    const token = req.cookies?.token;

    if (typeof token !== "string" || !token) {
        throw new AppError("Authentication required", 401);
    }

    const user = await authenticateUser(token);

    req.user = {
        id: user.id,
    };

    next();
};

export default authMiddleware;
