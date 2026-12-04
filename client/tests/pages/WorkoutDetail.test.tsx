import { AxiosError, AxiosHeaders } from 'axios';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WorkoutDetail from '../../src/pages/WorkoutDetail';
import { ToastProvider } from '../../src/components/toast/ToastProvider';

const { apiGet, apiPut } = vi.hoisted(() => ({ apiGet: vi.fn(), apiPut: vi.fn() }));

vi.mock('../../src/api/api.ts', () => ({
  default: { get: apiGet },
  replaceWorkout: apiPut,
}));

const workout = {
  id: 'workout-1',
  name: 'Strength day',
  difficulty: 'hard' as const,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-02T00:00:00.000Z',
  is_owner: true,
  exercises: [
    {
      workoutExerciseId: 'workout-exercise-1',
      id: 'exercise-1',
      name: 'Squat',
      description: 'A lower-body exercise.',
      position: 1,
      sets: [
        { id: 'set-1', set_number: 1, reps: 8, weight: '40' },
        { id: 'set-2', set_number: 2, reps: 6, weight: null },
      ],
    },
    {
      workoutExerciseId: 'workout-exercise-2',
      id: 'exercise-2',
      name: 'Push-up',
      description: null,
      position: 2,
      sets: [{ id: 'set-3', set_number: 1, reps: 12, weight: '0' }],
    },
  ],
};
const exerciseLibrary = [
  { id: 'exercise-1', name: 'Squat', description: 'A lower-body exercise.', created_at: '', updated_at: '', is_owner: true },
  { id: 'exercise-2', name: 'Push-up', description: null, created_at: '', updated_at: '', is_owner: false },
];

function response(data: unknown) {
  return { data: { data } };
}

