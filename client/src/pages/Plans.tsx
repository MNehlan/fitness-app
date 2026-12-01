import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../api/api';
import useAuth from '../context/useAuth';
import PlanForm from '../components/PlanForm';
import { useToast } from '../components/toast/useToast';
import type { CreatedPlan, CreatePlanRequest, PlanSummary } from '../types/plan';
import { getApiErrorMessage, getApiFieldErrors } from '../utils/apiErrors';

const Plans = () => {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createFieldErrors, setCreateFieldErrors] = useState<Record<string, string>>({});
  const creatingRef = useRef(false);

  const createPlan = async (payload: CreatePlanRequest): Promise<boolean> => {
    if (authLoading || !user || creatingRef.current) return false;

    creatingRef.current = true;
    setCreating(true);
    setCreateError(null);
    setCreateFieldErrors({});

    try {
      const response = await api.post<{ data: CreatedPlan }>('/plans/', payload);
      toast.success('Plan created successfully.');
      navigate(`/plans/${response.data.data.id}`);
      return true;
    } catch (error) {
      console.error('Failed to create plan', error);
      const apiErrors = getApiFieldErrors(error);
      const mappedErrors = Object.fromEntries(apiErrors
        .filter(({ field }) => ['name', 'description', 'duration_days'].includes(field))
        .map(({ field, message }) => [field, message]));
      setCreateFieldErrors(mappedErrors);
      const formError = apiErrors.find(({ field }) => !field || !Object.hasOwn(mappedErrors, field));
      setCreateError(formError?.message ?? (Object.keys(mappedErrors).length
        ? null
        : getApiErrorMessage(error, 'Failed to create plan. Please try again.')));
      return false;
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  useEffect(() => {
    if (authLoading) return;

    const controller = new AbortController();

    const fetchPlans = async () => {
      setLoading(true);
      setFetchError(null);

      try {
        const { data } = await api.get('/plans', {
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setPlans(data.data);
        }
      } catch (error) {
        if (controller.signal.aborted) return;

        console.error('Failed to load plans', error);
        setFetchError(getApiErrorMessage(error, 'Failed to load plans. Please try again.'));
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchPlans();

    return () => controller.abort();
  }, [user?.id, authLoading]);

  return (
    <div className="mx-auto w-full max-w-5xl">
      <header className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight text-text sm:text-4xl">
          Plans
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-7 text-text-secondary">
          Discover structured plans to guide your training.
        </p>
      </header>

      {authLoading ? (
        <p role="status" aria-live="polite" className="mb-8 text-sm text-text-secondary">
          Checking session...
        </p>
      ) : user ? (
        <PlanForm
          onSubmit={createPlan}
          error={createError}
          fieldErrors={createFieldErrors}
          onClearFieldError={(field) => setCreateFieldErrors((previous) => ({ ...previous, [field]: '' }))}
          loading={creating}
        />
      ) : (
        <section className="mb-8 rounded-lg border border-border bg-surface p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-text">Create a plan</h2>
          <p className="mt-1 text-sm leading-6 text-text-secondary">
            Log in to create and manage your own plans.
          </p>
          <Link
            to="/login"
            state={{ from: location }}
            className="mt-4 inline-flex rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Log in to create a plan
          </Link>
        </section>
      )}

      <section aria-labelledby="plan-library-heading">
        <header className="mb-4">
          <h2 id="plan-library-heading" className="text-xl font-semibold text-text">
            Plan library
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            Browse plans and see their duration and scheduled workouts.
          </p>
        </header>

        {fetchError && (
          <p role="alert" className="rounded-md bg-error/15 px-4 py-3 text-sm text-error">
            {fetchError}
          </p>
        )}

        {loading && (
          <p role="status" aria-live="polite" className="py-4 text-sm text-text-secondary">
            Loading plans...
          </p>
        )}

        {!loading && !fetchError && plans.length === 0 && (
          <div className="rounded-lg border border-border bg-surface px-5 py-8 text-center sm:px-8">
            <h3 className="text-base font-semibold text-text">No plans available</h3>
            <p className="mt-2 text-sm leading-6 text-text-secondary">
              There are no plans to show right now.
            </p>
          </div>
        )}

        {!loading && !fetchError && plans.length > 0 && (
          <div className="grid gap-4 md:grid-cols-2">
            {plans.map((plan) => (
              <Link
                key={plan.id}
                to={`/plans/${plan.id}`}
                className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <article className="h-full rounded-lg border border-border bg-surface p-5 transition hover:border-primary sm:p-6">
                  <h3 className="text-lg font-semibold text-text">{plan.name}</h3>
                  {plan.description && (
                    <p className="mt-2 text-sm leading-6 text-text-secondary">
                      {plan.description}
                    </p>
                  )}
                  <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                    <div>
                      <dt className="inline text-text-secondary">Duration: </dt>
                      <dd className="inline font-medium text-text">
                        {plan.duration_days} {plan.duration_days === 1 ? 'day' : 'days'}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline text-text-secondary">Scheduled workouts: </dt>
                      <dd className="inline font-medium text-text">{plan.scheduled_workouts}</dd>
                    </div>
                  </dl>
                  <span className="mt-5 inline-block text-sm font-medium text-primary">
                    View plan →
                  </span>
                </article>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default Plans;
