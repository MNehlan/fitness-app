import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import useAuth from "../context/useAuth";
import type { LoginCredentials } from "../types/auth";
import { getApiErrorMessage, getApiFieldErrors } from "../utils/apiErrors";

const Login = () => {
  const { login, demoLogin } = useAuth();

  const navigate = useNavigate();
  const location = useLocation();

  const [loginData, setLoginData] = useState<LoginCredentials>({
    email: "",
    password: "",
  });

  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  function redirectAfterLogin() {
    const from = location.state?.from;
    navigate(from
      ? { pathname: from.pathname, search: from.search, hash: from.hash }
      : "/", { replace: true });
  }

  async function handleLogin(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();

    try {
      setError(null);
      setFieldErrors({});
      setSubmitting(true);

      await login(loginData);

      redirectAfterLogin();
    } catch (requestError) {
      const apiErrors = getApiFieldErrors(requestError);
      const recognized = apiErrors.filter(({ field }) => field === "email" || field === "password");
      setFieldErrors(Object.fromEntries(recognized.map(({ field, message }) => [field, message])));
      setError(
        recognized.length === apiErrors.length && recognized.length > 0
          ? null
          : apiErrors.find(({ field }) => !field || !["email", "password"].includes(field))?.message ??
            getApiErrorMessage(requestError, "Invalid email or password. Please try again."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoLogin() {
    if (submitting) return;
    try {
      setError(null);
      setFieldErrors({});
      setSubmitting(true);
      await demoLogin();
      redirectAfterLogin();
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, "Unable to start a demo session. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md">
      <section className="w-full rounded-xl border border-border bg-surface p-6 sm:p-8">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-text">
            Welcome back
          </h1>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            Sign in to manage your fitness content.
          </p>
        </header>

        {error && (
          <p
            role="alert"
            className="mb-5 rounded-md bg-error/10 px-3 py-2 text-sm text-error"
          >
            {error}
          </p>
        )}

        <form className="space-y-5" onSubmit={handleLogin}>
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-sm font-medium text-text"
            >
              Email
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              value={loginData.email}
              onChange={(e) =>
                {
                  setLoginData((prev) => ({ ...prev, email: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, email: "" }));
                  setError(null);
                }
              }
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
              required
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
            />
            {fieldErrors.email && <p id="login-email-error" className="mt-1.5 text-sm text-error">{fieldErrors.email}</p>}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-sm font-medium text-text"
            >
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={loginData.password}
              onChange={(e) =>
                {
                  setLoginData((prev) => ({ ...prev, password: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, password: "" }));
                  setError(null);
                }
              }
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
              required
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
            />
            {fieldErrors.password && <p id="login-password-error" className="mt-1.5 text-sm text-error">{fieldErrors.password}</p>}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Logging in..." : "Login"}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3 text-xs text-text-secondary" aria-hidden="true">
          <span className="h-px flex-1 bg-border" />
          <span>or</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <button
          type="button"
          onClick={() => void handleDemoLogin()}
          disabled={submitting}
          className="w-full rounded-md border border-border bg-surface px-4 py-2.5 text-sm font-medium text-text transition hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? "Starting demo..." : "Continue as Demo User"}
        </button>

        <p className="mt-6 text-center text-sm text-text-secondary">
          New here?{" "}
          <Link
            className="font-medium text-primary underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            to="/register"
          >
            Create an account
          </Link>
        </p>
      </section>
    </div>
  );
};

export default Login;
