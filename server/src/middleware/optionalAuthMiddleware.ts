import type { Request, Response, NextFunction } from "express";
import authenticateUser from "../utils/authenticateUser.js";
import AppError from "../utils/AppError.js";

const optionalAuthMiddleware = async (
    req: Request,
    _res: Response,
    next: NextFunction,
) => {
    const token = req.cookies?.token;

    if (!token) {
        return next();
    }

    const user = await authenticateUser(token);

    req.user = {
        id: user.id,
    };

    return next();
};

export default optionalAuthMiddleware;
