import { useId } from 'react';
import type React from 'react';
import type { ExerciseFormState } from '../types/exercise';

interface ExerciseFormProps {
  exerciseForm: ExerciseFormState;
  onSubmit: () => void;
  onChange: (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => void;
  error: string | null;
  fieldErrors?: Record<string, string>;
  loading: boolean;
  submitLabel?: string;
  loadingLabel?: string;
  title?: string;
  description?: string;
}

const ExerciseForm = ({
  exerciseForm,
  onSubmit,
  onChange,
  error,
  fieldErrors = {},
  loading,
  submitLabel = 'Add exercise',
  loadingLabel = 'Adding exercise...',
  title = 'Add an exercise',
  description = 'Add an exercise to your personal library.',
}: ExerciseFormProps) => {
  const id = useId();
  const nameId = `${id}-name`;
  const descriptionId = `${id}-description`;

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
        <p role="alert" className="mb-4 rounded-md bg-error/10 px-3 py-2 text-sm text-error">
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
            value={exerciseForm.name}
            onChange={onChange}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? `${nameId}-error` : undefined}
            required
            className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
          />
          {fieldErrors.name && <p id={`${nameId}-error`} className="mt-1.5 text-sm text-error">{fieldErrors.name}</p>}
        </div>

        <div>
          <label htmlFor={descriptionId} className="mb-1.5 block text-sm font-medium text-text">
            Description
          </label>
          <textarea
            id={descriptionId}
            name="description"
            rows={3}
            value={exerciseForm.description ?? ''}
            onChange={onChange}
            aria-invalid={Boolean(fieldErrors.description)}
            aria-describedby={fieldErrors.description ? `${descriptionId}-error` : undefined}
            className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
          />
          {fieldErrors.description && <p id={`${descriptionId}-error`} className="mt-1.5 text-sm text-error">{fieldErrors.description}</p>}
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

export default ExerciseForm;
