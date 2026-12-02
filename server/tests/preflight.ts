import "dotenv/config";
import { Client } from "pg";
import { env } from "../src/config/env.js";

if (env.NODE_ENV !== "test") {
    throw new Error("Tests require NODE_ENV=test");
}

const client = new Client({ connectionString: env.DATABASE_URL });
try {
    await client.connect();
    const result = await client.query<{ current_database: string }>("SELECT current_database()");
    if (result.rows[0]?.current_database !== "fitness_app_test") {
        throw new Error("Connected database is not fitness_app_test");
    }
} catch {
    console.error("Test database preflight failed; verify TEST_DATABASE_URL and database initialization.");
    process.exitCode = 1;
} finally {
    await client.end().catch(() => undefined);
}
