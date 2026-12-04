import { AxiosError, AxiosHeaders } from 'axios';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../../src/types/auth';
import { AuthProvider } from '../../src/context/AuthContext';
import useAuth from '../../src/context/useAuth';

const { apiGet, apiPost, interceptorUse, interceptorEject } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  interceptorUse: vi.fn<(...args: [unknown, unknown]) => number>(() => 1),
  interceptorEject: vi.fn(),
}));

vi.mock('../../src/api/api.ts', () => ({
  default: {
    get: apiGet,
    post: apiPost,
    interceptors: { response: { use: interceptorUse, eject: interceptorEject } },
  },
}));

const user: User = { id: 'user-1', name: 'Avery Example', email: 'avery@example.com' };
const credentials = { email: 'avery@example.com', password: 'secure-password' };
const registration = { name: 'Avery Example', ...credentials };

function TestConsumer() {
  const auth = useAuth();

  return (
    <section>
      <output aria-label="user">{auth.user ? JSON.stringify(auth.user) : 'null'}</output>
      <output aria-label="loading">{String(auth.loading)}</output>
      <output aria-label="error">{auth.error ?? 'null'}</output>
      <button onClick={() => void auth.login(credentials)}>Login</button>
      <button onClick={() => void auth.demoLogin()}>Demo login</button>
      <button onClick={() => void auth.register(registration)}>Register</button>
      <button onClick={() => void auth.logout()}>Logout</button>
    </section>
  );
}

function RouterState() {
  const location = useLocation();

  return (
    <>
      <output aria-label="location">{JSON.stringify({
        pathname: location.pathname,
        search: location.search,
        hash: location.hash,
      })}</output>
      <output aria-label="navigation-state">{JSON.stringify(location.state)}</output>
    </>
  );
}

function renderAuth(initialEntry = '/') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <TestConsumer />
        <RouterState />
      </AuthProvider>
    </MemoryRouter>,
  );
}

function response(data: unknown) {
  return { data: { data } };
}

function axiosError(status: number, method = 'get', url = '/auth/me') {
  const config = { url, method, headers: new AxiosHeaders() };
  return new AxiosError('Request failed', 'ERR_BAD_RESPONSE', config, undefined, {
    status,
    statusText: 'Request failed',
    headers: {},
    config,
    data: {},
  });
}

function registeredRejectionHandler() {
  expect(interceptorUse).toHaveBeenCalledTimes(1);
  const rejectionHandler = interceptorUse.mock.calls[0]?.[1] as (error: unknown) => Promise<unknown>;
  expect(rejectionHandler).toBeTypeOf('function');
  return rejectionHandler;
}

