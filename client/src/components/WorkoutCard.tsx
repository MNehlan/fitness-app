import { Link } from 'react-router-dom';
import type React from 'react';
import type { Workout, WorkoutFormState } from '../types/workout';
import WorkoutForm from './WorkoutForm';

interface WorkoutCardProps {
  workout: Workout;
  onDelete: (id: string) => void;
  deleteError: string | null;
  isDeleting: boolean;
  actionsDisabled: boolean;
  isEditing: boolean;
  editForm: WorkoutFormState;
  onStartEdit: (workout: Workout) => void;
  onCancelEdit: () => void;
  onEditChange: (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => void;
  onEditSubmit: (id: string) => void;
  updating: boolean;
  updateError: string | null;
  updateFieldErrors: Record<string, string>;
}

const WorkoutCard = ({
  workout,
  onDelete,
  deleteError,
  isDeleting,
  actionsDisabled,
  isEditing,
  editForm,
  onStartEdit,
  onCancelEdit,
  onEditChange,
  onEditSubmit,
  updating,
  updateError,
  updateFieldErrors,
}: WorkoutCardProps) => {
  if (isEditing) {
    return (
      <article className="space-y-3">
        <WorkoutForm
          workoutForm={editForm}
          onChange={onEditChange}
          onSubmit={() => onEditSubmit(workout.id)}
          error={updateError}
          fieldErrors={updateFieldErrors}
          loading={updating}
          submitLabel="Save changes"
          loadingLabel="Saving changes..."
          title="Edit workout"
          description="Update the name or difficulty for this workout."
        />
        <button
          type="button"
          onClick={onCancelEdit}
          disabled={updating}
          className="rounded-md border border-border bg-surface px-4 py-2.5 text-sm font-medium text-text transition hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
        >
          Cancel
        </button>
      </article>
    );
  }

  return (
    <article className="flex h-full flex-col rounded-lg border border-border bg-surface p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-text">{workout.name}</h2>
          <Link
            to={`/workouts/${workout.id}`}
            className="mt-1 inline-block text-sm font-medium text-primary hover:underline"
          >
            View details & sets →
          </Link>
        </div>
        <span className="inline-flex items-center rounded-full bg-background px-2.5 py-1 text-xs font-medium capitalize text-text-secondary border border-border">
          {workout.difficulty}
        </span>
      </div>

      {deleteError && (
        <p role="alert" className="mt-4 rounded-md bg-error/15 px-3 py-2 text-sm text-error">
          {deleteError}
        </p>
      )}

      {workout.is_owner === true && (
        <div className="mt-5 flex flex-wrap gap-2 pt-auto">
          <button
            type="button"
            onClick={() => onStartEdit(workout)}
            disabled={actionsDisabled}
            className="min-h-10 rounded-md border border-border px-3 py-2 text-sm font-medium text-text transition hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => onDelete(workout.id)}
            disabled={isDeleting || actionsDisabled}
            className="min-h-10 rounded-md border border-error px-3 py-2 text-sm font-medium text-error transition hover:bg-error/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isDeleting ? 'Deleting...' : 'Delete'}
          </button>
        </div>
      )}
    </article>
  );
};

export default WorkoutCard;
