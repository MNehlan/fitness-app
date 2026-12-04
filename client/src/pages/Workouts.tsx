import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../api/api';
import WorkoutBuilder from '../components/WorkoutBuilder';
import WorkoutCard from '../components/WorkoutCard';
import type { Workout, WorkoutFormState, WorkoutExerciseInput, WorkoutMutationResponse, Difficulty } from '../types/workout';
import type { Exercise } from '../types/exercise';
import useAuth from '../context/useAuth';
import { getApiErrorMessage, getApiFieldErrors } from '../utils/apiErrors';
import { useToast } from '../components/toast/useToast';

const Workouts = () => {
  const toast = useToast();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);

  const [loading, setLoading] = useState(true);
  const [exercisesLoading, setExercisesLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [exerciseError, setExerciseError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createFieldErrors, setCreateFieldErrors] = useState<Record<string, string>>({});

  const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set());
  const [deleteErrors, setDeleteErrors] = useState<Record<string, string>>({});

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<WorkoutFormState>({
    name: '',
    difficulty: 'medium',
  });
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateFieldErrors, setUpdateFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (authLoading) {
      return;
    }

    const controller = new AbortController();

    const fetchWorkouts = async () => {
      setLoading(true);
      setFetchError(null);

      try {
        const { data } = await api.get('/workouts', {
          signal: controller.signal,
        });

        setWorkouts(data.data);
      } catch (error) {
        if(controller.signal.aborted) return;

        console.error('Failed to load workouts', error);
        setFetchError(getApiErrorMessage(error, 'Failed to load workouts. Please try again.'));
      } finally {
        if(!controller.signal.aborted){
          setLoading(false);
        }
      }
    };

    const fetchExercises = async () => {
      setExercisesLoading(true);
      setExerciseError(null);

      try {
        const { data } = await api.get('/exercises', {
          signal: controller.signal,
        });

        setExercises(data.data);
      } catch (error) {
        if(controller.signal.aborted) return;

        console.error('Failed to load exercises', error);
        setExerciseError(getApiErrorMessage(error, 'Failed to load exercises. You can still browse your workout library.'));
      } finally {
        if(!controller.signal.aborted){
          setExercisesLoading(false);
        }
      }
    };

    fetchWorkouts();
    fetchExercises();

    return () => controller.abort();
  }, [user, authLoading]);

  const requireAuthentication = () => {
    if (authLoading) {
      return false;
    }

    if (!user) {
      navigate('/login', { state: { from: location } });
      return false;
    }

    return true;
  };

  const createWorkout = async (payload: {
    name: string;
    difficulty: Difficulty;
    exercises: WorkoutExerciseInput[];
  }): Promise<boolean> => {
    if (!requireAuthentication()) {
      return false;
    }

    try {
      setCreateError(null);
      setCreateFieldErrors({});
      setAdding(true);
      const { data } = await api.post<{ data: WorkoutMutationResponse }>('/workouts/', payload);

      const newWorkout: Workout = { ...data.data, is_owner: true };

      setWorkouts((prev) => [...prev, newWorkout]);
      toast.success('Workout created successfully.');
      return true;
    } catch (error) {
      console.error('Failed to create workout', error);
      const apiErrors = getApiFieldErrors(error);
      const mappedErrors = Object.fromEntries(apiErrors
        .filter(({ field }) => field === 'name' || field === 'difficulty' || /^exercises\.\d+\.sets\.\d+\.(reps|weight)$/.test(field))
        .map(({ field, message }) => [field, message]));
      setCreateFieldErrors(mappedErrors);
      const formError = apiErrors.find(({ field }) => !field || !Object.hasOwn(mappedErrors, field));
      setCreateError(formError?.message ?? (Object.keys(mappedErrors).length
        ? null
        : getApiErrorMessage(error, 'Failed to create workout. Please try again.')));
      return false;
    } finally {
      setAdding(false);
    }
  };

  const deleteWorkout = async (id: string) => {
    if (!requireAuthentication()) {
      return;
    }

    setDeleteErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setDeletingIds((prev) => new Set(prev).add(id));

    try {
      await api.delete(`/workouts/${id}`);
      setWorkouts((prev) => prev.filter((w) => w.id !== id));
      toast.success('Workout deleted successfully.');
    } catch (error) {
      console.error('Failed to delete', error);
      setDeleteErrors((prev) => ({
        ...prev,
        [id]: getApiErrorMessage(error, 'Failed to delete workout. Please try again.'),
      }));
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const startEditing = (workout: Workout) => {
    if (!requireAuthentication()) {
      return;
    }

    setEditingId(workout.id);
    setEditForm({
      name: workout.name,
      difficulty: workout.difficulty,
    });
    setUpdateError(null);
    setUpdateFieldErrors({});
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditForm({ name: '', difficulty: 'medium' });
    setUpdateError(null);
    setUpdateFieldErrors({});
  };

  const handleEditChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => {
    const { name, value } = e.target;

    setEditForm((prev) => ({
      ...prev,
      [name]: value,
    }));
    setUpdateFieldErrors((prev) => ({ ...prev, [name]: '' }));
    setUpdateError(null);
  };

  const updateWorkout = async (id: string) => {
    if (!requireAuthentication()) {
      return;
    }

    if (!editForm.name.trim()) {
      return;
    }

    try {
      setUpdateError(null);
      setUpdateFieldErrors({});
      setUpdatingId(id);

      const { data } = await api.patch<{ data: WorkoutMutationResponse }>(`/workouts/${id}`, editForm);

      setWorkouts((prev) =>
        prev.map((w) =>
          w.id === id ? { ...w, ...data.data, is_owner: w.is_owner } : w,
        ),
      );

      setEditingId(null);
      setEditForm({ name: '', difficulty: 'medium' });
      toast.success('Workout updated successfully.');
    } catch (error) {
      console.error('Failed to update', error);
      const apiErrors = getApiFieldErrors(error);
      const mappedErrors = Object.fromEntries(apiErrors
        .filter(({ field }) => field === 'name' || field === 'difficulty')
        .map(({ field, message }) => [field, message]));
      setUpdateFieldErrors(mappedErrors);
      const formError = apiErrors.find(({ field }) => !field || !Object.hasOwn(mappedErrors, field));
      setUpdateError(formError?.message ?? (Object.keys(mappedErrors).length
        ? null
        : getApiErrorMessage(error, 'Failed to update workout. Please try again.')));
    } finally {
      setUpdatingId(null);
    }
  };


  return (
    <div className="mx-auto w-full max-w-5xl">
      <header className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight text-text sm:text-4xl">
          Workouts
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-7 text-text-secondary">
          Browse workouts, create custom routines, and manage your workout library.
        </p>
      </header>

      <div className="space-y-8">
        {authLoading ? (
          <p role="status" aria-live="polite" className="text-sm text-text-secondary">
            Checking session...
          </p>
        ) : user ? (
          <WorkoutBuilder
            availableExercises={exercises}
            exerciseLoading={exercisesLoading}
            exerciseError={exerciseError}
            onSubmit={createWorkout}
            error={createError}
            fieldErrors={createFieldErrors}
            onClearFieldError={(field) => {
              setCreateFieldErrors((prev) => {
                const next = { ...prev };
                delete next[field];
                return next;
              });
              setCreateError(null);
            }}
            onClearIndexedFieldErrors={() => {
              setCreateFieldErrors((prev) => Object.fromEntries(
                Object.entries(prev).filter(([field]) => !/^exercises\.\d+\.sets\.\d+\.(reps|weight)$/.test(field)),
              ));
              setCreateError(null);
            }}
            loading={adding}
            loadingLabel="Creating workout..."
          />
        ) : (
          <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-text">Create a workout</h2>
            <p className="mt-1 text-sm leading-6 text-text-secondary">
              Log in to create and manage your own workouts.
            </p>
            <Link
              to="/login"
              state={{ from: location }}
              className="mt-4 inline-flex rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Log in to create a workout
            </Link>
          </section>
        )}

        <section aria-labelledby="workout-library-heading">
          <header className="mb-4">
            <h2
              id="workout-library-heading"
              className="text-xl font-semibold text-text"
            >
              Workout library
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              Explore available workouts and manage your own routines.
            </p>
          </header>

          {fetchError && (
            <p role="alert" className="rounded-md bg-error/15 px-4 py-3 text-sm text-error">
              {fetchError}
            </p>
          )}

          {loading && (
            <p role="status" aria-live="polite" className="py-4 text-sm text-text-secondary">
              Loading workouts...
            </p>
          )}

          {!loading && !fetchError && workouts.length === 0 && (
            <div className="rounded-lg border border-border bg-surface px-5 py-8 text-center sm:px-8">
              <h3 className="text-base font-semibold text-text">No workouts yet</h3>
              <p className="mt-2 text-sm leading-6 text-text-secondary">
                Add a workout above to start building your library.
              </p>
            </div>
          )}

          {!loading && workouts.length > 0 && (
            <div className="grid gap-4 md:grid-cols-2">
              {workouts.map((workout) => (
                <WorkoutCard
                  key={workout.id}
                  workout={workout}
                  onDelete={deleteWorkout}
                  deleteError={deleteErrors[workout.id] ?? null}
                  isDeleting={deletingIds.has(workout.id)}
                  actionsDisabled={authLoading}
                  isEditing={editingId === workout.id}
                  editForm={editForm}
                  onStartEdit={startEditing}
                  onCancelEdit={cancelEditing}
                  onEditChange={handleEditChange}
                  onEditSubmit={updateWorkout}
                  updating={updatingId === workout.id}
                  updateError={updateError}
                  updateFieldErrors={updateFieldErrors}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default Workouts;
