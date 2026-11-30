import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../api/client";
import ShipmentsPage from "../pages/ShipmentsPage";

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ShipmentsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ShipmentsPage", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("shows an empty state", async () => {
    vi.spyOn(api, "shipments").mockResolvedValue({
      count: 0,
      results: [],
    });
    renderPage();
    expect(await screen.findByText("No shipments yet")).toBeInTheDocument();
  });

  it("shows an error state", async () => {
    vi.spyOn(api, "shipments").mockRejectedValue(
      new ApiError(503, "unavailable", "The server is unavailable."),
    );
    renderPage();
    expect(
      await screen.findByText("Could not load shipments"),
    ).toBeInTheDocument();
  });
});
