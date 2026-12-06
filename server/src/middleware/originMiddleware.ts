import type { Request, Response, NextFunction } from "express";
import { env } from "../config/env.js";
import AppError from "../utils/AppError.js";

const stateChangingMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const trustedOrigin = new URL(env.CLIENT_URL).origin;

const originMiddleware = (req: Request, _res: Response, next: NextFunction) => {
  const requestMethod = req.method;

  if (!stateChangingMethods.has(requestMethod)) {
    return next();
  }

  const isMatch = req.get("Origin") === trustedOrigin;

  if (!isMatch) {
    throw new AppError("Forbidden", 403);
  }

  return next();
};

export default originMiddleware;