import request from "supertest";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { requestAgentWithOrigin, requestWithOrigin } from "./request.js";
import pool from "../src/db.js";
import { env } from "../src/config/env.js";

const makeUser = async () => {
  const id = randomUUID();
  const email = `exercise-${randomUUID()}@example.invalid`;
  await pool.query(
    "INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4)",
    [id, "Exercise Test", email, "integration-test-placeholder"],
  );
  return { id, email, cookie: `token=${jwt.sign({ userId: id }, env.JWT_SECRET)}` };
};

const makeExercise = async (userId: string | null, name = "Fixture Exercise") => {
  const result = await pool.query<{ id: string }>(
    "INSERT INTO exercises (name, description, user_id) VALUES ($1, $2, $3) RETURNING id",
    [name, "Fixture description", userId],
  );
  return result.rows[0]!.id;
};

const expectValidationError = (response: request.Response) => {
  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({ success: false, message: "Validation failed" });
  expect(response.body.errors).toEqual(expect.any(Array));
};

describe("exercise API integration", () => {
  it("lists shared exercises anonymously with is_owner false", async () => {
    const user = await makeUser();
    let sharedId: string | undefined;
    let privateId: string | undefined;
    try {
      sharedId = await makeExercise(null, "Anonymous Shared Fixture");
      privateId = await makeExercise(user.id, "Anonymous Private Fixture");

      const response = await request(app).get("/api/exercises");
      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: sharedId, is_owner: false }),
      ]));
      expect(response.body.data).not.toEqual(expect.arrayContaining([
        expect.objectContaining({ id: privateId }),
      ]));
      expect(response.body.data.every((exercise: { is_owner: boolean }) => exercise.is_owner === false)).toBe(true);
    } finally {
      await pool.query("DELETE FROM exercises WHERE id = ANY($1::uuid[])", [[sharedId].filter(Boolean)]);
      await pool.query("DELETE FROM users WHERE email = $1", [user.email]);
    }
  });

  it("lists shared and own exercises to an authenticated user with correct ownership", async () => {
    const owner = await makeUser();
    const other = await makeUser();
    let sharedId: string | undefined;
    let ownId: string | undefined;
    let otherId: string | undefined;
    try {
      sharedId = await makeExercise(null, "Listed Shared Fixture");
      ownId = await makeExercise(owner.id, "Listed Owner Fixture");
      otherId = await makeExercise(other.id, "Hidden Other Fixture");

      const response = await request(app).get("/api/exercises").set("Cookie", owner.cookie);
      expect(response.status).toBe(200);
      const rows = response.body.data as Array<{ id: string; is_owner: boolean }>;
      expect(rows).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: sharedId, is_owner: false }),
        expect.objectContaining({ id: ownId, is_owner: true }),
      ]));
      expect(rows.some((exercise) => exercise.id === otherId)).toBe(false);
    } finally {
      await pool.query("DELETE FROM exercises WHERE id = ANY($1::uuid[])", [[sharedId].filter(Boolean)]);
      await pool.query("DELETE FROM users WHERE email = ANY($1::text[])", [[owner.email, other.email]]);
    }
  });

  it("creates an exercise and persists trimmed name and description", async () => {
    const user = await makeUser();
    let exerciseId: string | undefined;
    try {
      const response = await requestWithOrigin(app).post("/api/exercises").set("Cookie", user.cookie)
        .send({ name: "  New Integration Exercise  ", description: "  Notes  " });
      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ success: true, data: { name: "New Integration Exercise", description: "Notes" } });
      exerciseId = response.body.data.id;
      const persisted = await pool.query<{ name: string; description: string; user_id: string }>(
        "SELECT name, description, user_id FROM exercises WHERE id = $1", [exerciseId],
      );
      expect(persisted.rows[0]).toEqual({ name: "New Integration Exercise", description: "Notes", user_id: user.id });
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [user.email]);
    }
  });

  it.each([
    ["minimum length", "abc"],
    ["maximum length", "x".repeat(255)],
  ])("creates a name at the %s boundary", async (_label, name) => {
    const user = await makeUser();
    try {
      const response = await requestWithOrigin(app).post("/api/exercises").set("Cookie", user.cookie).send({ name });
      expect(response.status).toBe(201);
      expect(response.body.data.name).toBe(name);
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [user.email]);
    }
  });

  it.each([
    ["missing name", {}],
    ["too-short name", { name: "ab" }],
    ["too-long name", { name: "x".repeat(256) }],
  ])("rejects creation with %s", async (_label, body) => {
    const user = await makeUser();
    try {
      expectValidationError(await requestWithOrigin(app).post("/api/exercises").set("Cookie", user.cookie).send(body));
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [user.email]);
    }
  });

  it("rejects anonymous exercise creation", async () => {
    const response = await requestWithOrigin(app).post("/api/exercises").send({ name: "Anonymous Exercise" });
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ success: false, message: "Authentication required" });
  });

  it("updates supported fields and preserves omitted fields on partial updates", async () => {
    const user = await makeUser();
    let id: string | undefined;
    try {
      id = await makeExercise(user.id, "Before Update");
      const both = await requestWithOrigin(app).patch(`/api/exercises/${id}`).set("Cookie", user.cookie)
        .send({ name: "After Update", description: "Changed description" });
      expect(both.status).toBe(200);
      expect(both.body.data).toMatchObject({ name: "After Update", description: "Changed description" });

      const descriptionOnly = await requestWithOrigin(app).patch(`/api/exercises/${id}`).set("Cookie", user.cookie)
        .send({ description: "Description only" });
      expect(descriptionOnly.status).toBe(200);
      expect(descriptionOnly.body.data).toMatchObject({ name: "After Update", description: "Description only" });

      const nameOnly = await requestWithOrigin(app).patch(`/api/exercises/${id}`).set("Cookie", user.cookie)
        .send({ name: "Name only" });
      expect(nameOnly.status).toBe(200);
      expect(nameOnly.body.data).toMatchObject({ name: "Name only", description: "Description only" });

      const persisted = await pool.query<{ name: string; description: string }>(
        "SELECT name, description FROM exercises WHERE id = $1", [id],
      );
      expect(persisted.rows[0]).toEqual({ name: "Name only", description: "Description only" });
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [user.email]);
    }
  });

  it.each([
    ["empty body", {}],
    ["too-short name", { name: "ab" }],
    ["too-long name", { name: "x".repeat(256) }],
    ["invalid description", { description: 42 }],
  ])("rejects update with %s", async (_label, body) => {
    const user = await makeUser();
    let id: string | undefined;
    try {
      id = await makeExercise(user.id);
      expectValidationError(await requestWithOrigin(app).patch(`/api/exercises/${id}`).set("Cookie", user.cookie).send(body));
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [user.email]);
    }
  });

  it("rejects an invalid UUID on update", async () => {
    const user = await makeUser();
    try {
      expectValidationError(await requestWithOrigin(app).patch("/api/exercises/not-a-uuid").set("Cookie", user.cookie).send({ name: "Valid name" }));
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [user.email]);
    }
  });

  it("does not update shared or another user's exercises and returns 404 for missing rows", async () => {
    const user = await makeUser();
    const other = await makeUser();
    let sharedId: string | undefined;
    let otherId: string | undefined;
    try {
      sharedId = await makeExercise(null, "Shared Update Guard");
      otherId = await makeExercise(other.id, "Other Update Guard");
      for (const id of [sharedId, otherId, randomUUID()]) {
        const response = await requestWithOrigin(app).patch(`/api/exercises/${id}`).set("Cookie", user.cookie).send({ name: "Attempted Update" });
        expect(response.status).toBe(404);
        expect(response.body).toMatchObject({ success: false, message: "Exercise not found" });
      }
      const persisted = await pool.query<{ id: string; name: string }>(
        "SELECT id, name FROM exercises WHERE id = ANY($1::uuid[]) ORDER BY id", [[sharedId, otherId]],
      );
      expect(persisted.rows).toEqual(expect.arrayContaining([
        { id: sharedId, name: "Shared Update Guard" },
        { id: otherId, name: "Other Update Guard" },
      ]));
    } finally {
      await pool.query("DELETE FROM exercises WHERE id = $1", [sharedId]);
      await pool.query("DELETE FROM users WHERE email = ANY($1::text[])", [[user.email, other.email]]);
    }
  });

  it("deletes an owned exercise and confirms it is absent", async () => {
    const user = await makeUser();
    let id: string | undefined;
    try {
      id = await makeExercise(user.id, "Delete Fixture");
      const response = await requestWithOrigin(app).delete(`/api/exercises/${id}`).set("Cookie", user.cookie);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ success: true, message: "Exercise deleted successfully" });
      const persisted = await pool.query("SELECT id FROM exercises WHERE id = $1", [id]);
      expect(persisted.rows).toHaveLength(0);
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [user.email]);
    }
  });

  it("cannot delete shared or another user's exercise and returns 404 for a missing exercise", async () => {
    const user = await makeUser();
    const other = await makeUser();
    let sharedId: string | undefined;
    let otherId: string | undefined;
    try {
      sharedId = await makeExercise(null, "Shared Delete Guard");
      otherId = await makeExercise(other.id, "Other Delete Guard");
      for (const id of [sharedId, otherId, randomUUID()]) {
        const response = await requestWithOrigin(app).delete(`/api/exercises/${id}`).set("Cookie", user.cookie);
        expect(response.status).toBe(404);
        expect(response.body).toMatchObject({ success: false, message: "Exercise not found" });
      }
      const persisted = await pool.query<{ id: string }>(
        "SELECT id FROM exercises WHERE id = ANY($1::uuid[])", [[sharedId, otherId]],
      );
      expect(persisted.rows.map((row) => row.id).sort()).toEqual([sharedId, otherId].sort());
    } finally {
      await pool.query("DELETE FROM exercises WHERE id = $1", [sharedId]);
      await pool.query("DELETE FROM users WHERE email = ANY($1::text[])", [[user.email, other.email]]);
    }
  });

  it("rejects deletion with an invalid UUID", async () => {
    const user = await makeUser();
    try {
      expectValidationError(await requestWithOrigin(app).delete("/api/exercises/not-a-uuid").set("Cookie", user.cookie));
    } finally {
      await pool.query("DELETE FROM users WHERE email = $1", [user.email]);
    }
  });

  it("returns a conflict when deleting an exercise referenced by a workout", async () => {
    const user = await makeUser();
    let exerciseId: string | undefined;
    let workoutId: string | undefined;
    try {
      exerciseId = await makeExercise(user.id, "Referenced Exercise");
      const workout = await pool.query<{ id: string }>(
        "INSERT INTO workouts (name, difficulty, user_id) VALUES ($1, $2, $3) RETURNING id",
        ["Reference Fixture", "medium", user.id],
      );
      workoutId = workout.rows[0]!.id;
      await pool.query(
        "INSERT INTO workout_exercises (workout_id, exercise_id, position) VALUES ($1, $2, $3)",
        [workoutId, exerciseId, 1],
      );

      const response = await requestWithOrigin(app).delete(`/api/exercises/${exerciseId}`).set("Cookie", user.cookie);
      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ success: false, message: "Operation conflicts with an existing resource" });
      const persisted = await pool.query<{ id: string; referenced: boolean }>(
        `SELECT e.id, EXISTS (
           SELECT 1 FROM workout_exercises we WHERE we.exercise_id = e.id
         ) AS referenced
         FROM exercises e WHERE e.id = $1`, [exerciseId],
      );
      expect(persisted.rows[0]).toEqual({ id: exerciseId, referenced: true });
    } finally {
      if (workoutId) await pool.query("DELETE FROM workouts WHERE id = $1", [workoutId]);
      await pool.query("DELETE FROM users WHERE email = $1", [user.email]);
    }
  });
});
