import { Link } from "react-router-dom";
import useAuth from "../context/useAuth";

const Navbar = () => {
  const { user, logout } = useAuth();

  return (
    <nav className="bg-gray-900 text-gray-100 p-4">
      <h1 className="text-4xl font-bold mb-2">Fitness App</h1>
      <div className="flex gap-6 text-gray-300 justify-between">
        <Link to="/">Fitness</Link>
        <Link to="/dashboard">Dashboard</Link>
        <Link to="/workouts">Workouts</Link>
        <Link to="/exercises">Exercises</Link>
        {user ? (
          <span>
            <b>{user.name}</b>
            <button onClick={logout}>Logout</button>
          </span>
        ) : (
          <span>
            <Link to="/login">Login</Link>
            <Link to="/register">Register</Link>
          </span>
        )}
      </div>
    </nav>
  );
};

export default Navbar;
