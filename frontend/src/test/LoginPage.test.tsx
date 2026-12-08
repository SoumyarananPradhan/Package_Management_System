import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/context";
import { PublicOnlyRoute } from "../auth/RouteGuards";
import LoginPage from "../pages/LoginPage";

const customer = {
  id: 1,
  organization_id: 1,
  email: "customer@example.test",
  full_name: "Demo Customer",
  role: "CUSTOMER" as const,
};

const agent = {
  id: 2,
  organization_id: 1,
  email: "agent@example.test",
  full_name: "Demo Agent",
  role: "AGENT" as const,
};

function authContext(login = vi.fn().mockResolvedValue(customer)) {
  return {
    user: null,
    loading: false,
    login,
    register: vi.fn(),
    logout: vi.fn(),
  };
}

describe("LoginPage", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("shows validation errors for invalid values", async () => {
    const user = userEvent.setup();
    render(
      <AuthContext.Provider value={authContext()}>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    await user.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByText("Enter a valid email")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
  });

  it("uses portal only for the heading and server role for the destination", async () => {
    const login = vi.fn().mockResolvedValue(customer);
    const user = userEvent.setup();
    render(
      <AuthContext.Provider value={authContext(login)}>
        <MemoryRouter initialEntries={["/login?portal=operations"]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/app/shipments" element={<p>Customer portal</p>} />
            <Route path="/app/tasks" element={<p>Agent portal</p>} />
            <Route path="/app/ops" element={<p>Operations portal</p>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(screen.getByRole("heading", { name: "Operations sign in" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Email"), "customer@example.test");
    await user.type(screen.getByLabelText("Password"), "password");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByText("Customer portal")).toBeInTheDocument();
    expect(screen.queryByText("Operations portal")).not.toBeInTheDocument();
  });

  it("redirects an existing session to the portal matching its server role", async () => {
    render(
      <AuthContext.Provider value={{ ...authContext(), user: agent }}>
        <MemoryRouter initialEntries={["/login?portal=operations"]}>
          <Routes>
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<p>Login route</p>} />
            </Route>
            <Route path="/app/tasks" element={<p>Agent portal</p>} />
            <Route path="/app/ops" element={<p>Operations portal</p>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(await screen.findByText("Agent portal")).toBeInTheDocument();
    expect(screen.queryByText("Operations portal")).not.toBeInTheDocument();
  });

  it("offers credential filling only for configured demo builds", async () => {
    vi.stubEnv("VITE_DEMO_MODE", "true");
    vi.stubEnv("VITE_DEMO_CUSTOMER_EMAIL", "customer@example.test");
    vi.stubEnv("VITE_DEMO_AGENT_EMAIL", "agent@example.test");
    vi.stubEnv("VITE_DEMO_OPS_EMAIL", "ops@example.test");
    vi.stubEnv("VITE_DEMO_PASSWORD", "demo-only-password");
    const user = userEvent.setup();

    render(
      <AuthContext.Provider value={authContext()}>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    await user.click(screen.getByRole("button", { name: "Fill delivery agent demo credentials" }));
    expect(screen.getByLabelText("Email")).toHaveValue("agent@example.test");
    expect(screen.getByLabelText("Password")).toHaveValue("demo-only-password");
  });

  it("does not offer demo credential filling when demo mode is off", () => {
    vi.stubEnv("VITE_DEMO_MODE", "false");
    vi.stubEnv("VITE_DEMO_CUSTOMER_EMAIL", "customer@example.test");
    vi.stubEnv("VITE_DEMO_PASSWORD", "demo-only-password");

    render(
      <AuthContext.Provider value={authContext()}>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(
      screen.queryByRole("group", { name: "Demo credential helpers" }),
    ).not.toBeInTheDocument();
  });
});
