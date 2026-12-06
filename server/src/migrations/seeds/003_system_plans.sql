
BEGIN;

-- Define system plans
CREATE TEMP TABLE seed_plans (
    name TEXT PRIMARY KEY,
    description TEXT NOT NULL,
    duration_days INTEGER NOT NULL
) ON COMMIT DROP;

INSERT INTO seed_plans (name, description, duration_days)
VALUES
    (
        'Beginner Full Body Starter',
        'A beginner-friendly seven-day plan focused on developing a consistent full-body training routine with recovery days.',
        7
    ),
    (
        'Upper / Lower Split',
        'A seven-day training plan alternating upper-body and lower-body workouts with recovery days.',
        7
    ),
    (
        '14-Day Strength Builder',
        'A two-week strength-focused plan combining compound exercises and targeted muscle-group training.',
        14
    ),
    (
        '30-Day Balanced Training',
        'A thirty-day training plan combining full-body, upper-body, lower-body and targeted workouts with regular recovery days.',
        30
    );

-- Insert missing system plans
INSERT INTO plans (name, description, user_id, duration_days)
SELECT
    sp.name,
    sp.description,
    NULL,
    sp.duration_days
FROM seed_plans sp
WHERE NOT EXISTS (
    SELECT 1
    FROM plans existing
    WHERE existing.user_id IS NULL
      AND LOWER(existing.name) = LOWER(sp.name)
);

-- Define workout schedules
CREATE TEMP TABLE seed_plan_workouts (
    plan_name TEXT NOT NULL,
    workout_name TEXT NOT NULL,
    day_number INTEGER NOT NULL,
    PRIMARY KEY (plan_name, day_number)
) ON COMMIT DROP;

INSERT INTO seed_plan_workouts (plan_name, workout_name, day_number)
VALUES
    -- Beginner Full Body Starter: 7 days
    ('Beginner Full Body Starter', 'Beginner Full Body', 1),
    ('Beginner Full Body Starter', 'Beginner Full Body', 3),
    ('Beginner Full Body Starter', 'Beginner Full Body', 5),

    -- Upper / Lower Split: 7 days
    ('Upper / Lower Split', 'Upper Body Basics', 1),
    ('Upper / Lower Split', 'Lower Body Basics', 2),
    ('Upper / Lower Split', 'Upper Body Basics', 4),
    ('Upper / Lower Split', 'Lower Body Basics', 5),

    -- 14-Day Strength Builder
    ('14-Day Strength Builder', 'Lower Body Strength', 1),
    ('14-Day Strength Builder', 'Chest and Triceps', 2),
    ('14-Day Strength Builder', 'Back and Biceps', 4),
    ('14-Day Strength Builder', 'Shoulder Focus', 5),
    ('14-Day Strength Builder', 'Full Body Strength', 8),
    ('14-Day Strength Builder', 'Chest and Triceps', 10),
    ('14-Day Strength Builder', 'Back and Biceps', 11),
    ('14-Day Strength Builder', 'Lower Body Strength', 13),

    -- 30-Day Balanced Training
    ('30-Day Balanced Training', 'Beginner Full Body', 1),
    ('30-Day Balanced Training', 'Upper Body Basics', 3),
    ('30-Day Balanced Training', 'Lower Body Basics', 5),
    ('30-Day Balanced Training', 'Beginner Full Body', 7),

    ('30-Day Balanced Training', 'Chest and Triceps', 10),
    ('30-Day Balanced Training', 'Back and Biceps', 12),
    ('30-Day Balanced Training', 'Lower Body Basics', 14),

    ('30-Day Balanced Training', 'Full Body Strength', 17),
    ('30-Day Balanced Training', 'Shoulder Focus', 19),
    ('30-Day Balanced Training', 'Lower Body Strength', 21),

    ('30-Day Balanced Training', 'Upper Body Basics', 24),
    ('30-Day Balanced Training', 'Lower Body Basics', 26),
    ('30-Day Balanced Training', 'Full Body Strength', 28),
    ('30-Day Balanced Training', 'Beginner Full Body', 30);

-- Ensure all referenced system workouts exist
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM (
            SELECT DISTINCT workout_name
            FROM seed_plan_workouts
        ) required
        LEFT JOIN workouts w
            ON w.name = required.workout_name
           AND w.user_id IS NULL
        WHERE w.id IS NULL
    ) THEN
        RAISE EXCEPTION
            'One or more required system workouts are missing';
    END IF;
END;
$$;

-- Insert scheduled workouts
INSERT INTO plan_workouts (plan_id, workout_id, day_number)
SELECT
    p.id,
    w.id,
    spw.day_number
FROM seed_plan_workouts spw
JOIN plans p
    ON LOWER(p.name) = LOWER(spw.plan_name)
   AND p.user_id IS NULL
JOIN workouts w
    ON w.name = spw.workout_name
   AND w.user_id IS NULL
WHERE NOT EXISTS (
    SELECT 1
    FROM plan_workouts existing
    WHERE existing.plan_id = p.id
      AND existing.day_number = spw.day_number
);

COMMIT;
