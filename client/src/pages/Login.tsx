import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import useAuth from "../context/useAuth";
import type { LoginCredentials } from "../types/auth";

const Login = () => {
  const { login } = useAuth();

  const navigate = useNavigate();
  const location = useLocation();

  const [loginData, setLoginData] = useState<LoginCredentials>({
    email: "",
    password: "",
  });

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleLogin(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();

    try {
      setError(null);
      setSubmitting(true);

      await login(loginData);

      const from = location.state?.from?.pathname || "/";
      navigate(from, { replace: true });
    } catch {
      setError("Invalid email or password. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-8rem)] w-full max-w-md items-center px-4 py-10 sm:py-14">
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
                setLoginData((prev) => ({
                  ...prev,
                  email: e.target.value,
                }))
              }
              required
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
            />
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
                setLoginData((prev) => ({
                  ...prev,
                  password: e.target.value,
                }))
              }
              required
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Logging in..." : "Login"}
          </button>
        </form>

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
    </main>
  );
};

export default Login;
