import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import api, { replaceWorkout } from '../api/api';
import WorkoutBuilder from '../components/WorkoutBuilder';
import { useToast } from '../components/toast/useToast';
import type { Exercise } from '../types/exercise';
import type { ReplaceWorkoutRequest, WorkoutDetailResponse, WorkoutExerciseInput } from '../types/workout';
import { getApiErrorMessage, getApiFieldErrors } from '../utils/apiErrors';


const WorkoutDetail = () => {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
    
  const [workoutResult, setWorkoutResult] = useState<{
    id: string;
    workout: WorkoutDetailResponse;
  } | null>(null);
  const [fetchErrorResult, setFetchErrorResult] = useState<{ id: string; message: string } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const editLoadingRef = useRef(false);
  const savingRef = useRef(false);
  const [availableExercises, setAvailableExercises] = useState<Exercise[]>([]);
  const [editError, setEditError] = useState<string | null>(null);
  const [editFieldErrors, setEditFieldErrors] = useState<Record<string, string>>({});
  const workout = id && workoutResult?.id === id ? workoutResult.workout : null;
  const editing = Boolean(workout && editingId === workout.id);
  const fetchError = id && fetchErrorResult?.id === id
    ? fetchErrorResult.message
    : !id ? 'Workout ID is missing.' : null;
  const loading = Boolean(id) && !workout && !fetchError;

  const startEditing = async () => {
    if (!workout?.is_owner || editLoadingRef.current || savingRef.current || !id) return;
    const workoutId = id;
    editLoadingRef.current = true;
    setEditLoading(true);
    setEditError(null);
    setEditFieldErrors({});
    try {
      const { data } = await api.get<{ data: Exercise[] }>('/exercises');
      setAvailableExercises(data.data);
      setEditingId(workoutId);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Failed to load exercises. Please try again.'));
    } finally {
      editLoadingRef.current = false;
      setEditLoading(false);
    }
  };

  const cancelEditing = () => {
    if (savingRef.current) return;
    setEditingId(null);
    setEditError(null);
    setEditFieldErrors({});
  };

  const saveWorkout = async (payload: { name: string; difficulty: 'easy' | 'medium' | 'hard'; exercises: WorkoutExerciseInput[] }): Promise<boolean> => {
    if (!id || !workout?.is_owner || savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    setEditError(null);
    setEditFieldErrors({});
    try {
      const request: ReplaceWorkoutRequest = {
        name: payload.name,
        difficulty: payload.difficulty,
        exercises: payload.exercises.map(({ exerciseId, sets }) => ({
          exerciseId,
          sets: sets.map(({ reps, weight }) => ({ reps, weight: weight ?? null })),
        })),
      };
      const { data } = await replaceWorkout(id, request);
      setWorkoutResult({ id, workout: data.data });
      setEditingId(null);
      toast.success('Workout updated successfully.');
      return true;
    } catch (error) {
      const apiErrors = getApiFieldErrors(error);
      const mappedErrors = Object.fromEntries(apiErrors
        .filter(({ field }) => field === 'name' || field === 'difficulty' || /^exercises\.\d+\.sets\.\d+\.(reps|weight)$/.test(field))
        .map(({ field, message }) => [field, message]));
      setEditFieldErrors(mappedErrors);
      const formError = apiErrors.find(({ field }) => !field || !Object.hasOwn(mappedErrors, field));
      setEditError(formError?.message ?? (Object.keys(mappedErrors).length
        ? null
        : getApiErrorMessage(error, 'Failed to update workout. Please try again.')));
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    if (!id) return () => { active = false; controller.abort(); };

    const fetchWorkoutDetail = async () => {
      try {
        const { data } = await api.get<{ data: WorkoutDetailResponse }>(`/workouts/${id}`, { signal: controller.signal });
        if (active) setWorkoutResult({ id, workout: data.data });
      } catch (error) {
        if (!active || controller.signal.aborted || axios.isCancel(error)) return;
        console.error('Failed to fetch workout details', error);
        if (axios.isAxiosError(error) && error.response?.status === 404) {
          setFetchErrorResult({ id, message: 'Workout not found.' });
        } else {
          setFetchErrorResult({
            id,
            message: getApiErrorMessage(error, 'Failed to load workout details. Please check your connection and try again.'),
          });
        }
      }
    };

    fetchWorkoutDetail();
    return () => {
      active = false;
      controller.abort();
    };
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-4xl py-12 text-center">
        <p role="status" aria-live="polite" className="text-sm text-text-secondary">
          Loading workout details...
        </p>
      </div>
    );
  }

  if (fetchError || !workout) {
    return (
      <div className="mx-auto w-full max-w-4xl py-12 text-center">
        <div className="rounded-lg border border-border bg-surface px-6 py-10 shadow-xs">
          <h2 className="text-lg font-semibold text-error">Workout unavailable</h2>
          <p className="mt-2 text-sm text-text-secondary">{fetchError || 'Workout not found.'}</p>
          <div className="mt-6">
            <Link
              to="/workouts"
              className="inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition hover:bg-primary-hover"
            >
              Back to Workouts
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8">
      <div>
        <Link
          to="/workouts"
          className="inline-flex items-center text-sm font-medium text-primary hover:underline"
        >
          ← Back to Workouts
        </Link>
      </div>

      <header className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-border bg-surface p-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold text-text sm:text-3xl">{workout.name}</h1>
            <span className="inline-flex items-center rounded-full bg-background px-3 py-1 text-xs font-medium capitalize text-text-secondary border border-border">
              {workout.difficulty}
            </span>
          </div>
          <p className="mt-2 text-xs text-text-secondary">
            Created on {new Date(workout.created_at).toLocaleDateString()}
          </p>
        </div>
        {workout.is_owner && !editing && (
          <button type="button" onClick={startEditing} disabled={editLoading} className="rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-60">
            {editLoading ? 'Loading exercises...' : 'Edit workout'}
          </button>
        )}
      </header>

      {editing && workout.is_owner && (
        <WorkoutBuilder
          key={`edit-${workout.id}`}
          availableExercises={availableExercises}
          initialValues={{
            name: workout.name,
            difficulty: workout.difficulty,
            exercises: workout.exercises.map((exercise) => ({
              exerciseId: exercise.id,
              exerciseName: availableExercises.find((item) => item.id === exercise.id)?.name ?? exercise.name,
              sets: exercise.sets.map(({ reps, weight }) => ({ reps, weight: weight === null ? null : Number(weight) })),
            })),
          }}
          onSubmit={saveWorkout}
          error={editError}
          fieldErrors={editFieldErrors}
          onClearFieldError={(field) => {
            setEditFieldErrors((previous) => { const next = { ...previous }; delete next[field]; return next; });
            setEditError(null);
          }}
          onClearIndexedFieldErrors={() => {
            setEditFieldErrors((previous) => Object.fromEntries(
              Object.entries(previous).filter(([field]) => !/^exercises\.\d+\.sets\.\d+\.(reps|weight)$/.test(field)),
            ));
            setEditError(null);
          }}
          loading={editLoading || saving}
          loadingLabel="Saving workout..."
          submitLabel="Save workout"
          title="Edit workout"
          description="Update the workout details, exercises, order, and planned sets."
          onCancel={cancelEditing}
        />
      )}

      {!editing && <section aria-labelledby="workout-exercises-heading" className="space-y-4">
        <h2 id="workout-exercises-heading" className="text-xl font-semibold text-text">
          Exercises & Planned Sets ({workout.exercises.length})
        </h2>

        {workout.exercises.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface px-6 py-8 text-center">
            <p className="text-sm text-text-secondary">No exercises have been added to this workout yet.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {workout.exercises.map((exercise) => (
              <article
                key={exercise.workoutExerciseId}
                className="rounded-lg border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-light text-sm font-semibold text-primary">
                      {exercise.position}
                    </span>
                    <div>
                      <h3 className="text-base font-semibold text-text">{exercise.name}</h3>
                      {exercise.description && (
                        <p className="mt-1 text-sm text-text-secondary">{exercise.description}</p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-border text-xs font-medium text-text-secondary">
                        <th className="pb-2.5 font-medium">Set</th>
                        <th className="pb-2.5 font-medium">Reps</th>
                        <th className="pb-2.5 font-medium">Weight</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {exercise.sets.map((set) => (
                        <tr key={set.id}>
                          <td className="py-2.5 font-medium text-text">#{set.set_number}</td>
                          <td className="py-2.5 text-text">{set.reps} reps</td>
                          <td className="py-2.5 text-text-secondary">
                            {set.weight !== null ? `${set.weight} kg` : 'Not specified'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>}
    </div>
  );
};

export default WorkoutDetail;
