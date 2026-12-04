import { AxiosError, AxiosHeaders } from 'axios';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Login from '../../src/pages/Login';
import Register from '../../src/pages/Register';
import { AuthProvider } from '../../src/context/AuthContext';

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

const authenticatedUser = { id: 'user-1', name: 'Avery Example', email: 'avery@example.com' };

function LocationProbe() {
  const location = useLocation();
  return <output aria-label="location">{JSON.stringify({
    pathname: location.pathname,
    search: location.search,
    hash: location.hash,
  })}</output>;
}

function renderPage(page: 'login' | 'register', initialEntry?: string | { pathname: string; state?: unknown }) {
  const Page = page === 'login' ? Login : Register;
  return render(
    <MemoryRouter initialEntries={[initialEntry ?? `/${page}`]}>
      <AuthProvider>
        <Page />
        <LocationProbe />
      </AuthProvider>
    </MemoryRouter>,
  );
}

function response(data: unknown) {
  return { data: { data } };
}

function apiError(status: number, data: unknown) {
  const config = { url: '/auth/form', method: 'post', headers: new AxiosHeaders() };
  return new AxiosError('Request failed', 'ERR_BAD_RESPONSE', config, undefined, {
    status,
    statusText: 'Request failed',
    headers: {},
    config,
    data,
  });
}

const loginFields = [
  { label: 'Email', value: 'avery@example.com' },
  { label: 'Password', value: 'secure-password' },
];

const registerFields = [
  { label: 'Name', value: 'Avery Example' },
  ...loginFields,
];

async function fillFields(fields: typeof registerFields) {
  const user = userEvent.setup();
  for (const field of fields) {
    await user.type(screen.getByLabelText(field.label), field.value);
  }
  return user;
}

