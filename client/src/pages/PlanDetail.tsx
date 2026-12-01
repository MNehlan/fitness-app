import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link, useNavigate, useParams } from "react-router-dom";
import api from "../api/api";
import PlanEditForm from "../components/PlanEditForm";
import { useToast } from "../components/toast/useToast";
import type {
  PlanDetail as PlanDetailResponse,
  UpdatePlanRequest,
  UpdatedPlan,
} from "../types/plan";
import { getApiErrorMessage, getApiFieldErrors } from "../utils/apiErrors";

const PlanDetail = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [updating, setUpdating] = useState(false);
  const updatingRef = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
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

  const startEditing = () => {
    if (!plan?.is_owner || updatingRef.current || deletingRef.current) return;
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
    if (!id || !plan?.is_owner || updatingRef.current || deletingRef.current)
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
    if (!id || !plan?.is_owner || deletingRef.current || updatingRef.current)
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
                  disabled={deleting}
                  className="rounded-md border border-border px-4 py-2 text-sm font-medium text-text transition hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={deletePlan}
                  disabled={deleting || updating}
                  className="rounded-md border border-error px-4 py-2 text-sm font-medium text-error transition hover:bg-error/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {deleting ? "Deleting..." : "Delete"}
                </button>
              </div>
            )}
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

        {plan.days.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface px-6 py-8 text-center">
            <p className="text-sm text-text-secondary">
              This plan has no scheduled days.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {plan.days.map((day) => (
              <Link
                key={day.day_number}
                to={`/plans/${id}/days/${day.day_number}`}
                className="min-h-20 rounded-lg border border-border bg-surface p-4 text-left transition hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span className="block text-sm font-semibold text-text">
                  Day {day.day_number}
                </span>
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
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default PlanDetail;
