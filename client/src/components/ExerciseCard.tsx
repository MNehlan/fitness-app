import type React from 'react';
import type { Exercise, ExerciseFormState } from '../types/exercise';
import ExerciseForm from './ExerciseForm';

interface ExerciseProps {
  exercise: Exercise;
  onDelete: (id: string) => void;
  deleteError: string | null;
  isDeleting: boolean;
  actionsDisabled: boolean;
  isEditing: boolean;
  editForm: ExerciseFormState;
  onStartEdit: (exercise: Exercise) => void;
  onCancelEdit: () => void;
  onEditChange: (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => void;
  onEditSubmit: (id: string) => void;
  updating: boolean;
  updateError: string | null;
  updateFieldErrors: Record<string, string>;
}

const ExerciseCard = ({
  exercise,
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
}: ExerciseProps) => {
  if (isEditing) {
    return (
      <article className="space-y-3">
        <ExerciseForm
          exerciseForm={editForm}
          onChange={onEditChange}
          onSubmit={() => onEditSubmit(exercise.id)}
          error={updateError}
          fieldErrors={updateFieldErrors}
          loading={updating}
          submitLabel="Save changes"
          loadingLabel="Saving changes..."
          title="Edit exercise"
          description="Update the name or description for this exercise."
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
      <h2 className="text-lg font-semibold text-text">{exercise.name}</h2>
      <p className="mt-2 flex-1 whitespace-pre-wrap text-sm leading-6 text-text-secondary">
        {exercise.description?.trim() || 'No description provided.'}
      </p>

      {deleteError && (
        <p role="alert" className="mt-4 rounded-md bg-error/10 px-3 py-2 text-sm text-error">
          {deleteError}
        </p>
      )}

      {exercise.is_owner === true && (
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onStartEdit(exercise)}
            disabled={actionsDisabled}
            className="min-h-10 rounded-md border border-border px-3 py-2 text-sm font-medium text-text transition hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => onDelete(exercise.id)}
            disabled={isDeleting || actionsDisabled}
            className="min-h-10 rounded-md border border-error px-3 py-2 text-sm font-medium text-error transition hover:bg-error/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isDeleting ? 'Deleting...' : 'Delete'}
          </button>
        </div>
      )}
    </article>
  );
};

export default ExerciseCard;
