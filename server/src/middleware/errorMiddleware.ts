import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { ZodError } from "zod";
import AppError from "../utils/AppError.js";
import { DatabaseError } from "pg";

const errorMiddleware = (
    error: unknown,
    _req: Request,
    res: Response,
    next: NextFunction,
) => {
    if (res.headersSent) {
        return next(error);
    }

    if (
        error instanceof SyntaxError &&
        "status" in error &&
        error.status === 400 &&
        "type" in error &&
        error.type === "entity.parse.failed"
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid JSON body",
        });
    }

    if (error instanceof AppError) {
        return res.status(error.statusCode).json({
            success: false,
            message: error.statusCode >= 500 ? "Internal server error" : error.message,
        });
    }

    if (error instanceof ZodError) {
        return res.status(400).json({
            success: false,
            message: "Validation failed",
            errors: error.issues.map((issue) => ({
                field: issue.path.map(String).join("."),
                message: issue.message,
            })),
        });
    }

    if (error instanceof jwt.JsonWebTokenError) {
        return res.status(401).json({
            success: false,
            message: "Invalid or expired token",
        });
    }

    if (error instanceof DatabaseError && error.code === "23505") {
        return res
            .status(409)
            .json({ success: false, message: "Resource already exists" });
    }

    if (
        error instanceof DatabaseError &&
        (error.code === "23503" || error.code === "23001")
    ) {
        return res.status(409).json({
            success: false,
            message: "Operation conflicts with an existing resource",
        });
    }

    console.error("Unexpected error", error);
    return res.status(500).json({
        success: false,
        message: "Internal server error",
    });
};

export default errorMiddleware;
