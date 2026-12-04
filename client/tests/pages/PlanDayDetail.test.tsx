import { AxiosError, AxiosHeaders } from "axios";
import { act, cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PlanDayDetail from "../../src/pages/PlanDayDetail";
import userEvent from "@testing-library/user-event";
import { ToastProvider } from "../../src/components/toast/ToastProvider";

const { apiGet, apiPut } = vi.hoisted(() => ({ apiGet: vi.fn(), apiPut: vi.fn() }));
vi.mock("../../src/api/api.ts", () => ({ default: { get: apiGet, put: apiPut } }));
const uuid = "123e4567-e89b-12d3-a456-426614174000";
const workoutDay = {
  plan: { id: uuid, name: "Strength plan", duration_days: 3, is_owner: true },
  day_number: 2,
  is_rest_day: false,
  plan_workout_id: "plan-workout-1",
  workout: {
    id: "workout-1",
    name: "Strength day",
    difficulty: "hard",
    exercises: [
      {
        workoutExerciseId: "we-1",
        id: "exercise-1",
        name: "Squat",
        description: "Lower body strength.",
        position: 1,
        sets: [
          { id: "set-1", set_number: 1, reps: 8, weight: "40" },
          { id: "set-2", set_number: 2, reps: 6, weight: null },
        ],
      },
    ],
  },
};
const response = (data: unknown) => ({ data: { data } });
const exerciseLibrary = [
  { id: "exercise-1", name: "Squat", description: "Lower body strength.", is_owner: false },
  { id: "exercise-2", name: "Press", description: null, is_owner: true },
  { id: "exercise-3", name: "Row", description: null, is_owner: true },
];
function apiError(status: number, data: unknown) {
  const config = {
    url: `/plans/${uuid}/days/2`,
    method: "get",
    headers: new AxiosHeaders(),
  };
  return new AxiosError(
    "Request failed",
    "ERR_BAD_RESPONSE",
    config,
    undefined,
    { status, statusText: "Request failed", headers: {}, config, data },
  );
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
function RouteControls() {
  const navigate = useNavigate();
  return (
    <nav aria-label="Day test navigation">
      <button onClick={() => navigate(`/plans/${uuid}/days/3`)}>
        Open day 3
      </button>
      <button onClick={() => navigate(`/plans/${uuid}/days/2`)}>
        Open day 2
      </button>
    </nav>
  );
}
function LocationProbe() {
  const location = useLocation();
  return <output aria-label="location">{location.pathname}</output>;
}
function renderDay(path = `/plans/${uuid}/days/2`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/plans/:id/days/:dayNumber"
          element={
            <ToastProvider><><PlanDayDetail /><RouteControls /><LocationProbe /></></ToastProvider>
          }
        />
        <Route
          path="/plans/:id"
          element={<><h1>Plan schedule destination</h1><LocationProbe /></>}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("PlanDayDetail page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    apiGet.mockImplementation((url: string) => Promise.resolve(response(url === "/exercises" ? exerciseLibrary : workoutDay)));
    apiPut.mockResolvedValue(response({}));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  it("renders scheduled workout details, exercises, descriptions, and sets", async () => {
    renderDay();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Day 2" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Strength plan")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Strength day" }),
    ).toBeInTheDocument();
    expect(screen.getByText("hard")).toBeInTheDocument();
    expect(screen.getByText("Lower body strength.")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Exercises & Planned Sets (1)" }),
    ).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual(["#18 reps40 kg", "#26 repsNot specified"]);
  });
  it("renders a rest day without workout details", async () => {
    apiGet.mockResolvedValue(
      response({
        ...workoutDay,
        day_number: 1,
        is_rest_day: true,
        plan_workout_id: null,
        workout: null,
      }),
    );
    renderDay(`/plans/${uuid}/days/1`);
    expect(
      await screen.findByRole("heading", { name: "Rest day" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "No workout is scheduled for this day. Take time to rest and recover.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: /Exercises & Planned Sets/ }),
    ).not.toBeInTheDocument();
  });

  it("keeps shared plans read-only", async () => {
    apiGet.mockResolvedValue(response({ ...workoutDay, plan: { ...workoutDay.plan, is_owner: false } }));
    renderDay();
    await screen.findByRole("heading", { name: "Strength day" });
    expect(screen.queryByRole("button", { name: "Edit exercises" })).not.toBeInTheDocument();
  });

  it("edits exercises and saves the exact ordered workout payload without leaving the day", async () => {
    const user = userEvent.setup();
    const detailWithTwoExercises = {
      ...workoutDay,
      workout: { ...workoutDay.workout, exercises: [
        ...workoutDay.workout.exercises,
        { workoutExerciseId: "we-2", id: "exercise-2", name: "Press", description: null, position: 2, sets: [{ id: "set-3", set_number: 1, reps: 10, weight: "20" }] },
      ] },
    };
    let refreshed = detailWithTwoExercises;
    apiGet.mockImplementation((url: string) => Promise.resolve(response(url === "/exercises" ? exerciseLibrary : refreshed)));
    apiPut.mockImplementation(() => {
      refreshed = { ...workoutDay, workout: { ...workoutDay.workout, name: "Saved plan workout" } };
      return Promise.resolve(response({}));
    });
    renderDay();
    await screen.findByRole("heading", { name: "Strength day" });
    await user.click(screen.getByRole("button", { name: "Edit exercises" }));
    expect(await screen.findByRole("textbox", { name: /Name/ })).toHaveValue("Strength day");
    const reps = screen.getByRole("spinbutton", { name: "Set 1 reps for Squat" });
    await user.clear(reps);
    await user.type(reps, "9");
    await user.clear(screen.getByRole("spinbutton", { name: "Set 1 weight for Squat" }));
    await user.type(screen.getByRole("spinbutton", { name: "Set 1 weight for Squat" }), "42.5");
    await user.selectOptions(screen.getByRole("combobox", { name: "Select exercise to add" }), "exercise-3");
    await user.click(screen.getByRole("button", { name: "Add Exercise" }));
    await user.click(screen.getByRole("button", { name: "Move Row up" }));
    await user.click(screen.getByRole("button", { name: "Remove Press from workout" }));
    await user.click(screen.getByRole("button", { name: "Save workout" }));

    expect(apiPut).toHaveBeenCalledWith(`/plans/${uuid}/days/2/workout`, {
      name: "Strength day", difficulty: "hard", exercises: [
        { exerciseId: "exercise-1", sets: [{ reps: 9, weight: 42.5 }, { reps: 6, weight: null }] },
        { exerciseId: "exercise-3", sets: [{ reps: 10, weight: null }] },
      ],
    });
    await screen.findByRole("heading", { name: "Saved plan workout" });
    expect(screen.getByLabelText("location")).toHaveTextContent(`/plans/${uuid}/days/2`);
    expect(await screen.findByText("Workout exercises updated for this plan day.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit exercises" })).toBeInTheDocument();
  });

  it("keeps a successful save successful and allows retry when refreshing the day fails", async () => {
    const user = userEvent.setup();
    const savedDay = {
      ...workoutDay,
      workout: { ...workoutDay.workout, name: "Saved plan workout" },
    };
    let dayRequests = 0;
    apiGet.mockImplementation((url: string) => {
      if (url === "/exercises") return Promise.resolve(response(exerciseLibrary));
      dayRequests += 1;
      if (dayRequests === 2) return Promise.reject(new Error("temporary refresh failure"));
      return Promise.resolve(response(dayRequests === 1 ? workoutDay : savedDay));
    });

    renderDay();
    await screen.findByRole("heading", { name: "Strength day" });
    await user.click(screen.getByRole("button", { name: "Edit exercises" }));
    await screen.findByRole("textbox", { name: /Name/ });
    await user.click(screen.getByRole("button", { name: "Save workout" }));

    expect(await screen.findByText(/workout save succeeded/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Strength day" })).toBeInTheDocument();
    expect(await screen.findByText("Workout exercises updated for this plan day.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retry refresh" }));
    expect(await screen.findByRole("heading", { name: "Saved plan workout" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry refresh" })).not.toBeInTheDocument();
  });

  it("preserves the edit draft after a failed save and prevents duplicate submissions", async () => {
    const user = userEvent.setup();
    const pending = deferred<ReturnType<typeof response>>();
    apiPut.mockReturnValue(pending.promise);
    renderDay();
    await screen.findByRole("heading", { name: "Strength day" });
    await user.click(screen.getByRole("button", { name: "Edit exercises" }));
    const name = await screen.findByRole("textbox", { name: /Name/ });
    await user.clear(name);
    await user.type(name, "My draft");
    await user.click(screen.getByRole("button", { name: "Save workout" }));
    expect(await screen.findByRole("button", { name: "Saving workout..." })).toBeDisabled();
    expect(apiPut).toHaveBeenCalledTimes(1);
    await act(async () => pending.reject(new Error("offline")));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to update workout. Please try again.");
    expect(screen.getByRole("textbox", { name: /Name/ })).toHaveValue("My draft");
    expect(screen.getByRole("button", { name: "Save workout" })).toBeInTheDocument();
  });
  it("shows the empty-workout state for a scheduled workout with no exercises", async () => {
    apiGet.mockResolvedValue(response({
      ...workoutDay,
      workout: { ...workoutDay.workout, exercises: [] },
    }));
    renderDay();

    expect(await screen.findByRole("heading", { name: "Strength day" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Exercises & Planned Sets (0)" })).toBeInTheDocument();
    expect(screen.getByText("No exercises have been added to this workout yet.")).toBeInTheDocument();
  });
  it("navigates back to the plan schedule", async () => {
    renderDay();
    await screen.findByRole("heading", { level: 1, name: "Day 2" });
    const backLink = screen.getByRole("link", { name: "← Back to Plan Schedule" });
    expect(backLink).toHaveAttribute("href", `/plans/${uuid}`);
    await userEvent.setup().click(backLink);

    expect(await screen.findByRole("heading", { name: "Plan schedule destination" })).toBeInTheDocument();
    expect(screen.getByLabelText("location")).toHaveTextContent(`/plans/${uuid}`);
  });
  it("shows an unavailable message for a missing scheduled workout day", async () => {
    apiGet.mockRejectedValue(apiError(404, { message: "Plan day not found" }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderDay();
    expect(
      await screen.findByRole("heading", { name: "Day unavailable" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This plan or scheduled day was not found.",
    );
  });
  it.each([
    "/plans/not-a-uuid/days/1",
    `/plans/${uuid}/days/1.5`,
    `/plans/${uuid}/days/0`,
  ])(
    "rejects invalid route %s without requesting day details",
    async (path) => {
      renderDay(path);
      expect(
        await screen.findByRole("heading", { name: "Day unavailable" }),
      ).toBeInTheDocument();
      expect(apiGet).not.toHaveBeenCalled();
    },
  );
  it("ignores the original day-2 response after day 3 has loaded", async () => {
    const dayTwoRequest = deferred<ReturnType<typeof response>>();
    const dayThreeRequest = deferred<ReturnType<typeof response>>();
    apiGet.mockImplementation((url: string) =>
      url.endsWith("/days/2") ? dayTwoRequest.promise : dayThreeRequest.promise,
    );
    renderDay();
    expect(
      await screen.findByText("Loading day details..."),
    ).toBeInTheDocument();
    await act(async () => {
      screen.getByRole("button", { name: "Open day 3" }).click();
    });
    expect(
      await screen.findByText("Loading day details..."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 1, name: "Day 2" }),
    ).not.toBeInTheDocument();
    await act(async () =>
      dayThreeRequest.resolve(
        response({
          ...workoutDay,
          day_number: 3,
          workout: { ...workoutDay.workout, name: "Mobility day" },
        }),
      ),
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "Day 3" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Mobility day" }),
    ).toBeInTheDocument();
    await act(async () => dayTwoRequest.resolve(response({
      ...workoutDay,
      plan: { ...workoutDay.plan, name: "Stale day-2 plan" },
      workout: { ...workoutDay.workout, name: "Stale day-2 workout" },
    })));

    expect(
      screen.getByRole("heading", { level: 1, name: "Day 3" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Strength plan")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Mobility day" })).toBeInTheDocument();
    expect(screen.queryByText("Stale day-2 plan")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Stale day-2 workout" })).not.toBeInTheDocument();
  });
});
