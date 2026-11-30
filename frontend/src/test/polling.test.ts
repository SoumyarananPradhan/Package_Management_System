import { describe, expect, it } from "vitest";
import { shouldPollLive } from "../hooks/usePageVisible";

describe("live polling", () => {
  it("polls only while out for delivery and visible", () => {
    expect(shouldPollLive("OUT_FOR_DELIVERY", true)).toBe(true);
    expect(shouldPollLive("OUT_FOR_DELIVERY", false)).toBe(false);
    expect(shouldPollLive("DELIVERED", true)).toBe(false);
  });
});
