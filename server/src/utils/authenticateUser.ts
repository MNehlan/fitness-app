import * as z from "zod";
import jwt from "jsonwebtoken";
import AppError from "./AppError.js";
import { env } from "../config/env.js";
import pool from "../db.js";

const authenticateUser = async (token: string) => {
    const decoded = jwt.verify(token, env.JWT_SECRET);

    const payloadResult = z
        .object({
            userId: z.uuid(),
        })
        .safeParse(decoded);

    if (!payloadResult.success) {
        throw new AppError("Invalid token", 401);
    }

    const user = await pool.query<{ id: string }>(
        "SELECT id FROM users WHERE id = $1",
        [payloadResult.data.userId],
    );

    if (user.rows.length === 0) {
        throw new AppError("User no longer exists", 401);
    }

    return user.rows[0];
};

export default authenticateUser;
