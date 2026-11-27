import { useId } from 'react';
import type React from 'react';
import type { WorkoutFormState } from '../types/workout';

interface WorkoutFormProps {
  workoutForm: WorkoutFormState;
  onSubmit: () => void;
  onChange: (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => void;
  error: string | null;
  fieldErrors?: Record<string, string>;
  loading: boolean;
  submitLabel?: string;
  loadingLabel?: string;
  title?: string;
  description?: string;
}

const WorkoutForm = ({
  workoutForm,
  onSubmit,
  onChange,
  error,
  fieldErrors = {},
  loading,
  submitLabel = 'Add workout',
  loadingLabel = 'Adding workout...',
  title = 'Add a workout',
  description = 'Add a workout to your collection.',
}: WorkoutFormProps) => {
  const id = useId();
  const nameId = `${id}-name`;
  const difficultyId = `${id}-difficulty`;

  const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
      <header className="mb-5">
        <h2 className="text-lg font-semibold text-text">{title}</h2>
        <p className="mt-1 text-sm leading-6 text-text-secondary">{description}</p>
      </header>

      {error && (
        <p role="alert" className="mb-4 rounded-md bg-error/15 px-3 py-2 text-sm text-error">
          {error}
        </p>
      )}

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div>
          <label htmlFor={nameId} className="mb-1.5 block text-sm font-medium text-text">
            Name <span aria-hidden="true">*</span>
          </label>
          <input
            id={nameId}
            type="text"
            name="name"
            value={workoutForm.name}
            onChange={onChange}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? `${nameId}-error` : undefined}
            required
            className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
          />
          {fieldErrors.name && <p id={`${nameId}-error`} className="mt-1.5 text-sm text-error">{fieldErrors.name}</p>}
        </div>

        <div>
          <label htmlFor={difficultyId} className="mb-1.5 block text-sm font-medium text-text">
            Difficulty <span aria-hidden="true">*</span>
          </label>
          <select
            id={difficultyId}
            name="difficulty"
            value={workoutForm.difficulty}
            onChange={onChange}
            aria-invalid={Boolean(fieldErrors.difficulty)}
            aria-describedby={fieldErrors.difficulty ? `${difficultyId}-error` : undefined}
            className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
          >
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
          {fieldErrors.difficulty && <p id={`${difficultyId}-error`} className="mt-1.5 text-sm text-error">{fieldErrors.difficulty}</p>}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {loading ? loadingLabel : submitLabel}
        </button>
      </form>
    </section>
  );
};

export default WorkoutForm;
