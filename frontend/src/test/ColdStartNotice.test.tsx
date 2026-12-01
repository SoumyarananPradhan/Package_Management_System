import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ColdStartNotice from "../components/ColdStartNotice";

describe("ColdStartNotice", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("stays hidden for fast requests and does not reappear after success", async () => {
    let resolveHealth!: (response: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveHealth = resolve;
          }),
      ),
    );

    render(<ColdStartNotice />);
    await act(async () => {
      resolveHealth(new Response(null, { status: 200 }));
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("hides after a pending request fails", async () => {
    let rejectHealth!: (error: Error) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((_resolve, reject) => {
            rejectHealth = reject;
          }),
      ),
    );

    render(<ColdStartNotice />);
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByRole("status")).toBeInTheDocument();

    await act(async () => {
      rejectHealth(new Error("offline"));
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
