import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import OwnerAuditPage from "../pages/OwnerAuditPage";

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <OwnerAuditPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("OwnerAuditPage", () => {
  afterEach(() => cleanup());
  beforeEach(() => vi.restoreAllMocks());

  it("shows filtered audit events without actor contact details", async () => {
    const auditEvents = vi.spyOn(api, "auditEvents").mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          id: 8,
          actor_id: 4,
          action: "shipment.assigned",
          target_type: "shipment",
          target_id: "42",
          organization_id: 2,
          created_at: "2026-12-03T08:00:00Z",
          request_id: "request-123",
        },
      ],
    });

    renderPage();
    expect(await screen.findByText("shipment.assigned")).toBeInTheDocument();
    expect(screen.getByText("shipment #42")).toBeInTheDocument();
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();
    expect(screen.getByText(/365 days/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Action"), {
      target: { value: "shipment.cancelled" },
    });
    fireEvent.change(screen.getByLabelText("Actor ID"), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    await waitFor(() => {
      expect(auditEvents).toHaveBeenLastCalledWith({
        action: "shipment.cancelled",
        actor_id: 4,
        target_type: undefined,
        from_time: undefined,
        to_time: undefined,
        page: 1,
      });
    });
  });

  it("requests the next page when pagination advances", async () => {
    const auditEvents = vi.spyOn(api, "auditEvents").mockResolvedValue({
      count: 21,
      next: "https://example.test/api/v1/org/audit-events?page=2",
      previous: null,
      results: [],
    });

    renderPage();
    await screen.findByText("Page 1 of 2");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => {
      expect(auditEvents).toHaveBeenLastCalledWith({ page: 2 });
    });
  });
});
