import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { env } from "../src/config/env.js";

describe("request Origin validation", () => {
  it("allows a state-changing request with the trusted Origin to reach route validation", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .set("Origin", new URL(env.CLIENT_URL).origin)
      .send({});

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Validation failed");
  });

  it("rejects a state-changing request with an incorrect Origin", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .set("Origin", "https://untrusted.example")
      .send({});

    expect(response.status).toBe(403);
    expect(response.body.message).toBe("Forbidden");
  });

  it("rejects a state-changing request without an Origin", async () => {
    const response = await request(app).post("/api/auth/login").send({});

    expect(response.status).toBe(403);
    expect(response.body.message).toBe("Forbidden");
  });
});
