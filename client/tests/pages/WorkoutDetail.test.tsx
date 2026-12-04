import { AxiosError, AxiosHeaders } from 'axios';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WorkoutDetail from '../../src/pages/WorkoutDetail';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));

vi.mock('../../src/api/api.ts', () => ({
  default: { get: apiGet },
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
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/workouts/:id"
          element={<><WorkoutDetail /><NavigationControls /></>}
        />
        <Route path="/workouts" element={<WorkoutDetail />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('WorkoutDetail page', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    apiGet.mockResolvedValue(response(workout));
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
