import { useState } from 'react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Exercise } from '../../src/types/exercise';
import type { Difficulty, WorkoutExerciseInput } from '../../src/types/workout';
import WorkoutBuilder from '../../src/components/WorkoutBuilder';

const exercises: Exercise[] = [
  { id: 'exercise-squat', name: 'Squat', description: 'Lower body', is_owner: true },
  { id: 'exercise-press', name: 'Overhead press', description: null, is_owner: false },
  { id: 'exercise-row', name: 'Row', description: null, is_owner: true },
];

type SubmitPayload = {
  name: string;
  difficulty: Difficulty;
  exercises: WorkoutExerciseInput[];
};

interface BuilderProps {
  onSubmit?: (payload: SubmitPayload) => Promise<boolean>;
  error?: string | null;
  fieldErrors?: Record<string, string>;
  onClearFieldError?: (field: string) => void;
  onClearIndexedFieldErrors?: () => void;
  loading?: boolean;
  loadingLabel?: string;
}

function renderBuilder({
  onSubmit = vi.fn().mockResolvedValue(true),
  error = null,
  fieldErrors = {},
  onClearFieldError = vi.fn(),
  onClearIndexedFieldErrors = vi.fn(),
  loading = false,
  loadingLabel,
}: BuilderProps = {}) {
  return render(
    <WorkoutBuilder
      availableExercises={exercises}
      onSubmit={onSubmit}
      error={error}
      fieldErrors={fieldErrors}
      onClearFieldError={onClearFieldError}
      onClearIndexedFieldErrors={onClearIndexedFieldErrors}
      loading={loading}
      loadingLabel={loadingLabel}
    />,
  );
}

async function addExercise(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.selectOptions(screen.getByRole('combobox', { name: 'Select exercise to add' }), name);
  await user.click(screen.getByRole('button', { name: 'Add Exercise' }));
}

