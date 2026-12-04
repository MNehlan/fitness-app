import { AxiosError, AxiosHeaders } from "axios";
import {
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
import Workouts from "../../src/pages/Workouts";
import { AuthProvider } from "../../src/context/AuthContext";
import { ToastProvider } from "../../src/components/toast/ToastProvider";

const {
  apiGet,
  apiPost,
  apiPatch,
  apiDelete,
  interceptorUse,
  interceptorEject,
} = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
  interceptorUse: vi.fn<(...args: [unknown, unknown]) => number>(() => 1),
  interceptorEject: vi.fn(),
}));

vi.mock("../../src/api/api.ts", () => ({
  default: {
    get: apiGet,
    post: apiPost,
    patch: apiPatch,
    delete: apiDelete,
    interceptors: {
      response: { use: interceptorUse, eject: interceptorEject },
    },
  },
}));

const authenticatedUser = {
  id: "user-1",
  name: "Avery Example",
  email: "avery@example.com",
};
const ownedWorkout = {
  id: "workout-1",
  name: "Strength day",
  difficulty: "medium" as const,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  is_owner: true,
};
const sharedWorkout = {
  ...ownedWorkout,
  id: "workout-2",
  name: "Mobility",
  difficulty: "easy" as const,
  is_owner: false,
};
const exercise = {
  id: "exercise-1",
  name: "Squat",
  description: null,
  is_owner: false,
};

function response(data: unknown) {
  return { data: { data } };
}

