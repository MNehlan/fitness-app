import { useState, useId } from "react";
import type React from "react";
import type { Exercise } from "../types/exercise";
import type { Difficulty, WorkoutExerciseInput, WorkoutSetInput } from "../types/workout";

interface WorkoutBuilderProps {
  availableExercises: Exercise[];
  exerciseLoading?: boolean;
  exerciseError?: string | null;
  onSubmit: (payload: { name: string; difficulty: Difficulty; exercises: WorkoutExerciseInput[] }) => Promise<boolean>;
  error: string | null;
  loading: boolean;
  loadingLabel?: string;
  submitLabel?: string;
  title?: string;
  description?: string;
}

interface SelectedExerciseBuilder {
  exerciseId: string;
  exerciseName: string;
  sets: (WorkoutSetInput & { clientId: string })[];
}

const createSet = (reps: number, weight: number | null) => ({
  clientId: crypto.randomUUID(),
  reps,
  weight,
});

const WorkoutBuilder = ({
  availableExercises,
  exerciseLoading = false,
  exerciseError = null,
  onSubmit,
  error,
  loading,
  loadingLabel = "Creating workout...",
  submitLabel = "Create workout",
  title = "Create a custom workout",
  description = "Build a new workout routine with custom exercises and planned sets.",
}: WorkoutBuilderProps) => {
  const id = useId();
  const nameId = `${id}-name`;
  const difficultyId = `${id}-difficulty`;

  const [name, setName] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [selectedExerciseId, setSelectedExerciseId] = useState("");
  const [selectedExercises, setSelectedExercises] = useState<SelectedExerciseBuilder[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);

  const availableForSelection = availableExercises.filter(
    (ex) => !selectedExercises.some((sel) => sel.exerciseId === ex.id)
  );

  const handleAddExercise = () => {
    if (!selectedExerciseId) return;
    const exercise = availableExercises.find((ex) => ex.id === selectedExerciseId);
    if (!exercise) return;

    setSelectedExercises((prev) => [
      ...prev,
      {
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        sets: [createSet(10, null)],
      },
    ]);
    setSelectedExerciseId("");
    setValidationError(null);
  };

  const handleRemoveExercise = (index: number) => {
    setSelectedExercises((prev) => prev.filter((_, i) => i !== index));
  };

  const handleMoveExercise = (index: number, direction: "up" | "down") => {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= selectedExercises.length) return;

    setSelectedExercises((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIndex];
      copy[targetIndex] = temp;
      return copy;
    });
  };

  const handleAddSet = (exerciseIndex: number) => {
    setSelectedExercises((prev) => {
      const copy = [...prev];
      const ex = copy[exerciseIndex];
      const lastSet = ex.sets[ex.sets.length - 1];
      const newReps = lastSet ? lastSet.reps : 10;
      const newWeight = lastSet ? lastSet.weight : null;

      copy[exerciseIndex] = {
        ...ex,
        sets: [...ex.sets, createSet(newReps, newWeight ?? null)],
      };
      return copy;
    });
  };

  const handleRemoveSet = (exerciseIndex: number, setIndex: number) => {
    setSelectedExercises((prev) => {
      const copy = [...prev];
      const ex = copy[exerciseIndex];
      if (ex.sets.length <= 1) return prev;

      copy[exerciseIndex] = {
        ...ex,
        sets: ex.sets.filter((_, i) => i !== setIndex),
      };
      return copy;
    });
  };

  const handleSetChange = (
    exerciseIndex: number,
    setIndex: number,
    field: "reps" | "weight",
    value: string
  ) => {
    setSelectedExercises((prev) => {
      const copy = [...prev];
      const ex = copy[exerciseIndex];
      const sets = [...ex.sets];

      if (field === "reps") {
        const parsed = value === "" ? NaN : Number(value);
        sets[setIndex] = {
          ...sets[setIndex],
          reps: isNaN(parsed) ? 0 : parsed,
        };
      } else {
        if (value === "") {
          sets[setIndex] = { ...sets[setIndex], weight: null };
        } else {
          const parsed = Number(value);
          sets[setIndex] = {
            ...sets[setIndex],
            weight: parsed,
          };
        }
      }

      copy[exerciseIndex] = { ...ex, sets };
      return copy;
    });
  };

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setValidationError(null);

    if (!name.trim()) {
      setValidationError("Workout name is required.");
      return;
    }

    if (selectedExercises.length === 0) {
      setValidationError("At least one exercise must be added to the workout.");
      return;
    }

    for (const [, ex] of selectedExercises.entries()) {
      if (ex.sets.length === 0) {
        setValidationError(`Exercise "${ex.exerciseName}" must have at least one set.`);
        return;
      }
      for (const [setIdx, set] of ex.sets.entries()) {
        if (!Number.isInteger(set.reps) || set.reps <= 0) {
          setValidationError(`Exercise "${ex.exerciseName}" set #${setIdx + 1} reps must be a positive whole number.`);
          return;
        }
        if (set.weight !== null && set.weight !== undefined && (!Number.isFinite(set.weight) || set.weight < 0)) {
          setValidationError(`Exercise "${ex.exerciseName}" set #${setIdx + 1} weight must be a finite number greater than or equal to 0.`);
          return;
        }
      }
    }

    const payloadExercises: WorkoutExerciseInput[] = selectedExercises.map((ex) => ({
      exerciseId: ex.exerciseId,
      sets: ex.sets.map((s) => ({
        reps: s.reps,
        weight: s.weight ?? null,
      })),
    }));

    const succeeded = await onSubmit({
      name: name.trim(),
      difficulty,
      exercises: payloadExercises,
    });
    if (succeeded) {
      setName("");
      setDifficulty("medium");
      setSelectedExerciseId("");
      setSelectedExercises([]);
    }
  };

  return (
    <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
      <header className="mb-5">
        <h2 className="text-lg font-semibold text-text">{title}</h2>
        <p className="mt-1 text-sm leading-6 text-text-secondary">{description}</p>
      </header>

      {(error || validationError) && (
        <p role="alert" className="mb-4 rounded-md bg-error/15 px-3 py-2 text-sm text-error">
          {validationError || error}
        </p>
      )}

      <form className="space-y-6" onSubmit={handleSubmit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={nameId} className="mb-1.5 block text-sm font-medium text-text">
              Name <span aria-hidden="true">*</span>
            </label>
            <input
              id={nameId}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="e.g. Upper Body Strength"
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25"
            />
          </div>

          <div>
            <label htmlFor={difficultyId} className="mb-1.5 block text-sm font-medium text-text">
              Difficulty <span aria-hidden="true">*</span>
            </label>
            <select
              id={difficultyId}
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as Difficulty)}
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25"
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-background p-4 sm:p-5">
          <h3 className="text-sm font-semibold text-text">Add Exercises</h3>
          <p className="mt-1 text-xs text-text-secondary">
            Select exercises from your library to include in this workout routine.
          </p>

          {availableExercises.length === 0 && (
            <p className="mt-3 rounded-md border border-border bg-surface px-3 py-3 text-sm text-text-secondary">
              {exerciseError || (exerciseLoading ? "Loading exercises..." : "No exercises are available in the exercise library.")}
            </p>
          )}

          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
            <select
              value={selectedExerciseId}
              onChange={(e) => setSelectedExerciseId(e.target.value)}
              aria-label="Select exercise to add"
              className="flex-1 rounded-md border border-border bg-surface px-3 py-2.5 text-sm text-text outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25"
            >
              <option value="">-- Choose an exercise --</option>
              {availableForSelection.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddExercise}
              disabled={!selectedExerciseId}
              className="rounded-md bg-secondary px-4 py-2.5 text-sm font-medium text-text transition hover:bg-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              Add Exercise
            </button>
          </div>
        </div>

        {selectedExercises.length > 0 && (
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-text">Selected Exercises & Sets</h3>
            {selectedExercises.map((ex, exIdx) => (
              <div
                key={ex.exerciseId}
                className="rounded-lg border border-border bg-surface p-4 sm:p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-light text-xs font-semibold text-primary">
                      {exIdx + 1}
                    </span>
                    <h4 className="font-semibold text-text">{ex.exerciseName}</h4>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleMoveExercise(exIdx, "up")}
                      disabled={exIdx === 0}
                      aria-label={`Move ${ex.exerciseName} up`}
                      className="min-h-11 rounded-md border border-border px-3 py-2 text-xs font-medium text-text hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-40"
                    >
                      ↑ Move Up
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveExercise(exIdx, "down")}
                      disabled={exIdx === selectedExercises.length - 1}
                      aria-label={`Move ${ex.exerciseName} down`}
                      className="min-h-11 rounded-md border border-border px-3 py-2 text-xs font-medium text-text hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-40"
                    >
                      ↓ Move Down
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveExercise(exIdx)}
                      aria-label={`Remove ${ex.exerciseName} from workout`}
                      className="min-h-11 rounded-md border border-error/50 px-3 py-2 text-xs font-medium text-error hover:bg-error/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <div className="mt-4 space-y-3">
                  <div className="grid grid-cols-12 gap-2 text-xs font-medium text-text-secondary">
                    <div className="col-span-2 sm:col-span-1">Set</div>
                    <div className="col-span-4 sm:col-span-5">Reps *</div>
                    <div className="col-span-4 sm:col-span-5">Weight (kg)</div>
                    <div className="col-span-2 sm:col-span-1"></div>
                  </div>

                  {ex.sets.map((set, setIdx) => (
                    <div key={set.clientId} className="grid grid-cols-12 items-center gap-2">
                      <div className="col-span-2 sm:col-span-1 text-sm font-medium text-text">
                        #{setIdx + 1}
                      </div>
                      <div className="col-span-4 sm:col-span-5">
                        <input
                          type="number"
                          step="any"
                          value={set.reps}
                          onChange={(e) => handleSetChange(exIdx, setIdx, "reps", e.target.value)}
                          aria-label={`Set ${setIdx + 1} reps for ${ex.exerciseName}`}
                          className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm text-text outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-5">
                        <input
                          type="number"
                          step="any"
                          value={set.weight ?? ""}
                          onChange={(e) => handleSetChange(exIdx, setIdx, "weight", e.target.value)}
                          aria-label={`Set ${setIdx + 1} weight for ${ex.exerciseName}`}
                          placeholder="Optional"
                          className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm text-text outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25"
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-1 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveSet(exIdx, setIdx)}
                          disabled={ex.sets.length <= 1}
                          aria-label={`Remove set ${setIdx + 1} from ${ex.exerciseName}`}
                          className="min-h-11 min-w-11 rounded p-2 text-xs text-error hover:bg-error/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error disabled:opacity-30"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => handleAddSet(exIdx)}
                      className="min-h-11 rounded-md border border-border px-3 py-2 text-xs font-medium text-text hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      + Add Set
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {loading ? loadingLabel : submitLabel}
        </button>
      </form>
    </section>
  );
};

export default WorkoutBuilder;