describe('AuthProvider', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.resetAllMocks();
    interceptorUse.mockReturnValue(1);
  });

  it('starts with no user and loading while /auth/me is pending', () => {
    apiGet.mockReturnValue(new Promise(() => undefined));

    renderAuth();

    expect(screen.getByLabelText('user')).toHaveTextContent('null');
    expect(screen.getByLabelText('loading')).toHaveTextContent('true');
    expect(apiGet).toHaveBeenCalledWith('/auth/me', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('populates the user after a successful /auth/me request', async () => {
    apiGet.mockResolvedValue(response(user));

    renderAuth();

    expect(await screen.findByText(JSON.stringify(user))).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('loading')).toHaveTextContent('false'));
  });

  it('treats an Axios 401 from /auth/me as a signed-out session without an error', async () => {
    apiGet.mockRejectedValue(axiosError(401));

    renderAuth();

    await waitFor(() => expect(screen.getByLabelText('loading')).toHaveTextContent('false'));
    expect(screen.getByLabelText('user')).toHaveTextContent('null');
    expect(screen.getByLabelText('error')).toHaveTextContent('null');
  });

  it('shows the fallback error for a server error from /auth/me', async () => {
    apiGet.mockRejectedValue(axiosError(500));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    renderAuth();

    expect(await screen.findByText('Unable to verify your session. Please try again.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('loading')).toHaveTextContent('false'));
    consoleError.mockRestore();
  });

  it('logs in with the supplied credentials, populates the user, and clears the error', async () => {
    apiGet.mockRejectedValue(axiosError(500));
    apiPost.mockResolvedValue(response(user));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const userEventInstance = userEvent.setup();

    renderAuth();
    await screen.findByText('Unable to verify your session. Please try again.');
    await userEventInstance.click(screen.getByRole('button', { name: 'Login' }));

    await waitFor(() => expect(screen.getByLabelText('error')).toHaveTextContent('null'));
    expect(screen.getByLabelText('user')).toHaveTextContent(JSON.stringify(user));
    expect(apiPost).toHaveBeenCalledWith('/auth/login', credentials);
  });

  it('registers with the supplied data and populates the user', async () => {
    apiGet.mockResolvedValue(response(null));
    apiPost.mockResolvedValue(response(user));
    const userEventInstance = userEvent.setup();

    renderAuth();
    await waitFor(() => expect(screen.getByLabelText('loading')).toHaveTextContent('false'));
    await userEventInstance.click(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => expect(screen.getByLabelText('user')).toHaveTextContent(JSON.stringify(user)));
    expect(apiPost).toHaveBeenCalledWith('/auth/register', registration);
  });

  it('stores the user returned by demo login through shared auth state', async () => {
    apiGet.mockResolvedValue(response(null));
    apiPost.mockResolvedValue(response(user));
    const userEventInstance = userEvent.setup();
    renderAuth();
    await waitFor(() => expect(screen.getByLabelText('loading')).toHaveTextContent('false'));
    await userEventInstance.click(screen.getByRole('button', { name: 'Demo login' }));

    await waitFor(() => expect(screen.getByLabelText('user')).toHaveTextContent(JSON.stringify(user)));
    expect(apiPost).toHaveBeenCalledWith('/auth/demo-login');
  });

  it('logs out, clears the user, and clears the error', async () => {
    apiGet.mockRejectedValue(axiosError(500));
    apiPost.mockResolvedValue({ data: {} });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const userEventInstance = userEvent.setup();

    renderAuth();
    await screen.findByText('Unable to verify your session. Please try again.');
    await userEventInstance.click(screen.getByRole('button', { name: 'Logout' }));

    await waitFor(() => expect(screen.getByLabelText('user')).toHaveTextContent('null'));
    expect(screen.getByLabelText('error')).toHaveTextContent('null');
    expect(apiPost).toHaveBeenCalledWith('/auth/logout');
  });

  it('aborts the /auth/me request when the provider unmounts', async () => {
    apiGet.mockReturnValue(new Promise(() => undefined));

    const view = renderAuth();
    const requestConfig = apiGet.mock.calls[0]?.[1] as { signal: AbortSignal };

    expect(requestConfig.signal.aborted).toBe(false);
    view.unmount();

    await waitFor(() => expect(requestConfig.signal.aborted).toBe(true));
  });

  it.each(['post', 'put', 'patch', 'delete'])(
    'redirects unauthorized %s requests to /login and preserves the original location',
    async (method) => {
      apiGet.mockReturnValue(new Promise(() => undefined));
      interceptorUse.mockReturnValue(37);
      renderAuth('/workouts?week=2#today');
      const rejectResponse = registeredRejectionHandler();
      const error = axiosError(401, method, '/workouts/42');

      await act(async () => {
        await expect(rejectResponse(error)).rejects.toBe(error);
      });

      expect(screen.getByLabelText('location')).toHaveTextContent(
        JSON.stringify({ pathname: '/login', search: '', hash: '' }),
      );
      expect(JSON.parse(screen.getByLabelText('navigation-state').textContent ?? 'null')).toMatchObject({
        from: { pathname: '/workouts', search: '?week=2', hash: '#today' },
      });
    },
  );

  it('does not redirect for an unauthorized GET request', async () => {
    apiGet.mockReturnValue(new Promise(() => undefined));
    renderAuth('/workouts?week=2#today');
    const rejectResponse = registeredRejectionHandler();
    const error = axiosError(401, 'get', '/workouts');

    await expect(rejectResponse(error)).rejects.toBe(error);

    expect(screen.getByLabelText('location')).toHaveTextContent(
      JSON.stringify({ pathname: '/workouts', search: '?week=2', hash: '#today' }),
    );
    expect(screen.getByLabelText('navigation-state')).toHaveTextContent('null');
  });

  it.each(['/auth/login', '/auth/register', '/auth/logout'])(
    'does not redirect for a 401 response from %s',
    async (url) => {
      apiGet.mockReturnValue(new Promise(() => undefined));
      renderAuth('/workouts?week=2#today');
      const rejectResponse = registeredRejectionHandler();
      const error = axiosError(401, 'post', url);

      await expect(rejectResponse(error)).rejects.toBe(error);

      expect(screen.getByLabelText('location')).toHaveTextContent(
        JSON.stringify({ pathname: '/workouts', search: '?week=2', hash: '#today' }),
      );
      expect(screen.getByLabelText('navigation-state')).toHaveTextContent('null');
    },
  );

  it('registers the response interceptor on mount and ejects its ID on unmount', () => {
    apiGet.mockReturnValue(new Promise(() => undefined));
    interceptorUse.mockReturnValue(37);

    const view = renderAuth();

    expect(interceptorUse).toHaveBeenCalledTimes(1);
    expect(interceptorUse).toHaveBeenCalledWith(expect.any(Function), expect.any(Function));
    view.unmount();
    expect(interceptorEject).toHaveBeenCalledWith(37);
  });
});
