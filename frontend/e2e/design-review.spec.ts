import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const shipment = {
  id: 3,
  tracking_number: "CT2405180837AB",
  customer: 4,
  status: "OUT_FOR_DELIVERY",
  sender_name: "Northline Supply",
  sender_phone: "",
  sender_address: "",
  sender_pincode: "500001",
  recipient_name: "Aarav Mehta",
  recipient_phone: "",
  recipient_address: "",
  recipient_pincode: "560001",
  origin_hub: 1,
  destination_hub: 2,
  weight_grams: 1250,
  declared_value_paise: 189900,
  price_paise: 12500,
  delivery_attempts: 0,
  otp_failed_tries: 0,
  out_for_delivery_at: "2026-12-01T08:30:00Z",
  created_at: "2026-11-29T08:30:00Z",
  updated_at: "2026-12-01T08:30:00Z",
  allowed_transitions: ["DELIVERED", "DELIVERY_FAILED"],
  active_assignments: [],
  delivery_otp: "482916",
  timeline: [
    { status: "OUT_FOR_DELIVERY", public_note: "With delivery agent", time: "2026-12-01T08:30:00Z" },
    { status: "IN_TRANSIT", public_note: "Sorted at Hyderabad Central", time: "2026-11-30T17:45:00Z" },
    { status: "PICKED_UP", public_note: "Collected from sender", time: "2026-11-29T10:10:00Z" },
  ],
};

const pickupTask = {
  ...shipment,
  id: 5,
  tracking_number: "CT2405180837AC",
  status: "PICKUP_ASSIGNED",
  allowed_transitions: ["PICKED_UP"],
  task_kind: "PICKUP",
  delivery_otp: undefined,
};

const deliveryTask = {
  ...shipment,
  task_kind: "DELIVERY",
  delivery_otp: undefined,
};

const opsShipment = {
  ...shipment,
  status: "IN_TRANSIT",
  allowed_transitions: [],
  timeline: [],
  delivery_otp: undefined,
};

const summary = {
  counts: {
    CREATED: 18,
    PICKUP_ASSIGNED: 11,
    PICKED_UP: 8,
    IN_TRANSIT: 42,
    OUT_FOR_DELIVERY: 16,
    DELIVERY_FAILED: 3,
    DELIVERED: 128,
    RTO_IN_TRANSIT: 2,
    RETURNED: 1,
    CANCELLED: 4,
  },
  total: 233,
  active_assignments: 54,
  delivered_today: 0,
  failed_attempts_today: 0,
  success_rate_7d_percent: null,
  success_rate_30d_percent: null,
  stale_shipments_count: 0,
  stale_shipments: [],
  agents: [],
};

let currentRole: "CUSTOMER" | "AGENT" | "OPS" | null = null;

async function installApiMocks(page: Page) {
  await page.route("**/healthz", (route) => route.fulfill({ json: { status: "ok" } }));
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    const pathname = url.pathname;
    if (pathname === "/api/v1/auth/me") {
      return currentRole
        ? route.fulfill({ json: { id: 4, email: "user@example.com", full_name: "A. Mehta", role: currentRole } })
        : route.fulfill({ status: 403, json: { detail: "Not authenticated" } });
    }
    if (pathname === "/api/v1/public/track/CT2405180837AB") {
      return route.fulfill({
        json: {
          tracking_number: shipment.tracking_number,
          status: shipment.status,
          origin_city: "Hyderabad",
          destination_city: "Bengaluru",
          timeline: shipment.timeline,
        },
      });
    }
    if (pathname === "/api/v1/agent/tasks") {
      return route.fulfill({ json: [pickupTask, deliveryTask] });
    }
    if (pathname === "/api/v1/shipments/3") return route.fulfill({ json: shipment });
    if (pathname === "/api/v1/shipments") {
      return route.fulfill({ json: { count: 1, next: null, previous: null, results: [shipment] } });
    }
    if (pathname === "/api/v1/ops/shipments") {
      return route.fulfill({ json: { count: 233, next: null, previous: null, results: [opsShipment] } });
    }
    if (pathname === "/api/v1/ops/summary") return route.fulfill({ json: summary });
    if (pathname === "/api/v1/quotes") {
      return route.fulfill({
        json: { price_paise: 12500, origin_hub_id: 1, destination_hub_id: 2 },
      });
    }
    return route.fulfill({ status: 404, json: { detail: "No preview fixture for this request." } });
  });
}

