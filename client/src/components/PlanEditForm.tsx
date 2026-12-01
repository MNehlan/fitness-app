import { useId, useState } from 'react';
import type React from 'react';
import type { UpdatePlanRequest } from '../types/plan';

interface PlanEditFormProps {
  initialValues: UpdatePlanRequest;
  onSubmit: (values: UpdatePlanRequest) => Promise<boolean>;
  onCancel: () => void;
  error: string | null;
  fieldErrors: Record<string, string>;
  onClearFieldError: (field: string) => void;
  loading: boolean;
}

const PlanEditForm = ({
  initialValues,
  onSubmit,
  onCancel,
  error,
  fieldErrors,
  onClearFieldError,
  loading,
}: PlanEditFormProps) => {
  const id = useId();
  const nameId = `${id}-name`;
  const descriptionId = `${id}-description`;
  const durationId = `${id}-duration`;
  const [name, setName] = useState(initialValues.name);
  const [description, setDescription] = useState(initialValues.description);
  const [durationDays, setDurationDays] = useState(String(initialValues.duration_days));
  const [clientFieldErrors, setClientFieldErrors] = useState<Record<string, string>>({});
  const displayedFieldErrors = { ...fieldErrors, ...clientFieldErrors };

  const clearFieldError = (field: string) => {
    onClearFieldError(field);
    setClientFieldErrors((previous) => {
      const next = { ...previous };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const parsedDuration = durationDays === '' ? NaN : Number(durationDays);
    const nextErrors: Record<string, string> = {};

    if (trimmedName.length < 3) nextErrors.name = 'Plan name must be at least 3 characters.';
    else if (trimmedName.length > 255) nextErrors.name = 'Plan name must be 255 characters or fewer.';
    if (!Number.isInteger(parsedDuration) || parsedDuration < 1 || parsedDuration > 90) {
      nextErrors.duration_days = 'Duration must be a whole number from 1 to 90.';
    }

    setClientFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    await onSubmit({ name: trimmedName, description, duration_days: parsedDuration });
  };

  return (
    <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
      <header className="mb-5">
        <h2 className="text-lg font-semibold text-text">Edit plan</h2>
        <p className="mt-1 text-sm leading-6 text-text-secondary">Update this plan’s details.</p>
      </header>

      {error && <p role="alert" className="mb-4 rounded-md bg-error/15 px-3 py-2 text-sm text-error">{error}</p>}

      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        <div>
          <label htmlFor={nameId} className="mb-1.5 block text-sm font-medium text-text">
            Name <span aria-hidden="true">*</span>
          </label>
          <input
            id={nameId}
            type="text"
            value={name}
            onChange={(event) => { setName(event.target.value); clearFieldError('name'); }}
            aria-invalid={Boolean(displayedFieldErrors.name)}
            aria-describedby={displayedFieldErrors.name ? `${nameId}-error` : undefined}
            required
            maxLength={255}
            className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
          />
          {displayedFieldErrors.name && <p id={`${nameId}-error`} className="mt-1.5 text-sm text-error">{displayedFieldErrors.name}</p>}
        </div>

        <div>
          <label htmlFor={descriptionId} className="mb-1.5 block text-sm font-medium text-text">Description <span className="font-normal text-text-secondary">(optional)</span></label>
          <textarea
            id={descriptionId}
            rows={3}
            value={description}
            onChange={(event) => { setDescription(event.target.value); clearFieldError('description'); }}
            aria-invalid={Boolean(displayedFieldErrors.description)}
            aria-describedby={displayedFieldErrors.description ? `${descriptionId}-error` : undefined}
            className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
          />
          {displayedFieldErrors.description && <p id={`${descriptionId}-error`} className="mt-1.5 text-sm text-error">{displayedFieldErrors.description}</p>}
        </div>

        <div>
          <label htmlFor={durationId} className="mb-1.5 block text-sm font-medium text-text">
            Duration (days) <span aria-hidden="true">*</span>
          </label>
          <input
            id={durationId}
            type="number"
            min={1}
            max={90}
            step={1}
            value={durationDays}
            onChange={(event) => { setDurationDays(event.target.value); clearFieldError('duration_days'); }}
            aria-invalid={Boolean(displayedFieldErrors.duration_days)}
            aria-describedby={displayedFieldErrors.duration_days ? `${durationId}-error` : undefined}
            required
            className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 sm:max-w-xs"
          />
          {displayedFieldErrors.duration_days && <p id={`${durationId}-error`} className="mt-1.5 text-sm text-error">{displayedFieldErrors.duration_days}</p>}
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={loading}
            className="rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? 'Saving...' : 'Save'}
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="rounded-md border border-border px-4 py-2.5 text-sm font-medium text-text transition hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
};

export default PlanEditForm;
