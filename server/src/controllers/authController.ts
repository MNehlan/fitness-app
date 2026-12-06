import type { Request, Response } from "express";
import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";
import pool from "../db.js";
import { env } from "../config/env.js";
import { loginSchema, registerSchema } from "../schemas/authSchema.js";
import AppError from "../utils/AppError.js";
import sendResponse from "../utils/sendResponse.js";
import setAuthCookie from "../utils/setAuthCookie.js";

const register = async (req: Request, res: Response) => {
  const resultValidation = registerSchema.safeParse(req.body);

  if (!resultValidation.success) {
    throw resultValidation.error;
  }

  const { name, email, password } = resultValidation.data;

  if (env.DEMO_USER_EMAIL && email === env.DEMO_USER_EMAIL) {
    throw new AppError("This email already exists", 409);
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const query =
    "INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email";
  const values = [name, email, passwordHash];

  const result = await pool.query(query, values);

  const user = result.rows[0];

  setAuthCookie(res, user.id);

  return sendResponse(res, {
    statusCode: 201,
    data: user,
    message: "Account created successfully",
  });
};

const login = async (req: Request, res: Response) => {
  const resultValidation = loginSchema.safeParse(req.body);

  if (!resultValidation.success) {
    throw resultValidation.error;
  }

  const { email, password } = resultValidation.data;

  const query =
    "SELECT id, name, email, password_hash FROM users WHERE email = $1";
  const values = [email];

  const user = await pool.query(query, values);

  if (user.rows.length === 0) {
    throw new AppError("Invalid email or password", 401);
  }

  const foundUser = user.rows[0];

  const isMatch = await bcrypt.compare(password, foundUser.password_hash);

  if (!isMatch) {
    throw new AppError("Invalid email or password", 401);
  }

  setAuthCookie(res, foundUser.id);

  return sendResponse(res, {
    statusCode: 200,
    data: {
      id: foundUser.id,
      name: foundUser.name,
      email: foundUser.email,
    },
    message: "Login successful",
  });
};

const demoLogin = async (_req: Request, res: Response) => {
  if (!env.DEMO_USER_EMAIL) {
    throw new AppError("Demo login is unavailable", 503);
  }

  const client = await pool.connect();
  let user: { id: string; name: string; email: string };
  let destroyConnection = false;

  try {
    await client.query("BEGIN");

    const existing = await client.query<{
      id: string;
      name: string;
      email: string;
    }>("SELECT id, name, email FROM users WHERE email = $1", [
      env.DEMO_USER_EMAIL,
    ]);

    if (existing.rows[0]) {
      user = existing.rows[0];
    } else {
      const password = randomBytes(48).toString("base64url");
      const passwordHash = await bcrypt.hash(password, 12);
      const inserted = await client.query<{
        id: string;
        name: string;
        email: string;
      }>(
        `INSERT INTO users (name, email, password_hash)
         VALUES ($1, $2, $3)
         ON CONFLICT (email) DO NOTHING
         RETURNING id, name, email`,
        ["Demo User", env.DEMO_USER_EMAIL, passwordHash],
      );

      if (inserted.rows[0]) {
        user = inserted.rows[0];
      } else {
        // Another first-time request inserted the unique email while this
        // transaction waited on the conflict. Read its committed record.
        const concurrent = await client.query<{
          id: string;
          name: string;
          email: string;
        }>("SELECT id, name, email FROM users WHERE email = $1", [
          env.DEMO_USER_EMAIL,
        ]);
        if (!concurrent.rows[0])
          throw new Error("Demo account insert conflict was not readable");
        user = concurrent.rows[0];
      }
    }

    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      destroyConnection = true;
      console.error("Demo login transaction rollback failed", rollbackError);
    }
    throw error;
  } finally {
    client.release(destroyConnection);
  }

  setAuthCookie(res, user.id);
  return sendResponse(res, {
    statusCode: 200,
    data: user,
    message: "Demo login successful",
  });
};

const logout = async (_req: Request, res: Response) => {
  res.clearCookie("token", {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: env.NODE_ENV === "production" ? "none" : "lax",
    path: "/",
  });

  return sendResponse(res, {
    statusCode: 200,
    message: "Logout successful",
  });
};

const getCurrentUser = async (req: Request, res: Response) => {
  const userId = req.user?.id;

  const result = await pool.query(
    "SELECT id, name, email FROM users WHERE id = $1",
    [userId],
  );

  if (result.rows.length === 0) {
    throw new AppError("User not found", 404);
  }

  return sendResponse(res, {
    statusCode: 200,
    data: result.rows[0],
    message: "User retrieved successfully",
  });
};

export { register, login, demoLogin, logout, getCurrentUser };
