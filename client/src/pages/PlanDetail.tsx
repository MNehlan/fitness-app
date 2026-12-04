import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import api from "../api/api";
import { copyPlan } from "../api/plans";
import useAuth from "../context/useAuth";
import PlanEditForm from "../components/PlanEditForm";
import { useToast } from "../components/toast/useToast";
import type {
  PlanDetail as PlanDetailResponse,
  ScheduledWorkout,
  ScheduleWorkoutsRequest,
  UpdatePlanRequest,
  UpdatedPlan,
} from "../types/plan";
import type { Workout } from "../types/workout";
import { getApiErrorMessage, getApiFieldErrors } from "../utils/apiErrors";

type ScheduleEditor = {
  dayNumber: number;
  mode: "add" | "move";
};

const PlanDetail = () => {
  const { id } = useParams<{ id: string }>();
  const { user, loading: authLoading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [updating, setUpdating] = useState(false);
  const updatingRef = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const [copying, setCopying] = useState(false);
  const copyingRef = useRef(false);
  const deletingRef = useRef(false);
  const [schedulePending, setSchedulePending] = useState(false);
  const schedulePendingRef = useRef(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [scheduleEditor, setScheduleEditor] = useState<ScheduleEditor | null>(null);
  const [selectedWorkoutId, setSelectedWorkoutId] = useState("");
  const [destinationDay, setDestinationDay] = useState("");
  const [workoutsResult, setWorkoutsResult] = useState<{
    planId: string;
    workouts: Workout[];
    error: string | null;
  } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateFieldErrors, setUpdateFieldErrors] = useState<
    Record<string, string>
  >({});
  const [planResult, setPlanResult] = useState<{
    id: string;
    plan: PlanDetailResponse;
  } | null>(null);
  const [planErrorResult, setPlanErrorResult] = useState<{
    id: string;
    message: string;
  } | null>(null);

  const plan = id && planResult?.id === id ? planResult.plan : null;
  const planError =
    id && planErrorResult?.id === id
      ? planErrorResult.message
      : !id
        ? "Plan ID is missing."
        : null;
  const planLoading = Boolean(id) && !plan && !planError;
  const scheduleBusy = schedulePending || updating || deleting;
  const currentWorkoutsResult =
    id && workoutsResult?.planId === id ? workoutsResult : null;
  const workouts = currentWorkoutsResult?.workouts ?? [];
  const workoutsError = currentWorkoutsResult?.error ?? null;
  const workoutsLoading = Boolean(plan?.is_owner) && !currentWorkoutsResult;

  useEffect(() => {
    if (!id || !plan?.is_owner) return;

    const controller = new AbortController();
    let active = true;
    const fetchWorkouts = async () => {
      try {
        const { data } = await api.get<{ data: Workout[] }>("/workouts", {
          signal: controller.signal,
        });
        if (active) {
          setWorkoutsResult({ planId: id, workouts: data.data, error: null });
        }
      } catch (error) {
        if (!active || controller.signal.aborted || axios.isCancel(error)) return;
        console.error("Failed to load workouts for plan scheduling", error);
        setWorkoutsResult({
          planId: id,
          workouts: [],
          error: getApiErrorMessage(
            error,
            "Failed to load available workouts. Please try again.",
          ),
        });
      }
    };

    void fetchWorkouts();
    return () => {
      active = false;
      controller.abort();
    };
  }, [id, plan?.is_owner]);

  const startEditing = () => {
    if (!plan?.is_owner || updatingRef.current || deletingRef.current || schedulePendingRef.current) return;
    setUpdateError(null);
    setUpdateFieldErrors({});
    setEditing(true);
  };

  const cancelEditing = () => {
    if (updatingRef.current) return;
    setEditing(false);
    setUpdateError(null);
    setUpdateFieldErrors({});
  };

  const updatePlan = async (values: UpdatePlanRequest): Promise<boolean> => {
    if (!id || !plan?.is_owner || updatingRef.current || deletingRef.current || schedulePendingRef.current)
      return false;
    updatingRef.current = true;
    setUpdating(true);
    setUpdateError(null);
    setUpdateFieldErrors({});

    try {
      const { data } = await api.patch<{ data: UpdatedPlan }>(
        `/plans/${id}`,
        values,
      );
      const updatedPlan = data.data;
      setPlanResult((current) =>
        current?.id === id
          ? { ...current, plan: { ...current.plan, ...updatedPlan } }
          : current,
      );
      setEditing(false);
      toast.success("Plan updated successfully.");

      try {
        const refreshed = await api.get<{ data: PlanDetailResponse }>(
          `/plans/${id}`,
        );
        setPlanResult((current) =>
          current?.id === id ? { id, plan: refreshed.data.data } : current,
        );
      } catch (refreshError) {
        console.error(
          "Plan updated, but failed to refresh its schedule",
          refreshError,
        );
        toast.error(
          getApiErrorMessage(
            refreshError,
            "Plan was updated, but its schedule could not be refreshed.",
          ),
        );
      }
      return true;
    } catch (error) {
      console.error("Failed to update plan", error);
      const apiErrors = getApiFieldErrors(error);
      const fields = ["name", "description", "duration_days"];
      const mappedErrors = Object.fromEntries(
        apiErrors
          .filter(({ field }) => fields.includes(field))
          .map(({ field, message }) => [field, message]),
      );
      setUpdateFieldErrors(mappedErrors);
      const formError = apiErrors.find(
        ({ field }) => !field || !Object.hasOwn(mappedErrors, field),
      );
      setUpdateError(
        formError?.message ??
          (Object.keys(mappedErrors).length
            ? null
            : getApiErrorMessage(
                error,
                "Failed to update plan. Please try again.",
              )),
      );
      return false;
    } finally {
      updatingRef.current = false;
      setUpdating(false);
    }
  };

  const deletePlan = async () => {
    if (!id || !plan?.is_owner || deletingRef.current || updatingRef.current || schedulePendingRef.current)
      return;

    deletingRef.current = true;
    setDeleting(true);
    setDeleteError(null);

    try {
      await api.delete(`/plans/${id}`);
      toast.success("Plan deleted successfully.");
      navigate("/plans");
    } catch (error) {
      console.error("Failed to delete plan", error);
      setDeleteError(
        getApiErrorMessage(error, "Failed to delete plan. Please try again."),
      );
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const handleCopyPlan = async () => {
    if (!id || !user || plan?.is_owner !== false || copyingRef.current) return;
    copyingRef.current = true;
    setCopying(true);
    try {
      const response = await copyPlan(id);
      toast.success("Plan copied successfully.");
      navigate(`/plans/${response.data.data.id}`);
    } catch (error) {
      console.error("Failed to copy plan", error);
      toast.error(getApiErrorMessage(error, "Failed to copy plan. Please try again."));
    } finally {
      copyingRef.current = false;
      setCopying(false);
    }
  };

  const openScheduleEditor = (dayNumber: number, mode: ScheduleEditor["mode"]) => {
    if (!plan?.is_owner || scheduleBusy) return;
    setScheduleError(null);
    setSelectedWorkoutId("");
    setDestinationDay("");
    setScheduleEditor({ dayNumber, mode });
  };

  const cancelScheduleEditor = () => {
    if (scheduleBusy) return;
    setScheduleEditor(null);
    setScheduleError(null);
  };

  const runScheduleMutation = async (
    request: () => Promise<unknown>,
    successMessage: string,
  ) => {
    if (!id || !plan?.is_owner || schedulePendingRef.current || updatingRef.current || deletingRef.current) return;

    schedulePendingRef.current = true;
    setSchedulePending(true);
    setScheduleError(null);

    try {
      await request();
      setScheduleEditor(null);
      toast.success(successMessage);

      try {
        const refreshed = await api.get<{ data: PlanDetailResponse }>("/plans/" + id);
        setPlanResult((current) =>
          current?.id === id ? { id, plan: refreshed.data.data } : current,
        );
      } catch (refreshError) {
        console.error("Schedule change succeeded, but failed to refresh the plan", refreshError);
        toast.error(
          "Schedule change succeeded, but the schedule could not be refreshed. Reload this page to see the latest schedule.",
        );
      }
    } catch (error) {
      console.error("Failed to update plan schedule", error);
      const fieldErrors = getApiFieldErrors(error);
      setScheduleError(
        fieldErrors.length
          ? fieldErrors.map(({ message }) => message).join(" ")
          : getApiErrorMessage(error, "Failed to update the schedule. Please try again."),
      );
    } finally {
      schedulePendingRef.current = false;
      setSchedulePending(false);
    }
  };

  const scheduleWorkout = async (dayNumber: number) => {
    if (!selectedWorkoutId) {
      setScheduleError("Choose a workout to schedule.");
      return;
    }
    const payload: ScheduleWorkoutsRequest = {
      workouts: [{ workout_id: selectedWorkoutId, day_number: dayNumber }],
    };
    await runScheduleMutation(
      () => api.post<{ data: ScheduledWorkout[] }>("/plans/" + id + "/workouts", payload),
      "Workout scheduled successfully.",
    );
  };

  const moveScheduledWorkout = async (planWorkoutId: string) => {
    const dayNumber = Number(destinationDay);
    if (!plan || !Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > plan.duration_days) {
      setScheduleError("Choose an empty day within this plan's duration.");
      return;
    }
    await runScheduleMutation(
      () => api.patch<{ data: ScheduledWorkout }>(
        "/plans/" + id + "/workouts/" + planWorkoutId,
        { day_number: dayNumber },
      ),
      "Workout moved successfully.",
    );
  };

  const removeScheduledWorkout = async (planWorkoutId: string) => {
    await runScheduleMutation(
      () => api.delete<{ data: ScheduledWorkout }>(
        "/plans/" + id + "/workouts/" + planWorkoutId,
      ),
      "Workout removed from plan successfully.",
    );
  };

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    if (!id) return () => controller.abort();

    const fetchPlan = async () => {
      try {
        const { data } = await api.get<{ data: PlanDetailResponse }>(
          `/plans/${id}`,
          {
            signal: controller.signal,
          },
        );
        if (active) setPlanResult({ id, plan: data.data });
      } catch (error) {
        if (!active || controller.signal.aborted || axios.isCancel(error))
          return;
        console.error("Failed to load plan details", error);
        setPlanErrorResult({
          id,
          message: getApiErrorMessage(
            error,
            "Failed to load plan details. Please try again.",
          ),
        });
      }
    };

    fetchPlan();

    return () => {
      active = false;
      controller.abort();
    };
  }, [id]);

  if (planLoading) {
    return (
      <div className="mx-auto w-full max-w-5xl py-12 text-center">
        <p
          role="status"
          aria-live="polite"
          className="text-sm text-text-secondary"
        >
          Loading plan details...
        </p>
      </div>
    );
  }

  if (planError || !plan) {
    return (
      <div className="mx-auto w-full max-w-5xl py-12 text-center">
        <div className="rounded-lg border border-border bg-surface px-6 py-10">
          <h1 className="text-lg font-semibold text-error">Plan unavailable</h1>
          <p role="alert" className="mt-2 text-sm text-text-secondary">
            {planError || "Plan not found."}
          </p>
          <Link
            to="/plans"
            className="mt-6 inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Back to Plans
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8">
      <div>
        <Link
          to="/plans"
          className="text-sm font-medium text-primary hover:underline"
        >
          ← Back to Plans
        </Link>
      </div>

      {editing ? (
        <PlanEditForm
          key={`${plan.id}-${editing}`}
          initialValues={{
            name: plan.name,
            description: plan.description ?? "",
            duration_days: plan.duration_days,
          }}
          onSubmit={updatePlan}
          onCancel={cancelEditing}
          error={updateError}
          fieldErrors={updateFieldErrors}
          onClearFieldError={(field) => {
            setUpdateFieldErrors((previous) => ({ ...previous, [field]: "" }));
            setUpdateError(null);
          }}
          loading={updating}
        />
      ) : (
        <header className="rounded-lg border border-border bg-surface p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <h1 className="text-2xl font-semibold text-text sm:text-3xl">
              {plan.name}
            </h1>
            {plan.is_owner === true && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={startEditing}
                  disabled={deleting || schedulePending}
                  className="rounded-md border border-border px-4 py-2 text-sm font-medium text-text transition hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={deletePlan}
                  disabled={deleting || updating || schedulePending}
                  className="rounded-md border border-error px-4 py-2 text-sm font-medium text-error transition hover:bg-error/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {deleting ? "Deleting..." : "Delete"}
                </button>
              </div>
            )}
            {plan.is_owner === false && !authLoading && (user ? (
              <button
                type="button"
                onClick={() => void handleCopyPlan()}
                disabled={copying}
                className="rounded-md border border-primary px-4 py-2 text-sm font-medium text-primary transition hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
              >
                {copying ? "Copying..." : "Copy to my plans"}
              </button>
            ) : (
              <div className="space-y-1 text-sm">
                <p className="text-text-secondary">Log in to copy this plan.</p>
                <Link to="/login" state={{ from: location }} className="font-medium text-primary hover:underline">
                  Log in to copy
                </Link>
              </div>
            ))}
          </div>
          {deleteError && (
            <p role="alert" className="mt-4 rounded-md bg-error/10 px-3 py-2 text-sm text-error">
              {deleteError}
            </p>
          )}
          {plan.description && (
            <p className="mt-3 max-w-3xl whitespace-pre-wrap text-sm leading-6 text-text-secondary">
              {plan.description}
            </p>
          )}
          <dl className="mt-5 text-sm">
            <div>
              <dt className="inline text-text-secondary">Duration: </dt>
              <dd className="inline font-medium text-text">
                {plan.duration_days} {plan.duration_days === 1 ? "day" : "days"}
              </dd>
            </div>
          </dl>
        </header>
      )}

      <section aria-labelledby="plan-schedule-heading" className="space-y-4">
        <div>
          <h2
            id="plan-schedule-heading"
            className="text-xl font-semibold text-text"
          >
            Schedule
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            Select a day to view its workout details.
          </p>
        </div>

        {scheduleError && (
          <p role="alert" className="rounded-md bg-error/10 px-3 py-2 text-sm text-error">
            {scheduleError}
          </p>
        )}

        {plan.days.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface px-6 py-8 text-center">
            <p className="text-sm text-text-secondary">
              This plan has no scheduled days.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {plan.days.map((day) => {
              const editor =
                scheduleEditor?.dayNumber === day.day_number ? scheduleEditor : null;
              const emptyDays = plan.days.filter(
                (candidate) =>
                  candidate.workout === null && candidate.day_number !== day.day_number,
              );

              return (
                <article key={day.day_number} className="rounded-lg border border-border bg-surface p-4">
                  <Link
                    to={"/plans/" + id + "/days/" + day.day_number}
                    className="block min-h-12 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <span className="block text-sm font-semibold text-text">Day {day.day_number}</span>
                    {day.workout ? (
                      <span className="mt-1 block text-sm text-text-secondary">
                        Workout: {day.workout.name}
                      </span>
                    ) : (
                      <span className="mt-1 inline-flex rounded-full border border-border bg-background px-2 py-0.5 text-xs font-medium text-text-secondary">
                        Rest day
                      </span>
                    )}
                  </Link>

                  {plan.is_owner === true && (
                    <div className="mt-3 space-y-3">
                      {!day.workout ? (
                        <button
                          type="button"
                          onClick={() => openScheduleEditor(day.day_number, "add")}
                          disabled={scheduleBusy}
                          className="rounded-md border border-border px-3 py-2 text-sm font-medium text-primary hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          Schedule workout
                        </button>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => openScheduleEditor(day.day_number, "move")}
                            disabled={scheduleBusy}
                            className="rounded-md border border-border px-3 py-2 text-sm font-medium text-text hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            Move workout
                          </button>
                          <button
                            type="button"
                            onClick={() => void removeScheduledWorkout(day.workout!.plan_workout_id)}
                            disabled={scheduleBusy}
                            className="rounded-md border border-error px-3 py-2 text-sm font-medium text-error hover:bg-error/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            Remove from plan
                          </button>
                        </div>
                      )}

                      {editor?.mode === "add" && (
                        <form
                          className="space-y-3 rounded-md border border-border bg-background p-3"
                          onSubmit={(event) => {
                            event.preventDefault();
                            void scheduleWorkout(day.day_number);
                          }}
                        >
                          {workoutsLoading ? (
                            <p role="status" className="text-sm text-text-secondary">Loading available workouts...</p>
                          ) : workoutsError ? (
                            <p role="alert" className="text-sm text-error">{workoutsError}</p>
                          ) : workouts.length === 0 ? (
                            <p className="text-sm text-text-secondary">
                              No workouts are available. Create one from the{" "}
                              <Link className="font-medium text-primary underline" to="/workouts">Workouts page</Link>.
                            </p>
                          ) : (
                            <>
                              <label className="block text-sm font-medium text-text">
                                Workout
                                <select
                                  value={selectedWorkoutId}
                                  onChange={(event) => setSelectedWorkoutId(event.target.value)}
                                  disabled={schedulePending}
                                  className="mt-1 block w-full rounded-md border border-border bg-surface px-3 py-2 text-text"
                                >
                                  <option value="">Choose a workout</option>
                                  {workouts.map((workout) => (
                                    <option key={workout.id} value={workout.id}>{workout.name}</option>
                                  ))}
                                </select>
                              </label>
                              <p className="text-xs text-text-secondary">A workout can be scheduled on more than one day.</p>
                              <div className="flex gap-2">
                                <button
                                  type="submit"
                                  disabled={!selectedWorkoutId || scheduleBusy}
                                  className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  {schedulePending ? "Scheduling..." : "Save"}
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelScheduleEditor}
                                  disabled={scheduleBusy}
                                  className="rounded-md border border-border px-3 py-2 text-sm font-medium text-text disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  Cancel
                                </button>
                              </div>
                            </>
                          )}
                          {(workoutsLoading || workoutsError || workouts.length === 0) && (
                            <button
                              type="button"
                              onClick={cancelScheduleEditor}
                              disabled={scheduleBusy}
                              className="rounded-md border border-border px-3 py-2 text-sm font-medium text-text"
                            >
                              Close
                            </button>
                          )}
                        </form>
                      )}

                      {editor?.mode === "move" && day.workout && (
                        <form
                          className="space-y-3 rounded-md border border-border bg-background p-3"
                          onSubmit={(event) => {
                            event.preventDefault();
                            void moveScheduledWorkout(day.workout!.plan_workout_id);
                          }}
                        >
                          {emptyDays.length === 0 ? (
                            <p className="text-sm text-text-secondary">There are no empty days available to move this workout to.</p>
                          ) : (
                            <label className="block text-sm font-medium text-text">
                              Move to day
                              <select
                                value={destinationDay}
                                onChange={(event) => setDestinationDay(event.target.value)}
                                disabled={schedulePending}
                                className="mt-1 block w-full rounded-md border border-border bg-surface px-3 py-2 text-text"
                              >
                                <option value="">Choose an empty day</option>
                                {emptyDays.map((emptyDay) => (
                                  <option key={emptyDay.day_number} value={emptyDay.day_number}>Day {emptyDay.day_number}</option>
                                ))}
                              </select>
                            </label>
                          )}
                          <div className="flex gap-2">
                            {emptyDays.length > 0 && (
                              <button
                                type="submit"
                                disabled={!destinationDay || scheduleBusy}
                                className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {schedulePending ? "Moving..." : "Move"}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={cancelScheduleEditor}
                              disabled={scheduleBusy}
                              className="rounded-md border border-border px-3 py-2 text-sm font-medium text-text disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

export default PlanDetail;
