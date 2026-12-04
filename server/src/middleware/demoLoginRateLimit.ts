import type { Request, Response, NextFunction } from "express";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS = 10;
const attempts = new Map<string, { count: number; resetAt: number }>();

const demoLoginRateLimit = (req: Request, res: Response, next: NextFunction) => {
  const now = Date.now();
  const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";
  let record = attempts.get(ip);

  if (!record || record.resetAt <= now) {
    record = { count: 0, resetAt: now + WINDOW_MS };
    attempts.set(ip, record);
  }

  if (attempts.size > 1000) {
    for (const [key, value] of attempts) {
      if (value.resetAt <= now) attempts.delete(key);
    }
  }

  record.count += 1;
  const remainingSeconds = Math.ceil((record.resetAt - now) / 1000);
  res.setHeader("RateLimit-Limit", MAX_REQUESTS);
  res.setHeader("RateLimit-Remaining", Math.max(0, MAX_REQUESTS - record.count));
  res.setHeader("RateLimit-Reset", remainingSeconds);

  if (record.count > MAX_REQUESTS) {
    res.setHeader("Retry-After", remainingSeconds);
    res.status(429).json({ success: false, message: "Too many demo login attempts. Try again later." });
    return;
  }

  next();
};

export default demoLoginRateLimit;
