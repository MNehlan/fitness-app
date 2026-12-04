import { AxiosError, AxiosHeaders } from "axios";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PlanDetail from "../../src/pages/PlanDetail";
import { ToastProvider } from "../../src/components/toast/ToastProvider";
import { AuthContext } from "../../src/context/useAuth";

const { apiGet, apiPost, apiPatch, apiDelete } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
}));
vi.mock("../../src/api/api.ts", () => ({
  default: { get: apiGet, post: apiPost, patch: apiPatch, delete: apiDelete },
}));
const uuid = "123e4567-e89b-12d3-a456-426614174000";
const planUrl = "/plans/" + uuid;
const plan = {
  id: uuid,
  name: "Strength plan",
  description: "Original description",
  duration_days: 2,
  is_owner: true,
  days: [
    {
      day_number: 1,
      workout: {
        plan_workout_id: "link-1",
        id: "workout-1",
        name: "Strength day",
      },
    },
    { day_number: 2, workout: null },
  ],
};
const availableWorkout = {
  id: "workout-1",
  name: "Strength day",
  difficulty: "medium" as const,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  is_owner: true,
};
const scheduledRow = {
  id: "link-2",
  plan_id: uuid,
  workout_id: availableWorkout.id,
  day_number: 2,
};
const scheduledPlan = {
  ...plan,
  days: [
    plan.days[0],
    {
      day_number: 2,
      workout: {
        plan_workout_id: scheduledRow.id,
        id: availableWorkout.id,
        name: availableWorkout.name,
      },
    },
  ],
};
const movedPlan = {
  ...plan,
  days: [
    { day_number: 1, workout: null },
    {
      day_number: 2,
      workout: {
        plan_workout_id: "link-1",
        id: availableWorkout.id,
        name: availableWorkout.name,
      },
    },
  ],
};
const response = (data: unknown) => ({ data: { data } });
function apiError(status: number, data: unknown) {
  const config = {
    url: `/plans/${uuid}`,
    method: "patch",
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
function LocationProbe() {
  const location = useLocation();
  return <output aria-label="location">{JSON.stringify({ pathname: location.pathname, search: location.search, hash: location.hash, state: location.state })}</output>;
}
function renderDetail(options: { owner?: boolean; user?: boolean; entry?: string } = {}) {
  return render(
    <MemoryRouter initialEntries={[options.entry ?? `/plans/${uuid}`]}>
      <ToastProvider>
       <AuthContext.Provider value={{ user: options.user === false ? null : { id: "user-1", name: "Avery", email: "a@example.com" }, loading: false, error: null, login: vi.fn(), logout: vi.fn(), register: vi.fn() }}>
        <Routes>
          <Route path="/plans/returned-copy-id" element={<><h1>Copied plan destination</h1><LocationProbe /></>} />
          <Route
            path="/plans/:id"
            element={
              <>
                <PlanDetail />
                <LocationProbe />
              </>
            }
          />
          <Route
            path="/plans"
            element={
              <>
                <h1>Plan library destination</h1>
                <LocationProbe />
              </>
            }
          />
          <Route path="/login" element={<><h1>Login destination</h1><LocationProbe /></>} />
          <Route
            path="/plans/:id/days/:dayNumber"
            element={<h1>Day destination</h1>}
          />
        </Routes>
       </AuthContext.Provider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe("PlanDetail page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    apiGet.mockImplementation((url: string) =>
      Promise.resolve(response(url === "/workouts" ? [availableWorkout] : { ...plan, is_owner: true })),
    );
    apiPost.mockResolvedValue(response([scheduledRow]));
    apiPatch.mockResolvedValue(
      response({
        id: uuid,
        name: "Updated plan",
        description: "Updated description",
        duration_days: 3,
      }),
    );
    apiDelete.mockResolvedValue({ data: {} });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  it("shows loading and then the plan schedule, scheduled workouts, and rest days", async () => {
    const request = deferred<ReturnType<typeof response>>();
    apiGet.mockReturnValue(request.promise);
    renderDetail();
    expect(
      await screen.findByText("Loading plan details..."),
    ).toBeInTheDocument();
    request.resolve(response(plan));
    expect(
      await screen.findByRole("heading", { name: "Strength plan" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Schedule" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Day 1/ })).toHaveAttribute(
      "href",
      `/plans/${uuid}/days/1`,
    );
    expect(screen.getByRole("link", { name: /Day 2/ })).toHaveAttribute(
      "href",
      `/plans/${uuid}/days/2`,
    );
  });
  it("schedules the selected workout on an empty day using the backend payload, then refreshes", async () => {
    let planReads = 0;
    apiGet.mockImplementation((url: string) => {
      if (url === "/workouts") return Promise.resolve(response([availableWorkout]));
      planReads += 1;
      return Promise.resolve(response(planReads === 1 ? plan : scheduledPlan));
    });
    apiPost.mockResolvedValue(response([scheduledRow]));
    renderDetail();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Schedule workout" }));
    await user.selectOptions(await screen.findByRole("combobox", { name: "Workout" }), availableWorkout.id);
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(apiGet).toHaveBeenCalledWith("/workouts", expect.anything());
    expect(apiPost).toHaveBeenCalledWith(planUrl + "/workouts", {
      workouts: [{ workout_id: availableWorkout.id, day_number: 2 }],
    });
    expect(await screen.findAllByText("Workout: Strength day", { selector: "span" })).toHaveLength(2);
    expect(apiGet.mock.calls.filter(([url]) => url === planUrl)).toHaveLength(2);
  });
  it("keeps schedule viewing available while the workout list loads and permits the same workout on another day", async () => {
    const workoutRequest = deferred<ReturnType<typeof response>>();
    apiGet.mockImplementation((url: string) =>
      url === "/workouts" ? workoutRequest.promise : Promise.resolve(response(plan)),
    );
    apiPost.mockResolvedValue(response([scheduledRow]));
    renderDetail();
    const user = userEvent.setup();
    expect(await screen.findByRole("link", { name: /Day 1/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Schedule workout" }));
    expect(screen.getByText("Loading available workouts...")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Day 1/ })).toBeInTheDocument();
    await act(async () => workoutRequest.resolve(response([availableWorkout])));
    await user.selectOptions(await screen.findByRole("combobox", { name: "Workout" }), availableWorkout.id);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(apiPost).toHaveBeenCalledWith(planUrl + "/workouts", {
      workouts: [{ workout_id: availableWorkout.id, day_number: 2 }],
    });
  });
  it("moves a scheduled workout to an empty day and refreshes the plan", async () => {
    let planReads = 0;
    apiGet.mockImplementation((url: string) => {
      if (url === "/workouts") return Promise.resolve(response([availableWorkout]));
      planReads += 1;
      return Promise.resolve(response(planReads === 1 ? plan : movedPlan));
    });
    apiPatch.mockResolvedValue(response({ ...scheduledRow, id: "link-1" }));
    renderDetail();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Move workout" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Move to day" }), "2");
    await user.click(screen.getByRole("button", { name: "Move" }));
    expect(apiPatch).toHaveBeenCalledWith(planUrl + "/workouts/link-1", { day_number: 2 });
    expect(await screen.findByText("Workout: Strength day", { selector: "span" })).toBeInTheDocument();
    expect(apiGet.mock.calls.filter(([url]) => url === planUrl)).toHaveLength(2);
  });
  it("removes a schedule link, leaves the workout alone, and refreshes the plan", async () => {
    const removedPlan = { ...plan, days: plan.days.map((day) => ({ ...day, workout: null })) };
    let planReads = 0;
    apiGet.mockImplementation((url: string) => {
      if (url === "/workouts") return Promise.resolve(response([availableWorkout]));
      planReads += 1;
      return Promise.resolve(response(planReads === 1 ? plan : removedPlan));
    });
    apiDelete.mockResolvedValue(response({
      id: "link-1", plan_id: uuid, workout_id: "workout-1", day_number: 1,
    }));
    renderDetail();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Remove from plan" }));
    expect(apiDelete).toHaveBeenCalledWith(planUrl + "/workouts/link-1");
    expect(await screen.findAllByText("Rest day")).toHaveLength(2);
    expect(apiGet.mock.calls.filter(([url]) => url === planUrl)).toHaveLength(2);
  });
  it("reports workout-list errors without hiding the schedule", async () => {
    apiGet.mockImplementation((url: string) =>
      url === "/workouts"
        ? Promise.reject(apiError(500, { message: "Unavailable" }))
        : Promise.resolve(response(plan)),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderDetail();
    const user = userEvent.setup();
    expect(await screen.findByRole("link", { name: /Day 1/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Schedule workout" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to load available workouts.");
    expect(screen.getByRole("link", { name: /Day 1/ })).toBeInTheDocument();
  });
  it("disables schedule actions while a mutation is pending", async () => {
    const request = deferred<ReturnType<typeof response>>();
    apiPost.mockReturnValue(request.promise);
    renderDetail();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Schedule workout" }));
    await user.selectOptions(await screen.findByRole("combobox", { name: "Workout" }), availableWorkout.id);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("button", { name: "Scheduling..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Schedule workout" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move workout" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove from plan" })).toBeDisabled();
    expect(apiPost).toHaveBeenCalledTimes(1);
    await act(async () => request.resolve(response([scheduledRow])));
  });
  it("preserves the current schedule and reports occupied-day API failures", async () => {
    apiPost.mockRejectedValue(apiError(409, { message: "One or more days already have a scheduled workout" }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderDetail();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Schedule workout" }));
    await user.selectOptions(await screen.findByRole("combobox", { name: "Workout" }), availableWorkout.id);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("One or more days already have a scheduled workout");
    expect(screen.getByText("Workout: Strength day")).toBeInTheDocument();
    expect(screen.getByText("Rest day")).toBeInTheDocument();
    expect(apiGet.mock.calls.filter(([url]) => url === planUrl)).toHaveLength(1);
  });
  it("preserves the schedule and reports move and removal API failures", async () => {
    apiPatch.mockRejectedValue(apiError(409, {
      message: "This day already has a scheduled workout",
    }));
    apiDelete.mockRejectedValue(apiError(404, {
      message: "Scheduled Workout not found",
    }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderDetail();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Move workout" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Move to day" }), "2");
    await user.click(screen.getByRole("button", { name: "Move" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This day already has a scheduled workout",
    );
    expect(screen.getByText("Workout: Strength day")).toBeInTheDocument();
    expect(screen.getByText("Rest day")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove from plan" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Scheduled Workout not found");
    expect(screen.getByText("Workout: Strength day")).toBeInTheDocument();
    expect(apiPatch).toHaveBeenCalledWith(planUrl + "/workouts/link-1", { day_number: 2 });
    expect(apiDelete).toHaveBeenCalledWith(planUrl + "/workouts/link-1");
    expect(apiGet.mock.calls.filter(([url]) => url === planUrl)).toHaveLength(1);
  });
  it("reports a successful mutation separately when refreshing plan detail fails", async () => {
    let planReads = 0;
    apiGet.mockImplementation((url: string) => {
      if (url === "/workouts") return Promise.resolve(response([availableWorkout]));
      planReads += 1;
      return planReads === 1
        ? Promise.resolve(response(plan))
        : Promise.reject(apiError(500, { message: "Refresh failed" }));
    });
    apiPost.mockResolvedValue(response([scheduledRow]));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderDetail();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Schedule workout" }));
    await user.selectOptions(await screen.findByRole("combobox", { name: "Workout" }), availableWorkout.id);
    await user.click(screen.getByRole("button", { name: "Save" }));
    const notifications = within(screen.getByRole("region", { name: "Notifications" }));
    expect(await notifications.findByText("Workout scheduled successfully.")).toBeInTheDocument();
    expect(await notifications.findByText(/Schedule change succeeded, but the schedule could not be refreshed/)).toBeInTheDocument();
    expect(screen.queryByText("Failed to update the schedule. Please try again.")).not.toBeInTheDocument();
  });
  it("shows an unavailable message when plan fetching fails", async () => {
    apiGet.mockRejectedValue(apiError(404, { message: "Plan not found" }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderDetail();
    expect(
      await screen.findByRole("heading", { name: "Plan unavailable" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Plan not found");
  });
  it("exposes Edit and Delete only for the owner", async () => {
    renderDetail();
    await screen.findByRole("heading", { name: "Strength plan" });
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copy to my plans" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Schedule workout" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move workout" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove from plan" })).toBeInTheDocument();
    cleanup();
    apiGet.mockClear();
    apiGet.mockResolvedValue(response({ ...plan, is_owner: false }));
    renderDetail();
    await screen.findByRole("heading", { name: "Strength plan" });
    expect(
      screen.queryByRole("button", { name: "Edit" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Delete" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Schedule workout" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Move workout" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove from plan" })).not.toBeInTheDocument();
    expect(apiGet.mock.calls.some(([url]) => url === "/workouts")).toBe(false);
  });
  it("copies a shared plan once, reports success, and navigates to the returned copy ID", async () => {
    const copied = { id: "returned-copy-id", name: plan.name, description: plan.description, duration_days: 2, source_plan_id: uuid };
    apiGet.mockImplementation((url: string) => Promise.resolve(response(url === "/workouts" ? [] : { ...plan, is_owner: false })));
    apiPost.mockResolvedValue(response(copied));
    renderDetail({ owner: false });
    const button = await screen.findByRole("button", { name: "Copy to my plans" });
    await userEvent.setup().click(button);
    expect(apiPost).toHaveBeenCalledExactlyOnceWith(`/plans/${uuid}/copy`);
    expect(await screen.findByRole("heading", { name: "Copied plan destination" })).toBeInTheDocument();
    expect(screen.getByLabelText("location")).toHaveTextContent("/plans/returned-copy-id");
    expect(await within(screen.getByRole("region", { name: "Notifications" })).findByText("Plan copied successfully.")).toBeInTheDocument();
  });
  it("prevents duplicate copy submissions while pending", async () => {
    const request = deferred<ReturnType<typeof response>>();
    apiGet.mockImplementation((url: string) => Promise.resolve(response(url === "/workouts" ? [] : { ...plan, is_owner: false })));
    apiPost.mockReturnValue(request.promise);
    renderDetail({ owner: false });
    const button = await screen.findByRole("button", { name: "Copy to my plans" });
    const user = userEvent.setup();
    await user.click(button);
    await user.click(screen.getByRole("button", { name: "Copying..." }));
    expect(apiPost).toHaveBeenCalledExactlyOnceWith(`/plans/${uuid}/copy`);
    request.resolve(response({ id: "copy-id" }));
  });
  it("prompts anonymous users to log in and preserves the plan location", async () => {
    apiGet.mockImplementation((url: string) => Promise.resolve(response(url === "/workouts" ? [] : { ...plan, is_owner: false })));
    renderDetail({ owner: false, user: false, entry: `/plans/${uuid}?view=shared#schedule` });
    const login = await screen.findByRole("link", { name: "Log in to copy" });
    await userEvent.setup().click(login);
    expect(screen.getByRole("heading", { name: "Login destination" })).toBeInTheDocument();
    expect(screen.getByLabelText("location")).toHaveTextContent(`"pathname":"/plans/${uuid}","search":"?view=shared","hash":"#schedule"`);
    expect(screen.queryByRole("button", { name: /Copy to my plans/ })).not.toBeInTheDocument();
  });
  it("shows API copy errors and stays on the source plan", async () => {
    apiGet.mockImplementation((url: string) => Promise.resolve(response(url === "/workouts" ? [] : { ...plan, is_owner: false })));
    apiPost.mockRejectedValue(apiError(500, { message: "Copy failed" }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderDetail({ owner: false });
    await userEvent.setup().click(await screen.findByRole("button", { name: "Copy to my plans" }));
    expect(await within(screen.getByRole("region", { name: "Notifications" })).findByText("Failed to copy plan. Please try again.")).toBeInTheDocument();
    expect(screen.getByLabelText("location")).toHaveTextContent(planUrl);
  });
  it("submits the update payload, refreshes displayed plan and schedule, and shows success", async () => {
    const refreshed = {
      ...plan,
      name: "Updated plan",
      description: "Updated description",
      duration_days: 3,
      days: [...plan.days, { day_number: 3, workout: null }],
    };
    apiPatch.mockResolvedValue(
      response({
        id: uuid,
        name: "Updated plan",
        description: "Updated description",
        duration_days: 3,
      }),
    );
    let planReads = 0;
    apiGet.mockImplementation((url: string) => {
      if (url === "/workouts") return Promise.resolve(response([availableWorkout]));
      planReads += 1;
      return Promise.resolve(response(planReads === 1 ? plan : refreshed));
    });
    renderDetail();
    const u = userEvent.setup();
    await u.click(await screen.findByRole("button", { name: "Edit" }));
    await u.clear(screen.getByRole("textbox", { name: /Name/ }));
    await u.type(
      screen.getByRole("textbox", { name: /Name/ }),
      " Updated plan ",
    );
    await u.clear(
      screen.getByRole("textbox", { name: "Description (optional)" }),
    );
    await u.type(
      screen.getByRole("textbox", { name: "Description (optional)" }),
      "Updated description",
    );
    await u.clear(screen.getByRole("spinbutton", { name: "Duration (days)" }));
    await u.type(
      screen.getByRole("spinbutton", { name: "Duration (days)" }),
      "3",
    );
    await u.click(screen.getByRole("button", { name: "Save" }));
    expect(apiPatch).toHaveBeenCalledWith(`/plans/${uuid}`, {
      name: "Updated plan",
      description: "Updated description",
      duration_days: 3,
    });
    expect(
      await screen.findByRole("heading", { name: "Updated plan" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Day 3/ })).toHaveAttribute(
      "href",
      `/plans/${uuid}/days/3`,
    );
    expect(apiGet).toHaveBeenCalledTimes(3);
    expect(
      within(screen.getByRole("region", { name: "Notifications" })).getByRole(
        "status",
      ),
    ).toHaveTextContent("Plan updated successfully.");
  });
  it("keeps edit values and shows feedback after update fails", async () => {
    apiPatch.mockRejectedValue(
      apiError(400, { message: "Plan update failed." }),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderDetail();
    const u = userEvent.setup();
    await u.click(await screen.findByRole("button", { name: "Edit" }));
    await u.clear(screen.getByRole("textbox", { name: /Name/ }));
    await u.type(screen.getByRole("textbox", { name: /Name/ }), "Pending edit");
    await u.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Plan update failed.",
    );
    expect(screen.getByRole("textbox", { name: /Name/ })).toHaveValue(
      "Pending edit",
    );
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });
  it("shows validation errors and does not submit invalid edits", async () => {
    renderDetail();
    const u = userEvent.setup();
    await u.click(await screen.findByRole("button", { name: "Edit" }));
    await u.clear(screen.getByRole("textbox", { name: /Name/ }));
    await u.type(screen.getByRole("textbox", { name: /Name/ }), "ab");
    await u.clear(screen.getByRole("spinbutton", { name: "Duration (days)" }));
    await u.type(screen.getByRole("spinbutton", { name: "Duration (days)" }), "0");
    await u.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Plan name must be at least 3 characters.")).toBeInTheDocument();
    expect(screen.getByText("Duration must be a whole number from 1 to 90.")).toBeInTheDocument();
    expect(apiPatch).not.toHaveBeenCalled();
  });
  it("cancels editing without submitting an update", async () => {
    renderDetail();
    const u = userEvent.setup();
    await u.click(await screen.findByRole("button", { name: "Edit" }));
    await u.clear(screen.getByRole("textbox", { name: /Name/ }));
    await u.type(screen.getByRole("textbox", { name: /Name/ }), "Abandoned edit");
    await u.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByRole("heading", { name: "Strength plan" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Edit plan" })).not.toBeInTheDocument();
    expect(apiPatch).not.toHaveBeenCalled();
  });
  it("shows delete errors and stays on the plan page", async () => {
    apiDelete.mockRejectedValue(
      apiError(400, { message: "Plan delete failed." }),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderDetail();
    const u = userEvent.setup();
    await u.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Plan delete failed.",
    );
    expect(
      screen.getByRole("heading", { name: "Strength plan" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("location")).toHaveTextContent(
      `/plans/${uuid}`,
    );
  });
  it("navigates to the plan library only after successful deletion", async () => {
    const request = deferred<{ data: unknown }>();
    apiDelete.mockReturnValue(request.promise);
    renderDetail();
    const u = userEvent.setup();
    await u.click(await screen.findByRole("button", { name: "Delete" }));
    expect(
      screen.getByRole("heading", { name: "Strength plan" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Deleting..." })).toBeDisabled();
    await act(async () => request.resolve({ data: {} }));
    expect(
      await screen.findByRole("heading", { name: "Plan library destination" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText("location")).toHaveTextContent("/plans"),
    );
    expect(
      within(screen.getByRole("region", { name: "Notifications" })).getByRole(
        "status",
      ),
    ).toHaveTextContent("Plan deleted successfully.");
  });
});
