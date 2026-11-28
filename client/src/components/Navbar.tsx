import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import useAuth from "../context/useAuth";
import { getApiErrorMessage } from "../utils/apiErrors";

const Navbar = () => {
  const { user, loading, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const closeMenu = () => setMenuOpen(false);

  const handleLogout = async () => {
    setLogoutError(null);
    setLoggingOut(true);

    try {
      await logout();
      closeMenu();
    } catch (error) {
      setLogoutError(getApiErrorMessage(error, "Unable to log out. Please try again."));
    } finally {
      setLoggingOut(false);
    }
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-3 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
      isActive
        ? "bg-primary-light text-primary"
        : "text-text-secondary hover:bg-background hover:text-text"
    }`;

  const authControls = (
    <div className="flex flex-col gap-3 border-t border-border pt-4 lg:flex-row lg:items-center lg:border-0 lg:pt-0">
      {loading ? (
        <span className="px-3 py-2 text-sm text-text-secondary" role="status">
          Checking session…
        </span>
      ) : user ? (
        <>
          <span className="px-3 py-2 text-sm font-medium text-text">{user.name}</span>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="rounded-md border border-border px-3 py-2 text-sm font-medium text-text transition hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loggingOut ? "Logging out…" : "Logout"}
          </button>
        </>
      ) : (
        <>
          <Link
            to="/login"
            onClick={closeMenu}
            className="rounded-md px-3 py-2 text-sm font-medium text-text-secondary transition hover:bg-background hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Login
          </Link>
          <Link
            to="/register"
            onClick={closeMenu}
            className="rounded-md bg-primary px-3 py-2 text-center text-sm font-medium text-white transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Register
          </Link>
        </>
      )}
    </div>
  );

  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex min-h-16 items-center justify-between gap-4">
          <Link
            to="/"
            onClick={closeMenu}
            className="shrink-0 text-lg font-semibold tracking-tight text-primary focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
          >
            Fitness App
          </Link>

          <button
            type="button"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border text-text hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:hidden"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span aria-hidden="true" className="text-xl leading-none">
              {menuOpen ? "×" : "☰"}
            </span>
          </button>

          <div className="hidden items-center gap-2 lg:flex">
            <nav aria-label="Primary navigation" className="flex items-center gap-1">
              <NavLink to="/" end className={navLinkClass}>
                Home
              </NavLink>
              <NavLink to="/exercises" className={navLinkClass}>
                Exercises
              </NavLink>
              <NavLink to="/workouts" className={navLinkClass}>
                Workouts
              </NavLink>
              <NavLink to="/plans" className={navLinkClass}>
                Plans
              </NavLink>
            </nav>
            <div className="ml-3">{authControls}</div>
          </div>
        </div>

        <div
          className={`${menuOpen ? "space-y-3 pb-4" : "hidden"} lg:hidden`}
          id="mobile-navigation"
        >
            <nav aria-label="Primary navigation" className="flex flex-col">
              <NavLink to="/" end onClick={closeMenu} className={navLinkClass}>
                Home
              </NavLink>
              <NavLink to="/exercises" onClick={closeMenu} className={navLinkClass}>
                Exercises
              </NavLink>
              <NavLink to="/workouts" onClick={closeMenu} className={navLinkClass}>
                Workouts
              </NavLink>
              <NavLink to="/plans" onClick={closeMenu} className={navLinkClass}>
                Plans
              </NavLink>
            </nav>
            {authControls}
        </div>

        {logoutError && (
          <p role="alert" className="pb-3 text-sm text-error">
            {logoutError}
          </p>
        )}
      </div>
    </header>
  );
};

export default Navbar;
