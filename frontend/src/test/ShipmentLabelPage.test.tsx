import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, type ShipmentDetail } from "../api/client";
import { ProtectedRoute } from "../auth/RouteGuards";
import ShipmentLabelPage from "../pages/ShipmentLabelPage";

const auth = vi.hoisted(() => ({ user: { id: 4, role: "CUSTOMER" } }));

vi.mock("../auth/useAuth", () => ({ useAuth: () => auth }));
vi.mock("qrcode.react", () => ({
  QRCodeSVG: ({
    value,
    title,
  }: {
    value: string;
    title?: string;
  }) => <svg aria-label={title} data-testid="qr-code" data-value={value} />,
}));

const makeShipment = (
  overrides: Partial<ShipmentDetail> = {},
): ShipmentDetail => ({
  id: 3,
  tracking_number: "CT123ABC4567",
  customer: 4,
  status: "PICKUP_ASSIGNED",
  sender_name: "Sender Name",
  sender_phone: "9999999999",
  sender_address: "Sender Street",
  sender_pincode: "501001",
  recipient_name: "Recipient Name",
  recipient_phone: "8888888888",
  recipient_address: "Recipient Street",
  recipient_pincode: "501002",
  origin_hub: 11,
  destination_hub: 22,
  weight_grams: 1250,
  declared_value_paise: 0,
  price_paise: 5000,
  delivery_attempts: 0,
  otp_failed_tries: 0,
  out_for_delivery_at: null,
  created_at: "",
  updated_at: "",
  allowed_transitions: [],
  active_assignments: [],
  timeline: [],
  delivery_otp: null,
  ...overrides,
});

function renderLabel() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/app/shipments/3/label"]}>
        <Routes>
          <Route element={<ProtectedRoute roles={["CUSTOMER", "OPS"]} />}>
            <Route
              path="/app/shipments/:id/label"
              element={<ShipmentLabelPage />}
            />
          </Route>
          <Route path="/track" element={<p>Public tracking page</p>} />
          <Route path="/login" element={<p>Login page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ShipmentLabelPage", () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.restoreAllMocks();
    auth.user = { id: 4, role: "CUSTOMER" };
  });

  it("renders a public-tracking-only QR code and preserves long addresses", async () => {
    const longAddress = `Unit 8 ${"North Industrial Estate, ".repeat(20)}`;
    vi.spyOn(api, "shipment").mockResolvedValue(
      makeShipment({
        sender_address: longAddress,
        recipient_address: longAddress,
      }),
    );

    renderLabel();

    expect(
      await screen.findByRole("heading", { name: "CT123ABC4567" }),
    ).toBeInTheDocument();
    const hubs = screen.getByRole("region", { name: "Shipment hubs" });
    expect(hubs).toHaveTextContent("Hub 11");
    expect(hubs).toHaveTextContent("Hub 22");
    expect(screen.getByRole("region", { name: "Sender" })).toHaveTextContent(
      longAddress,
    );
    expect(screen.getByRole("region", { name: "Recipient" })).toHaveTextContent(
      longAddress,
    );
    expect(screen.getByText("1,250 g")).toBeInTheDocument();

    const qr = screen.getByTestId("qr-code");
    const publicUrl = new URL("/track/CT123ABC4567", window.location.origin)
      .toString();
    expect(qr).toHaveAttribute("data-value", publicUrl);
    expect(qr.getAttribute("data-value")).not.toContain("Sender Name");
    expect(screen.getByRole("button", { name: "Print" })).toBeInTheDocument();
  });

  it("allows OPS to print a shipment they do not own", async () => {
    auth.user = { id: 1, role: "OPS" };
    vi.spyOn(api, "shipment").mockResolvedValue(makeShipment());

    renderLabel();

    expect(
      await screen.findByRole("heading", { name: "CT123ABC4567" }),
    ).toBeInTheDocument();
  });

  it("does not display another customer's shipment label", async () => {
    auth.user = { id: 5, role: "CUSTOMER" };
    vi.spyOn(api, "shipment").mockResolvedValue(makeShipment());

    renderLabel();

    expect(
      await screen.findByRole("heading", { name: "Shipment not found" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Recipient Name")).not.toBeInTheDocument();
  });

  it("redirects agents before requesting shipment details", async () => {
    auth.user = { id: 9, role: "AGENT" };
    const read = vi.spyOn(api, "shipment").mockResolvedValue(makeShipment());

    renderLabel();

    expect(await screen.findByText("Public tracking page")).toBeInTheDocument();
    expect(read).not.toHaveBeenCalled();
  });
});
