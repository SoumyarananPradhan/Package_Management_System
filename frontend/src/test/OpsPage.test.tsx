import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../api/client";
import OpsPage from "../pages/OpsPage";

function renderPage(initialEntry = "/app/ops") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <OpsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("OpsPage redesign", () => {
  afterEach(() => cleanup());
  beforeEach(() => vi.restoreAllMocks());

  it("shows the shipment board and empty queue state", async () => {
    vi.spyOn(api, "opsShipments").mockResolvedValue({ count: 0, results: [] });
    vi.spyOn(api, "opsSummary").mockResolvedValue({
      counts: { CREATED: 0, IN_TRANSIT: 0 },
      total: 0,
      active_assignments: 0,
      delivered_today: 0,
      failed_attempts_today: 0,
      success_rate_7d_percent: null,
      success_rate_30d_percent: null,
      stale_shipments_count: 0,
      stale_shipments: [],
      agents: [],
    });
    vi.spyOn(api, "opsHubs").mockResolvedValue([]);
    renderPage();
    expect(
      await screen.findByRole("heading", { name: "Shipment board" }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("No shipments match these filters", {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Tracking number")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getAllByText("No outcomes")).toHaveLength(2);
    expect(screen.getByText("No non-terminal shipments are stale.")).toBeInTheDocument();
    expect(screen.getByText("No delivery agents have a hub profile.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Created: 0 shipments" }),
    ).toHaveAttribute("href", "/app/ops?status=CREATED");
  });

  it("shows a retry state when shipment loading fails", async () => {
    vi.spyOn(api, "opsShipments").mockRejectedValue(
      new ApiError(503, "unavailable", "The service is unavailable."),
    );
    vi.spyOn(api, "opsSummary").mockResolvedValue({
      counts: {},
      total: 0,
      active_assignments: 0,
      delivered_today: 0,
      failed_attempts_today: 0,
      success_rate_7d_percent: null,
      success_rate_30d_percent: null,
      stale_shipments_count: 0,
      stale_shipments: [],
      agents: [],
    });
    vi.spyOn(api, "opsHubs").mockResolvedValue([]);
    renderPage();
    expect(await screen.findByRole("alert", {}, { timeout: 5000 })).toHaveTextContent(
      "The service is unavailable.",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("keeps the shipment queue visible when dashboard metrics fail", async () => {
    vi.spyOn(api, "opsShipments").mockResolvedValue({ count: 0, results: [] });
    vi.spyOn(api, "opsSummary").mockRejectedValue(
      new ApiError(503, "unavailable", "Dashboard metrics are unavailable."),
    );
    vi.spyOn(api, "opsHubs").mockResolvedValue([]);

    renderPage();

    expect(
      await screen.findByText("Dashboard metrics are unavailable."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Shipments" }),
    ).toBeInTheDocument();
  });

  it("keeps the selected hub in the summary and filtered list requests", async () => {
    const shipments = vi.spyOn(api, "opsShipments").mockResolvedValue({
      count: 0,
      results: [],
    });
    const summary = vi.spyOn(api, "opsSummary").mockResolvedValue({
      counts: { CREATED: 0 },
      total: 0,
      active_assignments: 0,
      delivered_today: 0,
      failed_attempts_today: 0,
      success_rate_7d_percent: null,
      success_rate_30d_percent: null,
      stale_shipments_count: 0,
      stale_shipments: [],
      agents: [],
    });
    vi.spyOn(api, "opsHubs").mockResolvedValue([
      { id: 4, name: "Hyderabad", city: "Hyderabad" },
    ]);

    renderPage("/app/ops?hub=4");

    await screen.findByRole("heading", { name: "Active assignments by agent" });
    await waitFor(() => {
      expect(summary).toHaveBeenCalledWith(4);
      expect(shipments).toHaveBeenCalledWith(
        expect.objectContaining({ hub: 4 }),
      );
    });
    expect(screen.getByLabelText("Hub filter")).toHaveValue("4");
    expect(
      screen.getByRole("link", { name: "Created: 0 shipments" }),
    ).toHaveAttribute("href", "/app/ops?status=CREATED&hub=4");
    fireEvent.change(screen.getByLabelText("Hub filter"), {
      target: { value: "" },
    });
    await waitFor(() => {
      expect(summary).toHaveBeenCalledWith(undefined);
    });
  });

  it("renders stale shipments and agent assignment breakdowns", async () => {
    vi.spyOn(api, "opsShipments").mockResolvedValue({ count: 0, results: [] });
    vi.spyOn(api, "opsSummary").mockResolvedValue({
      counts: { IN_TRANSIT: 1 },
      total: 1,
      active_assignments: 2,
      delivered_today: 1,
      failed_attempts_today: 2,
      success_rate_7d_percent: 66.6667,
      success_rate_30d_percent: 75,
      stale_shipments_count: 1,
      stale_shipments: [{
        id: 17,
        tracking_number: "CTDASH0000001",
        status: "IN_TRANSIT",
        last_activity_at: "2026-03-15T10:00:00Z",
      }],
      agents: [{
        id: 8,
        full_name: "Agent Eight",
        email: "agent-eight@example.com",
        hub_id: 3,
        hub_code: "HYD",
        active_assignments: 2,
        pickup_assignments: 1,
        delivery_assignments: 1,
      }],
    });
    vi.spyOn(api, "opsHubs").mockResolvedValue([]);

    renderPage();

    expect(await screen.findByText("Agent Eight")).toBeInTheDocument();
    expect(screen.getByText("66.7%")).toBeInTheDocument();
    expect(screen.getByText("75.0%")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "View shipment" }),
    ).toHaveAttribute("href", "/app/shipments/17");
    expect(screen.getByText("Agent Eight")).toBeInTheDocument();
    expect(screen.getByText("agent-eight@example.com")).toBeInTheDocument();
  });

  it("confirms bulk assignment and retries only failed shipments with a new key", async () => {
    const shipments = vi.spyOn(api, "opsShipments").mockResolvedValue({
      count: 2,
      next: null,
      previous: null,
      results: [31, 32].map((id) => ({
        id,
        tracking_number: `CTBULK${id}`,
        customer: 5,
        status: "CREATED",
        sender_name: "Sender",
        sender_phone: "999",
        sender_address: "Sender address",
        sender_pincode: "501001",
        recipient_name: "Recipient",
        recipient_phone: "888",
        recipient_address: "Recipient address",
        recipient_pincode: "501002",
        origin_hub: 3,
        destination_hub: 3,
        weight_grams: 500,
        declared_value_paise: 100,
        price_paise: 5000,
        delivery_attempts: 0,
        otp_failed_tries: 0,
        out_for_delivery_at: null,
        created_at: "2026-03-15T10:00:00Z",
        updated_at: "2026-03-15T10:00:00Z",
        allowed_transitions: [],
        active_assignments: [],
        timeline: [],
      })),
    });
    vi.spyOn(api, "opsSummary").mockResolvedValue({
      counts: {},
      total: 0,
      active_assignments: 0,
      delivered_today: 0,
      failed_attempts_today: 0,
      success_rate_7d_percent: null,
      success_rate_30d_percent: null,
      stale_shipments_count: 0,
      stale_shipments: [],
      agents: [],
    });
    vi.spyOn(api, "opsHubs").mockResolvedValue([]);
    vi.spyOn(api, "opsAgents").mockResolvedValue([
      {
        id: 8,
        user: 42,
        email: "agent@example.com",
        full_name: "Agent Forty Two",
        hub: 3,
        hub_code: "BUL",
        is_available: true,
        last_lat: null,
        last_lng: null,
        last_seen_at: null,
      },
    ]);
    const bulkAssign = vi
      .spyOn(api, "bulkAssign")
      .mockResolvedValueOnce({
        results: [
          {
            shipment_id: 31,
            ok: true,
            assignment: {
              id: 61,
              shipment: 31,
              agent: 42,
              kind: "PICKUP",
              status: "ACTIVE",
            },
          },
          {
            shipment_id: 32,
            ok: false,
            error: {
              code: "stale_assignment",
              message: "The shipment assignment is stale.",
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        results: [
          {
            shipment_id: 32,
            ok: true,
            assignment: {
              id: 62,
              shipment: 32,
              agent: 42,
              kind: "PICKUP",
              status: "ACTIVE",
            },
          },
        ],
      });

    renderPage();
    await screen.findByRole("heading", { name: "Shipment board" });
    fireEvent.click(screen.getByLabelText("Select CTBULK31"));
    fireEvent.click(screen.getByLabelText("Select CTBULK32"));
    fireEvent.click(screen.getByRole("button", { name: "Assign selected" }));

    expect(
      await screen.findByText(/Confirm assigning 2 selected shipments/),
    ).toBeInTheDocument();
    await screen.findByRole("option", { name: /Agent Forty Two/ });
    fireEvent.change(screen.getByLabelText("Agent"), {
      target: { value: "42" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm assignment for 2" }),
    );

    expect(
      await screen.findByRole("region", {
        name: "Bulk assignment result summary",
      }),
    ).toHaveTextContent("1 succeeded, 1 failed.");
    fireEvent.click(screen.getByRole("button", { name: "Retry failed items" }));
    expect(
      await screen.findByText(/Confirm assigning 1 selected shipment/),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm assignment for 1" }),
    );

    await waitFor(() => {
      expect(bulkAssign).toHaveBeenCalledTimes(2);
    });
    const calls = bulkAssign.mock.calls;
    expect(calls[0]?.[0].items).toHaveLength(2);
    expect(calls[1]?.[0].items).toEqual([
      { shipment_id: 32, replaces_assignment_id: null },
    ]);
    expect(calls[0]?.[1]).not.toBe(calls[1]?.[1]);
    expect(shipments).toHaveBeenCalled();
    expect(
      await screen.findByRole("region", {
        name: "Bulk assignment result summary",
      }),
    ).toHaveTextContent("1 succeeded, 0 failed.");
  });
});