function apiError(status: number, data: unknown) {
  const config = {
    url: "/workouts",
    method: "post",
    headers: new AxiosHeaders(),
  };
  return new AxiosError(
    "Request failed",
    "ERR_BAD_RESPONSE",
    config,
    undefined,
    {
      status,
      statusText: "Request failed",
      headers: {},
      config,
      data,
    },
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function LocationProbe() {
  const location = useLocation();
  return (
    <output aria-label="location">
      {JSON.stringify({
        pathname: location.pathname,
        search: location.search,
        hash: location.hash,
        state: location.state,
      })}
    </output>
  );
}

function renderWorkouts(
  initialEntry:
    | string
    | { pathname: string; search?: string; hash?: string } = "/workouts",
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route
              path="*"
              element={
                <>
                  <Workouts />
                  <LocationProbe />
                </>
              }
            />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

function getWorkoutCard(name: string) {
  const heading = screen.getByRole("heading", { name });
  const card = heading.closest("article");
  if (!card) throw new Error(`Workout card for ${name} was not found`);
  return within(card);
}

describe("Workouts page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    apiGet.mockImplementation((url: string) => {
      if (url === "/auth/me")
        return Promise.resolve(response(authenticatedUser));
      if (url === "/workouts") return Promise.resolve(response([ownedWorkout]));
      if (url === "/exercises") return Promise.resolve(response([exercise]));
      throw new Error(`Unexpected GET ${url}`);
    });
    apiPost.mockResolvedValue(response(ownedWorkout));
    apiPatch.mockResolvedValue(response(ownedWorkout));
    apiDelete.mockResolvedValue({ data: {} });
    interceptorUse.mockReturnValue(1);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows loading and then renders workouts returned by the API", async () => {
    const listRequest = deferred<ReturnType<typeof response>>();
    apiGet.mockImplementation((url: string) =>
      url === "/auth/me"
        ? Promise.resolve(response(authenticatedUser))
        : url === "/workouts"
          ? listRequest.promise
          : Promise.resolve(response([exercise])),
    );
    renderWorkouts();

    expect(await screen.findByText("Loading workouts...")).toBeInTheDocument();
    listRequest.resolve(response([ownedWorkout, sharedWorkout]));
    expect(
      await screen.findByRole("heading", { name: "Strength day" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Mobility" }),
    ).toBeInTheDocument();
  });

  it("shows an empty state when the workout library is empty", async () => {
    apiGet.mockImplementation((url: string) =>
      Promise.resolve(
        response(
          url === "/auth/me"
            ? authenticatedUser
            : url === "/workouts"
              ? []
              : [exercise],
        ),
      ),
    );
    renderWorkouts();
    expect(
      await screen.findByRole("heading", { name: "No workouts yet" }),
    ).toBeInTheDocument();
  });

  it("shows a workout fetch error without showing the empty state", async () => {
    apiGet.mockImplementation((url: string) =>
      url === "/auth/me"
        ? Promise.resolve(response(authenticatedUser))
        : url === "/workouts"
          ? Promise.reject(apiError(500, {}))
          : Promise.resolve(response([exercise])),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderWorkouts();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to load workouts. Please try again.",
    );
    expect(
      screen.queryByRole("heading", { name: "No workouts yet" }),
    ).not.toBeInTheDocument();
  });

  it("allows anonymous browsing and links to login with the current location as return state", async () => {
    apiGet.mockImplementation((url: string) =>
      Promise.resolve(
        response(
          url === "/auth/me"
            ? null
            : url === "/workouts"
              ? [sharedWorkout]
              : [exercise],
        ),
      ),
    );
    renderWorkouts({
      pathname: "/workouts",
      search: "?week=2",
      hash: "#library",
    });

    expect(
      await screen.findByRole("heading", { name: "Mobility" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Create a workout" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Create workout" }),
    ).not.toBeInTheDocument();
    const loginLink = screen.getByRole("link", {
      name: "Log in to create a workout",
    });
    expect(loginLink).toHaveAttribute("href", "/login");
    await userEvent.setup().click(loginLink);
    const location = JSON.parse(
      screen.getByLabelText("location").textContent ?? "{}",
    );
    expect(location.pathname).toBe("/login");
    expect(location.state.from).toMatchObject({
      pathname: "/workouts",
      search: "?week=2",
      hash: "#library",
    });
  });

  it("shows edit and delete actions only for workouts owned by the current user", async () => {
    apiGet.mockImplementation((url: string) =>
      Promise.resolve(
        response(
          url === "/auth/me"
            ? authenticatedUser
            : url === "/workouts"
              ? [ownedWorkout, sharedWorkout]
              : [exercise],
        ),
      ),
    );
    renderWorkouts();

    await screen.findByRole("heading", { name: "Mobility" });
    expect(
      getWorkoutCard("Strength day").getByRole("button", { name: "Edit" }),
    ).toBeInTheDocument();
    expect(
      getWorkoutCard("Strength day").getByRole("button", { name: "Delete" }),
    ).toBeInTheDocument();
    expect(
      getWorkoutCard("Strength day").getByRole("link", {
        name: "View details & sets →",
      }),
    ).toHaveAttribute("href", "/workouts/workout-1");
    expect(
      getWorkoutCard("Mobility").queryByRole("button", { name: "Edit" }),
    ).not.toBeInTheDocument();
    expect(
      getWorkoutCard("Mobility").queryByRole("button", { name: "Delete" }),
    ).not.toBeInTheDocument();
    expect(
      getWorkoutCard("Mobility").getByRole("link", {
        name: "View details & sets →",
      }),
    ).toHaveAttribute("href", "/workouts/workout-2");
  });

  it("creates a workout with the entered data, resets the builder, and shows a success toast", async () => {
    const created = {
      id: "workout-3",
      created_at: ownedWorkout.created_at,
      updated_at: ownedWorkout.updated_at,
      name: "Full body",
      difficulty: "hard" as const,
    };
    apiPost.mockResolvedValue(response(created));
    renderWorkouts();
    const user = userEvent.setup();

    await user.type(
      await screen.findByRole("textbox", { name: /Name/ }),
      "  Full body  ",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Difficulty" }),
      "hard",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Select exercise to add" }),
      "exercise-1",
    );
    await user.click(screen.getByRole("button", { name: "Add Exercise" }));
    await user.click(screen.getByRole("button", { name: "Create workout" }));

    expect(apiPost).toHaveBeenCalledWith("/workouts/", {
      name: "Full body",
      difficulty: "hard",
      exercises: [
        { exerciseId: "exercise-1", sets: [{ reps: 10, weight: null }] },
      ],
    });
    expect(
      await screen.findByRole("heading", { name: "Full body" }),
    ).toBeInTheDocument();
    const createdCard = getWorkoutCard("Full body");
    expect(createdCard.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(createdCard.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Name/ })).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Difficulty" })).toHaveValue(
      "medium",
    );
    expect(
      screen.getByRole("combobox", { name: "Select exercise to add" }),
    ).toHaveValue("");
    expect(
      screen.queryByRole("heading", { name: "Squat" }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Notifications" })).getByRole(
        "status",
      ),
    ).toHaveTextContent("Workout created successfully.");
  });

  it("shows a create error and preserves the entered workout after the request fails", async () => {
    apiPost.mockRejectedValue(
      apiError(400, { message: "Workout could not be saved." }),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderWorkouts();
    const user = userEvent.setup();

    await user.type(
      await screen.findByRole("textbox", { name: /Name/ }),
      "Recovery day",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Select exercise to add" }),
      "exercise-1",
    );
    await user.click(screen.getByRole("button", { name: "Add Exercise" }));
    await user.click(screen.getByRole("button", { name: "Create workout" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Workout could not be saved.",
    );
    expect(screen.getByRole("textbox", { name: /Name/ })).toHaveValue(
      "Recovery day",
    );
    expect(screen.getByRole("heading", { name: "Squat" })).toBeInTheDocument();
  });

  it("shows the pending create state and disables submission", async () => {
    const request = deferred<ReturnType<typeof response>>();
    apiPost.mockReturnValue(request.promise);
    renderWorkouts();
    const user = userEvent.setup();

    await user.type(
      await screen.findByRole("textbox", { name: /Name/ }),
      "Recovery day",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Select exercise to add" }),
      "exercise-1",
    );
    await user.click(screen.getByRole("button", { name: "Add Exercise" }));
    await user.click(screen.getByRole("button", { name: "Create workout" }));
    expect(
      screen.getByRole("button", { name: "Creating workout..." }),
    ).toBeDisabled();

    request.resolve(
      response({ ...ownedWorkout, id: "workout-3", name: "Recovery day" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Recovery day" }),
    ).toBeInTheDocument();
  });

  it("opens an edit form with initial values, updates the workout, and shows a toast", async () => {
    const { is_owner, ...mutationResponse } = ownedWorkout;
    expect(is_owner).toBe(true);
    const updated = {
      ...mutationResponse,
      name: "  Upper body  ",
      difficulty: "hard" as const,
    };
    apiPatch.mockResolvedValue(response(updated));
    renderWorkouts();
    const user = userEvent.setup();

    await screen.findByRole("heading", { name: "Strength day" });
    await user.click(
      getWorkoutCard("Strength day").getByRole("button", { name: "Edit" }),
    );
    const editSection = screen
      .getByRole("heading", { name: "Edit workout" })
      .closest("section")!;
    const editForm = within(editSection);
    expect(editForm.getByRole("textbox", { name: /Name/ })).toHaveValue(
      "Strength day",
    );
    expect(editForm.getByRole("combobox", { name: "Difficulty" })).toHaveValue(
      "medium",
    );
    await user.clear(editForm.getByRole("textbox", { name: /Name/ }));
    await user.type(
      editForm.getByRole("textbox", { name: /Name/ }),
      updated.name,
    );
    await user.selectOptions(
      editForm.getByRole("combobox", { name: "Difficulty" }),
      "hard",
    );
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(apiPatch).toHaveBeenCalledWith("/workouts/workout-1", {
      name: "  Upper body  ",
      difficulty: "hard",
    });
    const updatedHeading = await screen.findByRole("heading", {
      name: "Upper body",
    });
    expect(updatedHeading.textContent).toBe("  Upper body  ");
    const updatedCard = getWorkoutCard("Upper body");
    expect(updatedCard.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(updatedCard.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Notifications" })).getByRole(
        "status",
      ),
    ).toHaveTextContent("Workout updated successfully.");
  });

  it("keeps edit mode open and displays an error when updating fails", async () => {
    apiPatch.mockRejectedValue(
      apiError(400, { message: "Update was rejected." }),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderWorkouts();
    const user = userEvent.setup();

    await screen.findByRole("heading", { name: "Strength day" });
    await user.click(
      getWorkoutCard("Strength day").getByRole("button", { name: "Edit" }),
    );
    const editForm = within(
      screen.getByRole("heading", { name: "Edit workout" }).closest("section")!,
    );
    await user.clear(editForm.getByRole("textbox", { name: /Name/ }));
    await user.type(
      editForm.getByRole("textbox", { name: /Name/ }),
      "Changed workout",
    );
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Update was rejected.",
    );
    expect(
      screen.getByRole("button", { name: "Save changes" }),
    ).toBeInTheDocument();
    expect(apiPatch).toHaveBeenCalledWith("/workouts/workout-1", {
      name: "Changed workout",
      difficulty: "medium",
    });
  });

  it("cancels editing without sending an update", async () => {
    renderWorkouts();
    const user = userEvent.setup();

    await screen.findByRole("heading", { name: "Strength day" });
    await user.click(
      getWorkoutCard("Strength day").getByRole("button", { name: "Edit" }),
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(
      screen.getByRole("heading", { name: "Strength day" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Save changes" }),
    ).not.toBeInTheDocument();
    expect(apiPatch).not.toHaveBeenCalled();
  });

  it("shows pending update state and disables save and cancel", async () => {
    const request = deferred<ReturnType<typeof response>>();
    apiPatch.mockReturnValue(request.promise);
    renderWorkouts();
    const user = userEvent.setup();

    await screen.findByRole("heading", { name: "Strength day" });
    await user.click(
      getWorkoutCard("Strength day").getByRole("button", { name: "Edit" }),
    );
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(
      screen.getByRole("button", { name: "Saving changes..." }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();

    request.resolve(response(ownedWorkout));
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Cancel" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("deletes a workout immediately on click and shows a success toast", async () => {
    renderWorkouts();
    const user = userEvent.setup();

    await user.click(
      (
        await screen
          .findByRole("heading", { name: "Strength day" })
          .then(() => getWorkoutCard("Strength day"))
      ).getByRole("button", { name: "Delete" }),
    );
    expect(apiDelete).toHaveBeenCalledWith("/workouts/workout-1");
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Strength day" }),
      ).not.toBeInTheDocument(),
    );
    expect(
      within(screen.getByRole("region", { name: "Notifications" })).getByRole(
        "status",
      ),
    ).toHaveTextContent("Workout deleted successfully.");
  });

  it("retains a workout and shows its error when deletion fails", async () => {
    apiDelete.mockRejectedValue(
      apiError(403, { message: "Workout could not be deleted." }),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderWorkouts();
    const user = userEvent.setup();

    await screen.findByRole("heading", { name: "Strength day" });
    await user.click(
      getWorkoutCard("Strength day").getByRole("button", { name: "Delete" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Workout could not be deleted.",
    );
    expect(
      screen.getByRole("heading", { name: "Strength day" }),
    ).toBeInTheDocument();
  });

  it("shows pending delete state and disables the delete button", async () => {
    const request = deferred<{ data: unknown }>();
    apiDelete.mockReturnValue(request.promise);
    renderWorkouts();
    const user = userEvent.setup();

    await screen.findByRole("heading", { name: "Strength day" });
    await user.click(
      getWorkoutCard("Strength day").getByRole("button", { name: "Delete" }),
    );
    expect(screen.getByRole("button", { name: "Deleting..." })).toBeDisabled();

    request.resolve({ data: {} });
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Strength day" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("links each workout to its detail route", async () => {
    renderWorkouts();
    expect(
      await screen.findByRole("link", { name: "View details & sets →" }),
    ).toHaveAttribute("href", "/workouts/workout-1");
  });
});
