import request from "supertest";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { requestAgentWithOrigin, requestWithOrigin } from "./request.js";
import pool from "../src/db.js";
import { env } from "../src/config/env.js";

type TestUser = { id: string; email: string; cookie: string };
type SetSpec = { reps: number; weight?: number | null };

const makeUser = async (): Promise<TestUser> => {
  const id = randomUUID();
  const email = `workout-${randomUUID()}@example.invalid`;
  await pool.query(
    "INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4)",
    [id, "Workout Test", email, "integration-test-placeholder"],
  );
  return { id, email, cookie: `token=${jwt.sign({ userId: id }, env.JWT_SECRET)}` };
};

const makeExercise = async (userId: string | null, name = "Workout Fixture Exercise") => {
  const result = await pool.query<{ id: string }>(
    "INSERT INTO exercises (name, description, user_id) VALUES ($1, $2, $3) RETURNING id",
    [name, "Fixture description", userId],
  );
  return result.rows[0]!.id;
};

const makeWorkout = async (
  userId: string | null,
  exercises: Array<{ exerciseId: string; sets?: SetSpec[] }>,
  name = "Workout Fixture",
) => {
  const workout = await pool.query<{ id: string }>(
    "INSERT INTO workouts (name, difficulty, user_id) VALUES ($1, $2, $3) RETURNING id",
    [name, "medium", userId],
  );
  const workoutId = workout.rows[0]!.id;
  const associationIds: string[] = [];
  for (const [index, exercise] of exercises.entries()) {
    const association = await pool.query<{ id: string }>(
      "INSERT INTO workout_exercises (workout_id, exercise_id, position) VALUES ($1, $2, $3) RETURNING id",
      [workoutId, exercise.exerciseId, index + 1],
    );
    const associationId = association.rows[0]!.id;
    associationIds.push(associationId);
    const sets = exercise.sets ?? [{ reps: 8, weight: 10 }];
    for (const [setIndex, set] of sets.entries()) {
      await pool.query(
        "INSERT INTO workout_sets (workout_exercise_id, set_number, reps, weight) VALUES ($1, $2, $3, $4)",
        [associationId, setIndex + 1, set.reps, set.weight ?? null],
      );
    }
  }
  return { workoutId, associationIds };
};

const cleanup = async (
  users: TestUser[],
  sharedWorkoutIds: string[] = [],
  sharedExerciseIds: string[] = [],
) => {
  // Shared workouts do not cascade from a user's deletion. Remove them first,
  // before their referenced shared exercises (FK: exercise_id ON DELETE RESTRICT).
  if (sharedWorkoutIds.length) {
    await pool.query("DELETE FROM workouts WHERE id = ANY($1::uuid[])", [sharedWorkoutIds]);
  }
  if (users.length) {
    const owned = await pool.query<{ id: string }>(
      "SELECT id FROM users WHERE email = ANY($1::text[])", [users.map((user) => user.email)],
    );
    if (owned.rows.length) {
      await pool.query("DELETE FROM workouts WHERE user_id = ANY($1::uuid[])", [owned.rows.map((user) => user.id)]);
    }
    await pool.query("DELETE FROM users WHERE email = ANY($1::text[])", [users.map((user) => user.email)]);
  }
  if (sharedExerciseIds.length) {
    await pool.query("DELETE FROM exercises WHERE id = ANY($1::uuid[])", [sharedExerciseIds]);
  }
};

const expectValidationError = (response: request.Response) => {
  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({ success: false, message: "Validation failed" });
  expect(response.body.errors).toEqual(expect.any(Array));
};

const stateForWorkout = async (workoutId: string) => pool.query<{
  workout_id: string;
  workout_exercise_id: string;
  exercise_id: string;
  position: number;
  set_id: string;
  set_number: number;
  reps: number;
  weight: string | null;
}>(
  `SELECT we.workout_id, we.id AS workout_exercise_id, we.exercise_id, we.position,
          ws.id AS set_id, ws.set_number, ws.reps, ws.weight
   FROM workout_exercises we
   LEFT JOIN workout_sets ws ON ws.workout_exercise_id = we.id
   WHERE we.workout_id = $1
   ORDER BY we.position, ws.set_number`,
  [workoutId],
);

