import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../api/api';
import WorkoutForm from '../components/WorkoutForm';
import WorkoutCard from '../components/WorkoutCard';
import type { Workout, WorkoutFormState } from '../types/workout';
import useAuth from '../context/useAuth';

const Workouts = () => {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [workoutForm, setWorkoutForm] = useState<WorkoutFormState>({
    name: '',
    difficulty: 'medium',
  });

  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);

  const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set());
  const [deleteErrors, setDeleteErrors] = useState<Record<string, string>>({});

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<WorkoutFormState>({
    name: '',
    difficulty: 'medium',
  });
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  useEffect(() => {
    const fetchWorkouts = async () => {
      try {
        const { data } = await api.get('/workouts');
        setWorkouts(data.data);
      } catch (error) {
        console.error(error);
        setFetchError('Failed to load workouts. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    fetchWorkouts();
  }, []);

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


  // Handle input changes (create form)
  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => {
    const { name, value } = e.target;

    setWorkoutForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // Create function
  const createWorkout = async () => {
    if (!requireAuthentication()) {
      return;
    }

    if (!workoutForm.name.trim()) {
      return;
    }

    try {
      setCreateError(null);
      setAdding(true);
      const { data } = await api.post('/workouts/', workoutForm);

      const newWorkout: Workout = data.data;

      setWorkouts((prev) => [...prev, newWorkout]);

      setWorkoutForm({
        name: '',
        difficulty: 'medium',
      });
    } catch (error) {
      console.error('Failed to create', error);
      setCreateError('Failed to create workout. Please try again.');
    } finally {
      setAdding(false);
    }
  };

  // Delete function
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
    } catch (error) {
      console.error('Failed to delete', error);
      setDeleteErrors((prev) => ({
        ...prev,
        [id]: 'Failed to delete workout. Please try again.',
      }));
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  // Start editing a given workout — pre-fills the edit form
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
  };

  // Cancel editing without saving
  const cancelEditing = () => {
    setEditingId(null);
    setEditForm({ name: '', difficulty: 'medium' });
    setUpdateError(null);
  };

  // Handle input changes for the edit form
  const handleEditChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => {
    const { name, value } = e.target;

    setEditForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // Update function
  const updateWorkout = async (id: string) => {
    if (!requireAuthentication()) {
      return;
    }

    if (!editForm.name.trim()) {
      return;
    }

    try {
      setUpdateError(null);
      setUpdatingId(id);

      const { data } = await api.patch(`/workouts/${id}`, editForm);
      const updatedWorkout: Workout = data.data;

      setWorkouts((prev) =>
        prev.map((w) => (w.id === id ? updatedWorkout : w)),
      );

      setEditingId(null);
      setEditForm({ name: '', difficulty: 'medium' });
    } catch (error) {
      console.error('Failed to update', error);
      setUpdateError('Failed to update workout. Please try again.');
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
        <WorkoutForm
          workoutForm={workoutForm}
          onSubmit={createWorkout}
          onChange={handleChange}
          error={createError}
          loading={adding || authLoading}
          loadingLabel={authLoading ? 'Checking session...' : 'Adding workout...'}
        />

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

          {!loading && !fetchError && workouts.length > 0 && (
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