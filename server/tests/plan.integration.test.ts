import request from "supertest";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { requestAgentWithOrigin, requestWithOrigin } from "./request.js";
import pool from "../src/db.js";
import { env } from "../src/config/env.js";

type TestUser = { id: string; email: string; cookie: string };
type Fixture = {
  users: TestUser[];
  plans: string[];
  workouts: string[];
  exercises: string[];
};

const fixture = (): Fixture => ({ users: [], plans: [], workouts: [], exercises: [] });

const makeUser = async (f: Fixture): Promise<TestUser> => {
  const id = randomUUID();
  const email = `plan-${randomUUID()}@example.invalid`;
  await pool.query(
    "INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4)",
    [id, "Plan Test", email, "integration-test-placeholder"],
  );
  const user = { id, email, cookie: `token=${jwt.sign({ userId: id }, env.JWT_SECRET)}` };
  f.users.push(user);
  return user;
};

const makePlan = async (
  f: Fixture,
  userId: string | null,
  options: { name?: string; description?: string | null; duration?: number; sourcePlanId?: string | null } = {},
) => {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO plans (name, description, duration_days, user_id, source_plan_id)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [options.name ?? `Plan ${randomUUID()}`, options.description ?? null, options.duration ?? 7, userId, options.sourcePlanId ?? null],
  );
  const id = result.rows[0]!.id;
  f.plans.push(id);
  return id;
};

const makeExercise = async (f: Fixture, userId: string | null, name = `Exercise ${randomUUID()}`) => {
  const result = await pool.query<{ id: string }>(
    "INSERT INTO exercises (name, description, user_id) VALUES ($1, $2, $3) RETURNING id",
    [name, "Plan fixture exercise", userId],
  );
  const id = result.rows[0]!.id;
  f.exercises.push(id);
  return id;
};

const makeWorkout = async (
  f: Fixture,
  userId: string | null,
  exerciseId?: string,
  name = `Workout ${randomUUID()}`,
) => {
  const result = await pool.query<{ id: string }>(
    "INSERT INTO workouts (name, difficulty, user_id) VALUES ($1, $2, $3) RETURNING id",
    [name, "medium", userId],
  );
  const id = result.rows[0]!.id;
  f.workouts.push(id);
  if (exerciseId) {
    const association = await pool.query<{ id: string }>(
      "INSERT INTO workout_exercises (workout_id, exercise_id, position) VALUES ($1, $2, $3) RETURNING id",
      [id, exerciseId, 1],
    );
    await pool.query(
      "INSERT INTO workout_sets (workout_exercise_id, set_number, reps, weight) VALUES ($1, $2, $3, $4)",
      [association.rows[0]!.id, 1, 8, 12.5],
    );
  }
  return id;
};

const schedule = async (planId: string, workoutId: string, dayNumber: number) => {
  const result = await pool.query<{ id: string }>(
    "INSERT INTO plan_workouts (plan_id, workout_id, day_number) VALUES ($1, $2, $3) RETURNING id",
    [planId, workoutId, dayNumber],
  );
  return result.rows[0]!.id;
};

const cleanup = async (f: Fixture) => {
  if (f.plans.length) await pool.query("DELETE FROM plans WHERE id = ANY($1::uuid[])", [f.plans]);
  if (f.workouts.length) await pool.query("DELETE FROM workouts WHERE id = ANY($1::uuid[])", [f.workouts]);
  if (f.exercises.length) await pool.query("DELETE FROM exercises WHERE id = ANY($1::uuid[])", [f.exercises]);
  if (f.users.length) await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [f.users.map((user) => user.id)]);
};

const expectValidationError = (response: request.Response) => {
  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({ success: false, message: "Validation failed" });
  expect(response.body.errors).toEqual(expect.any(Array));
};

