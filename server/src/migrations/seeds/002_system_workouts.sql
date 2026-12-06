
BEGIN;

-- Temporary workout definitions
CREATE TEMP TABLE seed_workouts (
    name TEXT PRIMARY KEY,
    difficulty TEXT NOT NULL
) ON COMMIT DROP;

INSERT INTO seed_workouts (name, difficulty)
VALUES
    ('Beginner Full Body', 'easy'),
    ('Upper Body Basics', 'easy'),
    ('Lower Body Basics', 'easy'),
    ('Chest and Triceps', 'medium'),
    ('Back and Biceps', 'medium'),
    ('Shoulder Focus', 'medium'),
    ('Lower Body Strength', 'hard'),
    ('Full Body Strength', 'hard');

-- Insert missing system workouts
INSERT INTO workouts (name, difficulty, user_id)
SELECT sw.name, sw.difficulty, NULL
FROM seed_workouts sw
WHERE NOT EXISTS (
    SELECT 1
    FROM workouts w
    WHERE w.user_id IS NULL
      AND LOWER(w.name) = LOWER(sw.name)
);

-- Temporary exercise associations and sample set data
CREATE TEMP TABLE seed_workout_exercises (
    workout_name TEXT NOT NULL,
    exercise_name TEXT NOT NULL,
    position INTEGER NOT NULL,
    reps INTEGER NOT NULL,
    weight NUMERIC
) ON COMMIT DROP;

INSERT INTO seed_workout_exercises
    (workout_name, exercise_name, position, reps, weight)
VALUES
    -- Beginner Full Body
    ('Beginner Full Body', 'Squat', 1, 12, NULL),
    ('Beginner Full Body', 'Push-Up', 2, 10, NULL),
    ('Beginner Full Body', 'Lat Pulldown', 3, 12, 20),
    ('Beginner Full Body', 'Shoulder Press', 4, 10, 5),
    ('Beginner Full Body', 'Plank', 5, 30, NULL),

    -- Upper Body Basics
    ('Upper Body Basics', 'Push-Up', 1, 12, NULL),
    ('Upper Body Basics', 'Bench Press', 2, 10, 20),
    ('Upper Body Basics', 'Lat Pulldown', 3, 12, 25),
    ('Upper Body Basics', 'Seated Cable Row', 4, 12, 20),
    ('Upper Body Basics', 'Bicep Curl', 5, 12, 5),

    -- Lower Body Basics
    ('Lower Body Basics', 'Squat', 1, 12, NULL),
    ('Lower Body Basics', 'Goblet Squat', 2, 12, 8),
    ('Lower Body Basics', 'Lunges', 3, 10, NULL),
    ('Lower Body Basics', 'Leg Curl', 4, 12, 15),
    ('Lower Body Basics', 'Calf Raise', 5, 15, NULL),

    -- Chest and Triceps
    ('Chest and Triceps', 'Bench Press', 1, 10, 30),
    ('Chest and Triceps', 'Incline Dumbbell Press', 2, 10, 10),
    ('Chest and Triceps', 'Chest Fly', 3, 12, 7.5),
    ('Chest and Triceps', 'Push-Up', 4, 12, NULL),
    ('Chest and Triceps', 'Tricep Pushdown', 5, 12, 15),

    -- Back and Biceps
    ('Back and Biceps', 'Pull-Up', 1, 8, NULL),
    ('Back and Biceps', 'Lat Pulldown', 2, 10, 30),
    ('Back and Biceps', 'Seated Cable Row', 3, 12, 25),
    ('Back and Biceps', 'Bicep Curl', 4, 10, 7.5),
    ('Back and Biceps', 'Hammer Curl', 5, 10, 7.5),

    -- Shoulder Focus
    ('Shoulder Focus', 'Shoulder Press', 1, 10, 15),
    ('Shoulder Focus', 'Lateral Raise', 2, 12, 5),
    ('Shoulder Focus', 'Push-Up', 3, 12, NULL),
    ('Shoulder Focus', 'Tricep Pushdown', 4, 12, 15),

    -- Lower Body Strength
    ('Lower Body Strength', 'Squat', 1, 8, 40),
    ('Lower Body Strength', 'Romanian Deadlift', 2, 10, 40),
    ('Lower Body Strength', 'Leg Press', 3, 10, 60),
    ('Lower Body Strength', 'Leg Extension', 4, 12, 20),
    ('Lower Body Strength', 'Leg Curl', 5, 12, 20),
    ('Lower Body Strength', 'Calf Raise', 6, 15, 20),

    -- Full Body Strength
    ('Full Body Strength', 'Squat', 1, 10, 30),
    ('Full Body Strength', 'Bench Press', 2, 10, 30),
    ('Full Body Strength', 'Romanian Deadlift', 3, 10, 30),
    ('Full Body Strength', 'Shoulder Press', 4, 10, 10),
    ('Full Body Strength', 'Lat Pulldown', 5, 12, 25),
    ('Full Body Strength', 'Plank', 6, 40, NULL);

-- Create workout-exercise relationships
INSERT INTO workout_exercises (workout_id, exercise_id, position)
SELECT
    w.id,
    e.id,
    swe.position
FROM seed_workout_exercises swe
JOIN workouts w
    ON w.name = swe.workout_name
   AND w.user_id IS NULL
JOIN exercises e
    ON e.name = swe.exercise_name
   AND e.user_id IS NULL
WHERE NOT EXISTS (
    SELECT 1
    FROM workout_exercises existing
    WHERE existing.workout_id = w.id
      AND existing.position = swe.position
);

-- Create three sets for each seeded exercise association
INSERT INTO workout_sets (workout_exercise_id, set_number, reps, weight)
SELECT
    we.id,
    sets.set_number,
    swe.reps,
    swe.weight
FROM seed_workout_exercises swe
JOIN workouts w
    ON w.name = swe.workout_name
   AND w.user_id IS NULL
JOIN exercises e
    ON e.name = swe.exercise_name
   AND e.user_id IS NULL
JOIN workout_exercises we
    ON we.workout_id = w.id
   AND we.exercise_id = e.id
   AND we.position = swe.position
CROSS JOIN generate_series(1, 3) AS sets(set_number)
WHERE NOT EXISTS (
    SELECT 1
    FROM workout_sets existing
    WHERE existing.workout_exercise_id = we.id
      AND existing.set_number = sets.set_number
);

COMMIT;
