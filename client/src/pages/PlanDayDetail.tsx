import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link, useParams } from 'react-router-dom';
import api from '../api/api';
import { replacePlanDayWorkout } from '../api/plans';
import WorkoutBuilder from '../components/WorkoutBuilder';
import { useToast } from '../components/toast/useToast';
import type { Exercise } from '../types/exercise';
import type { PlanDayDetail as PlanDayDetailResponse } from '../types/plan';
import type { ReplaceWorkoutRequest, WorkoutExerciseInput } from '../types/workout';
import { getApiErrorMessage, getApiFieldErrors } from '../utils/apiErrors';

const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const PlanDayDetail = () => {
  const { id, dayNumber: dayNumberParam } = useParams<{ id: string; dayNumber: string }>();
  const dayNumber = dayNumberParam ? Number(dayNumberParam) : NaN;
  const validParams = Boolean(id && isUuid(id) && Number.isSafeInteger(dayNumber) && dayNumber > 0);
  const routeKey = `${id ?? ''}/${dayNumberParam ?? ''}`;
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [exerciseLoading, setExerciseLoading] = useState(false);
  const [availableExercises, setAvailableExercises] = useState<Exercise[]>([]);
  const [exerciseError, setExerciseError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [refreshError, setRefreshError] = useState<{ routeKey: string; message: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [dayResult, setDayResult] = useState<{
    routeKey: string;
    detail: PlanDayDetailResponse;
  } | null>(null);
  const [errorResult, setErrorResult] = useState<{ routeKey: string; message: string } | null>(null);

  const detail = validParams && dayResult?.routeKey === routeKey ? dayResult.detail : null;
  const fetchError = errorResult?.routeKey === routeKey
    ? errorResult.message
    : !id
      ? 'Plan ID is missing.'
      : !isUuid(id)
        ? 'Plan ID is invalid.'
        : !Number.isSafeInteger(dayNumber) || dayNumber <= 0
          ? 'Day number must be a positive whole number.'
          : null;
  const loading = validParams && !detail && !fetchError;

  const refreshPlanDay = async () => {
    if (!id) return false;
    setRefreshing(true);
    try {
      const refreshed = await api.get<{ data: PlanDayDetailResponse }>(`/plans/${id}/days/${dayNumber}`);
      setDayResult({ routeKey, detail: refreshed.data.data });
      setRefreshError(null);
      return true;
    } catch (error) {
      const message = getApiErrorMessage(error, 'Workout was updated, but this day could not be refreshed.');
      setRefreshError({ routeKey, message });
      return false;
    } finally {
      setRefreshing(false);
    }
  };

  const startEditing = async () => {
    if (!detail?.plan.is_owner || !detail.workout || exerciseLoading || savingRef.current) return;
    setEditing(true);
    setEditError(null);
    setFieldErrors({});
    setExerciseError(null);
    setExerciseLoading(true);
    try {
      const { data } = await api.get<{ data: Exercise[] }>('/exercises');
      setAvailableExercises(data.data);
    } catch (error) {
      setExerciseError(getApiErrorMessage(error, 'Failed to load exercises. Please try again.'));
    } finally {
      setExerciseLoading(false);
    }
  };

  const saveWorkout = async (payload: { name: string; difficulty: 'easy' | 'medium' | 'hard'; exercises: WorkoutExerciseInput[] }): Promise<boolean> => {
    if (!id || !detail?.plan.is_owner || !detail.workout || savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    setEditError(null);
    setFieldErrors({});
    const request: ReplaceWorkoutRequest = {
      name: payload.name,
      difficulty: payload.difficulty,
      exercises: payload.exercises.map(({ exerciseId, sets }) => ({
        exerciseId,
        sets: sets.map(({ reps, weight }) => ({ reps, weight: weight ?? null })),
      })),
    };
    try {
      await replacePlanDayWorkout(id, dayNumber, request);
      setEditing(false);
      toast.success('Workout exercises updated for this plan day.');
      if (!(await refreshPlanDay())) {
        toast.error('The workout was saved, but the displayed day could not be refreshed.');
      }
      return true;
    } catch (error) {
      const apiErrors = getApiFieldErrors(error);
      const mapped = Object.fromEntries(apiErrors
        .filter(({ field }) => field === 'name' || field === 'difficulty' || /^exercises\.\d+\.sets\.\d+\.(reps|weight)$/.test(field))
        .map(({ field, message }) => [field, message]));
      setFieldErrors(mapped);
      const formError = apiErrors.find(({ field }) => !field || !Object.hasOwn(mapped, field));
      setEditError(formError?.message ?? (Object.keys(mapped).length ? null : getApiErrorMessage(error, 'Failed to update workout. Please try again.')));
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!validParams || !id) return;

    const controller = new AbortController();
    let active = true;

    const fetchPlanDay = async () => {
      try {
        const { data } = await api.get<{ data: PlanDayDetailResponse }>(
          `/plans/${id}/days/${dayNumber}`,
          { signal: controller.signal },
        );
        if (active) setDayResult({ routeKey, detail: data.data });
      } catch (error) {
        if (!active || controller.signal.aborted || axios.isCancel(error)) return;
        console.error('Failed to load plan day details', error);
        const message = axios.isAxiosError(error) && error.response?.status === 404
          ? 'This plan or scheduled day was not found.'
          : getApiErrorMessage(error, 'Failed to load this day. Please try again.');
        setErrorResult({ routeKey, message });
      }
    };

    fetchPlanDay();

    return () => {
      active = false;
      controller.abort();
    };
  }, [dayNumber, id, routeKey, validParams]);

  const backLink = id && isUuid(id) ? `/plans/${id}` : '/plans';
  const backLabel = backLink === '/plans' ? 'Back to Plans' : '← Back to Plan Schedule';

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-4xl py-12 text-center">
        <p role="status" aria-live="polite" className="text-sm text-text-secondary">
          Loading day details...
        </p>
      </div>
    );
  }

  if (fetchError || !detail) {
    return (
      <div className="mx-auto w-full max-w-4xl py-12 text-center">
        <div className="rounded-lg border border-border bg-surface px-6 py-10 shadow-xs">
          <h1 className="text-lg font-semibold text-error">Day unavailable</h1>
          <p role="alert" className="mt-2 text-sm text-text-secondary">
            {fetchError || 'Day details could not be loaded.'}
          </p>
          <Link
            to={backLink}
            className="mt-6 inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {backLabel}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8">
      <Link to={`/plans/${id}`} className="inline-flex text-sm font-medium text-primary hover:underline">
        ← Back to Plan Schedule
      </Link>

      {refreshError?.routeKey === routeKey && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-error/10 px-4 py-3 text-sm text-error" role="alert">
          <span>{refreshError.message} The workout save succeeded; the details shown may be out of date.</span>
          <button
            type="button"
            onClick={() => void refreshPlanDay()}
            disabled={refreshing}
            className="rounded-md border border-error px-3 py-1.5 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error disabled:cursor-not-allowed disabled:opacity-60"
          >
            {refreshing ? 'Refreshing…' : 'Retry refresh'}
          </button>
        </div>
      )}

      <header>
        <p className="text-sm font-medium text-text-secondary">{detail.plan.name}</p>
        <h1 className="mt-1 text-2xl font-semibold text-text sm:text-3xl">
          Day {detail.day_number}
        </h1>
      </header>

      {detail.is_rest_day ? (
        <section className="rounded-lg border border-border bg-surface px-6 py-8 text-center">
          <h2 className="text-base font-semibold text-text">Rest day</h2>
          <p className="mt-2 text-sm text-text-secondary">
            No workout is scheduled for this day. Take time to rest and recover.
          </p>
        </section>
      ) : detail.workout ? (
        <div className="space-y-4">
          <header className="rounded-lg border border-border bg-surface p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold text-text">{detail.workout.name}</h2>
              <span className="inline-flex items-center rounded-full border border-border bg-background px-3 py-1 text-xs font-medium capitalize text-text-secondary">
                {detail.workout.difficulty}
              </span>
              </div>
              {detail.plan.is_owner && !editing && (
                <button type="button" onClick={startEditing} disabled={exerciseLoading || saving} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
                  {exerciseLoading ? 'Loading exercises...' : 'Edit exercises'}
                </button>
              )}
            </div>
          </header>

          {editing && detail.plan.is_owner && (
            <WorkoutBuilder
              key={`plan-day-${detail.workout.id}`}
              availableExercises={availableExercises}
              exerciseLoading={exerciseLoading}
              exerciseError={exerciseError}
              initialValues={{
                name: detail.workout.name,
                difficulty: detail.workout.difficulty,
                exercises: detail.workout.exercises.map((exercise) => ({
                  exerciseId: exercise.id,
                  exerciseName: exercise.name,
                  sets: exercise.sets.map(({ reps, weight }) => ({ reps, weight: weight === null ? null : Number(weight) })),
                })),
              }}
              onSubmit={saveWorkout}
              error={editError}
              fieldErrors={fieldErrors}
              onClearFieldError={(field) => {
                setFieldErrors((previous) => { const next = { ...previous }; delete next[field]; return next; });
                setEditError(null);
              }}
              onClearIndexedFieldErrors={() => {
                setFieldErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([field]) => !/^exercises\.\d+\.sets\.\d+\.(reps|weight)$/.test(field))));
                setEditError(null);
              }}
              loading={exerciseLoading || saving}
              loadingLabel="Saving workout..."
              submitLabel="Save workout"
              title="Edit exercises for this plan day"
              description="Changes create a plan-specific workout and leave other plans unchanged."
              onCancel={() => { if (!savingRef.current) { setEditing(false); setEditError(null); setFieldErrors({}); } }}
            />
          )}

          {!editing && <section aria-labelledby="plan-day-exercises-heading" className="space-y-4">
            <h2 id="plan-day-exercises-heading" className="text-xl font-semibold text-text">
              Exercises &amp; Planned Sets ({detail.workout.exercises.length})
            </h2>

            {detail.workout.exercises.length === 0 ? (
              <div className="rounded-lg border border-border bg-surface px-6 py-8 text-center">
                <p className="text-sm text-text-secondary">
                  No exercises have been added to this workout yet.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {detail.workout.exercises.map((exercise) => (
                  <article
                    key={exercise.workoutExerciseId}
                    className="space-y-4 rounded-lg border border-border bg-surface p-5 shadow-xs sm:p-6"
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-light text-sm font-semibold text-primary">
                        {exercise.position}
                      </span>
                      <div>
                        <h3 className="text-base font-semibold text-text">{exercise.name}</h3>
                        {exercise.description && (
                          <p className="mt-1 text-sm text-text-secondary">{exercise.description}</p>
                        )}
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-border text-xs font-medium text-text-secondary">
                            <th scope="col" className="pb-2.5 font-medium">Set</th>
                            <th scope="col" className="pb-2.5 font-medium">Reps</th>
                            <th scope="col" className="pb-2.5 font-medium">Weight</th>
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
      ) : (
        <p role="alert" className="rounded-md bg-error/15 px-4 py-3 text-sm text-error">
          No workout details are available for this day.
        </p>
      )}
    </div>
  );
};

export default PlanDayDetail;