function apiError(status: number, data: unknown) {
  const config = { url: '/workouts/workout-1', method: 'get', headers: new AxiosHeaders() };
  return new AxiosError('Request failed', 'ERR_BAD_RESPONSE', config, undefined, {
    status,
    statusText: 'Request failed',
    headers: {},
    config,
    data,
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function NavigationControls() {
  const navigate = useNavigate();
  return (
    <nav aria-label="Test workout navigation">
      <button type="button" onClick={() => navigate('/workouts/workout-2')}>Open second workout</button>
    </nav>
  );
}

function renderWorkoutDetail(initialEntry = '/workouts/workout-1') {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route
            path="/workouts/:id"
            element={<><WorkoutDetail /><NavigationControls /></>}
          />
          <Route path="/workouts" element={<WorkoutDetail />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe('WorkoutDetail page', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    apiGet.mockImplementation((url: string) => Promise.resolve(response(url === '/exercises' ? exerciseLibrary : workout)));
    apiPut.mockResolvedValue(response(workout));
  });

  it('shows editing only to owners and initializes a fresh draft that cancel discards', async () => {
    const user = userEvent.setup();
    renderWorkoutDetail();
    await screen.findByRole('heading', { level: 1, name: 'Strength day' });
    await user.click(screen.getByRole('button', { name: 'Edit workout' }));

    expect(await screen.findByRole('textbox', { name: /Name/ })).toHaveValue('Strength day');
    expect(screen.getByRole('combobox', { name: 'Difficulty' })).toHaveValue('hard');
    expect(screen.getByRole('spinbutton', { name: 'Set 1 reps for Squat' })).toHaveValue(8);
    expect(screen.getByRole('spinbutton', { name: 'Set 2 reps for Squat' })).toHaveValue(6);
    expect(screen.getByRole('spinbutton', { name: 'Set 1 weight for Squat' })).toHaveValue(40);
    expect(screen.getByRole('spinbutton', { name: 'Set 1 weight for Push-up' })).toHaveValue(0);

    await user.clear(screen.getByRole('textbox', { name: /Name/ }));
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'Unsaved draft');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(apiPut).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1, name: 'Strength day' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit workout' }));
    expect(await screen.findByRole('textbox', { name: /Name/ })).toHaveValue('Strength day');
  });

  it('keeps shared workouts read-only', async () => {
    apiGet.mockResolvedValue(response({ ...workout, is_owner: false }));
    renderWorkoutDetail();
    await screen.findByRole('heading', { level: 1, name: 'Strength day' });
    expect(screen.queryByRole('button', { name: 'Edit workout' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Name/ })).not.toBeInTheDocument();
  });

  it('sends exactly one complete replacement payload without association or set IDs and displays server detail', async () => {
    const user = userEvent.setup();
    const saved = { ...workout, name: 'Server saved name', exercises: [workout.exercises[1], workout.exercises[0]] };
    apiPut.mockResolvedValue(response(saved));
    renderWorkoutDetail();
    await screen.findByRole('heading', { level: 1, name: 'Strength day' });
    await user.click(screen.getByRole('button', { name: 'Edit workout' }));
    await screen.findByRole('textbox', { name: /Name/ });
    await user.clear(screen.getByRole('textbox', { name: /Name/ }));
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'Updated');
    await user.click(screen.getByRole('button', { name: 'Move Push-up up' }));
    await user.click(screen.getByRole('button', { name: 'Save workout' }));

    await waitFor(() => expect(apiPut).toHaveBeenCalledTimes(1));
    expect(apiPut).toHaveBeenCalledWith('workout-1', {
      name: 'Updated',
      difficulty: 'hard',
      exercises: [
        { exerciseId: 'exercise-2', sets: [{ reps: 12, weight: 0 }] },
        { exerciseId: 'exercise-1', sets: [{ reps: 8, weight: 40 }, { reps: 6, weight: null }] },
      ],
    });
    expect(JSON.stringify(apiPut.mock.calls[0])).not.toMatch(/workoutExerciseId|set-1|set-2|set-3/);
    expect(await screen.findByRole('heading', { level: 1, name: 'Server saved name' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save workout' })).not.toBeInTheDocument();
    expect(await screen.findByRole('status')).toHaveTextContent('Workout updated successfully.');
  });

  it('preserves the draft and displayed workout and shows the API error after save fails', async () => {
    const user = userEvent.setup();
    apiPut.mockRejectedValue(apiError(400, { message: 'Replacement was rejected.' }));
    renderWorkoutDetail();
    await screen.findByRole('heading', { level: 1, name: 'Strength day' });
    await user.click(screen.getByRole('button', { name: 'Edit workout' }));
    const name = await screen.findByRole('textbox', { name: /Name/ });
    await user.clear(name);
    await user.type(name, 'Draft survives');
    await user.click(screen.getByRole('button', { name: 'Save workout' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Replacement was rejected.');
    expect(screen.getByRole('textbox', { name: /Name/ })).toHaveValue('Draft survives');
    expect(screen.getByRole('heading', { level: 1, name: 'Strength day' })).toBeInTheDocument();
    expect(apiPut).toHaveBeenCalledTimes(1);
  });

  it('uses builder validation and does not send an invalid replacement', async () => {
    const user = userEvent.setup();
    renderWorkoutDetail();
    await screen.findByRole('heading', { level: 1, name: 'Strength day' });
    await user.click(screen.getByRole('button', { name: 'Edit workout' }));
    await screen.findByRole('textbox', { name: /Name/ });
    const reps = screen.getByRole('spinbutton', { name: 'Set 1 reps for Squat' });
    await user.clear(reps);
    await user.type(reps, '0');
    await user.click(screen.getByRole('button', { name: 'Save workout' }));
    expect(await screen.findByText(/reps must be a positive whole number/)).toBeInTheDocument();
    expect(apiPut).not.toHaveBeenCalled();
  });

  it('disables saving and sends one request while the replacement is pending', async () => {
    const user = userEvent.setup();
    const request = deferred<ReturnType<typeof response>>();
    apiPut.mockReturnValue(request.promise);
    renderWorkoutDetail();
    await screen.findByRole('heading', { level: 1, name: 'Strength day' });
    await user.click(screen.getByRole('button', { name: 'Edit workout' }));
    await screen.findByRole('textbox', { name: /Name/ });
    await user.click(screen.getByRole('button', { name: 'Save workout' }));
    expect(await screen.findByRole('button', { name: 'Saving workout...' })).toBeDisabled();
    expect(apiPut).toHaveBeenCalledTimes(1);
    await act(async () => request.resolve(response(workout)));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Saving workout...' })).not.toBeInTheDocument());
    expect(apiPut).toHaveBeenCalledTimes(1);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the loading state while the request is pending and renders the resolved workout', async () => {
    const request = deferred<ReturnType<typeof response>>();
    apiGet.mockReturnValue(request.promise);
    renderWorkoutDetail();

    expect(await screen.findByRole('status')).toHaveTextContent('Loading workout details...');
    expect(apiGet).toHaveBeenCalledWith('/workouts/workout-1', expect.objectContaining({ signal: expect.any(AbortSignal) }));

    await act(async () => request.resolve(response(workout)));

    expect(screen.getByRole('heading', { level: 1, name: 'Strength day' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('renders workout metadata, exercises, descriptions, and sets in response order', async () => {
    renderWorkoutDetail();

    expect(await screen.findByRole('heading', { level: 1, name: 'Strength day' })).toBeInTheDocument();
    expect(screen.getByText('hard')).toBeInTheDocument();
    expect(screen.getByText('A lower-body exercise.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Exercises & Planned Sets (2)' })).toBeInTheDocument();

    const exerciseHeadings = screen.getAllByRole('heading', { level: 3 });
    expect(exerciseHeadings.map((heading) => heading.textContent)).toEqual(['Squat', 'Push-up']);

    const squat = within(screen.getByRole('heading', { name: 'Squat' }).closest('article')!);
    const squatRows = squat.getAllByRole('row').slice(1);
    expect(squatRows.map((row) => row.textContent)).toEqual([
      '#18 reps40 kg',
      '#26 repsNot specified',
    ]);

    const pushUp = within(screen.getByRole('heading', { name: 'Push-up' }).closest('article')!);
    expect(pushUp.getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual(['#112 reps0 kg']);
  });

  it('shows an empty state for a workout with no exercises', async () => {
    apiGet.mockResolvedValue(response({ ...workout, exercises: [] }));
    renderWorkoutDetail();

    expect(await screen.findByRole('heading', { name: 'Exercises & Planned Sets (0)' })).toBeInTheDocument();
    expect(screen.getByText('No exercises have been added to this workout yet.')).toBeInTheDocument();
  });

  it('shows a not found message for a 404 and ends loading', async () => {
    apiGet.mockRejectedValue(apiError(404, {}));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderWorkoutDetail();

    expect(await screen.findByRole('heading', { name: 'Workout unavailable' })).toBeInTheDocument();
    expect(screen.getByText('Workout not found.')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows the generic server failure message for other API failures and ends loading', async () => {
    apiGet.mockRejectedValue(apiError(500, {}));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderWorkoutDetail();

    expect(await screen.findByRole('heading', { name: 'Workout unavailable' })).toBeInTheDocument();
    expect(screen.getByText('Failed to load workout details. Please check your connection and try again.')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows a missing ID message and does not request a workout when the route has no ID', async () => {
    renderWorkoutDetail('/workouts');

    expect(await screen.findByText('Workout ID is missing.')).toBeInTheDocument();
    expect(apiGet).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('loads the new route ID and ignores a stale response from the previous ID', async () => {
    const firstRequest = deferred<ReturnType<typeof response>>();
    const secondWorkout = { ...workout, id: 'workout-2', name: 'Mobility', difficulty: 'easy' as const };
    const secondRequest = deferred<ReturnType<typeof response>>();
    apiGet.mockImplementation((url: string) => url === '/workouts/workout-1' ? firstRequest.promise : secondRequest.promise);
    renderWorkoutDetail();

    expect(await screen.findByRole('status')).toHaveTextContent('Loading workout details...');
    expect(apiGet).toHaveBeenCalledWith(
      '/workouts/workout-1',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    const firstSignal = (apiGet.mock.calls[0][1] as { signal: AbortSignal }).signal;

    await act(async () => screen.getByRole('button', { name: 'Open second workout' }).click());

    expect(firstSignal.aborted).toBe(true);
    expect(apiGet).toHaveBeenCalledWith('/workouts/workout-2', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    await act(async () => secondRequest.resolve(response(secondWorkout)));
    expect(await screen.findByRole('heading', { level: 1, name: 'Mobility' })).toBeInTheDocument();

    await act(async () => firstRequest.resolve(response(workout)));
    expect(screen.getByRole('heading', { level: 1, name: 'Mobility' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Strength day' })).not.toBeInTheDocument();
  });

  it('aborts the pending detail request when unmounted', async () => {
    const request = deferred<ReturnType<typeof response>>();
    apiGet.mockReturnValue(request.promise);
    const view = renderWorkoutDetail();

    expect(await screen.findByRole('status')).toHaveTextContent('Loading workout details...');
    const requestOptions = apiGet.mock.calls[0][1] as { signal: AbortSignal };
    expect(requestOptions.signal.aborted).toBe(false);

    view.unmount();

    expect(requestOptions.signal.aborted).toBe(true);
    await act(async () => request.resolve(response(workout)));
  });
});
