import type { Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

const setAuthCookie = (res: Response, userId: string) => {
  const token = jwt.sign({ userId }, env.JWT_SECRET, { expiresIn: "2d" });
  res.cookie("token", token, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: env.NODE_ENV === "production" ? "none" : "lax",
    maxAge: 2 * 24 * 60 * 60 * 1000,
    path: "/",
  });
};

export default setAuthCookie;
