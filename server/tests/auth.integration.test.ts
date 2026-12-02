import request from "supertest";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import pool from "../src/db.js";

describe("cookie authentication", () => {
  it("rejects unauthenticated plan creation", async () => {
    const response = await request(app).post("/api/plans").send({});
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({
      success: false,
      message: "Authentication required",
    });
  });

  it("registers and uses the cookie session to create a plan", async () => {
    const email = `test-${randomUUID()}@example.invalid`;
    try {
      const agent = request.agent(app);
      const registration = await agent.post("/api/auth/register").send({
        name: "Integration Test",
        email,
        password: "test-password-123",
      });
      expect(registration.status).toBe(201);
      expect(registration.body).toMatchObject({
        success: true,
        data: { email },
      });

      const response = await agent.post("/api/plans").send({
        name: "Integration Plan",
        description: "Test fixture",
        duration_days: 7,
      });
      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        success: true,
        data: {
          name: "Integration Plan",
          description: "Test fixture",
          duration_days: 7,
        },
      });
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [email]);
    }
  });
});
