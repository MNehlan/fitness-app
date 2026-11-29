import { Routes, Route } from "react-router-dom";
import Navbar from "./components/Navbar";
import Dashboard from "./pages/Dashboard";
import Exercises from "./pages/Exercises";
import Workouts from "./pages/Workouts";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Home from "./pages/Home";
import WorkoutDetail from "./pages/WorkoutDetail";
import Plans from "./pages/Plans";
import PlanDetail from "./pages/PlanDetail";
import PlanDayDetail from "./pages/PlanDayDetail";


const App = () => {
  return (
    <div className="flex min-h-screen flex-col bg-background text-text">
      <Navbar />
      <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/exercises" element={<Exercises />} />
          <Route path="/workouts" element={<Workouts />} />
          <Route path="/plans" element={<Plans />} />
          <Route path="/plans/:id/days/:dayNumber" element={<PlanDayDetail />} />
          <Route path="/plans/:id" element={<PlanDetail />} />
          <Route path="/workouts/:id" element={<WorkoutDetail />} />

          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
        </Routes>
      </main>
    </div>
  );
};

export default App;
