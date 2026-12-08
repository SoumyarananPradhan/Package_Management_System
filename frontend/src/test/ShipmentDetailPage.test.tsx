import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, type ShipmentDetail } from "../api/client";
import ShipmentDetailPage from "../pages/ShipmentDetailPage";

const auth = vi.hoisted(() => ({ user: { id: 9, role: "AGENT" } }));
vi.mock("../auth/useAuth", () => ({ useAuth: () => auth }));

const makeShipment = (overrides: Partial<ShipmentDetail> = {}): ShipmentDetail => ({ id: 3, tracking_number: "CT123", customer: 4, status: "PICKUP_ASSIGNED", sender_name: "A", sender_phone: "", sender_address: "", sender_pincode: "", recipient_name: "B", recipient_phone: "", recipient_address: "", recipient_pincode: "", origin_hub: 1, destination_hub: 2, weight_grams: 100, declared_value_paise: 0, price_paise: 5000, delivery_attempts: 0, otp_failed_tries: 0, out_for_delivery_at: null, created_at: "", updated_at: "", allowed_transitions: ["PICKED_UP"], active_assignments: [], timeline: [], delivery_otp: null, ...overrides });
function renderDetail() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/app/shipments/3"]}><Routes><Route path="/app/shipments/:id" element={<ShipmentDetailPage />} /><Route path="/app/tasks" element={<p>Task list</p>} /></Routes></MemoryRouter></QueryClientProvider>);
}
describe("ShipmentDetailPage", () => {
  beforeEach(() => { cleanup(); vi.restoreAllMocks(); auth.user = { id: 9, role: "AGENT" }; });
  it("renders only actions returned by allowed_transitions", async () => {
    vi.spyOn(api, "shipment").mockResolvedValue(makeShipment({ allowed_transitions: ["PICKED_UP"] }));
    renderDetail();
    expect(await screen.findByRole("button", { name: "Mark picked up" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start delivery" })).not.toBeInTheDocument();
  });
  it("offers a print label to the owner but not to agents", async () => {
    auth.user = { id: 4, role: "CUSTOMER" };
    vi.spyOn(api, "shipment").mockResolvedValue(makeShipment({ customer: 4 }));
    renderDetail();
    expect(await screen.findByRole("link", { name: "Print label" })).toHaveAttribute(
      "href",
      "/app/shipments/3/label",
    );

    cleanup();
    auth.user = { id: 9, role: "AGENT" };
    renderDetail();
    expect(
      await screen.findByRole("heading", { name: "Shipment detail" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Print label" })).not.toBeInTheDocument();
  });
  it("enables location sharing for an active delivery without OPS-only assignments", async () => {
    vi.spyOn(api, "shipment").mockResolvedValue(makeShipment({ status: "OUT_FOR_DELIVERY", allowed_transitions: ["DELIVERED", "DELIVERY_FAILED"], active_assignments: [] }));
    renderDetail();
    expect(await screen.findByLabelText("Share location")).toBeEnabled();
  });
  it("shows a clear message and turns sharing off when permission is denied", async () => {
    vi.spyOn(api, "shipment").mockResolvedValue(makeShipment({ status: "OUT_FOR_DELIVERY", allowed_transitions: ["DELIVERED", "DELIVERY_FAILED"] }));
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: (_success: PositionCallback, error: PositionErrorCallback) => error({ code: 1, PERMISSION_DENIED: 1, message: "Permission denied" } as GeolocationPositionError) } });
    renderDetail();
    const checkbox = await screen.findByLabelText("Share location");
    fireEvent.click(checkbox);
    expect(await screen.findByRole("alert")).toHaveTextContent(/permission was denied/i);
    expect(checkbox).not.toBeChecked();
  });
  it("defaults hub scans to the origin and offers hubs by name and city", async () => {
    auth.user = { id: 1, role: "OPS" };
    vi.spyOn(api, "shipment").mockResolvedValue(makeShipment({ allowed_transitions: ["IN_TRANSIT"], origin_hub: 1 }));
    vi.spyOn(api, "opsHubs").mockResolvedValue([
      { id: 1, name: "Hyderabad Central", city: "Hyderabad" },
      { id: 2, name: "Bengaluru North", city: "Bengaluru" },
    ]);
    renderDetail();
    const select = await screen.findByLabelText("Hub scan");
    await waitFor(() => expect(select).toHaveValue("1"));
    expect(screen.getByRole("option", { name: "Hyderabad Central · Hyderabad" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Bengaluru North · Bengaluru" })).toBeInTheDocument();
  });
  it("refetches on 409 and explains that the shipment changed", async () => {
    const read = vi.spyOn(api, "shipment").mockResolvedValue(makeShipment());
    vi.spyOn(api, "transition").mockRejectedValue(new ApiError(409, "conflict", "Stale state"));
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: "Mark picked up" }));
    expect(await screen.findByText(/shipment changed before the action/i)).toBeInTheDocument();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  });
  it("stops location polling after the active delivery ends", async () => {
    auth.user = { id: 9, role: "AGENT" };
    const current = makeShipment({ status: "OUT_FOR_DELIVERY", allowed_transitions: ["DELIVERED", "DELIVERY_FAILED"], active_assignments: [{ id: 1, agent: 9, kind: "DELIVERY", status: "ACTIVE" }] });
    const delivered = makeShipment({ status: "DELIVERED", allowed_transitions: [], active_assignments: [{ id: 1, agent: 9, kind: "DELIVERY", status: "COMPLETED" }] });
    const read = vi.spyOn(api, "shipment").mockResolvedValueOnce(current).mockResolvedValue(delivered);
    const send = vi.spyOn(api, "sendLocation").mockResolvedValue({ lat: "1", lng: "2" });
    vi.spyOn(api, "transition").mockResolvedValue(delivered);
    const getCurrentPosition = vi.fn((success: PositionCallback) => success({ coords: { latitude: 1, longitude: 2 } as GeolocationCoordinates } as GeolocationPosition));
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition } });
    renderDetail();
    fireEvent.click(await screen.findByLabelText("Share location"));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText("Delivery OTP"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm delivery" }));
    await screen.findByText("Task list");
    expect(read).toHaveBeenCalledTimes(1);
    const count = send.mock.calls.length;
    await new Promise((resolve) => window.setTimeout(resolve, 25));
    expect(send).toHaveBeenCalledTimes(count);
  });
  it("returns an agent to tasks after pickup", async () => {
    const pickedUp = makeShipment({ status: "PICKED_UP", allowed_transitions: [] });
    vi.spyOn(api, "shipment").mockResolvedValue(makeShipment());
    vi.spyOn(api, "transition").mockResolvedValue(pickedUp);
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: "Mark picked up" }));
    expect(await screen.findByText("Task list")).toBeInTheDocument();
  });
  it("shows an OTP only when the customer detail response includes it", async () => {
    auth.user = { id: 4, role: "CUSTOMER" };
    vi.spyOn(api, "shipment").mockResolvedValue(makeShipment({ status: "OUT_FOR_DELIVERY", allowed_transitions: [], delivery_otp: "123456" }));
    renderDetail();
    expect(await screen.findByLabelText("Delivery OTP")).toHaveTextContent("123456");
  });
});
