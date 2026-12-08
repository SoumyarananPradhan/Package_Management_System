import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../api/client";
import NewShipmentPage from "../pages/NewShipmentPage";

describe("NewShipmentPage", () => {
  beforeEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("reuses the idempotency key until a field changes", async () => {
    let keyCounter = 0;
    vi.stubGlobal("crypto", {
      randomUUID: vi.fn(() => `key-${++keyCounter}`),
    });
    const create = vi
      .spyOn(api, "createShipment")
      .mockRejectedValueOnce(
        new ApiError(503, "network_error", "Temporary failure."),
      )
      .mockResolvedValueOnce({
        id: 42,
        tracking_number: "CT0123456789AB",
        status: "CREATED",
      } as never)
      .mockResolvedValueOnce({
        id: 43,
        tracking_number: "CT0123456789AC",
        status: "CREATED",
      } as never);
    vi.spyOn(api, "quote").mockResolvedValue({
      price_paise: 12500,
      origin_hub_id: 1,
      destination_hub_id: 2,
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <NewShipmentPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText("Sender name"), "Sender");
    await user.type(screen.getByLabelText("Sender phone"), "999");
    await user.type(screen.getByLabelText("Sender address"), "Address");
    await user.type(screen.getByLabelText("Sender pincode"), "500001");
    await user.type(screen.getByLabelText("Recipient name"), "Recipient");
    await user.type(screen.getByLabelText("Recipient phone"), "888");
    await user.type(screen.getByLabelText("Recipient address"), "Address");
    await user.type(screen.getByLabelText("Recipient pincode"), "560001");
    await user.clear(screen.getByLabelText("Weight (grams)"));
    await user.type(screen.getByLabelText("Weight (grams)"), "500");
    await user.clear(screen.getByLabelText("Declared value (paise)"));
    await user.type(
      screen.getByLabelText("Declared value (paise)"),
      "10000",
    );

    await user.click(screen.getByRole("button", { name: "Get quote" }));
    expect(await screen.findByRole("region", { name: "Quote summary" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Book shipment" }));
    await user.click(screen.getByRole("button", { name: "Book shipment" }));

    expect(create).toHaveBeenCalledTimes(2);
    const firstKey = create.mock.calls.at(0)?.[1];
    const retryKey = create.mock.calls.at(1)?.[1];
    expect(firstKey).toBe(retryKey);

    await user.type(screen.getByLabelText("Sender name"), " changed");
    expect(screen.getByRole("button", { name: "Book shipment" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Get quote" }));
    expect(await screen.findByRole("region", { name: "Quote summary" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Book shipment" }));
    expect(create).toHaveBeenCalledTimes(3);
    const changedKey = create.mock.calls.at(2)?.[1];
    expect(changedKey).not.toBe(retryKey);
  });

  it("groups booking fields and presents a validated quote summary", async () => {
    const quote = vi.spyOn(api, "quote").mockResolvedValue({
      price_paise: 12500,
      origin_hub_id: 1,
      destination_hub_id: 2,
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <NewShipmentPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Sender" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Recipient" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Parcel" })).toBeInTheDocument();
    expect(screen.getByLabelText("Sender phone")).toHaveAttribute("type", "tel");
    expect(screen.getByLabelText("Sender pincode")).toHaveAttribute("inputmode", "numeric");
    expect(screen.getByLabelText("Sender name")).toHaveAttribute("autocomplete", "section-sender name");
    expect(screen.getByLabelText("Recipient name")).toHaveAttribute("autocomplete", "section-recipient shipping name");
    expect(screen.getByRole("button", { name: "Book shipment" })).toBeDisabled();

    await user.type(screen.getByLabelText("Weight (grams)"), "500");
    await user.type(screen.getByLabelText("Sender pincode"), "500001");
    await user.type(screen.getByLabelText("Recipient pincode"), "560001");
    await user.type(screen.getByLabelText("Declared value (paise)"), "10000");
    expect(screen.getByLabelText("Sender pincode")).toHaveValue("500001");
    expect(screen.getByLabelText("Weight (grams)")).toHaveValue(500);
    await user.click(screen.getByRole("button", { name: "Get quote" }));

    expect(await screen.findByRole("region", { name: "Quote summary" })).toBeInTheDocument();
    expect(screen.getByText("₹125.00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Book shipment" })).toBeEnabled();
    expect(quote).toHaveBeenCalledWith({
      weight_grams: 500,
      sender_pincode: "500001",
      recipient_pincode: "560001",
      declared_value_paise: 10000,
    });
  });

  it("requires a fresh quote after parcel details change", async () => {
    vi.spyOn(api, "quote").mockResolvedValue({
      price_paise: 12500,
      origin_hub_id: 1,
      destination_hub_id: 2,
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <NewShipmentPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText("Weight (grams)"), "500");
    await user.type(screen.getByLabelText("Sender pincode"), "500001");
    await user.type(screen.getByLabelText("Recipient pincode"), "560001");
    await user.type(screen.getByLabelText("Declared value (paise)"), "10000");
    await user.click(screen.getByRole("button", { name: "Get quote" }));
    expect(await screen.findByRole("button", { name: "Book shipment" })).toBeEnabled();

    await user.clear(screen.getByLabelText("Weight (grams)"));
    await user.type(screen.getByLabelText("Weight (grams)"), "600");

    expect(screen.queryByRole("region", { name: "Quote summary" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Book shipment" })).toBeDisabled();
  });
});
