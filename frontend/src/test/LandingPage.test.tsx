import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/context";
import type { User } from "../api/client";
import LandingPage from "../pages/LandingPage";

function renderLanding(user: User | null = null) {
  return render(
    <AuthContext.Provider
      value={{
        user,
        loading: false,
        login: vi.fn(),
        register: vi.fn(),
        logout: vi.fn(),
      }}
    >
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/track/:number" element={<TrackingDestination />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

function TrackingDestination() {
  const { number } = useParams();
  return <p>Tracking page: {number}</p>;
}

describe("LandingPage static storyboard", () => {
  afterEach(cleanup);

  it("shows all five original truck key frames and the brand promise", () => {
    const { container } = renderLanding();

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "QORIVO: Follow recorded scans from collection to delivery.",
      }),
    ).toBeInTheDocument();
    expect(container.querySelector(".storyboard-promise .visually-hidden")).toHaveTextContent(
      "QORIVO:",
    );
    expect(screen.getByRole("link", { name: "QORIVO" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(container.querySelectorAll(".storyboard-frame")).toHaveLength(5);
    expect(container.querySelectorAll(".truck-scene__art")).toHaveLength(5);
    expect(screen.getByText("Scanned at the hub.")).toBeInTheDocument();
    expect(screen.getByText("Delivery complete.")).toBeInTheDocument();
    expect(
      screen.getByLabelText("One-time delivery code placeholder"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Skip to sign in" })).toHaveAttribute(
      "href",
      "#storyboard-portals",
    );
    expect(screen.getByRole("link", { name: "Register" })).toHaveAttribute(
      "href",
      "/register",
    );
    expect(screen.getByRole("link", { name: /^Track$/ })).toHaveAttribute(
      "href",
      "#storyboard-track",
    );
    expect(screen.getAllByRole("link", { name: "Sign in" })).toHaveLength(4);
  });

  it("submits a tracking number to the existing public tracking route", async () => {
    const user = userEvent.setup();
    renderLanding();

    await user.type(
      screen.getByLabelText("Tracking number"),
      "  ct0123456789ab  ",
    );
    await user.click(screen.getByRole("button", { name: "Track" }));

    expect(
      await screen.findByText("Tracking page: CT0123456789AB"),
    ).toBeInTheDocument();
  });

  it("reports invalid tracking numbers without navigating", async () => {
    const user = userEvent.setup();
    renderLanding();

    await user.type(screen.getByLabelText("Tracking number"), "invalid");
    await user.click(screen.getByRole("button", { name: "Track" }));

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent("Enter a valid CT tracking number");
    expect(screen.queryByText(/Tracking page:/)).not.toBeInTheDocument();
  });

  it("keeps the existing role-specific signed-in portal destination", () => {
    renderLanding({
      id: 3,
      email: "ops@example.test",
      full_name: "Operations User",
      role: "OPS",
      organization_id: 1,
    });

    expect(
      screen.getByRole("link", { name: /^Go to my portal$/ }),
    ).toHaveAttribute("href", "/app/ops");
    expect(
      screen.getByRole("link", { name: /^My portal$/ }),
    ).toHaveAttribute("href", "/app/ops");
    expect(screen.queryByRole("link", { name: "Register" })).not.toBeInTheDocument();
  });
});