describe("plan API integration", () => {
  it("lists system plans anonymously with summary fields and non-owner status", async () => {
    const f = fixture();
    try {
      const exercise = await makeExercise(f, null);
      const workout = await makeWorkout(f, null, exercise);
      const plan = await makePlan(f, null, { name: `Listed system ${randomUUID()}`, duration: 4 });
      await schedule(plan, workout, 2);
      const response = await request(app).get("/api/plans");
      expect(response.status).toBe(200);
      expect(response.body.message).toBe("Plans fetched successfully");
      expect(response.body.data).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: plan, duration_days: 4, scheduled_workouts: 1, is_owner: false }),
      ]));
    } finally { await cleanup(f); }
  });

  it("lists system and own plans, excludes another user's plan, and reports ownership and counts", async () => {
    const f = fixture();
    try {
      const owner = await makeUser(f);
      const other = await makeUser(f);
      const system = await makePlan(f, null, { name: `Listed shared ${randomUUID()}` });
      const own = await makePlan(f, owner.id, { name: `Listed own ${randomUUID()}`, description: "Own summary" });
      const hidden = await makePlan(f, other.id, { name: `Listed hidden ${randomUUID()}` });
      const workout1 = await makeWorkout(f, null);
      const workout2 = await makeWorkout(f, null);
      await schedule(system, workout1, 1);
      await schedule(own, workout1, 1);
      await schedule(own, workout2, 3);
      const response = await request(app).get("/api/plans").set("Cookie", owner.cookie);
      expect(response.status).toBe(200);
      const rows = response.body.data as Array<Record<string, unknown>>;
      expect(rows).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: system, is_owner: false, scheduled_workouts: 1 }),
        expect.objectContaining({ id: own, is_owner: true, scheduled_workouts: 2, description: "Own summary", duration_days: 7 }),
      ]));
      expect(rows.some((row) => row.id === hidden)).toBe(false);
    } finally { await cleanup(f); }
  });

  it("creates a plan, trims text, applies defaults, and persists ownership", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const response = await requestWithOrigin(app).post("/api/plans").set("Cookie", user.cookie)
        .send({ name: "  Created plan  ", description: "  Fixture notes  " });
      expect(response.status).toBe(201);
      expect(response.body.message).toBe("Plan create successfully");
      expect(response.body.data).toMatchObject({ name: "Created plan", description: "Fixture notes", duration_days: 30 });
      f.plans.push(response.body.data.id);
      const persisted = await pool.query(
        "SELECT name, description, duration_days, user_id FROM plans WHERE id = $1", [response.body.data.id],
      );
      expect(persisted.rows[0]).toEqual({ name: "Created plan", description: "Fixture notes", duration_days: 30, user_id: user.id });
    } finally { await cleanup(f); }
  });

  it("creates plans at name and duration boundaries and defaults an omitted description to null", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      for (const [name, duration] of [["abc", 1], ["x".repeat(255), 90]] as const) {
        const response = await requestWithOrigin(app).post("/api/plans").set("Cookie", user.cookie).send({ name, duration_days: duration });
        expect(response.status).toBe(201);
        expect(response.body.data).toMatchObject({ name, duration_days: duration, description: null });
        f.plans.push(response.body.data.id);
      }
    } finally { await cleanup(f); }
  });

  it.each([
    ["missing name", {}], ["short name", { name: "ab" }], ["long name", { name: "x".repeat(256) }],
    ["invalid description", { name: "Valid name", description: 42 }], ["duration below minimum", { name: "Valid name", duration_days: 0 }],
    ["duration above maximum", { name: "Valid name", duration_days: 91 }], ["fractional duration", { name: "Valid name", duration_days: 2.5 }],
    ["unexpected field", { name: "Valid name", extra: true }],
  ])("rejects creation with %s without inserting a plan", async (_label, body) => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const before = await pool.query<{ count: string }>("SELECT COUNT(*) FROM plans WHERE user_id = $1", [user.id]);
      expectValidationError(await requestWithOrigin(app).post("/api/plans").set("Cookie", user.cookie).send(body));
      const after = await pool.query<{ count: string }>("SELECT COUNT(*) FROM plans WHERE user_id = $1", [user.id]);
      expect(after.rows[0]!.count).toBe(before.rows[0]!.count);
    } finally { await cleanup(f); }
  });

  it("rejects anonymous plan creation", async () => {
    const response = await requestWithOrigin(app).post("/api/plans").send({ name: "Anonymous plan" });
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ success: false, message: "Authentication required" });
  });

  it("retrieves system and owned plan details with scheduled workouts and rest days", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const systemWorkout = await makeWorkout(f, null);
      const ownWorkout = await makeWorkout(f, user.id);
      const system = await makePlan(f, null, { name: `Detail system ${randomUUID()}`, duration: 3 });
      const own = await makePlan(f, user.id, { name: `Detail own ${randomUUID()}`, duration: 3 });
      const systemLink = await schedule(system, systemWorkout, 1);
      const ownLink = await schedule(own, ownWorkout, 3);
      const sharedResponse = await request(app).get(`/api/plans/${system}`);
      expect(sharedResponse.status).toBe(200);
      expect(sharedResponse.body.message).toBe("Plan fetched successfully");
      expect(sharedResponse.body.data).toMatchObject({ id: system, is_owner: false, duration_days: 3 });
      expect(sharedResponse.body.data.days).toEqual([
        { day_number: 1, workout: { plan_workout_id: systemLink, id: systemWorkout, name: expect.any(String) } },
        { day_number: 2, workout: null }, { day_number: 3, workout: null },
      ]);
      const ownResponse = await request(app).get(`/api/plans/${own}`).set("Cookie", user.cookie);
      expect(ownResponse.status).toBe(200);
      expect(ownResponse.body.data).toMatchObject({ id: own, is_owner: true });
      expect(ownResponse.body.data.days[2]).toMatchObject({ day_number: 3, workout: { plan_workout_id: ownLink, id: ownWorkout } });
    } finally { await cleanup(f); }
  });

  it("hides another user's plan and returns not found for missing plans; rejects malformed IDs", async () => {
    const f = fixture();
    try {
      const owner = await makeUser(f);
      const other = await makeUser(f);
      const hidden = await makePlan(f, other.id);
      for (const id of [hidden, randomUUID()]) {
        const response = await request(app).get(`/api/plans/${id}`).set("Cookie", owner.cookie);
        expect(response.status).toBe(404);
        expect(response.body.message).toBe("Plan not found");
      }
      expectValidationError(await request(app).get("/api/plans/not-a-uuid"));
    } finally { await cleanup(f); }
  });

  it("retrieves a scheduled workout day with exercise and set detail and returns rest days", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const exercise = await makeExercise(f, null, `Day exercise ${randomUUID()}`);
      const workoutName = `Day workout ${randomUUID()}`;
      const workout = await makeWorkout(f, null, exercise, workoutName);
      const plan = await makePlan(f, user.id, { duration: 3 });
      const link = await schedule(plan, workout, 2);
      const day = await request(app).get(`/api/plans/${plan}/days/2`).set("Cookie", user.cookie);
      expect(day.status).toBe(200);
      expect(day.body.message).toBe("Plan day fetched successfully");
      expect(day.body.data).toMatchObject({ plan: { id: plan, duration_days: 3 }, day_number: 2, is_rest_day: false, plan_workout_id: link });
      expect(day.body.data.workout).toMatchObject({ id: workout, name: workoutName, difficulty: "medium" });
      expect(day.body.data.workout.exercises).toEqual([
        expect.objectContaining({ id: exercise, position: 1, sets: [expect.objectContaining({ set_number: 1, reps: 8, weight: "12.5" })] }),
      ]);
      const rest = await request(app).get(`/api/plans/${plan}/days/1`).set("Cookie", user.cookie);
      expect(rest.status).toBe(200);
      expect(rest.body.data).toMatchObject({ day_number: 1, is_rest_day: true, plan_workout_id: null, workout: null });
      expect((await request(app).get(`/api/plans/${plan}/days/3`).set("Cookie", user.cookie)).status).toBe(200);
    } finally { await cleanup(f); }
  });

  it.each([["not-a-number"], ["1.5"], ["0"], ["91"]])("rejects invalid plan day %s", async (day) => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const plan = await makePlan(f, user.id);
      expectValidationError(await request(app).get(`/api/plans/${plan}/days/${day}`));
    } finally { await cleanup(f); }
  });

  it("reports beyond-duration and inaccessible scheduled workouts as missing plan days", async () => {
    const f = fixture();
    try {
      const reader = await makeUser(f);
      const other = await makeUser(f);
      const inaccessibleWorkout = await makeWorkout(f, other.id);
      const plan = await makePlan(f, reader.id, { duration: 2 });
      await schedule(plan, inaccessibleWorkout, 2);
      const beyond = await request(app).get(`/api/plans/${plan}/days/3`).set("Cookie", reader.cookie);
      expect(beyond.status).toBe(404);
      expect(beyond.body.message).toBe("Plan day not found");
      const hidden = await request(app).get(`/api/plans/${plan}/days/2`).set("Cookie", reader.cookie);
      expect(hidden.status).toBe(404);
      expect(hidden.body.message).toBe("Plan day not found");
      const absentPlan = await request(app).get(`/api/plans/${randomUUID()}/days/1`);
      expect(absentPlan.status).toBe(404);
      expect(absentPlan.body.message).toBe("Plan not found");
    } finally { await cleanup(f); }
  });

  it("hides a scheduled workout day when one of its exercises is inaccessible", async () => {
    const f = fixture();
    try {
      const reader = await makeUser(f);
      const exerciseOwner = await makeUser(f);
      const privateExercise = await makeExercise(f, exerciseOwner.id, `Private day exercise ${randomUUID()}`);
      const accessibleWorkout = await makeWorkout(f, null, privateExercise, `Accessible workout ${randomUUID()}`);
      const plan = await makePlan(f, null, { duration: 3 });
      await schedule(plan, accessibleWorkout, 2);

      const response = await request(app).get(`/api/plans/${plan}/days/2`).set("Cookie", reader.cookie);
      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ success: false, message: "Plan day not found" });
    } finally { await cleanup(f); }
  });

  it("updates supported fields partially and persists the changes", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const plan = await makePlan(f, user.id, { name: `Before ${randomUUID()}`, description: "Before notes", duration: 7 });
      const both = await requestWithOrigin(app).patch(`/api/plans/${plan}`).set("Cookie", user.cookie)
        .send({ name: "After update", description: "After notes", duration_days: 10 });
      expect(both.status).toBe(200);
      expect(both.body.message).toBe("Plan updated successfully");
      expect(both.body.data).toMatchObject({ name: "After update", description: "After notes", duration_days: 10 });
      const partial = await requestWithOrigin(app).patch(`/api/plans/${plan}`).set("Cookie", user.cookie).send({ description: "Description only" });
      expect(partial.status).toBe(200);
      expect(partial.body.data).toMatchObject({ name: "After update", description: "Description only", duration_days: 10 });
      const persisted = await pool.query("SELECT name, description, duration_days FROM plans WHERE id = $1", [plan]);
      expect(persisted.rows[0]).toEqual({ name: "After update", description: "Description only", duration_days: 10 });
    } finally { await cleanup(f); }
  });

  it.each([
    ["empty body", {}], ["short name", { name: "ab" }], ["long name", { name: "x".repeat(256) }],
    ["invalid description", { description: 42 }], ["duration below minimum", { duration_days: 0 }],
    ["fractional duration", { duration_days: 2.5 }], ["unexpected field", { other: "value" }],
  ])("rejects update with %s and preserves the existing row", async (_label, body) => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const plan = await makePlan(f, user.id, { name: `Stable ${randomUUID()}`, description: "Stable notes", duration: 7 });
      const before = await pool.query("SELECT name, description, duration_days FROM plans WHERE id = $1", [plan]);
      expectValidationError(await requestWithOrigin(app).patch(`/api/plans/${plan}`).set("Cookie", user.cookie).send(body));
      const after = await pool.query("SELECT name, description, duration_days FROM plans WHERE id = $1", [plan]);
      expect(after.rows).toEqual(before.rows);
    } finally { await cleanup(f); }
  });

  it("rejects a duration shorter than the last scheduled day atomically", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const workout = await makeWorkout(f, null);
      const plan = await makePlan(f, user.id, { name: "Stable schedule plan", description: "Stable", duration: 7 });
      await schedule(plan, workout, 5);
      const response = await requestWithOrigin(app).patch(`/api/plans/${plan}`).set("Cookie", user.cookie)
        .send({ name: "Must not persist", description: "Must not persist", duration_days: 4 });
      expect(response.status).toBe(409);
      expect(response.body.message).toBe("Plan duration cannot be shorter than its last scheduled workout day");
      const persisted = await pool.query("SELECT name, description, duration_days FROM plans WHERE id = $1", [plan]);
      expect(persisted.rows[0]).toEqual({ name: "Stable schedule plan", description: "Stable", duration_days: 7 });
    } finally { await cleanup(f); }
  });

  it("rejects update of system, another user's, or missing plans and malformed IDs", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const other = await makeUser(f);
      const system = await makePlan(f, null);
      const theirs = await makePlan(f, other.id);
      for (const id of [system, theirs, randomUUID()]) {
        const response = await requestWithOrigin(app).patch(`/api/plans/${id}`).set("Cookie", user.cookie).send({ name: "Attempt" });
        expect(response.status).toBe(404);
        expect(response.body.message).toBe("Plan not found");
      }
      expectValidationError(await requestWithOrigin(app).patch("/api/plans/not-a-uuid").set("Cookie", user.cookie).send({ name: "Attempt" }));
    } finally { await cleanup(f); }
  });

  it("rejects anonymous plan updates", async () => {
    const response = await requestWithOrigin(app).patch(`/api/plans/${randomUUID()}`).send({ name: "Attempt" });
    expect(response.status).toBe(401);
    expect(response.body.message).toBe("Authentication required");
  });

  it("copies a system plan and its scheduled workout data while preserving the source", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const exercise = await makeExercise(f, null);
      const workout = await makeWorkout(f, null, exercise, `Copy source workout ${randomUUID()}`);
      const source = await makePlan(f, null, { name: `Copy source ${randomUUID()}`, description: "Source notes", duration: 6 });
      await schedule(source, workout, 2);
      await schedule(source, workout, 5);
      const sourceSnapshot = await pool.query("SELECT id, name, description, duration_days FROM plans WHERE id = $1", [source]);
      const sourceSchedule = await pool.query("SELECT day_number, workout_id FROM plan_workouts WHERE plan_id = $1 ORDER BY day_number", [source]);
      const response = await requestWithOrigin(app).post(`/api/plans/${source}/copy`).set("Cookie", user.cookie);
      expect(response.status).toBe(201);
      expect(response.body.message).toBe("Plan copied successfully");
      const copiedId = response.body.data.id as string;
      f.plans.push(copiedId);
      expect(response.body.data).toMatchObject({ name: sourceSnapshot.rows[0]!.name, description: "Source notes", duration_days: 6, source_plan_id: source });
      const copied = await pool.query<{ id: string; workout_id: string; day_number: number }>(
        `SELECT p.id, pw.workout_id, pw.day_number FROM plans p LEFT JOIN plan_workouts pw ON pw.plan_id = p.id WHERE p.id = $1 ORDER BY pw.day_number`, [copiedId],
      );
      expect(copied.rows).toHaveLength(2);
      expect(copied.rows.map((row) => row.day_number)).toEqual([2, 5]);
      expect(new Set(copied.rows.map((row) => row.workout_id)).size).toBe(1);
      const copiedWorkout = copied.rows[0]!.workout_id;
      f.workouts.push(copiedWorkout);
      const copiedDetails = await pool.query(
        `SELECT w.user_id, w.source_workout_id, we.exercise_id, we.position, ws.set_number, ws.reps, ws.weight
         FROM workouts w JOIN workout_exercises we ON we.workout_id = w.id JOIN workout_sets ws ON ws.workout_exercise_id = we.id
         WHERE w.id = $1`, [copiedWorkout],
      );
      expect(copiedDetails.rows).toEqual([expect.objectContaining({ user_id: user.id, source_workout_id: workout, exercise_id: exercise, position: 1, set_number: 1, reps: 8, weight: "12.5" })]);
      expect((await pool.query("SELECT id, name, description, duration_days FROM plans WHERE id = $1", [source])).rows).toEqual(sourceSnapshot.rows);
      expect((await pool.query("SELECT day_number, workout_id FROM plan_workouts WHERE plan_id = $1 ORDER BY day_number", [source])).rows).toEqual(sourceSchedule.rows);
    } finally { await cleanup(f); }
  });

  it("returns the same plan on repeated copies and creates only one copy and schedule", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const workout = await makeWorkout(f, null);
      const source = await makePlan(f, null);
      await schedule(source, workout, 2);
      const first = await requestWithOrigin(app).post(`/api/plans/${source}/copy`).set("Cookie", user.cookie);
      expect(first.status).toBe(201);
      const copiedId = first.body.data.id as string;
      f.plans.push(copiedId);
      const second = await requestWithOrigin(app).post(`/api/plans/${source}/copy`).set("Cookie", user.cookie);
      expect(second.status).toBe(201);
      expect(second.body.data.id).toBe(copiedId);
      const copies = await pool.query("SELECT id FROM plans WHERE user_id = $1 AND source_plan_id = $2", [user.id, source]);
      expect(copies.rows).toEqual([{ id: copiedId }]);
      const copiedSchedule = await pool.query("SELECT day_number FROM plan_workouts WHERE plan_id = $1", [copiedId]);
      expect(copiedSchedule.rows).toEqual([{ day_number: 2 }]);
    } finally { await cleanup(f); }
  });

  it("can copy an accessible user-owned plan", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const workout = await makeWorkout(f, user.id);
      const source = await makePlan(f, user.id);
      await schedule(source, workout, 1);
      const response = await requestWithOrigin(app).post(`/api/plans/${source}/copy`).set("Cookie", user.cookie);
      expect(response.status).toBe(201);
      f.plans.push(response.body.data.id);
      expect(response.body.data).toMatchObject({ source_plan_id: source });
      const linked = await pool.query("SELECT day_number FROM plan_workouts WHERE plan_id = $1", [response.body.data.id]);
      expect(linked.rows).toEqual([{ day_number: 1 }]);
    } finally { await cleanup(f); }
  });

  it("rolls back the entire copy when a scheduled workout is inaccessible", async () => {
    const f = fixture();
    try {
      const copier = await makeUser(f);
      const owner = await makeUser(f);
      const inaccessibleWorkout = await makeWorkout(f, owner.id);
      const source = await makePlan(f, null, { name: `Atomic source ${randomUUID()}` });
      await schedule(source, inaccessibleWorkout, 1);
      const before = await pool.query<{ count: string }>("SELECT COUNT(*) FROM workouts WHERE user_id = $1", [copier.id]);
      const response = await requestWithOrigin(app).post(`/api/plans/${source}/copy`).set("Cookie", copier.cookie);
      expect(response.status).toBe(404);
      expect(response.body.message).toBe("One or more workouts were not found");
      const afterPlan = await pool.query("SELECT id FROM plans WHERE user_id = $1 AND source_plan_id = $2", [copier.id, source]);
      const afterWorkouts = await pool.query<{ count: string }>("SELECT COUNT(*) FROM workouts WHERE user_id = $1", [copier.id]);
      expect(afterPlan.rows).toHaveLength(0);
      expect(afterWorkouts.rows[0]!.count).toBe(before.rows[0]!.count);
    } finally { await cleanup(f); }
  });

  it("hides another user's source plan and reports missing or malformed copy IDs", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const other = await makeUser(f);
      const hidden = await makePlan(f, other.id);
      for (const id of [hidden, randomUUID()]) {
        const response = await requestWithOrigin(app).post(`/api/plans/${id}/copy`).set("Cookie", user.cookie);
        expect(response.status).toBe(404);
        expect(response.body.message).toBe("Plan not found");
      }
      expectValidationError(await requestWithOrigin(app).post("/api/plans/not-a-uuid/copy").set("Cookie", user.cookie));
    } finally { await cleanup(f); }
  });

  it("rejects anonymous plan copying", async () => {
    const response = await requestWithOrigin(app).post(`/api/plans/${randomUUID()}/copy`);
    expect(response.status).toBe(401);
    expect(response.body.message).toBe("Authentication required");
  });

  it("deletes an owned plan and schedule but preserves referenced and unrelated data", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const exercise = await makeExercise(f, null);
      const referencedWorkout = await makeWorkout(f, null, exercise);
      const unrelatedWorkout = await makeWorkout(f, null);
      const plan = await makePlan(f, user.id);
      const unrelatedPlan = await makePlan(f, user.id);
      await schedule(plan, referencedWorkout, 1);
      await schedule(unrelatedPlan, unrelatedWorkout, 2);
      const response = await requestWithOrigin(app).delete(`/api/plans/${plan}`).set("Cookie", user.cookie);
      expect(response.status).toBe(200);
      expect(response.body.message).toBe("Plan deleted successfully");
      expect((await pool.query("SELECT id FROM plans WHERE id = $1", [plan])).rows).toHaveLength(0);
      expect((await pool.query("SELECT id FROM plan_workouts WHERE plan_id = $1", [plan])).rows).toHaveLength(0);
      expect((await pool.query("SELECT id FROM workouts WHERE id = $1", [referencedWorkout])).rows).toHaveLength(1);
      expect((await pool.query("SELECT we.id FROM workout_exercises we WHERE we.workout_id = $1", [referencedWorkout])).rows).toHaveLength(1);
      expect((await pool.query("SELECT ws.id FROM workout_sets ws JOIN workout_exercises we ON we.id = ws.workout_exercise_id WHERE we.workout_id = $1", [referencedWorkout])).rows).toHaveLength(1);
      expect((await pool.query("SELECT id FROM plans WHERE id = $1", [unrelatedPlan])).rows).toHaveLength(1);
      expect((await pool.query("SELECT id FROM workouts WHERE id = $1", [unrelatedWorkout])).rows).toHaveLength(1);
    } finally { await cleanup(f); }
  });

  it("does not delete system, another user's, or missing plans", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const other = await makeUser(f);
      const system = await makePlan(f, null);
      const theirs = await makePlan(f, other.id);
      for (const id of [system, theirs, randomUUID()]) {
        const response = await requestWithOrigin(app).delete(`/api/plans/${id}`).set("Cookie", user.cookie);
        expect(response.status).toBe(404);
        expect(response.body.message).toBe("Plan not found");
      }
      const remaining = await pool.query("SELECT id FROM plans WHERE id = ANY($1::uuid[])", [[system, theirs]]);
      expect(remaining.rows).toHaveLength(2);
    } finally { await cleanup(f); }
  });

  it("rejects anonymous deletion and malformed plan IDs", async () => {
    const anonymous = await requestWithOrigin(app).delete(`/api/plans/${randomUUID()}`);
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.message).toBe("Authentication required");
    const f = fixture();
    try {
      const user = await makeUser(f);
      expectValidationError(await requestWithOrigin(app).delete("/api/plans/not-a-uuid").set("Cookie", user.cookie));
    } finally { await cleanup(f); }
  });

  it("schedules shared and owned workouts on an owned plan", async () => {
    const f = fixture();
    try {
      const owner = await makeUser(f);
      const other = await makeUser(f);
      const sharedWorkout = await makeWorkout(f, null);
      const ownWorkout = await makeWorkout(f, owner.id);
      const inaccessibleWorkout = await makeWorkout(f, other.id);
      const plan = await makePlan(f, owner.id, { duration: 4 });

      const response = await requestWithOrigin(app).post(`/api/plans/${plan}/workouts`)
        .set("Cookie", owner.cookie)
        .send({ workouts: [
          { workout_id: sharedWorkout, day_number: 1 },
          { workout_id: ownWorkout, day_number: 4 },
        ] });

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ success: true, message: "Workouts scheduled successfully" });
      expect(response.body.data).toHaveLength(2);
      expect(response.body.data).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: expect.any(String), plan_id: plan, workout_id: sharedWorkout, day_number: 1 }),
        expect.objectContaining({ id: expect.any(String), plan_id: plan, workout_id: ownWorkout, day_number: 4 }),
      ]));
      const persisted = await pool.query(
        "SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1 ORDER BY day_number", [plan],
      );
      expect(persisted.rows).toHaveLength(2);
      expect(persisted.rows).toEqual(expect.arrayContaining(response.body.data));
      expect(persisted.rows.some((row) => row.workout_id === inaccessibleWorkout)).toBe(false);
    } finally { await cleanup(f); }
  });

  it("rejects unauthenticated scheduling writes without changing the plan", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const workout = await makeWorkout(f, null);
      const plan = await makePlan(f, user.id);
      const before = await pool.query("SELECT id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1", [plan]);

      const response = await requestWithOrigin(app).post(`/api/plans/${plan}/workouts`)
        .send({ workouts: [{ workout_id: workout, day_number: 1 }] });

      expect(response.status).toBe(401);
      expect(response.body.message).toBe("Authentication required");
      expect((await pool.query("SELECT id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1", [plan])).rows)
        .toEqual(before.rows);
    } finally { await cleanup(f); }
  });

  it("rejects scheduling a batch containing an inaccessible workout atomically", async () => {
    const f = fixture();
    try {
      const owner = await makeUser(f);
      const other = await makeUser(f);
      const accessible = await makeWorkout(f, null);
      const inaccessible = await makeWorkout(f, other.id);
      const plan = await makePlan(f, owner.id);
      const existingWorkout = await makeWorkout(f, null);
      await schedule(plan, existingWorkout, 3);
      const before = await pool.query("SELECT id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1 ORDER BY day_number", [plan]);

      const response = await requestWithOrigin(app).post(`/api/plans/${plan}/workouts`)
        .set("Cookie", owner.cookie)
        .send({ workouts: [
          { workout_id: accessible, day_number: 1 },
          { workout_id: inaccessible, day_number: 2 },
        ] });

      expect(response.status).toBe(404);
      expect(response.body.message).toBe("One or more workouts were not found");
      expect((await pool.query("SELECT id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1 ORDER BY day_number", [plan])).rows)
        .toEqual(before.rows);
    } finally { await cleanup(f); }
  });

  it("rejects scheduling on occupied or out-of-duration days without partial inserts", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const first = await makeWorkout(f, null);
      const second = await makeWorkout(f, null);
      const existing = await makeWorkout(f, null);
      const plan = await makePlan(f, user.id, { duration: 3 });
      await schedule(plan, existing, 2);
      const before = await pool.query("SELECT id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1 ORDER BY day_number", [plan]);

      const occupied = await requestWithOrigin(app).post(`/api/plans/${plan}/workouts`)
        .set("Cookie", user.cookie)
        .send({ workouts: [
          { workout_id: first, day_number: 1 },
          { workout_id: second, day_number: 2 },
        ] });
      expect(occupied.status).toBe(409);
      expect(occupied.body.message).toBe("One or more days already have a scheduled workout");
      expect((await pool.query("SELECT id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1 ORDER BY day_number", [plan])).rows)
        .toEqual(before.rows);

      const beyondDuration = await requestWithOrigin(app).post(`/api/plans/${plan}/workouts`)
        .set("Cookie", user.cookie)
        .send({ workouts: [
          { workout_id: first, day_number: 1 },
          { workout_id: second, day_number: 4 },
        ] });
      expect(beyondDuration.status).toBe(400);
      expect(beyondDuration.body.message).toBe("One or more day numbers exceed the plan duration");
      expect((await pool.query("SELECT id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1 ORDER BY day_number", [plan])).rows)
        .toEqual(before.rows);
    } finally { await cleanup(f); }
  });

  it("validates schedule batches and denies system, other-user, and missing plans", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const other = await makeUser(f);
      const workout = await makeWorkout(f, null);
      const ownedPlan = await makePlan(f, user.id);
      const systemPlan = await makePlan(f, null);
      const otherPlan = await makePlan(f, other.id);
      const before = await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = ANY($1::uuid[]) ORDER BY plan_id, day_number", [[ownedPlan, systemPlan, otherPlan]]);

      const duplicateDay = await requestWithOrigin(app).post(`/api/plans/${ownedPlan}/workouts`)
        .set("Cookie", user.cookie)
        .send({ workouts: [
          { workout_id: workout, day_number: 1 },
          { workout_id: workout, day_number: 1 },
        ] });
      expectValidationError(duplicateDay);
      expect((await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = ANY($1::uuid[]) ORDER BY plan_id, day_number", [[ownedPlan, systemPlan, otherPlan]])).rows)
        .toEqual(before.rows);

      for (const planId of [systemPlan, otherPlan, randomUUID()]) {
        const denied = await requestWithOrigin(app).post(`/api/plans/${planId}/workouts`)
          .set("Cookie", user.cookie)
          .send({ workouts: [{ workout_id: workout, day_number: 1 }] });
        expect(denied.status).toBe(404);
        expect(denied.body.message).toBe("Plan not found");
      }
      expect((await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = ANY($1::uuid[]) ORDER BY plan_id, day_number", [[ownedPlan, systemPlan, otherPlan]])).rows)
        .toEqual(before.rows);
    } finally { await cleanup(f); }
  });

  it("moves a scheduled workout and accepts an unchanged day", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const workout = await makeWorkout(f, null);
      const plan = await makePlan(f, user.id, { duration: 4 });
      const planWorkoutId = await schedule(plan, workout, 1);

      const moved = await requestWithOrigin(app).patch(`/api/plans/${plan}/workouts/${planWorkoutId}`)
        .set("Cookie", user.cookie).send({ day_number: 4 });
      expect(moved.status).toBe(200);
      expect(moved.body).toMatchObject({ success: true, message: "Scheduled workout updated successfully" });
      expect(moved.body.data).toMatchObject({ id: planWorkoutId, plan_id: plan, workout_id: workout, day_number: 4 });
      const persisted = await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1", [plan]);
      expect(persisted.rows).toEqual([{ id: planWorkoutId, plan_id: plan, workout_id: workout, day_number: 4 }]);

      const unchanged = await requestWithOrigin(app).patch(`/api/plans/${plan}/workouts/${planWorkoutId}`)
        .set("Cookie", user.cookie).send({ day_number: 4 });
      expect(unchanged.status).toBe(200);
      expect(unchanged.body.data).toMatchObject({ id: planWorkoutId, plan_id: plan, workout_id: workout, day_number: 4 });
      expect((await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1", [plan])).rows)
        .toEqual(persisted.rows);
    } finally { await cleanup(f); }
  });

  it("rejects moving a scheduled workout to an occupied or out-of-duration day", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const firstWorkout = await makeWorkout(f, null);
      const secondWorkout = await makeWorkout(f, null);
      const plan = await makePlan(f, user.id, { duration: 3 });
      const firstId = await schedule(plan, firstWorkout, 1);
      const secondId = await schedule(plan, secondWorkout, 2);
      const before = await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1 ORDER BY day_number", [plan]);

      const occupied = await requestWithOrigin(app).patch(`/api/plans/${plan}/workouts/${firstId}`)
        .set("Cookie", user.cookie).send({ day_number: 2 });
      expect(occupied.status).toBe(409);
      expect(occupied.body.message).toBe("This day already has a scheduled workout");
      expect((await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1 ORDER BY day_number", [plan])).rows)
        .toEqual(before.rows);

      const beyondDuration = await requestWithOrigin(app).patch(`/api/plans/${plan}/workouts/${firstId}`)
        .set("Cookie", user.cookie).send({ day_number: 4 });
      expect(beyondDuration.status).toBe(400);
      expect(beyondDuration.body.message).toBe("Day number exceeds the plan duration");
      expect((await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1 ORDER BY day_number", [plan])).rows)
        .toEqual(before.rows);
      expect(before.rows.map((row) => row.id)).toEqual(expect.arrayContaining([firstId, secondId]));
    } finally { await cleanup(f); }
  });

  it("rejects moving a missing or mismatched schedule entry and inaccessible plans", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const other = await makeUser(f);
      const workout = await makeWorkout(f, null);
      const plan = await makePlan(f, user.id);
      const otherPlan = await makePlan(f, user.id);
      const inaccessiblePlan = await makePlan(f, other.id);
      const ownSchedule = await schedule(plan, workout, 1);
      const otherSchedule = await schedule(otherPlan, workout, 2);
      const inaccessibleSchedule = await schedule(inaccessiblePlan, workout, 3);
      const before = await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = ANY($1::uuid[]) ORDER BY plan_id, day_number", [[plan, otherPlan, inaccessiblePlan]]);

      for (const [planId, scheduleId] of [[plan, otherSchedule], [plan, randomUUID()], [inaccessiblePlan, inaccessibleSchedule]] as const) {
        const response = await requestWithOrigin(app).patch(`/api/plans/${planId}/workouts/${scheduleId}`)
          .set("Cookie", user.cookie).send({ day_number: 4 });
        expect(response.status).toBe(404);
        expect(response.body.message).toBe(planId === inaccessiblePlan ? "Plan not found" : "Scheduled workout not found");
      }
      expect((await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = ANY($1::uuid[]) ORDER BY plan_id, day_number", [[plan, otherPlan, inaccessiblePlan]])).rows)
        .toEqual(before.rows);
      expect(before.rows.map((row) => row.id)).toEqual(expect.arrayContaining([ownSchedule, otherSchedule, inaccessibleSchedule]));
    } finally { await cleanup(f); }
  });

  it("validates schedule move parameters and body without changing the row", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const workout = await makeWorkout(f, null);
      const plan = await makePlan(f, user.id);
      const planWorkoutId = await schedule(plan, workout, 2);
      const before = await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE id = $1", [planWorkoutId]);

      for (const body of [{}, { day_number: 0 }, { day_number: 1.5 }, { day_number: 91 }, { day_number: 3, extra: true }]) {
        expectValidationError(await requestWithOrigin(app).patch(`/api/plans/${plan}/workouts/${planWorkoutId}`)
          .set("Cookie", user.cookie).send(body));
      }
      expectValidationError(await requestWithOrigin(app).patch(`/api/plans/${plan}/workouts/not-a-uuid`)
        .set("Cookie", user.cookie).send({ day_number: 3 }));
      expect((await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE id = $1", [planWorkoutId])).rows)
        .toEqual(before.rows);
    } finally { await cleanup(f); }
  });

  it("removes a scheduled workout link and preserves its plan and workout", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const workout = await makeWorkout(f, null);
      const plan = await makePlan(f, user.id);
      const planWorkoutId = await schedule(plan, workout, 2);

      const response = await requestWithOrigin(app).delete(`/api/plans/${plan}/workouts/${planWorkoutId}`)
        .set("Cookie", user.cookie);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ success: true, message: "Scheduled workout removed successfully" });
      expect(response.body.data).toEqual({ id: planWorkoutId, plan_id: plan, workout_id: workout, day_number: 2 });
      expect((await pool.query("SELECT id FROM plan_workouts WHERE id = $1", [planWorkoutId])).rows).toHaveLength(0);
      expect((await pool.query("SELECT id FROM plans WHERE id = $1", [plan])).rows).toHaveLength(1);
      expect((await pool.query("SELECT id FROM workouts WHERE id = $1", [workout])).rows).toHaveLength(1);
    } finally { await cleanup(f); }
  });

  it("rejects removing a missing or mismatched schedule entry and inaccessible plans", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const other = await makeUser(f);
      const workout = await makeWorkout(f, null);
      const plan = await makePlan(f, user.id);
      const otherPlan = await makePlan(f, user.id);
      const inaccessiblePlan = await makePlan(f, other.id);
      const ownSchedule = await schedule(plan, workout, 1);
      const otherSchedule = await schedule(otherPlan, workout, 2);
      const inaccessibleSchedule = await schedule(inaccessiblePlan, workout, 3);
      const before = await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = ANY($1::uuid[]) ORDER BY plan_id, day_number", [[plan, otherPlan, inaccessiblePlan]]);

      for (const [planId, scheduleId] of [[plan, otherSchedule], [plan, randomUUID()], [inaccessiblePlan, inaccessibleSchedule]] as const) {
        const response = await requestWithOrigin(app).delete(`/api/plans/${planId}/workouts/${scheduleId}`)
          .set("Cookie", user.cookie);
        expect(response.status).toBe(404);
        expect(response.body.message).toBe(planId === inaccessiblePlan ? "Plan not found" : "Scheduled Workout not found");
      }
      expect((await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = ANY($1::uuid[]) ORDER BY plan_id, day_number", [[plan, otherPlan, inaccessiblePlan]])).rows)
        .toEqual(before.rows);
      expect(before.rows.map((row) => row.id)).toEqual(expect.arrayContaining([ownSchedule, otherSchedule, inaccessibleSchedule]));
    } finally { await cleanup(f); }
  });

  it("rejects malformed schedule-removal IDs without changing the schedule", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const workout = await makeWorkout(f, null);
      const plan = await makePlan(f, user.id);
      const planWorkoutId = await schedule(plan, workout, 1);
      const before = await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1", [plan]);

      expectValidationError(await requestWithOrigin(app).delete(`/api/plans/${plan}/workouts/not-a-uuid`)
        .set("Cookie", user.cookie));
      expect((await pool.query("SELECT id, plan_id, workout_id, day_number FROM plan_workouts WHERE plan_id = $1", [plan])).rows)
        .toEqual(before.rows);
      expect(before.rows[0].id).toBe(planWorkoutId);
    } finally { await cleanup(f); }
  });

  it("creates a plan-specific workout replacement and leaves shared references unchanged", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const originalExercise = await makeExercise(f, null);
      const newExercise = await makeExercise(f, null);
      const originalWorkout = await makeWorkout(f, null, originalExercise, "Shared source workout");
      const plan = await makePlan(f, user.id, { duration: 4 });
      const anotherPlan = await makePlan(f, user.id, { duration: 4 });
      const selectedLink = await schedule(plan, originalWorkout, 2);
      await schedule(anotherPlan, originalWorkout, 1);

      const originalState = await pool.query(
        `SELECT w.name, w.difficulty, we.exercise_id, we.position, ws.set_number, ws.reps, ws.weight
         FROM workouts w JOIN workout_exercises we ON we.workout_id = w.id
         JOIN workout_sets ws ON ws.workout_exercise_id = we.id WHERE w.id = $1`,
        [originalWorkout],
      );
      const response = await requestWithOrigin(app).put(`/api/plans/${plan}/days/2/workout`).set("Cookie", user.cookie).send({
        name: "  Plan specific replacement  ", difficulty: "hard",
        exercises: [
          { exerciseId: newExercise, sets: [{ reps: 12, weight: 20 }, { reps: 8, weight: null }] },
          { exerciseId: originalExercise, sets: [{ reps: 6, weight: 45.5 }] },
        ],
      });

      expect(response.status).toBe(200);
      const replacementId = response.body.data.workout_id as string;
      f.workouts.push(replacementId);
      expect(replacementId).not.toBe(originalWorkout);
      expect((await pool.query("SELECT user_id, name, difficulty FROM workouts WHERE id = $1", [replacementId])).rows[0])
        .toEqual({ user_id: user.id, name: "Plan specific replacement", difficulty: "hard" });
      expect((await pool.query("SELECT workout_id FROM plan_workouts WHERE id = $1", [selectedLink])).rows[0].workout_id).toBe(replacementId);
      expect((await pool.query("SELECT workout_id FROM plan_workouts WHERE plan_id = $1", [anotherPlan])).rows[0].workout_id).toBe(originalWorkout);
      expect((await pool.query(
        `SELECT w.name, w.difficulty, we.exercise_id, we.position, ws.set_number, ws.reps, ws.weight
         FROM workouts w JOIN workout_exercises we ON we.workout_id = w.id
         JOIN workout_sets ws ON ws.workout_exercise_id = we.id WHERE w.id = $1`, [originalWorkout],
      )).rows).toEqual(originalState.rows);
      expect((await request(app).get(`/api/plans/${plan}/days/2`).set("Cookie", user.cookie)).body.data.workout)
        .toMatchObject({ id: replacementId, name: "Plan specific replacement", difficulty: "hard" });
    } finally { await cleanup(f); }
  });

  it("rejects plan-day replacement for non-owners, invalid days, and unscheduled days", async () => {
    const f = fixture();
    try {
      const owner = await makeUser(f);
      const reader = await makeUser(f);
      const exercise = await makeExercise(f, null);
      const workout = await makeWorkout(f, null, exercise);
      const plan = await makePlan(f, owner.id, { duration: 2 });
      await schedule(plan, workout, 1);
      const payload = { name: "Replacement", difficulty: "medium", exercises: [{ exerciseId: exercise, sets: [{ reps: 10 }] }] };
      expect((await requestWithOrigin(app).put(`/api/plans/${plan}/days/1/workout`).set("Cookie", reader.cookie).send(payload)).status).toBe(404);
      expect((await requestWithOrigin(app).put(`/api/plans/${plan}/days/3/workout`).set("Cookie", owner.cookie).send(payload)).status).toBe(404);
      expect((await requestWithOrigin(app).put(`/api/plans/${plan}/days/2/workout`).set("Cookie", owner.cookie).send(payload)).status).toBe(404);
      expect((await requestWithOrigin(app).put(`/api/plans/${plan}/days/1/workout`).send(payload)).status).toBe(401);
      expect((await pool.query("SELECT id FROM workouts WHERE user_id = $1", [owner.id])).rows).toHaveLength(0);
      expect((await pool.query("SELECT workout_id FROM plan_workouts WHERE plan_id = $1", [plan])).rows[0].workout_id).toBe(workout);
    } finally { await cleanup(f); }
  });

  it("rejects inaccessible replacement exercises without creating a workout or changing the schedule", async () => {
    const f = fixture();
    try {
      const user = await makeUser(f);
      const other = await makeUser(f);
      const visible = await makeExercise(f, null);
      const hidden = await makeExercise(f, other.id);
      const workout = await makeWorkout(f, null, visible);
      const plan = await makePlan(f, user.id);
      const link = await schedule(plan, workout, 1);
      const beforeCount = await pool.query("SELECT COUNT(*) FROM workouts WHERE user_id = $1", [user.id]);
      const response = await requestWithOrigin(app).put(`/api/plans/${plan}/days/1/workout`).set("Cookie", user.cookie).send({
        name: "Rejected replacement", difficulty: "easy", exercises: [{ exerciseId: hidden, sets: [{ reps: 5 }] }],
      });
      expect(response.status).toBe(404);
      expect(response.body.message).toBe("One or more exercises not found");
      expect((await pool.query("SELECT COUNT(*) FROM workouts WHERE user_id = $1", [user.id])).rows[0].count).toBe(beforeCount.rows[0].count);
      expect((await pool.query("SELECT workout_id FROM plan_workouts WHERE id = $1", [link])).rows[0].workout_id).toBe(workout);
    } finally { await cleanup(f); }
  });
});
