-- 25 exercises for system bulk creation
BEGIN;

INSERT INTO exercises (name, description, user_id)
SELECT
    seed.name,
    seed.description,
    NULL
FROM (
    VALUES
        ('Push-Up', 'A bodyweight pushing exercise targeting the chest, triceps, and shoulders.'),
        ('Bench Press', 'A barbell pressing exercise primarily targeting the chest, with assistance from the triceps and shoulders.'),
        ('Incline Dumbbell Press', 'A dumbbell pressing exercise emphasizing the upper chest and engaging the triceps.'),
        ('Chest Fly', 'An isolation exercise targeting the chest using dumbbells.'),
        ('Shoulder Press', 'An overhead pressing exercise targeting the shoulders and triceps using dumbbells.'),
        ('Lateral Raise', 'An isolation exercise targeting the lateral deltoids using dumbbells.'),
        ('Bicep Curl', 'An isolation exercise targeting the biceps using dumbbells.'),
        ('Hammer Curl', 'A neutral-grip curl targeting the biceps and brachialis using dumbbells.'),
        ('Tricep Pushdown', 'A cable isolation exercise targeting the triceps.'),
        ('Pull-Up', 'A bodyweight pulling exercise targeting the back and biceps.'),
        ('Lat Pulldown', 'A cable pulling exercise targeting the latissimus dorsi and biceps.'),
        ('Seated Cable Row', 'A horizontal pulling exercise targeting the back and biceps.'),
        ('Squat', 'A compound lower-body exercise targeting the quadriceps and glutes.'),
        ('Goblet Squat', 'A squat variation holding a dumbbell in front of the chest, targeting the quadriceps and glutes.'),
        ('Lunges', 'A unilateral lower-body exercise targeting the quadriceps and glutes.'),
        ('Romanian Deadlift', 'A hip-hinge exercise targeting the hamstrings and glutes using a barbell.'),
        ('Leg Press', 'A machine-based compound exercise targeting the quadriceps and glutes.'),
        ('Leg Extension', 'A machine isolation exercise targeting the quadriceps.'),
        ('Leg Curl', 'A machine isolation exercise targeting the hamstrings.'),
        ('Calf Raise', 'An exercise targeting the calf muscles using bodyweight or a machine.'),
        ('Plank', 'An isometric bodyweight exercise targeting the core and improving trunk stability.'),
        ('Crunches', 'A bodyweight abdominal exercise targeting the rectus abdominis.'),
        ('Leg Raises', 'A bodyweight core exercise emphasizing the abdominal muscles.'),
        ('Mountain Climbers', 'A dynamic bodyweight exercise combining core engagement and cardiovascular conditioning.'),
        ('Burpees', 'A full-body bodyweight conditioning exercise combining a squat, plank, and jump.')
) AS seed(name, description)
WHERE NOT EXISTS (
    SELECT 1
    FROM exercises existing
    WHERE existing.user_id IS NULL
      AND LOWER(existing.name) = LOWER(seed.name)
);

COMMIT;