const routes = [
  { id: "root-landing", path: "/", role: null, heading: "QORIVO: Follow recorded scans from collection to delivery." },
  { id: "track", path: "/track", role: null, heading: "Track a shipment" },
  { id: "public-tracking", path: "/track/CT2405180837AB", role: null, heading: "Shipment movement" },
  { id: "login", path: "/login", role: null, heading: "Log in" },
  { id: "register", path: "/register", role: null, heading: "Create account" },
  { id: "agent-tasks", path: "/app/tasks", role: "AGENT", heading: "My tasks" },
  { id: "shipments", path: "/app/shipments", role: "CUSTOMER", heading: "Shipments" },
  { id: "new-shipment", path: "/app/shipments/new", role: "CUSTOMER", heading: "New shipment" },
  { id: "shipment-detail", path: "/app/shipments/3", role: "CUSTOMER", heading: "Shipment detail" },
  { id: "ops", path: "/app/ops", role: "OPS", heading: "Shipment board" },
  { id: "unknown-redirect", path: "/not-a-route", role: null, heading: "Track a shipment" },
] as const;

test("capture every route at phone and desktop widths", async ({ page }) => {
  const output = path.resolve("screenshots");
  await mkdir(output, { recursive: true });
  await installApiMocks(page);

  for (const viewport of [
    { width: 360, height: 800 },
    { width: 1440, height: 1000 },
  ]) {
    await page.setViewportSize(viewport);
    for (const route of routes) {
      currentRole = route.role;
      await page.goto(route.path);
      await expect(page.getByRole("heading", { name: route.heading })).toBeVisible();
      if (route.id === "root-landing") {
        await expect(page).toHaveTitle("QORIVO | DELIVERING BEYOND DISTANCE.");
        await expect(page.locator('meta[name="description"]')).toHaveAttribute(
          "content",
          /QORIVO: follow recorded courier scans/,
        );
        const skipLink = page.locator(".storyboard-skip");
        expect(
          await skipLink.evaluate((element) => getComputedStyle(element).left),
        ).toBe("-9999px");
        for (let index = 0; index < 4; index++) {
          await page.keyboard.press("Tab");
        }
        await expect(skipLink).toBeFocused();
        expect(
          await skipLink.evaluate((element) =>
            element.matches(":focus-visible"),
          ),
        ).toBe(true);
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/#storyboard-portals$/);
        await expect(
          page.getByRole("heading", { name: "Customer" }),
        ).toBeVisible();
        await page.goto(route.path);
      }
      if (route.id === "new-shipment") {
        const values: Array<[string, string]> = [
          ["Sender name", "Northline Supply"],
          ["Sender phone", "+91 90000 00001"],
          ["Sender address", "10 Fictional Avenue, Hyderabad"],
          ["Sender pincode", "500001"],
          ["Recipient name", "Aarav Mehta"],
          ["Recipient phone", "+91 90000 00002"],
          ["Recipient address", "20 Fictional Avenue, Bengaluru"],
          ["Recipient pincode", "560001"],
          ["Weight (grams)", "500"],
          ["Declared value (paise)", "10000"],
        ];
        for (const [label, value] of values) {
          await page.getByLabel(label).fill(value);
        }
        await page.getByRole("button", { name: "Get quote" }).click();
        await expect(page.getByRole("region", { name: "Quote summary" })).toBeVisible();
      }
      await page.evaluate(() => document.fonts.ready);
      const documentWidth = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(documentWidth).toBeLessThanOrEqual(viewport.width);
      await page.screenshot({
        path: path.join(output, `${route.id}-${viewport.width}.png`),
        fullPage: true,
      });
    }
  }
});
