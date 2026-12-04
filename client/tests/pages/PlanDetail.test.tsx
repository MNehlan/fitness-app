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

const { apiGet, apiPatch, apiDelete } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
}));
vi.mock("../../src/api/api.ts", () => ({
  default: { get: apiGet, patch: apiPatch, delete: apiDelete },
}));
const uuid = "123e4567-e89b-12d3-a456-426614174000";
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
  return <output aria-label="location">{location.pathname}</output>;
}
function renderDetail() {
  return render(
    <MemoryRouter initialEntries={[`/plans/${uuid}`]}>
      <ToastProvider>
        <Routes>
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
          <Route
            path="/plans/:id/days/:dayNumber"
            element={<h1>Day destination</h1>}
          />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe("PlanDetail page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    apiGet.mockResolvedValue(response(plan));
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
    cleanup();
    apiGet.mockResolvedValue(response({ ...plan, is_owner: false }));
    renderDetail();
    await screen.findByRole("heading", { name: "Strength plan" });
    expect(
      screen.queryByRole("button", { name: "Edit" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Delete" }),
    ).not.toBeInTheDocument();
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
    apiGet
      .mockResolvedValueOnce(response(plan))
      .mockResolvedValueOnce(response(refreshed));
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
    expect(apiGet).toHaveBeenCalledTimes(2);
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