describe("workout API integration", () => {
  it("atomically replaces an owned workout and assigns positions from request order", async () => {
    const user = await makeUser();
    let exercises: string[] = [];
    try {
      exercises = await Promise.all(["Atomic A", "Atomic B", "Atomic C"].map((name) => makeExercise(null, name)));
      const { workoutId } = await makeWorkout(user.id, [{ exerciseId: exercises[0] }, { exerciseId: exercises[1] }], "Before replace");
      const response = await requestWithOrigin(app).put(`/api/workouts/${workoutId}`).set("Cookie", user.cookie).send({
        name: "  After replace  ",
        difficulty: "hard",
        exercises: [
          { exerciseId: exercises[2], sets: [{ reps: 10, weight: 0 }, { reps: 8 }] },
          { exerciseId: exercises[0], sets: [{ reps: 5, weight: 22.5 }] },
        ],
      });
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ success: true, message: "Workout updated successfully" });
      expect(response.body.data).toMatchObject({ name: "After replace", difficulty: "hard", is_owner: true });
      expect(response.body.data.exercises.map((exercise: { id: string; position: number }) => [exercise.id, exercise.position])).toEqual([
        [exercises[2], 1], [exercises[0], 2],
      ]);
      expect(response.body.data.exercises[0].sets).toMatchObject([
        { set_number: 1, reps: 10, weight: "0" }, { set_number: 2, reps: 8, weight: null },
      ]);
      const persisted = await pool.query<{ name: string; difficulty: string }>("SELECT name, difficulty FROM workouts WHERE id = $1", [workoutId]);
      expect(persisted.rows[0]).toEqual({ name: "After replace", difficulty: "hard" });
      const state = await stateForWorkout(workoutId);
      expect(state.rows.map((row) => [row.exercise_id, row.position, row.set_number, row.reps, row.weight])).toEqual([
        [exercises[2], 1, 1, 10, "0"], [exercises[2], 1, 2, 8, null], [exercises[0], 2, 1, 5, "22.5"],
      ]);
    } finally {
      await cleanup([user], [], exercises);
    }
  });

  it("rejects atomic replacement of shared, other-user, and missing workouts without changing data", async () => {
    const user = await makeUser();
    const other = await makeUser();
    let exerciseId: string | undefined;
    let sharedWorkoutId: string | undefined;
    try {
      exerciseId = await makeExercise(null);
      sharedWorkoutId = (await makeWorkout(null, [{ exerciseId }])).workoutId;
      const otherWorkoutId = (await makeWorkout(other.id, [{ exerciseId }])).workoutId;
      const body = { name: "Attempt", difficulty: "easy", exercises: [{ exerciseId, sets: [{ reps: 3 }] }] };
      for (const id of [sharedWorkoutId, otherWorkoutId, randomUUID()]) {
        const denied = await requestWithOrigin(app).put(`/api/workouts/${id}`).set("Cookie", user.cookie).send(body);
        expect(denied.status).toBe(404);
        expect(denied.body.message).toBe("Workout not found");
      }
      expect((await pool.query("SELECT name FROM workouts WHERE id = ANY($1::uuid[])", [[sharedWorkoutId, otherWorkoutId]])).rows)
        .toEqual([{ name: "Workout Fixture" }, { name: "Workout Fixture" }]);
    } finally {
      await cleanup([user, other], [sharedWorkoutId].filter((id): id is string => !!id), [exerciseId].filter((id): id is string => !!id));
    }
  });

  it.each([
    ["empty exercises", { name: "Valid", difficulty: "medium", exercises: [] }],
    ["duplicate exercises", { name: "Valid", difficulty: "medium", exercises: [{ exerciseId: "00000000-0000-4000-8000-000000000001", sets: [{ reps: 5 }] }, { exerciseId: "00000000-0000-4000-8000-000000000001", sets: [{ reps: 6 }] }] }],
    ["empty sets", { name: "Valid", difficulty: "medium", exercises: [{ exerciseId: randomUUID(), sets: [] }] }],
    ["invalid reps", { name: "Valid", difficulty: "medium", exercises: [{ exerciseId: randomUUID(), sets: [{ reps: 0 }] }] }],
    ["negative weight", { name: "Valid", difficulty: "medium", exercises: [{ exerciseId: randomUUID(), sets: [{ reps: 5, weight: -1 }] }] }],
    ["invalid name", { name: "   ", difficulty: "medium", exercises: [{ exerciseId: randomUUID(), sets: [{ reps: 5 }] }] }],
    ["invalid difficulty", { name: "Valid", difficulty: "impossible", exercises: [{ exerciseId: randomUUID(), sets: [{ reps: 5 }] }] }],
  ])("rejects atomic replacement with %s and preserves the original workout", async (_label, body) => {
    const user = await makeUser();
    let exerciseId: string | undefined;
    try {
      exerciseId = await makeExercise(null);
      const { workoutId } = await makeWorkout(user.id, [{ exerciseId, sets: [{ reps: 8, weight: 12 }] }], "Original");
      const beforeMetadata = await pool.query("SELECT name, difficulty, updated_at FROM workouts WHERE id = $1", [workoutId]);
      const beforeState = await stateForWorkout(workoutId);
      expectValidationError(await requestWithOrigin(app).put(`/api/workouts/${workoutId}`).set("Cookie", user.cookie).send(body));
      expect((await pool.query("SELECT name, difficulty, updated_at FROM workouts WHERE id = $1", [workoutId])).rows).toEqual(beforeMetadata.rows);
      expect((await stateForWorkout(workoutId)).rows).toEqual(beforeState.rows);
    } finally {
      await cleanup([user], [], [exerciseId].filter((id): id is string => !!id));
    }
  });

  it("rejects an inaccessible exercise and preserves the original workout", async () => {
    const user = await makeUser();
    const other = await makeUser();
    let existingExercise: string | undefined;
    let privateExercise: string | undefined;
    try {
      existingExercise = await makeExercise(null);
      privateExercise = await makeExercise(other.id);
      const { workoutId } = await makeWorkout(user.id, [{ exerciseId: existingExercise }], "Original");
      const beforeMetadata = await pool.query("SELECT name, difficulty, updated_at FROM workouts WHERE id = $1", [workoutId]);
      const beforeState = await stateForWorkout(workoutId);
      const response = await requestWithOrigin(app).put(`/api/workouts/${workoutId}`).set("Cookie", user.cookie).send({
        name: "Changed", difficulty: "hard", exercises: [{ exerciseId: privateExercise, sets: [{ reps: 10 }] }],
      });
      expect(response.status).toBe(404);
      expect(response.body.message).toBe("One or more exercises not found");
      expect((await pool.query("SELECT name, difficulty, updated_at FROM workouts WHERE id = $1", [workoutId])).rows).toEqual(beforeMetadata.rows);
      expect((await stateForWorkout(workoutId)).rows).toEqual(beforeState.rows);
    } finally {
      await cleanup([user, other], [], [existingExercise].filter((id): id is string => !!id));
    }
  });

  it("lists shared and own workouts with correct visibility and ownership", async () => {
    const owner = await makeUser();
    const other = await makeUser();
    let sharedExercise: string | undefined;
    let sharedWorkout: string | undefined;
    let ownWorkout: string | undefined;
    let otherWorkout: string | undefined;
    try {
      sharedExercise = await makeExercise(null);
      sharedWorkout = (await makeWorkout(null, [{ exerciseId: sharedExercise }])).workoutId;
      ownWorkout = (await makeWorkout(owner.id, [{ exerciseId: sharedExercise }])).workoutId;
      otherWorkout = (await makeWorkout(other.id, [{ exerciseId: sharedExercise }])).workoutId;

      const anonymous = await request(app).get("/api/workouts");
      expect(anonymous.status).toBe(200);
      expect(anonymous.body.data).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: sharedWorkout, is_owner: false }),
      ]));
      expect(anonymous.body.data).not.toEqual(expect.arrayContaining([
        expect.objectContaining({ id: ownWorkout }),
        expect.objectContaining({ id: otherWorkout }),
      ]));

      const authenticated = await request(app).get("/api/workouts").set("Cookie", owner.cookie);
      expect(authenticated.status).toBe(200);
      expect(authenticated.body.data).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: sharedWorkout, is_owner: false }),
        expect.objectContaining({ id: ownWorkout, is_owner: true }),
      ]));
      expect(authenticated.body.data).not.toEqual(expect.arrayContaining([
        expect.objectContaining({ id: otherWorkout }),
      ]));
    } finally {
      await cleanup([owner, other], [sharedWorkout].filter((id): id is string => !!id), [sharedExercise].filter((id): id is string => !!id));
    }
  });

  it("retrieves shared and owned workout details with ordered exercises and sets", async () => {
    const owner = await makeUser();
    let sharedExercise1: string | undefined;
    let sharedExercise2: string | undefined;
    let sharedWorkout: string | undefined;
    let ownWorkout: string | undefined;
    try {
      sharedExercise1 = await makeExercise(null, "Detail Exercise One");
      sharedExercise2 = await makeExercise(null, "Detail Exercise Two");
      sharedWorkout = (await makeWorkout(null, [
        { exerciseId: sharedExercise1, sets: [{ reps: 10 }, { reps: 8, weight: 12.5 }] },
        { exerciseId: sharedExercise2, sets: [{ reps: 6, weight: 20 }] },
      ], "Shared Detail Workout")).workoutId;
      ownWorkout = (await makeWorkout(owner.id, [{ exerciseId: sharedExercise1 }], "Owned Detail Workout")).workoutId;

      const shared = await request(app).get(`/api/workouts/${sharedWorkout}`);
      expect(shared.status).toBe(200);
      expect(shared.body.data).toMatchObject({ id: sharedWorkout, is_owner: false });
      expect(shared.body.data.exercises.map((exercise: { position: number }) => exercise.position)).toEqual([1, 2]);
      expect(shared.body.data.exercises[0]).toMatchObject({
        id: sharedExercise1,
        name: "Detail Exercise One",
        description: "Fixture description",
        sets: [
          { set_number: 1, reps: 10, weight: null },
          { set_number: 2, reps: 8, weight: "12.5" },
        ],
      });
      expect(shared.body.data.exercises[1].sets).toMatchObject([{ set_number: 1, reps: 6, weight: "20" }]);

      const own = await request(app).get(`/api/workouts/${ownWorkout}`).set("Cookie", owner.cookie);
      expect(own.status).toBe(200);
      expect(own.body.data).toMatchObject({ id: ownWorkout, is_owner: true });
    } finally {
      await cleanup([owner], [sharedWorkout].filter((id): id is string => !!id),
        [sharedExercise1, sharedExercise2].filter((id): id is string => !!id));
    }
  });

  it("hides another user's workout detail and reports missing or malformed IDs", async () => {
    const owner = await makeUser();
    const other = await makeUser();
    let exerciseId: string | undefined;
    let workoutId: string | undefined;
    try {
      exerciseId = await makeExercise(null);
      workoutId = (await makeWorkout(other.id, [{ exerciseId }])).workoutId;
      const inaccessible = await request(app).get(`/api/workouts/${workoutId}`).set("Cookie", owner.cookie);
      expect(inaccessible.status).toBe(404);
      expect(inaccessible.body.message).toBe("Workout not found");
      const missing = await request(app).get(`/api/workouts/${randomUUID()}`);
      expect(missing.status).toBe(404);
      expect(missing.body.message).toBe("Workout not found");
      expectValidationError(await request(app).get("/api/workouts/not-a-uuid"));
    } finally {
      await cleanup([owner, other], [], [exerciseId].filter((id): id is string => !!id));
    }
  });

  it("creates a workout with accessible exercises, normalized fields, and persisted sets", async () => {
    const user = await makeUser();
    let sharedExercise: string | undefined;
    let ownExercise: string | undefined;
    try {
      sharedExercise = await makeExercise(null, "Create Shared Exercise");
      ownExercise = await makeExercise(user.id, "Create Owned Exercise");
      const response = await requestWithOrigin(app).post("/api/workouts").set("Cookie", user.cookie).send({
        name: "  Integration Workout  ",
        exercises: [
          { exerciseId: sharedExercise, sets: [{ reps: 12 }, { reps: 8, weight: 15.5 }] },
          { exerciseId: ownExercise, sets: [{ reps: 6, weight: 0 }] },
        ],
      });
      expect(response.status).toBe(201);
      expect(response.body.data).toMatchObject({ name: "Integration Workout", difficulty: "medium" });
      const createdId: unknown = response.body.data.id;
      if (typeof createdId !== "string") {
        throw new Error("Workout creation response did not include an ID");
      }
      const persisted = await pool.query<{ name: string; difficulty: string; user_id: string }>(
        "SELECT name, difficulty, user_id FROM workouts WHERE id = $1", [createdId],
      );
      expect(persisted.rows[0]).toEqual({ name: "Integration Workout", difficulty: "medium", user_id: user.id });
      const state = await stateForWorkout(createdId);
      expect(state.rows.map((row) => [row.exercise_id, row.position, row.set_number, row.reps, row.weight])).toEqual([
        [sharedExercise, 1, 1, 12, null], [sharedExercise, 1, 2, 8, "15.5"], [ownExercise, 2, 1, 6, "0"],
      ]);
    } finally {
      await cleanup([user], [], [sharedExercise].filter((id): id is string => !!id));
    }
  });

  it.each([
    ["missing required fields", {}],
    ["empty exercises", { name: "Valid Workout", exercises: [] }],
    ["invalid difficulty", { name: "Valid Workout", difficulty: "extreme", exercises: [{ exerciseId: randomUUID(), sets: [{ reps: 5 }] }] }],
    ["duplicate exercises", { name: "Valid Workout", exercises: [{ exerciseId: "00000000-0000-4000-8000-000000000001", sets: [{ reps: 5 }] }, { exerciseId: "00000000-0000-4000-8000-000000000001", sets: [{ reps: 6 }] }] }],
    ["invalid exercise ID", { name: "Valid Workout", exercises: [{ exerciseId: "bad-id", sets: [{ reps: 5 }] }] }],
    ["empty set list", { name: "Valid Workout", exercises: [{ exerciseId: randomUUID(), sets: [] }] }],
    ["invalid reps", { name: "Valid Workout", exercises: [{ exerciseId: randomUUID(), sets: [{ reps: 0 }] }] }],
    ["negative weight", { name: "Valid Workout", exercises: [{ exerciseId: randomUUID(), sets: [{ reps: 5, weight: -1 }] }] }],
    ["unknown field", { name: "Valid Workout", extra: true, exercises: [{ exerciseId: randomUUID(), sets: [{ reps: 5 }] }] }],
  ])("rejects creation with %s", async (_label, body) => {
    const user = await makeUser();
    try {
      const before = await pool.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM workouts WHERE user_id = $1", [user.id]);
      expectValidationError(await requestWithOrigin(app).post("/api/workouts").set("Cookie", user.cookie).send(body));
      const after = await pool.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM workouts WHERE user_id = $1", [user.id]);
      expect(after.rows[0].count).toBe(before.rows[0].count);
    } finally {
      await cleanup([user]);
    }
  });

  it("rejects creation using an inaccessible exercise without persisting partial workout data", async () => {
    const user = await makeUser();
    const other = await makeUser();
    let privateExercise: string | undefined;
    try {
      privateExercise = await makeExercise(other.id);
      const before = await pool.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM workouts WHERE user_id = $1", [user.id]);
      const response = await requestWithOrigin(app).post("/api/workouts").set("Cookie", user.cookie).send({
        name: "Must Roll Back", exercises: [{ exerciseId: privateExercise, sets: [{ reps: 5 }] }],
      });
      expect(response.status).toBe(404);
      expect(response.body.message).toBe("One or more exercises not found");
      const after = await pool.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM workouts WHERE user_id = $1", [user.id]);
      expect(after.rows[0].count).toBe(before.rows[0].count);
    } finally {
      await cleanup([user, other]);
    }
  });

  it("updates owned workout fields and persists trimmed partial updates", async () => {
    const user = await makeUser();
    let exerciseId: string | undefined;
    try {
      exerciseId = await makeExercise(null);
      const { workoutId } = await makeWorkout(user.id, [{ exerciseId }], "Before Update");
      const nameUpdate = await requestWithOrigin(app).patch(`/api/workouts/${workoutId}`).set("Cookie", user.cookie).send({ name: "  After Update  " });
      expect(nameUpdate.status).toBe(200);
      expect(nameUpdate.body.data.name).toBe("After Update");
      const difficultyUpdate = await requestWithOrigin(app).patch(`/api/workouts/${workoutId}`).set("Cookie", user.cookie).send({ difficulty: "hard" });
      expect(difficultyUpdate.status).toBe(200);
      expect(difficultyUpdate.body.data).toMatchObject({ name: "After Update", difficulty: "hard" });
      const persisted = await pool.query<{ name: string; difficulty: string }>("SELECT name, difficulty FROM workouts WHERE id = $1", [workoutId]);
      expect(persisted.rows[0]).toEqual({ name: "After Update", difficulty: "hard" });
    } finally {
      await cleanup([user], [], [exerciseId].filter((id): id is string => !!id));
    }
  });

  it.each([
    ["empty body", {}],
    ["blank name", { name: "   " }],
    ["invalid difficulty", { difficulty: "impossible" }],
    ["unknown field", { name: "Valid", extra: true }],
  ])("rejects update with %s", async (_label, body) => {
    const user = await makeUser();
    let exerciseId: string | undefined;
    try {
      exerciseId = await makeExercise(null);
      const { workoutId } = await makeWorkout(user.id, [{ exerciseId }]);
      const before = await pool.query("SELECT name, difficulty, updated_at FROM workouts WHERE id = $1", [workoutId]);
      expectValidationError(await requestWithOrigin(app).patch(`/api/workouts/${workoutId}`).set("Cookie", user.cookie).send(body));
      const after = await pool.query("SELECT name, difficulty, updated_at FROM workouts WHERE id = $1", [workoutId]);
      expect(after.rows).toEqual(before.rows);
    } finally {
      await cleanup([user], [], [exerciseId].filter((id): id is string => !!id));
    }
  });

  it("cannot update shared, another user's, or missing workouts", async () => {
    const user = await makeUser();
    const other = await makeUser();
    let exerciseId: string | undefined;
    let sharedWorkout: string | undefined;
    let otherWorkout: string | undefined;
    try {
      exerciseId = await makeExercise(null);
      sharedWorkout = (await makeWorkout(null, [{ exerciseId }], "Shared Protected" )).workoutId;
      otherWorkout = (await makeWorkout(other.id, [{ exerciseId }], "Other Protected" )).workoutId;
      for (const id of [sharedWorkout, otherWorkout, randomUUID()]) {
        const response = await requestWithOrigin(app).patch(`/api/workouts/${id}`).set("Cookie", user.cookie).send({ name: "Attempted" });
        expect(response.status).toBe(404);
        expect(response.body.message).toBe("Workout not found");
      }
      const rows = await pool.query<{ id: string; name: string }>("SELECT id, name FROM workouts WHERE id = ANY($1::uuid[])", [[sharedWorkout, otherWorkout]]);
      expect(rows.rows).toEqual(expect.arrayContaining([
        { id: sharedWorkout, name: "Shared Protected" }, { id: otherWorkout, name: "Other Protected" },
      ]));
      expectValidationError(await requestWithOrigin(app).patch("/api/workouts/not-a-uuid").set("Cookie", user.cookie).send({ name: "Valid" }));
    } finally {
      await cleanup([user, other], [sharedWorkout].filter((id): id is string => !!id), [exerciseId].filter((id): id is string => !!id));
    }
  });

  it("adds an accessible exercise and appends its sets", async () => {
    const user = await makeUser();
    let sharedExercise: string | undefined;
    let baseExercise: string | undefined;
    try {
      sharedExercise = await makeExercise(null, "Added Exercise");
      baseExercise = await makeExercise(user.id, "Base Exercise");
      const { workoutId } = await makeWorkout(user.id, [{ exerciseId: baseExercise }]);
      const response = await requestWithOrigin(app).post(`/api/workouts/${workoutId}/exercises`).set("Cookie", user.cookie).send({
        exerciseId: sharedExercise, sets: [{ reps: 10 }, { reps: 7, weight: 22.5 }],
      });
      expect(response.status).toBe(201);
      expect(response.body.data).toMatchObject({ exerciseId: sharedExercise, position: 2, sets: [
        { set_number: 1, reps: 10, weight: null }, { set_number: 2, reps: 7, weight: 22.5 },
      ] });
      const state = await stateForWorkout(workoutId);
      expect(state.rows.map((row) => [row.exercise_id, row.position, row.set_number])).toEqual([
        [baseExercise, 1, 1], [sharedExercise, 2, 1], [sharedExercise, 2, 2],
      ]);
    } finally {
      await cleanup([user], [], [sharedExercise].filter((id): id is string => !!id));
    }
  });

  it("rejects duplicate and inaccessible exercise additions without changing workout state", async () => {
    const user = await makeUser();
    const other = await makeUser();
    let sharedExercise: string | undefined;
    let privateExercise: string | undefined;
    try {
      sharedExercise = await makeExercise(null);
      privateExercise = await makeExercise(other.id);
      const { workoutId } = await makeWorkout(user.id, [{ exerciseId: sharedExercise }]);
      const before = await stateForWorkout(workoutId);
      const duplicate = await requestWithOrigin(app).post(`/api/workouts/${workoutId}/exercises`).set("Cookie", user.cookie).send({ exerciseId: sharedExercise, sets: [{ reps: 5 }] });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.message).toBe("Exercise already exists in this workout");
      const inaccessible = await requestWithOrigin(app).post(`/api/workouts/${workoutId}/exercises`).set("Cookie", user.cookie).send({ exerciseId: privateExercise, sets: [{ reps: 5 }] });
      expect(inaccessible.status).toBe(404);
      expect(inaccessible.body.message).toBe("Exercise not found");
      expect((await stateForWorkout(workoutId)).rows).toEqual(before.rows);
    } finally {
      await cleanup([user, other], [], [sharedExercise].filter((id): id is string => !!id));
    }
  });

  it("rejects adding an exercise to a missing or another user's workout without changing existing state", async () => {
    const user = await makeUser();
    const other = await makeUser();
    let sharedExercise: string | undefined;
    try {
      sharedExercise = await makeExercise(null, "Add Authorization Exercise");
      const { workoutId: otherWorkoutId } = await makeWorkout(other.id, [{ exerciseId: sharedExercise }]);
      const before = await stateForWorkout(otherWorkoutId);
      const body = { exerciseId: sharedExercise, sets: [{ reps: 5 }] };

      const missing = await requestWithOrigin(app).post(`/api/workouts/${randomUUID()}/exercises`).set("Cookie", user.cookie).send(body);
      expect(missing.status).toBe(404);
      expect(missing.body.message).toBe("Workout not found");

      const inaccessible = await requestWithOrigin(app).post(`/api/workouts/${otherWorkoutId}/exercises`).set("Cookie", user.cookie).send(body);
      expect(inaccessible.status).toBe(404);
      expect(inaccessible.body.message).toBe("Workout not found");
      expect((await stateForWorkout(otherWorkoutId)).rows).toEqual(before.rows);
    } finally {
      await cleanup([user, other], [], [sharedExercise].filter((id): id is string => !!id));
    }
  });

  it.each([
    ["bad exercise UUID", { exerciseId: "bad", sets: [{ reps: 5 }] }],
    ["empty sets", { exerciseId: randomUUID(), sets: [] }],
    ["nonpositive reps", { exerciseId: randomUUID(), sets: [{ reps: 0 }] }],
    ["negative weight", { exerciseId: randomUUID(), sets: [{ reps: 5, weight: -1 }] }],
    ["extra field", { exerciseId: randomUUID(), sets: [{ reps: 5 }], extra: true }],
  ])("rejects adding an exercise with %s", async (_label, body) => {
    const user = await makeUser();
    let exerciseId: string | undefined;
    try {
      exerciseId = await makeExercise(null);
      const { workoutId } = await makeWorkout(user.id, [{ exerciseId }]);
      expectValidationError(await requestWithOrigin(app).post(`/api/workouts/${workoutId}/exercises`).set("Cookie", user.cookie).send(body));
    } finally {
      await cleanup([user], [], [exerciseId].filter((id): id is string => !!id));
    }
  });

  it("replaces sets by updating, removing, adding, and reordering in one request", async () => {
    const user = await makeUser();
    let exerciseId: string | undefined;
    try {
      exerciseId = await makeExercise(null);
      const { workoutId, associationIds } = await makeWorkout(user.id, [{
        exerciseId, sets: [{ reps: 5, weight: 10 }, { reps: 6, weight: 12 }, { reps: 7, weight: 14 }],
      }]);
      const before = await stateForWorkout(workoutId);
      const ids = before.rows.map((row) => row.set_id);
      const response = await requestWithOrigin(app).put(`/api/workouts/${workoutId}/exercises/${associationIds[0]}/sets`)
        .set("Cookie", user.cookie).send({ sets: [
          { id: ids[2], reps: 9, weight: 20 }, { id: ids[0], reps: 4 }, { reps: 3, weight: 0 },
        ] });
      expect(response.status).toBe(200);
      const after = await stateForWorkout(workoutId);
      expect(after.rows.map((row) => [row.set_id, row.set_number, row.reps, row.weight])).toEqual([
        [ids[2], 1, 9, "20"], [ids[0], 2, 4, null], [expect.any(String), 3, 3, "0"],
      ]);
    } finally {
      await cleanup([user], [], [exerciseId].filter((id): id is string => !!id));
    }
  });

  it.each([
    ["empty sets", { sets: [] }],
    ["duplicate set IDs", { sets: [{ id: "00000000-0000-4000-8000-000000000001", reps: 5 }, { id: "00000000-0000-4000-8000-000000000001", reps: 6 }] }],
    ["invalid set ID", { sets: [{ id: "bad", reps: 5 }] }],
    ["invalid reps", { sets: [{ reps: 0 }] }],
    ["negative weight", { sets: [{ reps: 5, weight: -1 }] }],
  ])("rejects set replacement with %s", async (_label, body) => {
    const user = await makeUser();
    let exerciseId: string | undefined;
    try {
      exerciseId = await makeExercise(null);
      const { workoutId, associationIds } = await makeWorkout(user.id, [{ exerciseId, sets: [{ reps: 5 }, { reps: 6 }] }]);
      const before = await stateForWorkout(workoutId);
      expectValidationError(await requestWithOrigin(app).put(`/api/workouts/${workoutId}/exercises/${associationIds[0]}/sets`).set("Cookie", user.cookie).send(body));
      expect((await stateForWorkout(workoutId)).rows).toEqual(before.rows);
    } finally {
      await cleanup([user], [], [exerciseId].filter((id): id is string => !!id));
    }
  });

  it("rejects set IDs from another association and inaccessible workouts without changing sets", async () => {
    const user = await makeUser();
    const other = await makeUser();
    let exercise1: string | undefined;
    let exercise2: string | undefined;
    try {
      exercise1 = await makeExercise(null);
      exercise2 = await makeExercise(null);
      const { workoutId, associationIds } = await makeWorkout(user.id, [{ exerciseId: exercise1 }, { exerciseId: exercise2 }]);
      const before = await stateForWorkout(workoutId);
      const foreignSetId = before.rows.find((row) => row.workout_exercise_id === associationIds[1])!.set_id;
      const response = await requestWithOrigin(app).put(`/api/workouts/${workoutId}/exercises/${associationIds[0]}/sets`).set("Cookie", user.cookie)
        .send({ sets: [{ id: foreignSetId, reps: 99 }] });
      expect(response.status).toBe(404);
      expect(response.body.message).toBe("One or more sets not found");
      expect((await stateForWorkout(workoutId)).rows).toEqual(before.rows);

      const otherWorkout = (await makeWorkout(other.id, [{ exerciseId: exercise1 }])).workoutId;
      const otherState = await stateForWorkout(otherWorkout);
      const denied = await requestWithOrigin(app).put(`/api/workouts/${otherWorkout}/exercises/${otherState.rows[0].workout_exercise_id}/sets`)
        .set("Cookie", user.cookie).send({ sets: [{ reps: 8 }] });
      expect(denied.status).toBe(404);
      expect(denied.body.message).toBe("Workout not found");
      expect((await stateForWorkout(otherWorkout)).rows).toEqual(otherState.rows);
    } finally {
      await cleanup([user, other], [], [exercise1, exercise2].filter((id): id is string => !!id));
    }
  });

  it("rejects replacing sets on shared and missing workouts or a missing association", async () => {
    const user = await makeUser();
    let exercises: string[] = [];
    let sharedWorkoutId: string | undefined;
    try {
      exercises = await Promise.all(["Shared", "Owned"].map((name) => makeExercise(null, `Set Access ${name}`)));
      const shared = await makeWorkout(null, [{ exerciseId: exercises[0], sets: [{ reps: 5 }, { reps: 7 }] }]);
      sharedWorkoutId = shared.workoutId;
      const owned = await makeWorkout(user.id, [{ exerciseId: exercises[1], sets: [{ reps: 6 }, { reps: 8 }] }]);
      const sharedBefore = await stateForWorkout(shared.workoutId);
      const ownedBefore = await stateForWorkout(owned.workoutId);
      const replacement = { sets: [{ reps: 10 }] };

      const sharedResponse = await requestWithOrigin(app)
        .put(`/api/workouts/${shared.workoutId}/exercises/${shared.associationIds[0]}/sets`)
        .set("Cookie", user.cookie).send(replacement);
      expect(sharedResponse.status).toBe(404);
      expect(sharedResponse.body.message).toBe("Workout not found");

      const missingWorkout = await requestWithOrigin(app)
        .put(`/api/workouts/${randomUUID()}/exercises/${owned.associationIds[0]}/sets`)
        .set("Cookie", user.cookie).send(replacement);
      expect(missingWorkout.status).toBe(404);
      expect(missingWorkout.body.message).toBe("Workout not found");

      const missingAssociation = await requestWithOrigin(app)
        .put(`/api/workouts/${owned.workoutId}/exercises/${randomUUID()}/sets`)
        .set("Cookie", user.cookie).send(replacement);
      expect(missingAssociation.status).toBe(404);
      // syncWorkoutExerciseSets reports this after confirming the owned workout exists.
      expect(missingAssociation.body.message).toBe("Workout exercise not found");

      expect((await stateForWorkout(shared.workoutId)).rows).toEqual(sharedBefore.rows);
      expect((await stateForWorkout(owned.workoutId)).rows).toEqual(ownedBefore.rows);
    } finally {
      await cleanup([user], [sharedWorkoutId].filter((id): id is string => !!id), exercises);
    }
  });

  it("reorders all workout exercises and supports an unchanged order", async () => {
    const user = await makeUser();
    let exercises: string[] = [];
    try {
      exercises = await Promise.all(["A", "B", "C"].map((name) => makeExercise(null, `Reorder ${name}`)));
      const { workoutId, associationIds } = await makeWorkout(user.id, exercises.map((exerciseId) => ({ exerciseId })));
      const reordered = [associationIds[2], associationIds[0], associationIds[1]];
      const response = await requestWithOrigin(app).put(`/api/workouts/${workoutId}/exercises/reorder`).set("Cookie", user.cookie).send({ workoutExerciseIds: reordered });
      expect(response.status).toBe(200);
      let state = await stateForWorkout(workoutId);
      expect(state.rows.filter((row) => row.set_number === 1).map((row) => [row.workout_exercise_id, row.position])).toEqual(reordered.map((id, index) => [id, index + 1]));
      const unchanged = await requestWithOrigin(app).put(`/api/workouts/${workoutId}/exercises/reorder`).set("Cookie", user.cookie).send({ workoutExerciseIds: reordered });
      expect(unchanged.status).toBe(200);
      expect(unchanged.body.data.message).toBe("Exercise order is already up to date");
      state = await stateForWorkout(workoutId);
      expect(state.rows.filter((row) => row.set_number === 1).map((row) => [row.workout_exercise_id, row.position])).toEqual(reordered.map((id, index) => [id, index + 1]));
    } finally {
      await cleanup([user], [], exercises);
    }
  });

  it("rejects reordering shared and missing workouts without changing positions", async () => {
    const user = await makeUser();
    let exercises: string[] = [];
    let sharedWorkoutId: string | undefined;
    try {
      exercises = await Promise.all(["Shared A", "Shared B", "Owned A", "Owned B"].map((name) => makeExercise(null, `Reorder Access ${name}`)));
      const shared = await makeWorkout(null, exercises.slice(0, 2).map((exerciseId) => ({ exerciseId })));
      sharedWorkoutId = shared.workoutId;
      const owned = await makeWorkout(user.id, exercises.slice(2).map((exerciseId) => ({ exerciseId })));
      const sharedBefore = await stateForWorkout(shared.workoutId);
      const ownedBefore = await stateForWorkout(owned.workoutId);

      const sharedResponse = await requestWithOrigin(app).put(`/api/workouts/${shared.workoutId}/exercises/reorder`)
        .set("Cookie", user.cookie).send({ workoutExerciseIds: [...shared.associationIds].reverse() });
      expect(sharedResponse.status).toBe(404);
      expect(sharedResponse.body.message).toBe("Workout not found");

      const missing = await requestWithOrigin(app).put(`/api/workouts/${randomUUID()}/exercises/reorder`)
        .set("Cookie", user.cookie).send({ workoutExerciseIds: owned.associationIds });
      expect(missing.status).toBe(404);
      expect(missing.body.message).toBe("Workout not found");

      expect((await stateForWorkout(shared.workoutId)).rows).toEqual(sharedBefore.rows);
      expect((await stateForWorkout(owned.workoutId)).rows).toEqual(ownedBefore.rows);
    } finally {
      await cleanup([user], [sharedWorkoutId].filter((id): id is string => !!id), exercises);
    }
  });

  it.each([
    ["empty list", { workoutExerciseIds: [] }],
    ["duplicate IDs", { workoutExerciseIds: ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000001"] }],
    ["malformed ID", { workoutExerciseIds: ["bad"] }],
  ])("validates reorder body with %s", async (_label, body) => {
    const user = await makeUser();
    let exerciseId: string | undefined;
    try {
      exerciseId = await makeExercise(null);
      const { workoutId } = await makeWorkout(user.id, [{ exerciseId }]);
      expectValidationError(await requestWithOrigin(app).put(`/api/workouts/${workoutId}/exercises/reorder`).set("Cookie", user.cookie).send(body));
    } finally {
      await cleanup([user], [], [exerciseId].filter((id): id is string => !!id));
    }
  });

  it("rejects incomplete and foreign reorder IDs without changing positions", async () => {
    const user = await makeUser();
    let exercises: string[] = [];
    try {
      exercises = await Promise.all(["A", "B", "C"].map((name) => makeExercise(null, `Guard ${name}`)));
      const { workoutId, associationIds } = await makeWorkout(user.id, exercises.map((exerciseId) => ({ exerciseId })));
      const before = await stateForWorkout(workoutId);
      const incomplete = await requestWithOrigin(app).put(`/api/workouts/${workoutId}/exercises/reorder`).set("Cookie", user.cookie).send({ workoutExerciseIds: associationIds.slice(0, 2) });
      expect(incomplete.status).toBe(400);
      expect(incomplete.body.message).toBe("All workout exercises must be included");
      const foreign = await requestWithOrigin(app).put(`/api/workouts/${workoutId}/exercises/reorder`).set("Cookie", user.cookie).send({ workoutExerciseIds: [associationIds[0], associationIds[1], randomUUID()] });
      expect(foreign.status).toBe(404);
      expect((await stateForWorkout(workoutId)).rows).toEqual(before.rows);
    } finally {
      await cleanup([user], [], exercises);
    }
  });

  it("removes selected exercises, cascades their sets, and compacts remaining positions", async () => {
    const user = await makeUser();
    let exercises: string[] = [];
    try {
      exercises = await Promise.all(["A", "B", "C", "D"].map((name) => makeExercise(null, `Remove ${name}`)));
      const { workoutId, associationIds } = await makeWorkout(user.id, exercises.map((exerciseId, index) => ({ exerciseId, sets: [{ reps: index + 5 }, { reps: index + 7 }] })));
      const response = await requestWithOrigin(app).delete(`/api/workouts/${workoutId}/exercises`).set("Cookie", user.cookie).send({ workoutExerciseIds: [associationIds[1], associationIds[3]] });
      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({ deletedWorkoutExerciseIds: [associationIds[1], associationIds[3]], remainingExerciseCount: 2 });
      const state = await stateForWorkout(workoutId);
      expect(state.rows.map((row) => [row.workout_exercise_id, row.position, row.set_number])).toEqual([
        [associationIds[0], 1, 1], [associationIds[0], 1, 2], [associationIds[2], 2, 1], [associationIds[2], 2, 2],
      ]);
      const removed = await pool.query<{ count: number }>(
        "SELECT COUNT(*)::int AS count FROM workout_sets WHERE workout_exercise_id = ANY($1::uuid[])", [[associationIds[1], associationIds[3]]],
      );
      expect(removed.rows[0].count).toBe(0);
    } finally {
      await cleanup([user], [], exercises);
    }
  });

  it("rejects removing every exercise atomically and preserves associations and sets", async () => {
    const user = await makeUser();
    let exercises: string[] = [];
    try {
      exercises = await Promise.all(["A", "B"].map((name) => makeExercise(null, `Keep ${name}`)));
      const { workoutId, associationIds } = await makeWorkout(user.id, exercises.map((exerciseId) => ({ exerciseId, sets: [{ reps: 5 }, { reps: 8 }] })));
      const before = await stateForWorkout(workoutId);
      const response = await requestWithOrigin(app).delete(`/api/workouts/${workoutId}/exercises`).set("Cookie", user.cookie).send({ workoutExerciseIds: associationIds });
      expect(response.status).toBe(400);
      expect(response.body.message).toBe("A workout must contain at least one exercise");
      expect((await stateForWorkout(workoutId)).rows).toEqual(before.rows);
    } finally {
      await cleanup([user], [], exercises);
    }
  });

  it.each([
    ["empty list", { workoutExerciseIds: [] }],
    ["duplicate IDs", { workoutExerciseIds: ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000001"] }],
    ["malformed ID", { workoutExerciseIds: ["bad"] }],
  ])("validates removal body with %s", async (_label, body) => {
    const user = await makeUser();
    let exercises: string[] = [];
    try {
      exercises = await Promise.all([makeExercise(null), makeExercise(null)]);
      const { workoutId } = await makeWorkout(user.id, exercises.map((exerciseId) => ({ exerciseId })));
      expectValidationError(await requestWithOrigin(app).delete(`/api/workouts/${workoutId}/exercises`).set("Cookie", user.cookie).send(body));
    } finally {
      await cleanup([user], [], exercises);
    }
  });

  it("rejects unknown association IDs without partial removal", async () => {
    const user = await makeUser();
    let exercises: string[] = [];
    try {
      exercises = await Promise.all(["A", "B"].map((name) => makeExercise(null, `No Partial ${name}`)));
      const { workoutId, associationIds } = await makeWorkout(user.id, exercises.map((exerciseId) => ({ exerciseId })));
      const before = await stateForWorkout(workoutId);
      const response = await requestWithOrigin(app).delete(`/api/workouts/${workoutId}/exercises`).set("Cookie", user.cookie).send({ workoutExerciseIds: [associationIds[0], randomUUID()] });
      expect(response.status).toBe(404);
      expect(response.body.message).toBe("One or more exercises were not found in this workout");
      expect((await stateForWorkout(workoutId)).rows).toEqual(before.rows);
    } finally {
      await cleanup([user], [], exercises);
    }
  });

  it("rejects removing exercises from shared and missing workouts without changing state", async () => {
    const user = await makeUser();
    let exercises: string[] = [];
    let sharedWorkoutId: string | undefined;
    try {
      exercises = await Promise.all(["Shared A", "Shared B", "Owned A", "Owned B"].map((name) => makeExercise(null, `Remove Access ${name}`)));
      const shared = await makeWorkout(null, exercises.slice(0, 2).map((exerciseId) => ({ exerciseId })));
      sharedWorkoutId = shared.workoutId;
      const owned = await makeWorkout(user.id, exercises.slice(2).map((exerciseId) => ({ exerciseId })));
      const sharedBefore = await stateForWorkout(shared.workoutId);
      const ownedBefore = await stateForWorkout(owned.workoutId);
      const sharedResponse = await requestWithOrigin(app).delete(`/api/workouts/${shared.workoutId}/exercises`)
        .set("Cookie", user.cookie).send({ workoutExerciseIds: [shared.associationIds[0]] });
      expect(sharedResponse.status).toBe(404);
      expect(sharedResponse.body.message).toBe("Workout not found");

      const missing = await requestWithOrigin(app).delete(`/api/workouts/${randomUUID()}/exercises`)
        .set("Cookie", user.cookie).send({ workoutExerciseIds: owned.associationIds.slice(0, 1) });
      expect(missing.status).toBe(404);
      expect(missing.body.message).toBe("Workout not found");

      expect((await stateForWorkout(shared.workoutId)).rows).toEqual(sharedBefore.rows);
      expect((await stateForWorkout(owned.workoutId)).rows).toEqual(ownedBefore.rows);
    } finally {
      await cleanup([user], [sharedWorkoutId].filter((id): id is string => !!id), exercises);
    }
  });

  it("deletes an owned workout and its plan link, associations, and sets", async () => {
    const user = await makeUser();
    let exercises: string[] = [];
    try {
      exercises = await Promise.all(["A", "B"].map((name) => makeExercise(null, `Delete ${name}`)));
      const { workoutId, associationIds } = await makeWorkout(user.id, exercises.map((exerciseId) => ({ exerciseId, sets: [{ reps: 5 }, { reps: 7 }] })), "Workout With Plan Link");
      const plan = await pool.query<{ id: string }>(
        "INSERT INTO plans (name, description, duration_days, user_id) VALUES ($1, $2, $3, $4) RETURNING id",
        ["Delete Test Plan", "Fixture", 7, user.id],
      );
      const planId = plan.rows[0]!.id;
      await pool.query("INSERT INTO plan_workouts (plan_id, workout_id, day_number) VALUES ($1, $2, $3)", [planId, workoutId, 1]);

      const response = await requestWithOrigin(app).delete(`/api/workouts/${workoutId}`).set("Cookie", user.cookie);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ success: true, message: "Workout deleted successfully" });
      const [workout, associations, sets, planLink, exercisesStillExist, planStillExists] = await Promise.all([
        pool.query("SELECT id FROM workouts WHERE id = $1", [workoutId]),
        pool.query("SELECT id FROM workout_exercises WHERE id = ANY($1::uuid[])", [associationIds]),
        pool.query("SELECT id FROM workout_sets WHERE workout_exercise_id = ANY($1::uuid[])", [associationIds]),
        pool.query("SELECT id FROM plan_workouts WHERE workout_id = $1", [workoutId]),
        pool.query("SELECT id FROM exercises WHERE id = ANY($1::uuid[])", [exercises]),
        pool.query("SELECT id FROM plans WHERE id = $1", [planId]),
      ]);
      expect(workout.rows).toHaveLength(0);
      expect(associations.rows).toHaveLength(0);
      expect(sets.rows).toHaveLength(0);
      expect(planLink.rows).toHaveLength(0);
      expect(exercisesStillExist.rows).toHaveLength(2);
      expect(planStillExists.rows).toHaveLength(1);
    } finally {
      await cleanup([user], [], exercises);
    }
  });

  it("cannot delete shared, another user's, or missing workouts", async () => {
    const user = await makeUser();
    const other = await makeUser();
    let sharedExercise: string | undefined;
    let sharedWorkout: string | undefined;
    try {
      sharedExercise = await makeExercise(null);
      sharedWorkout = (await makeWorkout(null, [{ exerciseId: sharedExercise }])).workoutId;
      const otherWorkout = (await makeWorkout(other.id, [{ exerciseId: sharedExercise }])).workoutId;
      for (const id of [sharedWorkout, otherWorkout, randomUUID()]) {
        const response = await requestWithOrigin(app).delete(`/api/workouts/${id}`).set("Cookie", user.cookie);
        expect(response.status).toBe(404);
        expect(response.body.message).toBe("Workout not found");
      }
      const existing = await pool.query<{ id: string }>("SELECT id FROM workouts WHERE id = ANY($1::uuid[])", [[sharedWorkout, otherWorkout]]);
      expect(existing.rows.map((row) => row.id).sort()).toEqual([sharedWorkout, otherWorkout].sort());
      expectValidationError(await requestWithOrigin(app).delete("/api/workouts/not-a-uuid").set("Cookie", user.cookie));
    } finally {
      await cleanup([user, other], [sharedWorkout].filter((id): id is string => !!id), [sharedExercise].filter((id): id is string => !!id));
    }
  });
});
