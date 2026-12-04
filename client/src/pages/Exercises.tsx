import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../api/api';
import ExerciseForm from '../components/ExerciseForm';
import type { Exercise, ExerciseFormState, ExerciseMutationResponse } from '../types/exercise';
import ExerciseCard from '../components/ExerciseCard';
import useAuth from '../context/useAuth';
import { getApiErrorMessage, getApiFieldErrors } from '../utils/apiErrors';
import { useToast } from '../components/toast/useToast';

const Exercises = () => {
  const toast = useToast();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [exerciseForm, setExerciseForm] = useState<ExerciseFormState>({
    name: '',
    description: '',
  });

  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createFieldErrors, setCreateFieldErrors] = useState<Record<string, string>>({});

  const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set());
  const [deleteErrors, setDeleteErrors] = useState<Record<string, string>>({});

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<ExerciseFormState>({
    name: '',
    description: '',
  });
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateFieldErrors, setUpdateFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (authLoading) {
      return;
    }

    const controller = new AbortController();

    const fetchExercises = async () => {
      setLoading(true);
      setFetchError(null);

      try {
        const { data } = await api.get('/exercises', {
          signal: controller.signal,
        });

        setExercises(data.data);
      } catch (error) {
        if (controller.signal.aborted) return;

        console.error(error);
        setFetchError(getApiErrorMessage(error, 'Failed to load exercises. Please try again.'));
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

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

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;

    setExerciseForm((prev) => ({
      ...prev,
      [name]: value,
    }));
    setCreateFieldErrors((prev) => ({ ...prev, [name]: '' }));
    setCreateError(null);
  };

  const createExercise = async () => {
    if (!requireAuthentication()) {
      return;
    }

    if (!exerciseForm.name.trim()) {
      return;
    }

    try {
      setCreateError(null);
      setCreateFieldErrors({});
      setAdding(true);
      const { data } = await api.post<{ data: ExerciseMutationResponse }>('/exercises/', exerciseForm);

      const newExercise: Exercise = { ...data.data, is_owner: true };
      setExercises((prev) => [...prev, newExercise]);
      setExerciseForm({ name: '', description: '' });
      toast.success('Exercise created successfully.');
    } catch (error) {
      console.error('Failed to create', error);
      const apiErrors = getApiFieldErrors(error);
      const mappedErrors = Object.fromEntries(apiErrors
        .filter(({ field }) => field === 'name' || field === 'description')
        .map(({ field, message }) => [field, message]));
      setCreateFieldErrors(mappedErrors);
      const formError = apiErrors.find(({ field }) => !field || !['name', 'description'].includes(field));
      setCreateError(formError?.message ?? (Object.keys(mappedErrors).length
        ? null
        : getApiErrorMessage(error, 'Failed to create exercise. Please try again.')));
    } finally {
      setAdding(false);
    }
  };

  const deleteExercise = async (id: string) => {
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
      await api.delete(`/exercises/${id}`);
      setExercises((prev) => prev.filter((exercise) => exercise.id !== id));
      toast.success('Exercise deleted successfully.');
    } catch (error) {
      console.error('Failed to delete', error);
      setDeleteErrors((prev) => ({
        ...prev,
        [id]: getApiErrorMessage(error, 'Failed to delete exercise. Please try again.'),
      }));
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const startEditing = (exercise: Exercise) => {
    if (!requireAuthentication()) {
      return;
    }

    setEditingId(exercise.id);
    setEditForm({
      name: exercise.name,
      description: exercise.description ?? '',
    });
    setUpdateError(null);
    setUpdateFieldErrors({});
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditForm({ name: '', description: '' });
    setUpdateError(null);
    setUpdateFieldErrors({});
  };

  const handleEditChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;

    setEditForm((prev) => ({
      ...prev,
      [name]: value,
    }));
    setUpdateFieldErrors((prev) => ({ ...prev, [name]: '' }));
    setUpdateError(null);
  };

  const updateExercise = async (id: string) => {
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

      const { data } = await api.patch<{ data: ExerciseMutationResponse }>(`/exercises/${id}`, editForm);

      setExercises((prev) =>
        prev.map((exercise) =>
          exercise.id === id
            ? { ...exercise, ...data.data, is_owner: exercise.is_owner }
            : exercise,
        ),
      );

      setEditingId(null);
      setEditForm({ name: '', description: '' });
      toast.success('Exercise updated successfully.');
    } catch (error) {
      console.error('Failed to update', error);
      const apiErrors = getApiFieldErrors(error);
      const mappedErrors = Object.fromEntries(apiErrors
        .filter(({ field }) => field === 'name' || field === 'description')
        .map(({ field, message }) => [field, message]));
      setUpdateFieldErrors(mappedErrors);
      const formError = apiErrors.find(({ field }) => !field || !['name', 'description'].includes(field));
      setUpdateError(formError?.message ?? (Object.keys(mappedErrors).length
        ? null
        : getApiErrorMessage(error, 'Failed to update exercise. Please try again.')));
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl">
      <header className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight text-text sm:text-4xl">
          Exercises
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-7 text-text-secondary">
          Browse the exercise library and add exercises to build your own collection.
        </p>
      </header>

      <div className="space-y-8">
        {authLoading ? (
          <p role="status" aria-live="polite" className="text-sm text-text-secondary">
            Checking session...
          </p>
        ) : user ? (
          <ExerciseForm
            exerciseForm={exerciseForm}
            onSubmit={createExercise}
            onChange={handleChange}
            error={createError}
            fieldErrors={createFieldErrors}
            loading={adding}
            loadingLabel="Adding exercise..."
          />
        ) : (
          <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-text">Add an exercise</h2>
            <p className="mt-1 text-sm leading-6 text-text-secondary">
              Log in to create and manage your own exercises.
            </p>
            <Link
              to="/login"
              state={{ from: location }}
              className="mt-4 inline-flex rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Log in to create an exercise
            </Link>
          </section>
        )}

        <section aria-labelledby="exercise-library-heading">
          <header className="mb-4">
            <h2
              id="exercise-library-heading"
              className="text-xl font-semibold text-text"
            >
              Exercise library
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              Explore available exercises and manage your own.
            </p>
          </header>

          {fetchError && (
            <p role="alert" className="rounded-md bg-error/10 px-4 py-3 text-sm text-error">
              {fetchError}
            </p>
          )}

          {loading && (
            <p role="status" aria-live="polite" className="py-4 text-sm text-text-secondary">
              Loading exercises...
            </p>
          )}

          {!loading && !fetchError && exercises.length === 0 && (
            <div className="rounded-lg border border-border bg-surface px-5 py-8 text-center sm:px-8">
              <h3 className="text-base font-semibold text-text">No exercises yet</h3>
              <p className="mt-2 text-sm leading-6 text-text-secondary">
                Add an exercise above to start building your library.
              </p>
            </div>
          )}

          {!loading && !fetchError && exercises.length > 0 && (
            <div className="grid gap-4 md:grid-cols-2">
              {exercises.map((exercise) => (
                <ExerciseCard
                  key={exercise.id}
                  exercise={exercise}
                  onDelete={deleteExercise}
                  deleteError={deleteErrors[exercise.id] ?? null}
                  isDeleting={deletingIds.has(exercise.id)}
                  actionsDisabled={authLoading}
                  isEditing={editingId === exercise.id}
                  editForm={editForm}
                  onStartEdit={startEditing}
                  onCancelEdit={cancelEditing}
                  onEditChange={handleEditChange}
                  onEditSubmit={updateExercise}
                  updating={updatingId === exercise.id}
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

export default Exercises;
