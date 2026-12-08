import { describe, expect, it } from "vitest";
import { formatTimestamp } from "../utils/datetime";

describe("formatTimestamp", () => {
  it("renders UTC timestamps in Asia/Kolkata", () => {
    expect(formatTimestamp("2025-01-01T00:00:00.000Z")).toContain("05:30");
  });
});
