import "dotenv/config";
import * as z from "zod";

const envSchema = z.object({
    DATABASE_URL: z.url(),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    JWT_SECRET: z.string().min(32),
    CLIENT_URL: z.url(),
    NODE_ENV: z
        .enum(["development", "production", "test"])
        .default("development"),
});

export const env = envSchema.parse(process.env);
