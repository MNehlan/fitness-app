import type { Request, Response, NextFunction } from "express";
import authenticateUser from "../utils/authenticateUser.js";

const optionalAuthMiddleware = async (
    req: Request,
    _res: Response,
    next: NextFunction,
) => {
    const authorization = req.get("Authorization");

    if (!authorization) {
        return next();
    }

    const user = await authenticateUser(authorization);

    req.user = {
        id: user.id,
    };

    return next();
};

export default optionalAuthMiddleware;
