import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, type AgentTask } from "../api/client";
import AgentTasksPage from "../pages/AgentTasksPage";

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AgentTasksPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AgentTasksPage", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("shows readable task kinds and status badges on clickable rows", async () => {
    vi.spyOn(api, "tasks").mockResolvedValue([
      { id: 1, tracking_number: "CTPICKUP000001", status: "PICKUP_ASSIGNED", task_kind: "PICKUP" } as AgentTask,
      { id: 2, tracking_number: "CTDELIVERY0001", status: "OUT_FOR_DELIVERY", task_kind: "DELIVERY" } as AgentTask,
    ]);

    renderPage();

    expect(await screen.findByText("Pickup task")).toBeInTheDocument();
    expect(screen.getByText("Delivery task")).toBeInTheDocument();
    expect(screen.getByText("Pickup assigned")).toBeInTheDocument();
    expect(screen.getByText("Out for delivery")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /CTPICKUP000001/ })).toHaveAttribute(
      "href",
      "/app/shipments/1",
    );
  });

  it("shows an empty state when no tasks are assigned", async () => {
    vi.spyOn(api, "tasks").mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("No active tasks")).toBeInTheDocument();
  });

  it("shows an error state when tasks cannot be loaded", async () => {
    vi.spyOn(api, "tasks").mockRejectedValue(new Error("Service unavailable."));
    renderPage();
    expect(await screen.findByText("Could not load tasks")).toBeInTheDocument();
    expect(screen.getByText("Service unavailable.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
