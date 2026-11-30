import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../api/client";
import NewShipmentPage from "../pages/NewShipmentPage";

describe("NewShipmentPage", () => {
  beforeEach(() => vi.restoreAllMocks());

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

    await user.click(screen.getByRole("button", { name: "Book shipment" }));
    await user.click(screen.getByRole("button", { name: "Book shipment" }));

    expect(create).toHaveBeenCalledTimes(2);
    const firstKey = create.mock.calls.at(0)?.[1];
    const retryKey = create.mock.calls.at(1)?.[1];
    expect(firstKey).toBe(retryKey);

    await user.type(screen.getByLabelText("Sender name"), " changed");
    await user.click(screen.getByRole("button", { name: "Book shipment" }));
    expect(create).toHaveBeenCalledTimes(3);
    const changedKey = create.mock.calls.at(2)?.[1];
    expect(changedKey).not.toBe(retryKey);
  });
});
