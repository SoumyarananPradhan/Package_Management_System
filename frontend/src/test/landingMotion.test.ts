import { describe, expect, it } from "vitest";
import {
  DOORSTEP_CURB_X,
  HUB_GANTRY_X,
  getLandingMotion,
} from "../pages/landingMotion";

describe("getLandingMotion", () => {
  it.each([
    [0, 0, 0],
    [0.22, 1, 20],
    [0.58, 2, HUB_GANTRY_X - 1.5],
    [0.76, 3, 98],
    [0.9, 4, DOORSTEP_CURB_X],
    [1, 4, DOORSTEP_CURB_X],
  ] as const)(
    "maps progress %s to chapter %s and truck position %s",
    (progress, chapter, expectedTruckX) => {
      const motion = getLandingMotion(progress);
      expect(motion.chapter).toBe(chapter);
      expect(motion.truckX).toBeCloseTo(expectedTruckX, 2);
      expect(motion.cameraPosition).toHaveLength(3);
      expect(motion.cameraTarget).toHaveLength(3);
      expect(motion.cameraFov).toBeGreaterThan(30);
    },
  );

  it("changes camera angle and FOV dynamically across each courier process", () => {
    const waybill = getLandingMotion(0);
    const booked = getLandingMotion(0.22);
    const hub = getLandingMotion(0.58);
    const doorstep = getLandingMotion(0.76);
    const delivered = getLandingMotion(1);

    // Side-chase drops low (y ~ 2.15), hub pass rises high (y ~ 6.4)
    expect(booked.cameraPosition[1]).toBeLessThan(waybill.cameraPosition[1]);
    expect(hub.cameraPosition[1]).toBeGreaterThan(booked.cameraPosition[1] + 3);

    // Camera transitions from ahead of truck (+X) at dusk to behind rear doors (-X) on delivery
    expect(doorstep.cameraPosition[0]).toBeGreaterThan(doorstep.truckX);
    expect(delivered.cameraPosition[0]).toBeLessThan(delivered.truckX);

    // Wheel rotation increases monotonically with truck distance
    expect(booked.wheelRotation).toBeGreaterThan(waybill.wheelRotation);
    expect(hub.wheelRotation).toBeGreaterThan(booked.wheelRotation);
    expect(doorstep.wheelRotation).toBeGreaterThan(hub.wheelRotation);
    expect(delivered.wheelRotation).toBeGreaterThan(doorstep.wheelRotation);
  });

  it("activates hub gantry scan at the hub and headlights + doors for dusk delivery", () => {
    const atOrigin = getLandingMotion(0);
    const atHub = getLandingMotion(0.58);
    const atDoorstep = getLandingMotion(0.76);
    const delivered = getLandingMotion(1);

    expect(atOrigin.hubScanProgress).toBe(0);
    expect(atHub.hubScanProgress).toBeGreaterThan(0.8);

    expect(atOrigin.headlightOpacity).toBe(0);
    expect(atDoorstep.headlightOpacity).toBeGreaterThan(0.9);
    expect(delivered.headlightOpacity).toBe(1);

    expect(atDoorstep.doorProgress).toBe(0);
    expect(delivered.doorProgress).toBe(1);
    expect(delivered.parcelProgress).toBe(1);
    expect(delivered.portalOpacity).toBe(1);
  });

  it("keeps crossfading text continuous and proportional to scroll", () => {
    const transition = getLandingMotion(0.17);
    expect(transition.chapterOpacities[0]).toBeCloseTo(0.5);
    expect(transition.chapterOpacities[1]).toBeCloseTo(0.5);
    expect(
      transition.chapterOpacities.reduce((sum, opacity) => sum + opacity, 0),
    ).toBeCloseTo(1);
  });

  it("transitions background smoothly from paper through sand into dark ink", () => {
    const origin = getLandingMotion(0);
    const hub = getLandingMotion(0.54);
    const doorstep = getLandingMotion(0.76);
    const finale = getLandingMotion(1);

    expect(origin.backgroundColor).toBe("#F6F4EF");
    expect(origin.isDarkSurface).toBe(false);
    expect(hub.backgroundColor).toBe("#E6D8BF");
    expect(hub.isDarkSurface).toBe(false);
    expect(doorstep.isDarkSurface).toBe(true);
    expect(finale.backgroundColor).toBe("#14171A");
    expect(finale.isDarkSurface).toBe(true);
  });

  it("clamps out-of-range progress", () => {
    expect(getLandingMotion(-1)).toEqual(getLandingMotion(0));
    expect(getLandingMotion(2)).toEqual(getLandingMotion(1));
  });
});
