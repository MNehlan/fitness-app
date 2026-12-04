import { AxiosError, AxiosHeaders } from 'axios';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Exercises from '../../src/pages/Exercises';
import { AuthProvider } from '../../src/context/AuthContext';
import { ToastProvider } from '../../src/components/toast/ToastProvider';

const { apiGet, apiPost, apiPatch, apiDelete, interceptorUse, interceptorEject } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
  interceptorUse: vi.fn<(...args: [unknown, unknown]) => number>(() => 1),
  interceptorEject: vi.fn(),
}));

vi.mock('../../src/api/api.ts', () => ({
  default: {
    get: apiGet,
    post: apiPost,
    patch: apiPatch,
    delete: apiDelete,
    interceptors: { response: { use: interceptorUse, eject: interceptorEject } },
  },
}));

const authenticatedUser = { id: 'user-1', name: 'Avery Example', email: 'avery@example.com' };
const ownedExercise = {
  id: 'exercise-1', name: 'Squat', description: 'A lower-body exercise.',
  created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', is_owner: true,
};
const sharedExercise = {
  id: 'exercise-2', name: 'Push-up', description: null,
  created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', is_owner: false,
};

function response(data: unknown) {
  return { data: { data } };
}

function apiError(status: number, data: unknown) {
  const config = { url: '/exercises', method: 'post', headers: new AxiosHeaders() };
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

function renderExercises() {
  return render(
    <MemoryRouter initialEntries={['/exercises']}>
      <ToastProvider>
        <AuthProvider>
          <Exercises />
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

async function waitForExerciseRequest() {
  await waitFor(() => expect(apiGet).toHaveBeenCalledWith('/exercises', expect.objectContaining({ signal: expect.any(AbortSignal) })));
}

async function getExerciseCard(name: string) {
  const heading = await screen.findByRole('heading', { name });
  const card = heading.closest('article');
  if (!card) throw new Error(`Exercise card for ${name} was not found`);
  return within(card);
}

describe('Exercises page', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    apiGet.mockImplementation((url: string) => {
      if (url === '/auth/me') return Promise.resolve(response(authenticatedUser));
      if (url === '/exercises') return Promise.resolve(response([ownedExercise]));
      throw new Error(`Unexpected GET ${url}`);
    });
    interceptorUse.mockReturnValue(1);

    // jsdom in the supported test runtime provides crypto.randomUUID; assert this
    // here so a runtime change fails clearly rather than silently masking it.
    expect(globalThis.crypto.randomUUID).toBeTypeOf('function');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows list loading and then renders exercises from the API envelope', async () => {
    const listRequest = deferred<ReturnType<typeof response>>();
    apiGet.mockImplementation((url: string) => url === '/auth/me'
      ? Promise.resolve(response(authenticatedUser))
      : listRequest.promise);
    renderExercises();

    await waitForExerciseRequest();
    expect(screen.getByText('Loading exercises...')).toBeInTheDocument();
    listRequest.resolve(response([ownedExercise, sharedExercise]));

    expect(await screen.findByRole('heading', { name: 'Squat' })).toBeInTheDocument();
    expect(screen.getByText('A lower-body exercise.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Push-up' })).toBeInTheDocument();
    expect(screen.getByText('No description provided.')).toBeInTheDocument();
  });

  it('shows the empty state when the library response contains no exercises', async () => {
    apiGet.mockImplementation((url: string) => Promise.resolve(response(url === '/auth/me' ? authenticatedUser : [])));
    renderExercises();

    expect(await screen.findByRole('heading', { name: 'No exercises yet' })).toBeInTheDocument();
  });

  it('shows a fetch error when loading exercises fails', async () => {
    apiGet.mockImplementation((url: string) => url === '/auth/me'
      ? Promise.resolve(response(authenticatedUser))
      : Promise.reject(apiError(500, {})));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderExercises();

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load exercises. Please try again.');
    expect(screen.queryByRole('heading', { name: 'No exercises yet' })).not.toBeInTheDocument();
  });

  it('allows anonymous browsing and shows the login prompt instead of the create form', async () => {
    apiGet.mockImplementation((url: string) => Promise.resolve(response(url === '/auth/me' ? null : [sharedExercise])));
    renderExercises();

    expect(await screen.findByRole('heading', { name: 'Push-up' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Add an exercise' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in to create an exercise' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('button', { name: 'Add exercise' })).not.toBeInTheDocument();
  });

  it('shows edit and delete actions only for owned exercises', async () => {
    apiGet.mockImplementation((url: string) => Promise.resolve(response(url === '/auth/me' ? authenticatedUser : [ownedExercise, sharedExercise])));
    renderExercises();

    await screen.findByRole('heading', { name: 'Push-up' });
    const owned = await getExerciseCard('Squat');
    const shared = await getExerciseCard('Push-up');
    expect(owned.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(owned.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(shared.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(shared.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('creates an exercise with the entered payload, resets the form, and shows a success toast', async () => {
    const created = {
      id: 'exercise-3', name: 'Deadlift', description: 'Hip hinge.',
      created_at: '2026-01-02T00:00:00.000Z', updated_at: '2026-01-02T00:00:00.000Z',
    };
    apiPost.mockResolvedValue(response(created));
    renderExercises();
    const user = userEvent.setup();

    const name = await screen.findByRole('textbox', { name: /Name/ });
    const description = screen.getByRole('textbox', { name: 'Description' });
    await user.type(name, created.name);
    await user.type(description, created.description);
    await user.click(screen.getByRole('button', { name: 'Add exercise' }));

    expect(apiPost).toHaveBeenCalledWith('/exercises/', { name: created.name, description: created.description });
    expect(await screen.findByRole('heading', { name: 'Deadlift' })).toBeInTheDocument();
    const createdCard = await getExerciseCard('Deadlift');
    expect(createdCard.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(createdCard.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Name/ })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Description' })).toHaveValue('');
    expect(within(screen.getByRole('region', { name: 'Notifications' })).getByRole('status')).toHaveTextContent('Exercise created successfully.');
  });

  it('does not send a create request for a whitespace-only name', async () => {
    renderExercises();
    const user = userEvent.setup();

    await user.type(await screen.findByRole('textbox', { name: /Name/ }), '   ');
    await user.click(screen.getByRole('button', { name: 'Add exercise' }));

    expect(apiPost).not.toHaveBeenCalled();
  });

  it('shows create field errors beside their fields', async () => {
    apiPost.mockRejectedValue(apiError(400, { errors: [
      { field: 'name', message: 'Name is already used.' },
      { field: 'description', message: 'Description is too long.' },
    ] }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderExercises();
    const user = userEvent.setup();

    await user.type(await screen.findByRole('textbox', { name: /Name/ }), 'Squat');
    await user.type(screen.getByRole('textbox', { name: 'Description' }), 'Duplicate');
    await user.click(screen.getByRole('button', { name: 'Add exercise' }));

    expect(await screen.findByText('Name is already used.')).toBeInTheDocument();
    expect(screen.getByText('Description is too long.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a general create error', async () => {
    apiPost.mockRejectedValue(apiError(400, { errors: [{ field: '', message: 'Exercise could not be saved.' }] }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderExercises();
    const user = userEvent.setup();

    await user.type(await screen.findByRole('textbox', { name: /Name/ }), 'Squat');
    await user.click(screen.getByRole('button', { name: 'Add exercise' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Exercise could not be saved.');
  });

  it('updates an exercise with the entered payload and shows the updated card and toast', async () => {
    const { is_owner, ...mutationResponse } = ownedExercise;
    expect(is_owner).toBe(true);
    const updated = { ...mutationResponse, name: 'Front squat', description: 'Updated description.' };
    apiPatch.mockResolvedValue(response(updated));
    renderExercises();
    const user = userEvent.setup();

    await user.click((await getExerciseCard('Squat')).getByRole('button', { name: 'Edit' }));
    const editForm = within(screen.getByRole('heading', { name: 'Edit exercise' }).closest('section')!);
    const name = editForm.getByRole('textbox', { name: /Name/ });
    const description = editForm.getByRole('textbox', { name: 'Description' });
    await user.clear(name);
    await user.type(name, updated.name);
    await user.clear(description);
    await user.type(description, updated.description);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(apiPatch).toHaveBeenCalledWith('/exercises/exercise-1', {
      name: updated.name, description: updated.description,
    });
    expect(await screen.findByRole('heading', { name: 'Front squat' })).toBeInTheDocument();
    expect(screen.getByText('Updated description.')).toBeInTheDocument();
    const updatedCard = await getExerciseCard('Front squat');
    expect(updatedCard.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(updatedCard.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Notifications' })).getByRole('status')).toHaveTextContent('Exercise updated successfully.');
  });

  it('cancels editing and restores the original exercise card', async () => {
    renderExercises();
    const user = userEvent.setup();

    await user.click((await getExerciseCard('Squat')).getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('heading', { name: 'Squat' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });

  it('keeps edit mode open and displays an update error after failure', async () => {
    apiPatch.mockRejectedValue(apiError(400, { message: 'Update was rejected.' }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderExercises();
    const user = userEvent.setup();

    await user.click((await getExerciseCard('Squat')).getByRole('button', { name: 'Edit' }));
    const editName = within(screen.getByRole('heading', { name: 'Edit exercise' }).closest('section')!).getByRole('textbox', { name: /Name/ });
    await user.clear(editName);
    await user.type(editName, 'Changed squat');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Update was rejected.');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    expect(apiPatch).toHaveBeenCalledWith('/exercises/exercise-1', {
      name: 'Changed squat', description: 'A lower-body exercise.',
    });
  });

  it('deletes an exercise and shows a success toast', async () => {
    apiDelete.mockResolvedValue({ data: {} });
    renderExercises();
    const user = userEvent.setup();

    await user.click((await getExerciseCard('Squat')).getByRole('button', { name: 'Delete' }));

    expect(apiDelete).toHaveBeenCalledWith('/exercises/exercise-1');
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Squat' })).not.toBeInTheDocument());
    expect(within(screen.getByRole('region', { name: 'Notifications' })).getByRole('status')).toHaveTextContent('Exercise deleted successfully.');
  });

  it('retains an exercise and shows its error after deletion fails', async () => {
    apiDelete.mockRejectedValue(apiError(403, { message: 'Exercise could not be deleted.' }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderExercises();
    const user = userEvent.setup();

    await user.click((await getExerciseCard('Squat')).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Exercise could not be deleted.');
    expect(screen.getByRole('heading', { name: 'Squat' })).toBeInTheDocument();
  });

  it('shows the pending create state and disables the submit button', async () => {
    const request = deferred<ReturnType<typeof response>>();
    apiPost.mockReturnValue(request.promise);
    renderExercises();
    const user = userEvent.setup();

    await user.type(await screen.findByRole('textbox', { name: /Name/ }), 'Deadlift');
    await user.click(screen.getByRole('button', { name: 'Add exercise' }));
    expect(screen.getByRole('button', { name: 'Adding exercise...' })).toBeDisabled();

    request.resolve(response({
      id: 'exercise-3', name: 'Deadlift', description: '',
      created_at: '2026-01-02T00:00:00.000Z', updated_at: '2026-01-02T00:00:00.000Z',
    }));
    expect(await screen.findByRole('heading', { name: 'Deadlift' })).toBeInTheDocument();
  });

  it('shows the pending update state and disables save and cancel', async () => {
    const request = deferred<ReturnType<typeof response>>();
    apiPatch.mockReturnValue(request.promise);
    renderExercises();
    const user = userEvent.setup();

    await user.click((await getExerciseCard('Squat')).getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByRole('button', { name: 'Saving changes...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();

    const { is_owner, ...mutationResponse } = ownedExercise;
    expect(is_owner).toBe(true);
    request.resolve(response({ ...mutationResponse, name: 'Squat' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument());
  });

  it('shows the pending delete state and disables the delete button', async () => {
    const request = deferred<{ data: unknown }>();
    apiDelete.mockReturnValue(request.promise);
    renderExercises();
    const user = userEvent.setup();

    await user.click((await getExerciseCard('Squat')).getByRole('button', { name: 'Delete' }));
    expect(screen.getByRole('button', { name: 'Deleting...' })).toBeDisabled();

    request.resolve({ data: {} });
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Squat' })).not.toBeInTheDocument());
  });
});
