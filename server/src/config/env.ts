import "dotenv/config";
import * as z from "zod";

const envSchema = z.object({
    DATABASE_URL: z.url().optional(),
    TEST_DATABASE_URL: z.url().optional(),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    JWT_SECRET: z.string().min(32),
    CLIENT_URL: z.url(),
    DEMO_USER_EMAIL: z.email().trim().toLowerCase().optional(),
    NODE_ENV: z
        .enum(["development", "production", "test"])
        .default("development"),
});

const parsed = envSchema.parse(process.env);

if (parsed.NODE_ENV === "test") {
    if (!parsed.TEST_DATABASE_URL) {
        throw new Error("TEST_DATABASE_URL is required when NODE_ENV=test");
    }
    const testUrl = new URL(parsed.TEST_DATABASE_URL);
    if (testUrl.pathname.slice(1) !== "fitness_app_test") {
        throw new Error("TEST_DATABASE_URL must target fitness_app_test");
    }
    if (parsed.DATABASE_URL) {
        const developmentUrl = new URL(parsed.DATABASE_URL);
        if (developmentUrl.host === testUrl.host && developmentUrl.pathname === testUrl.pathname) {
            throw new Error("TEST_DATABASE_URL must not target the DATABASE_URL database");
        }
    }
} else if (!parsed.DATABASE_URL) {
    throw new Error("DATABASE_URL is required");
}

export const env = {
    ...parsed,
    DATABASE_URL: parsed.NODE_ENV === "test" ? parsed.TEST_DATABASE_URL! : parsed.DATABASE_URL!,
};
