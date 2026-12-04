import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import type { RegisterCredentials } from "../types/auth";
import useAuth from "../context/useAuth";
import { getApiErrorMessage, getApiFieldErrors } from "../utils/apiErrors";

const Register = () => {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [registerData, setRegisterData] = useState<RegisterCredentials>({
    name: "",
    email: "",
    password: "",
  });

  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  async function handleRegister(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();

    try {
      setError(null);
      setFieldErrors({});
      setSubmitting(true);

      await register(registerData);

      const from = location.state?.from;
      navigate(from
        ? { pathname: from.pathname, search: from.search, hash: from.hash }
        : "/", { replace: true });
    } catch (requestError) {
      const apiErrors = getApiFieldErrors(requestError);
      const recognized = apiErrors.filter(({ field }) => ["name", "email", "password"].includes(field));
      setFieldErrors(Object.fromEntries(recognized.map(({ field, message }) => [field, message])));
      setError(
        recognized.length === apiErrors.length && recognized.length > 0
          ? null
          : apiErrors.find(({ field }) => !field || !["name", "email", "password"].includes(field))?.message ??
            getApiErrorMessage(requestError, "Unable to create your account. Please try again."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md">
      <section className="w-full rounded-xl border border-border bg-surface p-6 sm:p-8">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-text">
            Create your account
          </h1>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            Sign up to create and manage your fitness content.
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

        <form className="space-y-5" onSubmit={handleRegister}>
          <div>
            <label
              htmlFor="register-name"
              className="mb-1.5 block text-sm font-medium text-text"
            >
              Name
            </label>
            <input
              id="register-name"
              name="name"
              type="text"
              autoComplete="name"
              value={registerData.name}
              onChange={(e) =>
                {
                  setRegisterData((prev) => ({ ...prev, name: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, name: "" }));
                  setError(null);
                }
              }
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? "register-name-error" : undefined}
              required
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
            />
            {fieldErrors.name && <p id="register-name-error" className="mt-1.5 text-sm text-error">{fieldErrors.name}</p>}
          </div>

          <div>
            <label
              htmlFor="register-email"
              className="mb-1.5 block text-sm font-medium text-text"
            >
              Email
            </label>
            <input
              id="register-email"
              name="email"
              type="email"
              autoComplete="email"
              value={registerData.email}
              onChange={(e) =>
                {
                  setRegisterData((prev) => ({ ...prev, email: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, email: "" }));
                  setError(null);
                }
              }
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? "register-email-error" : undefined}
              required
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
            />
            {fieldErrors.email && <p id="register-email-error" className="mt-1.5 text-sm text-error">{fieldErrors.email}</p>}
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="mb-1.5 block text-sm font-medium text-text"
            >
              Password
            </label>
            <input
              id="register-password"
              name="password"
              type="password"
              autoComplete="new-password"
              value={registerData.password}
              onChange={(e) =>
                {
                  setRegisterData((prev) => ({ ...prev, password: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, password: "" }));
                  setError(null);
                }
              }
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? "register-password-hint register-password-error" : "register-password-hint"}
              required
              minLength={8}
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-text outline-none transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
            />
            {fieldErrors.password && <p id="register-password-error" className="mt-1.5 text-sm text-error">{fieldErrors.password}</p>}
            <p id="register-password-hint" className="mt-1.5 text-xs text-text-secondary">
              Use at least 8 characters.
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Creating account..." : "Register"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-text-secondary">
          Already have an account?{" "}
          <Link
            className="font-medium text-primary underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            to="/login"
          >
            Login
          </Link>
        </p>
      </section>
    </div>
  );
};

export default Register;
