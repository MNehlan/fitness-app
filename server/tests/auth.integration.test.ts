import request from "supertest";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { requestAgentWithOrigin, requestWithOrigin } from "./request.js";
import pool from "../src/db.js";
import { env } from "../src/config/env.js";

const uniqueEmail = () => `test-${randomUUID()}@example.invalid`;
const validPassword = "test-password-123";

const registerUser = async (email = uniqueEmail(), name = "Integration Test") => {
  const response = await requestWithOrigin(app).post("/api/auth/register").send({
    name,
    email,
    password: validPassword,
  });

  return { email, response };
};

const tokenCookie = (response: request.Response) =>
  (response.headers["set-cookie"] as unknown as string[] | undefined)?.find((cookie) =>
    cookie.startsWith("token="),
  );

describe("cookie authentication", () => {
  it("rejects unauthenticated plan creation", async () => {
    const response = await requestWithOrigin(app).post("/api/plans").send({});
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({
      success: false,
      message: "Authentication required",
    });
  });

  it("registers and uses the cookie session to create a plan", async () => {
    const email = `test-${randomUUID()}@example.invalid`;
    try {
      const agent = requestAgentWithOrigin(app);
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

  it("registers with a normalized email and trimmed name and sets a token cookie", async () => {
    const email = uniqueEmail();
    try {
      const response = await requestWithOrigin(app).post("/api/auth/register").send({
        name: "  Integration Test  ",
        email: email.toUpperCase(),
        password: validPassword,
      });

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        success: true,
        message: "Account created successfully",
        data: { id: expect.any(String), name: "Integration Test", email },
      });
      expect(response.body.data).not.toHaveProperty("password");
      expect(response.body.data).not.toHaveProperty("password_hash");
      expect(tokenCookie(response)).toMatch(/HttpOnly/i);
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [email]);
    }
  });

  it.each([
    ["missing fields", {}],
    ["invalid email", { name: "Valid Name", email: "not-an-email", password: validPassword }],
    ["short password", { name: "Valid Name", email: uniqueEmail(), password: "short" }],
    ["invalid name", { name: "   ", email: uniqueEmail(), password: validPassword }],
  ])("rejects registration with %s", async (_caseName, body) => {
    const response = await requestWithOrigin(app).post("/api/auth/register").send(body);
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ success: false, message: "Validation failed" });
    expect(response.body.errors).toEqual(expect.any(Array));
  });

  it("rejects registration with a duplicate email", async () => {
    const email = uniqueEmail();
    try {
      const initial = await requestWithOrigin(app).post("/api/auth/register").send({
        name: "First User",
        email,
        password: validPassword,
      });
      expect(initial.status).toBe(201);

      const duplicate = await requestWithOrigin(app).post("/api/auth/register").send({
        name: "Second User",
        email,
        password: validPassword,
      });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body).toMatchObject({
        success: false,
        message: "Resource already exists",
      });
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [email]);
    }
  });

  it("prevents registration with the configured demo email", async () => {
    const email = uniqueEmail();
    const oldEmail = env.DEMO_USER_EMAIL;
    try {
      env.DEMO_USER_EMAIL = email;
      const response = await requestWithOrigin(app).post("/api/auth/register").send({
        name: "Reserved Address Attempt",
        email: email.toUpperCase(),
        password: validPassword,
      });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ success: false, message: "This email already exists" });
      const account = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
      expect(account.rows).toHaveLength(0);
    } finally {
      env.DEMO_USER_EMAIL = oldEmail;
      await pool.query("DELETE FROM users WHERE email = $1", [email]);
    }
  });

  it("logs in and uses the returned cookie to retrieve the current user", async () => {
    const email = uniqueEmail();
    try {
      const registration = await requestWithOrigin(app).post("/api/auth/register").send({
        name: "Login Test",
        email,
        password: validPassword,
      });
      expect(registration.status).toBe(201);

      const agent = requestAgentWithOrigin(app);
      const login = await agent.post("/api/auth/login").send({ email, password: validPassword });
      expect(login.status).toBe(200);
      expect(login.body).toMatchObject({
        success: true,
        message: "Login successful",
        data: { id: registration.body.data.id, name: "Login Test", email },
      });
      expect(tokenCookie(login)).toMatch(/HttpOnly/i);

      const currentUser = await agent.get("/api/auth/me");
      expect(currentUser.status).toBe(200);
      expect(currentUser.body).toMatchObject({
        success: true,
        message: "User retrieved successfully",
        data: { id: registration.body.data.id, name: "Login Test", email },
      });
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [email]);
    }
  });

  it("returns the same unauthorized message for unknown email and incorrect password", async () => {
    const email = uniqueEmail();
    try {
      const registration = await requestWithOrigin(app).post("/api/auth/register").send({
        name: "Login Failure Test",
        email,
        password: validPassword,
      });
      expect(registration.status).toBe(201);

      const unknownEmail = await requestWithOrigin(app).post("/api/auth/login").send({
        email: uniqueEmail(),
        password: validPassword,
      });
      const incorrectPassword = await requestWithOrigin(app).post("/api/auth/login").send({
        email,
        password: "incorrect-password",
      });

      expect(unknownEmail.status).toBe(401);
      expect(incorrectPassword.status).toBe(401);
      expect(unknownEmail.body.message).toBe("Invalid email or password");
      expect(incorrectPassword.body.message).toBe(unknownEmail.body.message);
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [email]);
    }
  });

  it.each([
    ["malformed email", { email: "not-an-email", password: validPassword }],
    ["missing password", { email: uniqueEmail() }],
    ["empty password", { email: uniqueEmail(), password: "" }],
  ])("rejects login with %s", async (_caseName, body) => {
    const response = await requestWithOrigin(app).post("/api/auth/login").send(body);
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ success: false, message: "Validation failed" });
    expect(response.body.errors).toEqual(expect.any(Array));
  });

  it("returns the authenticated user from /me", async () => {
    const email = uniqueEmail();
    try {
      const { response: registration } = await registerUser(email, "Current User");
      expect(registration.status).toBe(201);

      const agent = requestAgentWithOrigin(app);
      await agent.post("/api/auth/login").send({ email, password: validPassword });
      const response = await agent.get("/api/auth/me");

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        success: true,
        message: "User retrieved successfully",
        data: { id: registration.body.data.id, name: "Current User", email },
      });
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [email]);
    }
  });

  it("rejects /me without a cookie", async () => {
    const response = await request(app).get("/api/auth/me");
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ success: false, message: "Authentication required" });
  });

  it.each([
    ["invalid", "not-a-valid-jwt"],
    ["expired", jwt.sign({ userId: "00000000-0000-4000-8000-000000000000" }, env.JWT_SECRET, { expiresIn: -1 })],
  ])("rejects /me with an %s cookie", async (_kind, token) => {
    const response = await request(app).get("/api/auth/me").set("Cookie", `token=${token}`);
    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it("logs out, clears the token cookie, and no longer authenticates /me", async () => {
    const email = uniqueEmail();
    try {
      const registration = await requestWithOrigin(app).post("/api/auth/register").send({
        name: "Logout Test",
        email,
        password: validPassword,
      });
      expect(registration.status).toBe(201);

      const agent = requestAgentWithOrigin(app);
      const login = await agent.post("/api/auth/login").send({ email, password: validPassword });
      expect(login.status).toBe(200);
      expect((await agent.get("/api/auth/me")).status).toBe(200);

      const logout = await agent.post("/api/auth/logout");
      expect(logout.status).toBe(200);
      expect(logout.body).toMatchObject({ success: true, message: "Logout successful" });
      expect(tokenCookie(logout)).toMatch(/Expires=Thu, 01 Jan 1970 00:00:00 GMT/i);

      const currentUser = await agent.get("/api/auth/me");
      expect(currentUser.status).toBe(401);
      expect(currentUser.body).toMatchObject({ success: false, message: "Authentication required" });
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [email]);
    }
  });

  it("creates the demo account once when first-time logins race", async () => {
    const email = uniqueEmail();
    const oldEmail = env.DEMO_USER_EMAIL;
    try {
      env.DEMO_USER_EMAIL = email;
      const [first, second] = await Promise.all([
        requestWithOrigin(app).post("/api/auth/demo-login"),
        requestWithOrigin(app).post("/api/auth/demo-login"),
      ]);

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(first.body.data).toEqual(second.body.data);
      expect(tokenCookie(first)).toMatch(/HttpOnly/i);
      expect(tokenCookie(second)).toMatch(/HttpOnly/i);

      const records = await pool.query("SELECT id, name, email FROM users WHERE email = $1", [email]);
      expect(records.rows).toHaveLength(1);
      expect(records.rows[0]).toEqual(first.body.data);
    } finally {
      env.DEMO_USER_EMAIL = oldEmail;
      await pool.query("DELETE FROM users WHERE email = $1", [email]);
    }
  });

  it("logs in to an existing demo email without changing its database user", async () => {
    const email = uniqueEmail();
    const oldEmail = env.DEMO_USER_EMAIL;
    try {
      const existing = await pool.query<{ id: string }>(
        "INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id",
        ["Existing Demo Record", email, "existing-password-hash"],
      );
      env.DEMO_USER_EMAIL = email;

      const response = await requestWithOrigin(app).post("/api/auth/demo-login");
      expect(response.status).toBe(200);
      expect(response.body.data).toEqual({
        id: existing.rows[0]!.id,
        name: "Existing Demo Record",
        email,
      });
      expect(tokenCookie(response)).toMatch(/HttpOnly/i);

      const persisted = await pool.query("SELECT id, name, email, password_hash FROM users WHERE email = $1", [email]);
      expect(persisted.rows[0]).toMatchObject({
        id: existing.rows[0]!.id,
        name: "Existing Demo Record",
        email,
        password_hash: "existing-password-hash",
      });
    } finally {
      env.DEMO_USER_EMAIL = oldEmail;
      await pool.query("DELETE FROM users WHERE email = $1", [email]);
    }
  });

  it("rolls back failed demo-account creation and does not issue a cookie", async () => {
    const oldEmail = env.DEMO_USER_EMAIL;
    const tooLongEmail = `${"d".repeat(270)}@example.invalid`;
    try {
      env.DEMO_USER_EMAIL = tooLongEmail;
      const response = await requestWithOrigin(app).post("/api/auth/demo-login");
      expect(response.status).toBe(500);
      expect(tokenCookie(response)).toBeUndefined();

      const persisted = await pool.query("SELECT id FROM users WHERE email = $1", [tooLongEmail]);
      expect(persisted.rows).toHaveLength(0);
    } finally {
      env.DEMO_USER_EMAIL = oldEmail;
    }
  });

  it("rejects demo login when no backend demo email is configured", async () => {
    const oldEmail = env.DEMO_USER_EMAIL;
    try {
      env.DEMO_USER_EMAIL = undefined;
      const response = await requestWithOrigin(app).post("/api/auth/demo-login");
      expect(response.status).toBe(503);
      expect(tokenCookie(response)).toBeUndefined();
    } finally {
      env.DEMO_USER_EMAIL = oldEmail;
    }
  });

  it("rate limits repeated public demo-login attempts", async () => {
    const email = uniqueEmail();
    const oldEmail = env.DEMO_USER_EMAIL;
    try {
      env.DEMO_USER_EMAIL = email;
      let response;
      for (let attempt = 0; attempt < 20; attempt += 1) {
        response = await requestWithOrigin(app).post("/api/auth/demo-login");
        if (response.status === 429) break;
      }
      expect(response?.status).toBe(429);
      expect(response?.headers["retry-after"]).toBeDefined();
    } finally {
      env.DEMO_USER_EMAIL = oldEmail;
      await pool.query("DELETE FROM users WHERE email = $1", [email]);
    }
  });
});
