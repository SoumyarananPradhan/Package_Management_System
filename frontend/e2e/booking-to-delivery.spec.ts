import {
  expect,
  test,
  type BrowserContext,
  type Page,
} from "@playwright/test";

const demoPassword = process.env.E2E_DEMO_PASSWORD ?? "Seed@123";
const baseURL =
  process.env.E2E_BASE_URL ?? "http://127.0.0.1:8000";

async function signIn(page: Page, email: string, navigationLabel: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(demoPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(
    page.getByRole("navigation", { name: "Primary" }),
  ).toContainText(navigationLabel);
}

async function getJson<T>(page: Page, path: string): Promise<T> {
  const response = await page.request.get(new URL(path, baseURL).toString());
  const body: unknown = await response.json();
  expect(response.status(), JSON.stringify(body)).toBe(200);
  return body as T;
}

test("customer booking reaches delivery through OPS and agent tasks", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const contexts: BrowserContext[] = [];
  try {
    const customerContext = await browser.newContext();
    contexts.push(customerContext);
    const customerPage = await customerContext.newPage();
    await signIn(
      customerPage,
      "customer-1@courier.test",
      "Shipments",
    );

    await customerPage.goto("/app/shipments/new");
    const values: Array<[string, string]> = [
      ["Sender name", "Demo Sender"],
      ["Sender phone", "+91 9000000011"],
      ["Sender address", "10 Fictional Avenue, Hyderabad"],
      ["Sender pincode", "500001"],
      ["Recipient name", "Demo Recipient"],
      ["Recipient phone", "+91 9000000012"],
      ["Recipient address", "20 Fictional Avenue, Bengaluru"],
      ["Recipient pincode", "560001"],
      ["Weight (grams)", "500"],
      ["Declared value (paise)", "10000"],
    ];
    for (const [label, value] of values) {
      await customerPage.getByLabel(label).fill(value);
    }
    await customerPage.getByRole("button", { name: "Get quote" }).click();
    await expect(customerPage.getByText("₹90.00")).toBeVisible();
    await customerPage
      .getByRole("button", { name: "Book shipment" })
      .click();
    await expect(customerPage).toHaveURL(/\/app\/shipments\/\d+$/);

    const shipmentId = Number(customerPage.url().split("/").at(-1));
    const bookedShipment = await getJson<{
      tracking_number: string;
      origin_hub: number;
    }>(customerPage, `/api/v1/shipments/${shipmentId}`);
    const trackingNumber = bookedShipment.tracking_number;

    const opsContext = await browser.newContext();
    contexts.push(opsContext);
    const opsPage = await opsContext.newPage();
    await signIn(opsPage, "ops@courier.test", "Operations");
    await opsPage.goto(
      `/app/ops?tracking_number=${encodeURIComponent(trackingNumber)}`,
    );
    const opsRow = opsPage
      .getByRole("row")
      .filter({ hasText: trackingNumber });
    await opsRow.getByRole("button", { name: "Assign" }).click();
    await opsPage.getByLabel("Assignment type").selectOption("PICKUP");
    await opsPage
      .getByLabel("Agent")
      .selectOption({ label: "HYD Demo Agent 1 · HYD" });
    await opsPage
      .getByRole("dialog", { name: "Assign shipment" })
      .getByRole("button", { name: "Save assignment", exact: true })
      .click();
    await expect(opsPage.getByRole("status")).toHaveText("Assignment updated.");

    const pickupContext = await browser.newContext();
    contexts.push(pickupContext);
    const pickupPage = await pickupContext.newPage();
    await signIn(
      pickupPage,
      "hyd-agent-1@courier.test",
      "My tasks",
    );
    await pickupPage.goto("/app/tasks");
    await pickupPage
      .getByRole("link", { name: new RegExp(trackingNumber) })
      .click();
    await pickupPage
      .getByRole("button", { name: "Mark picked up" })
      .click();
    await expect(pickupPage).toHaveURL(/\/app\/tasks$/);

    await opsPage.goto(
      `/app/ops?tracking_number=${encodeURIComponent(trackingNumber)}`,
    );
    await opsPage
      .getByRole("link", { name: new RegExp(trackingNumber) })
      .click();
    await expect(opsPage.getByLabel("Hub scan")).toBeVisible();
    await opsPage
      .getByRole("button", { name: "Record hub scan" })
      .click();

    await opsPage.goto(
      `/app/ops?tracking_number=${encodeURIComponent(trackingNumber)}`,
    );
    const deliveryRow = opsPage
      .getByRole("row")
      .filter({ hasText: trackingNumber });
    await deliveryRow.getByRole("button", { name: "Assign" }).click();
    await opsPage
      .getByLabel("Assignment type")
      .selectOption("DELIVERY");
    await opsPage
      .getByLabel("Agent")
      .selectOption({ label: "BLR Demo Agent 1 · BLR" });
    await opsPage
      .getByRole("dialog", { name: "Assign shipment" })
      .getByRole("button", { name: "Save assignment", exact: true })
      .click();
    await expect(opsPage.getByRole("status")).toHaveText("Assignment updated.");

    const deliveryContext = await browser.newContext();
    contexts.push(deliveryContext);
    const deliveryPage = await deliveryContext.newPage();
    await signIn(
      deliveryPage,
      "blr-agent-1@courier.test",
      "My tasks",
    );
    await deliveryPage.goto("/app/tasks");
    await deliveryPage
      .getByRole("link", { name: new RegExp(trackingNumber) })
      .click();
    await deliveryPage
      .getByRole("button", { name: "Start delivery" })
      .click();

    await customerPage.goto(`/app/shipments/${shipmentId}`);
    const activeShipment = await getJson<{
      delivery_otp: string | null;
    }>(customerPage, `/api/v1/shipments/${shipmentId}`);
    const deliveryOtp = activeShipment.delivery_otp;
    expect(deliveryOtp).toMatch(/^\d{6}$/);
    if (!deliveryOtp) throw new Error("The shipment has no delivery OTP.");
    await expect(
      customerPage.getByText(deliveryOtp, { exact: true }),
    ).toBeVisible();

    await deliveryPage.getByLabel("Delivery OTP").fill(deliveryOtp);
    await deliveryPage
      .getByRole("button", { name: "Confirm delivery" })
      .click();
    await expect(deliveryPage).toHaveURL(/\/app\/tasks$/);

    await customerPage.goto(`/app/shipments/${shipmentId}`);
    await expect(
      customerPage.getByText("Delivered", { exact: true }),
    ).toBeVisible();
    await expect(customerPage.getByText(trackingNumber)).toBeVisible();
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