async function fillWorkoutName(user: ReturnType<typeof userEvent.setup>, name = 'Strength day') {
  await user.type(screen.getByRole('textbox', { name: /Name/ }), name);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

describe('WorkoutBuilder', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows the initial form values and has no selected exercises', () => {
    renderBuilder();

    expect(screen.getByRole('textbox', { name: /Name/ })).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Difficulty' })).toHaveValue('medium');
    expect(screen.getByRole('combobox', { name: 'Select exercise to add' })).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Add Exercise' })).toBeDisabled();
    expect(screen.queryByText('Selected Exercises & Sets')).not.toBeInTheDocument();
  });

  it('prefills edit values and keeps existing exercises unavailable for duplicate selection', () => {
    render(
      <WorkoutBuilder
        availableExercises={exercises}
        initialValues={{
          name: 'Prefilled workout',
          difficulty: 'hard',
          exercises: [{ exerciseId: 'exercise-squat', exerciseName: 'Squat', sets: [{ reps: 7, weight: 25 }] }],
        }}
        onSubmit={vi.fn().mockResolvedValue(false)}
        error={null}
        fieldErrors={{}}
        onClearFieldError={vi.fn()}
        onClearIndexedFieldErrors={vi.fn()}
        loading={false}
      />,
    );

    expect(screen.getByRole('textbox', { name: /Name/ })).toHaveValue('Prefilled workout');
    expect(screen.getByRole('combobox', { name: 'Difficulty' })).toHaveValue('hard');
    expect(screen.getByRole('heading', { name: 'Squat' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Set 1 reps for Squat' })).toHaveValue(7);
    expect(screen.getByRole('spinbutton', { name: 'Set 1 weight for Squat' })).toHaveValue(25);
    expect(screen.queryByRole('option', { name: 'Squat' })).not.toBeInTheDocument();
  });

  it('adds an exercise once with its default set and removes it from available choices', async () => {
    const user = userEvent.setup();
    const onClearIndexedFieldErrors = vi.fn();
    renderBuilder({ onClearIndexedFieldErrors });

    await addExercise(user, 'exercise-squat');

    expect(onClearIndexedFieldErrors).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: 'Squat' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Set 1 reps for Squat' })).toHaveValue(10);
    expect(screen.getByRole('spinbutton', { name: 'Set 1 weight for Squat' })).toHaveValue(null);
    expect(screen.queryByRole('option', { name: 'Squat' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Overhead press' })).toBeInTheDocument();
  });

  it('makes an exercise selectable again after removing it', async () => {
    const user = userEvent.setup();
    const onClearIndexedFieldErrors = vi.fn();
    renderBuilder({ onClearIndexedFieldErrors });

    await addExercise(user, 'exercise-squat');
    onClearIndexedFieldErrors.mockClear();
    await user.click(screen.getByRole('button', { name: 'Remove Squat from workout' }));

    expect(onClearIndexedFieldErrors).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('heading', { name: 'Squat' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Squat' })).toBeInTheDocument();
  });

  it('reorders exercises and disables move controls at the boundaries', async () => {
    const user = userEvent.setup();
    const onClearIndexedFieldErrors = vi.fn();
    renderBuilder({ onClearIndexedFieldErrors });
    await addExercise(user, 'exercise-squat');
    await addExercise(user, 'exercise-press');
    onClearIndexedFieldErrors.mockClear();

    expect(screen.getByRole('button', { name: 'Move Squat up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Overhead press down' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Move Overhead press up' }));
    expect(onClearIndexedFieldErrors).toHaveBeenCalledTimes(1);

    const selected = screen.getByText('Selected Exercises & Sets').parentElement;
    expect(selected).not.toBeNull();
    expect(within(selected!).getAllByRole('heading', { level: 4 }).map((heading) => heading.textContent))
      .toEqual(['Overhead press', 'Squat']);
    expect(screen.getByRole('button', { name: 'Move Overhead press up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Squat down' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Move Squat up' }));
    expect(onClearIndexedFieldErrors).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('button', { name: 'Move Squat down' }));
    expect(onClearIndexedFieldErrors).toHaveBeenCalledTimes(3);
  });

  it('copies the previous set values when adding sets and prevents removing the last set', async () => {
    const user = userEvent.setup();
    const onClearIndexedFieldErrors = vi.fn();
    renderBuilder({ onClearIndexedFieldErrors });
    await addExercise(user, 'exercise-squat');
    onClearIndexedFieldErrors.mockClear();

    await user.clear(screen.getByRole('spinbutton', { name: 'Set 1 reps for Squat' }));
    await user.type(screen.getByRole('spinbutton', { name: 'Set 1 reps for Squat' }), '8');
    await user.type(screen.getByRole('spinbutton', { name: 'Set 1 weight for Squat' }), '42.5');
    await user.click(screen.getByRole('button', { name: '+ Add Set' }));
    expect(onClearIndexedFieldErrors).toHaveBeenCalledTimes(1);

    expect(screen.getByRole('spinbutton', { name: 'Set 2 reps for Squat' })).toHaveValue(8);
    expect(screen.getByRole('spinbutton', { name: 'Set 2 weight for Squat' })).toHaveValue(42.5);
    await user.clear(screen.getByRole('spinbutton', { name: 'Set 2 reps for Squat' }));
    await user.type(screen.getByRole('spinbutton', { name: 'Set 2 reps for Squat' }), '6');
    await user.click(screen.getByRole('button', { name: '+ Add Set' }));
    expect(onClearIndexedFieldErrors).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('spinbutton', { name: 'Set 3 reps for Squat' })).toHaveValue(6);
    expect(screen.getByRole('spinbutton', { name: 'Set 3 weight for Squat' })).toHaveValue(42.5);

    await user.click(screen.getByRole('button', { name: 'Remove set 2 from Squat' }));
    expect(onClearIndexedFieldErrors).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('spinbutton', { name: 'Set 3 reps for Squat' })).not.toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Set 2 reps for Squat' })).toHaveValue(6);
    await user.click(screen.getByRole('button', { name: 'Remove set 2 from Squat' }));
    expect(onClearIndexedFieldErrors).toHaveBeenCalledTimes(4);
    expect(screen.getByRole('button', { name: 'Remove set 1 from Squat' })).toBeDisabled();
  });

  it('converts reps and weight inputs to numbers and clears weight to null in the payload', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(true);
    renderBuilder({ onSubmit });
    await fillWorkoutName(user);
    await addExercise(user, 'exercise-squat');

    const reps = screen.getByRole('spinbutton', { name: 'Set 1 reps for Squat' });
    const weight = screen.getByRole('spinbutton', { name: 'Set 1 weight for Squat' });
    await user.clear(reps);
    await user.type(reps, '12');
    await user.type(weight, '37.25');
    expect(reps).toHaveValue(12);
    expect(weight).toHaveValue(37.25);

    await user.clear(weight);
    await user.click(screen.getByRole('button', { name: 'Create workout' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Strength day',
      difficulty: 'medium',
      exercises: [{ exerciseId: 'exercise-squat', sets: [{ reps: 12, weight: null }] }],
    });
  });

  it.each([
    ['a whitespace-only name', '   ', 'Workout name is required.'],
    ['a name longer than 255 characters', 'W'.repeat(256), 'Workout name must be 255 characters or fewer.'],
  ])('rejects %s', async (_description, name, message) => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(true);
    renderBuilder({ onSubmit });
    await fillWorkoutName(user, name);
    await addExercise(user, 'exercise-squat');
    await user.click(screen.getByRole('button', { name: 'Create workout' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects submission when no exercise has been selected', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(true);
    renderBuilder({ onSubmit });
    await fillWorkoutName(user);
    await user.click(screen.getByRole('button', { name: 'Create workout' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('At least one exercise must be added to the workout.');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each([
    ['zero reps', '0', 'positive whole number'],
  ])('rejects %s', async (_description, value, message) => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(true);
    renderBuilder({ onSubmit });
    await fillWorkoutName(user);
    await addExercise(user, 'exercise-squat');
    const reps = screen.getByRole('spinbutton', { name: 'Set 1 reps for Squat' });
    await user.clear(reps);
    await user.type(reps, value);
    await user.click(screen.getByRole('button', { name: 'Create workout' }));

    expect(await screen.findByText(/reps must be a positive whole number/)).toHaveTextContent(message);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects a negative weight', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(true);
    renderBuilder({ onSubmit });
    await fillWorkoutName(user);
    await addExercise(user, 'exercise-squat');
    await user.type(screen.getByRole('spinbutton', { name: 'Set 1 weight for Squat' }), '-1');
    await user.click(screen.getByRole('button', { name: 'Create workout' }));

    expect(await screen.findByText(/weight must be a finite number greater than or equal to 0/)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits the exact ordered payload with trimmed name, numeric values, and null weights', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(true);
    renderBuilder({ onSubmit });
    await fillWorkoutName(user, '  Full body  ');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Difficulty' }), 'hard');
    await addExercise(user, 'exercise-squat');
    await addExercise(user, 'exercise-press');

    const squatReps = screen.getByRole('spinbutton', { name: 'Set 1 reps for Squat' });
    const squatWeight = screen.getByRole('spinbutton', { name: 'Set 1 weight for Squat' });
    await user.clear(squatReps);
    await user.type(squatReps, '12');
    await user.type(squatWeight, '50.5');
    await user.click(screen.getAllByRole('button', { name: '+ Add Set' })[0]);
    await user.clear(screen.getByRole('spinbutton', { name: 'Set 2 reps for Squat' }));
    await user.type(screen.getByRole('spinbutton', { name: 'Set 2 reps for Squat' }), '10');
    await user.click(screen.getAllByRole('button', { name: '+ Add Set' })[0]);
    await user.clear(screen.getByRole('spinbutton', { name: 'Set 1 reps for Overhead press' }));
    await user.type(screen.getByRole('spinbutton', { name: 'Set 1 reps for Overhead press' }), '8');
    await user.click(screen.getByRole('button', { name: 'Move Overhead press up' }));

    await user.click(screen.getByRole('button', { name: 'Create workout' }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Full body',
      difficulty: 'hard',
      exercises: [
        {
          exerciseId: 'exercise-press',
          sets: [{ reps: 8, weight: null }],
        },
        {
          exerciseId: 'exercise-squat',
          sets: [
            { reps: 12, weight: 50.5 },
            { reps: 10, weight: 50.5 },
            { reps: 10, weight: 50.5 },
          ],
        },
      ],
    });
  });

  it('resets the form after successful submission', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(true);
    renderBuilder({ onSubmit });
    await fillWorkoutName(user, 'My workout');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Difficulty' }), 'easy');
    await addExercise(user, 'exercise-squat');
    await user.click(screen.getByRole('button', { name: 'Create workout' }));

    await waitFor(() => expect(screen.getByRole('textbox', { name: /Name/ })).toHaveValue(''));
    expect(screen.getByRole('combobox', { name: 'Difficulty' })).toHaveValue('medium');
    expect(screen.queryByRole('heading', { name: 'Squat' })).not.toBeInTheDocument();
  });

  it('retains entered values when submission fails', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(false);
    renderBuilder({ onSubmit });
    await fillWorkoutName(user, 'Keep this');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Difficulty' }), 'easy');
    await addExercise(user, 'exercise-squat');
    await user.click(screen.getByRole('button', { name: 'Create workout' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(screen.getByRole('textbox', { name: /Name/ })).toHaveValue('Keep this');
    expect(screen.getByRole('combobox', { name: 'Difficulty' })).toHaveValue('easy');
    expect(screen.getByRole('heading', { name: 'Squat' })).toBeInTheDocument();
  });

  it('shows field errors and clears the corresponding error when its input changes', async () => {
    const user = userEvent.setup();
    const onClearFieldError = vi.fn();
    const onClearIndexedFieldErrors = vi.fn();
    const view = renderBuilder({
      fieldErrors: {
        name: 'Name already exists.',
        'exercises.0.sets.0.reps': 'Reps rejected by server.',
      },
      onClearFieldError,
      onClearIndexedFieldErrors,
    });
    await addExercise(user, 'exercise-squat');
    expect(onClearIndexedFieldErrors).toHaveBeenCalledTimes(1);
    onClearIndexedFieldErrors.mockClear();
    expect(screen.getByText('Name already exists.')).toBeInTheDocument();
    expect(screen.getByText('Reps rejected by server.')).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'New name');
    await user.type(screen.getByRole('spinbutton', { name: 'Set 1 reps for Squat' }), '2');
    await user.type(screen.getByRole('spinbutton', { name: 'Set 1 weight for Squat' }), '15');
    expect(onClearFieldError).toHaveBeenCalledWith('name');
    expect(onClearFieldError).toHaveBeenCalledWith('exercises.0.sets.0.reps');
    expect(onClearFieldError).toHaveBeenCalledWith('exercises.0.sets.0.weight');
    expect(onClearIndexedFieldErrors).not.toHaveBeenCalled();

    view.rerender(
      <WorkoutBuilder
        availableExercises={exercises}
        onSubmit={vi.fn().mockResolvedValue(true)}
        error={null}
        fieldErrors={{}}
        onClearFieldError={onClearFieldError}
        onClearIndexedFieldErrors={onClearIndexedFieldErrors}
        loading={false}
      />,
    );
    expect(screen.queryByText('Name already exists.')).not.toBeInTheDocument();
    expect(screen.queryByText('Reps rejected by server.')).not.toBeInTheDocument();
  });

  it('shows a general error from the parent', () => {
    renderBuilder({ error: 'Workout could not be saved.' });

    expect(screen.getByRole('alert')).toHaveTextContent('Workout could not be saved.');
  });

  it('shows pending submission state until the parent request settles', async () => {
    const request = deferred<boolean>();
    const user = userEvent.setup();

    function PendingHarness() {
      const [loading, setLoading] = useState(false);
      const submit = async () => {
        setLoading(true);
        const succeeded = await request.promise;
        setLoading(false);
        return succeeded;
      };

      return (
        <WorkoutBuilder
          availableExercises={exercises}
          onSubmit={submit}
          error={null}
          fieldErrors={{}}
          onClearFieldError={() => undefined}
          onClearIndexedFieldErrors={() => undefined}
          loading={loading}
          loadingLabel="Saving workout..."
        />
      );
    }

    render(<PendingHarness />);
    await fillWorkoutName(user);
    await addExercise(user, 'exercise-squat');
    await user.click(screen.getByRole('button', { name: 'Create workout' }));

    expect(await screen.findByRole('button', { name: 'Saving workout...' })).toBeDisabled();
    request.resolve(true);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Create workout' })).toBeEnabled());
  });
});