describe('Login and Register pages', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    apiGet.mockResolvedValue(response(null));
    interceptorUse.mockReturnValue(1);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('logs in with the entered credentials and navigates to the default destination', async () => {
    apiPost.mockResolvedValue(response(authenticatedUser));
    renderPage('login');
    const user = await fillFields(loginFields);
    await user.click(screen.getByRole('button', { name: 'Login' }));

    await waitFor(() => expect(screen.getByLabelText('location')).toHaveTextContent(
      JSON.stringify({ pathname: '/', search: '', hash: '' }),
    ));
    expect(apiPost).toHaveBeenCalledWith('/auth/login', {
      email: 'avery@example.com', password: 'secure-password',
    });
  });

  it('restores the original pathname, query, and hash after login', async () => {
    apiPost.mockResolvedValue(response(authenticatedUser));
    renderPage('login', {
      pathname: '/login',
      state: { from: { pathname: '/workouts/42', search: '?week=2', hash: '#today' } },
    });
    const user = await fillFields(loginFields);
    await user.click(screen.getByRole('button', { name: 'Login' }));

    await waitFor(() => expect(screen.getByLabelText('location')).toHaveTextContent(
      JSON.stringify({ pathname: '/workouts/42', search: '?week=2', hash: '#today' }),
    ));
  });

  it('logs in as demo and restores the requested pathname, query, and hash', async () => {
    apiPost.mockResolvedValue(response(authenticatedUser));
    renderPage('login', {
      pathname: '/login',
      state: { from: { pathname: '/workouts/42', search: '?week=2', hash: '#today' } },
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Continue as Demo User' }));

    await waitFor(() => expect(screen.getByLabelText('location')).toHaveTextContent(
      JSON.stringify({ pathname: '/workouts/42', search: '?week=2', hash: '#today' }),
    ));
    expect(apiPost).toHaveBeenCalledTimes(1);
    expect(apiPost).toHaveBeenCalledWith('/auth/demo-login');
  });

  it('disables duplicate demo submissions and shows an error on failure', async () => {
    let rejectPost!: (error: unknown) => void;
    apiPost.mockReturnValue(new Promise((_resolve, reject) => { rejectPost = reject; }));
    renderPage('login');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Continue as Demo User' }));
    const pendingButton = screen.getByRole('button', { name: 'Starting demo...' });
    expect(pendingButton).toBeDisabled();
    await user.click(pendingButton);
    expect(apiPost).toHaveBeenCalledTimes(1);

    await act(async () => rejectPost(apiError(503, { message: 'Demo login is unavailable' })));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to start a demo session. Please try again.');
    expect(screen.getByRole('button', { name: 'Continue as Demo User' })).toBeEnabled();
  });

  it('registers with the entered form data and navigates to the default destination', async () => {
    apiPost.mockResolvedValue(response(authenticatedUser));
    renderPage('register');
    const user = await fillFields(registerFields);
    await user.click(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => expect(screen.getByLabelText('location')).toHaveTextContent(
      JSON.stringify({ pathname: '/', search: '', hash: '' }),
    ));
    expect(apiPost).toHaveBeenCalledWith('/auth/register', {
      name: 'Avery Example', email: 'avery@example.com', password: 'secure-password',
    });
  });

  it('restores the original pathname, query, and hash after registration', async () => {
    apiPost.mockResolvedValue(response(authenticatedUser));
    renderPage('register', {
      pathname: '/register',
      state: { from: { pathname: '/plans', search: '?active=true', hash: '#details' } },
    });
    const user = await fillFields(registerFields);
    await user.click(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => expect(screen.getByLabelText('location')).toHaveTextContent(
      JSON.stringify({ pathname: '/plans', search: '?active=true', hash: '#details' }),
    ));
  });

  it('shows recognized login field errors and clears the matching field and general errors on edit', async () => {
    apiPost.mockRejectedValue(apiError(400, { errors: [
      { field: 'email', message: 'Enter a valid email.' },
      { field: 'password', message: 'Password is incorrect.' },
    ] }));
    renderPage('login');
    const user = await fillFields(loginFields);
    await user.click(screen.getByRole('button', { name: 'Login' }));

    expect(await screen.findByText('Enter a valid email.')).toBeInTheDocument();
    expect(screen.getByText('Password is incorrect.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.clear(screen.getByRole('textbox', { name: 'Email' }));
    expect(screen.queryByText('Enter a valid email.')).not.toBeInTheDocument();
    expect(screen.getByText('Password is incorrect.')).toBeInTheDocument();
  });

  it('shows recognized registration field errors and clears the matching field and general errors on edit', async () => {
    apiPost.mockRejectedValue(apiError(400, { errors: [
      { field: 'name', message: 'Name is too short.' },
      { field: 'email', message: 'Email is already taken.' },
      { field: 'password', message: 'Password is too common.' },
    ] }));
    renderPage('register');
    const user = await fillFields(registerFields);
    await user.click(screen.getByRole('button', { name: 'Register' }));

    expect(await screen.findByText('Name is too short.')).toBeInTheDocument();
    expect(screen.getByText('Email is already taken.')).toBeInTheDocument();
    expect(screen.getByText('Password is too common.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.clear(screen.getByRole('textbox', { name: 'Email' }));
    expect(screen.queryByText('Email is already taken.')).not.toBeInTheDocument();
    expect(screen.getByText('Name is too short.')).toBeInTheDocument();
  });

  it.each([
    ['login', 'Invalid credentials.'],
    ['register', 'Unable to create this account.'],
  ] as const)('shows a general API error on the %s page', async (page, message) => {
    apiPost.mockRejectedValue(apiError(400, { message }));
    renderPage(page);
    const fields = page === 'login' ? loginFields : registerFields;
    const user = await fillFields(fields);
    await user.click(screen.getByRole('button', { name: page === 'login' ? 'Login' : 'Register' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    const firstField = screen.getByRole('textbox', { name: fields[0].label });
    await user.type(firstField, 'x');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows an unrecognized field error as a general alert', async () => {
    apiPost.mockRejectedValue(apiError(400, {
      errors: [
        { field: 'account', message: 'Account is unavailable.' },
      ],
    }));

    renderPage('login');
    const user = await fillFields(loginFields);

    await user.click(screen.getByRole('button', { name: 'Login' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Account is unavailable.',
    );
  });

  it.each([
    ['login', loginFields, 'Login', 'Logging in...'],
    ['register', registerFields, 'Register', 'Creating account...'],
  ] as const)('shows a disabled pending submit button on the %s page', async (page, fields, label, pendingLabel) => {
    let resolvePost!: (value: unknown) => void;
    apiPost.mockReturnValue(new Promise((resolve) => { resolvePost = resolve; }));
    renderPage(page);
    const user = await fillFields(fields);
    await user.click(screen.getByRole('button', { name: label }));

    const pendingButton = screen.getByRole('button', { name: pendingLabel });
    expect(pendingButton).toBeDisabled();
    await act(async () => {
      resolvePost(response(authenticatedUser));
    });
    await waitFor(() => expect(screen.getByRole('button', { name: label })).toBeEnabled());
  });

  it('renders required fields, email types, and registration password minimum length', () => {
    const { unmount } = renderPage('login');
    expect(screen.getByRole('textbox', { name: 'Email' })).toBeRequired();
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Password')).toBeRequired();
    unmount();

    renderPage('register');
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeRequired();
    expect(screen.getByRole('textbox', { name: 'Email' })).toBeRequired();
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Password')).toBeRequired();
    expect(screen.getByLabelText('Password')).toHaveAttribute('minLength', '8');
  });
});
