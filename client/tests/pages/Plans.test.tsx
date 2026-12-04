import { AxiosError, AxiosHeaders } from "axios";
import { cleanup, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Plans from "../../src/pages/Plans";
import { AuthProvider } from "../../src/context/AuthContext";
import { ToastProvider } from "../../src/components/toast/ToastProvider";

const { apiGet, apiPost, interceptorUse, interceptorEject } = vi.hoisted(
  () => ({
    apiGet: vi.fn(),
    apiPost: vi.fn(),
    interceptorUse: vi.fn<(...args: [unknown, unknown]) => number>(() => 1),
    interceptorEject: vi.fn(),
  }),
);
vi.mock("../../src/api/api.ts", () => ({
  default: {
    get: apiGet,
    post: apiPost,
    interceptors: {
      response: { use: interceptorUse, eject: interceptorEject },
    },
  },
}));

const user = {
  id: "user-1",
  name: "Avery Example",
  email: "avery@example.com",
};
const plan = {
  id: "plan-1",
  name: "Strength plan",
  description: "Four weeks",
  duration_days: 28,
  scheduled_workouts: 8,
  is_owner: false,
};
const response = (data: unknown) => ({ data: { data } });
function apiError(status: number, data: unknown) {
  const config = {
    url: "/plans/",
    method: "post",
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
function renderPlans(
  initialEntry:
    | string
    | { pathname: string; search?: string; hash?: string } = "/plans",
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
                  <Plans />
                  <LocationProbe />
                </>
              }
            />
            <Route
              path="/plans/:id"
              element={
                <>
                  <h1>Plan detail destination</h1>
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

describe("Plans page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    interceptorUse.mockReturnValue(1);
    apiGet.mockImplementation((url: string) =>
      url === "/auth/me"
        ? Promise.resolve(response(user))
        : url === "/plans"
          ? Promise.resolve(response([plan]))
          : Promise.reject(new Error(`Unexpected GET ${url}`)),
    );
    apiPost.mockResolvedValue(response({ ...plan, id: "plan-new" }));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows loading before rendering plan summaries", async () => {
    const request = deferred<ReturnType<typeof response>>();
    apiGet.mockImplementation((url: string) =>
      url === "/auth/me" ? Promise.resolve(response(user)) : request.promise,
    );
    renderPlans();
    expect(await screen.findByText("Loading plans...")).toBeInTheDocument();
    request.resolve(response([plan]));
    expect(
      await screen.findByRole("heading", { name: "Strength plan" }),
    ).toBeInTheDocument();
    expect(screen.getByText("28 days")).toBeInTheDocument();
    expect(screen.getByText("8")).toBeInTheDocument();
  });
  it("shows the empty library state", async () => {
    apiGet.mockImplementation((url: string) =>
      Promise.resolve(response(url === "/auth/me" ? user : [])),
    );
    renderPlans();
    expect(
      await screen.findByRole("heading", { name: "No plans available" }),
    ).toBeInTheDocument();
  });
  it("shows a fetch error instead of the empty state", async () => {
    apiGet.mockImplementation((url: string) =>
      url === "/auth/me"
        ? Promise.resolve(response(user))
        : Promise.reject(apiError(500, {})),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderPlans();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to load plans. Please try again.",
    );
    expect(
      screen.queryByRole("heading", { name: "No plans available" }),
    ).not.toBeInTheDocument();
  });
  it("allows anonymous browsing and preserves path, query, and hash in the login return state", async () => {
    apiGet.mockImplementation((url: string) =>
      Promise.resolve(response(url === "/auth/me" ? null : [plan])),
    );
    renderPlans({
      pathname: "/plans",
      search: "?category=shared",
      hash: "#library",
    });
    expect(
      await screen.findByRole("heading", { name: "Strength plan" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Create a plan" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Create plan" }),
    ).not.toBeInTheDocument();
    const loginLink = screen.getByRole("link", {
      name: "Log in to create a plan",
    });
    expect(loginLink).toHaveAttribute("href", "/login");
    await userEvent.setup().click(loginLink);
    const location = JSON.parse(
      screen.getByLabelText("location").textContent ?? "{}",
    );
    expect(location.pathname).toBe("/login");
    expect(location.state.from).toMatchObject({
      pathname: "/plans",
      search: "?category=shared",
      hash: "#library",
    });
  });
  it("submits trimmed values with the default duration, navigates, and shows success", async () => {
    renderPlans();
    const u = userEvent.setup();
    await u.type(
      await screen.findByRole("textbox", { name: /Name/ }),
      "  Four week plan  ",
    );
    await u.type(
      screen.getByRole("textbox", { name: "Description (optional)" }),
      "  Build strength  ",
    );
    await u.click(screen.getByRole("button", { name: "Create plan" }));
    expect(apiPost).toHaveBeenCalledWith("/plans/", {
      name: "Four week plan",
      description: "Build strength",
      duration_days: 30,
    });
    expect(
      await screen.findByRole("heading", { name: "Plan detail destination" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Notifications" })).getByRole(
        "status",
      ),
    ).toHaveTextContent("Plan created successfully.");
  });
  it("shows validation errors and does not submit invalid values", async () => {
    renderPlans();
    const u = userEvent.setup();
    await u.type(await screen.findByRole("textbox", { name: /Name/ }), "ab");
    await u.clear(screen.getByRole("spinbutton", { name: "Duration (days)" }));
    await u.type(screen.getByRole("spinbutton", { name: "Duration (days)" }), "0");
    await u.click(screen.getByRole("button", { name: "Create plan" }));

    expect(screen.getByText("Plan name must be at least 3 characters.")).toBeInTheDocument();
    expect(screen.getByText("Duration must be a whole number from 1 to 90.")).toBeInTheDocument();
    expect(apiPost).not.toHaveBeenCalled();
  });
  it("keeps entered values when creation fails", async () => {
    apiPost.mockRejectedValue(
      apiError(400, { message: "Plan could not be saved." }),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderPlans();
    const u = userEvent.setup();
    await u.type(
      await screen.findByRole("textbox", { name: /Name/ }),
      "Recovery plan",
    );
    await u.type(
      screen.getByRole("textbox", { name: "Description (optional)" }),
      "Take it slow",
    );
    await u.clear(screen.getByRole("spinbutton", { name: "Duration (days)" }));
    await u.type(
      screen.getByRole("spinbutton", { name: "Duration (days)" }),
      "14",
    );
    await u.click(screen.getByRole("button", { name: "Create plan" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Plan could not be saved.",
    );
    expect(screen.getByRole("textbox", { name: /Name/ })).toHaveValue(
      "Recovery plan",
    );
    expect(
      screen.getByRole("textbox", { name: "Description (optional)" }),
    ).toHaveValue("Take it slow");
    expect(
      screen.getByRole("spinbutton", { name: "Duration (days)" }),
    ).toHaveValue(14);
  });
});
