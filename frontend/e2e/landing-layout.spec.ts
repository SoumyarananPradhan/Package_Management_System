import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";

const viewports = [
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 390, height: 844 },
] as const;

const frames = [0, 25, 50, 75, 100] as const;

const aspectRatioEdges = [
  { width: 360, height: 640 },
  { width: 768, height: 768 },
  { width: 1536, height: 1024 },
  { width: 1920, height: 960 },
  { width: 2560, height: 1080 },
] as const;

test("landing scene and chapter layout stay within the viewport", async ({
  page,
}) => {
  const output = path.resolve("screenshots", "landing-layout");
  await mkdir(output, { recursive: true });
  await page.emulateMedia({ reducedMotion: "reduce" });

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.locator(".landing-storyboard")).toBeVisible();

    for (const frameNumber of frames) {
      const frame = page.locator(
        `.storyboard-frame[data-frame="${frameNumber}"]`,
      );
      await page.evaluate((element) => {
        const top = element.getBoundingClientRect().top + window.scrollY;
        window.scrollTo(0, top);
      }, await frame.elementHandle());
      await page.waitForTimeout(100);

      const screenshotName = `${viewport.width}x${viewport.height}-p${frameNumber}.png`;
      await page.screenshot({
        path: path.join(output, screenshotName),
        fullPage: false,
      });

      const metrics = await frame.evaluate((element) => {
        type Bounds = { left: number; top: number; right: number; bottom: number };
        const bounds = (target: Element | null): Bounds | null => {
          if (!target) return null;
          const rect = target.getBoundingClientRect();
          return {
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
          };
        };
        const insideViewport = (rect: Bounds | null) =>
          !!rect &&
          rect.left >= -1 &&
          rect.top >= -1 &&
          rect.right <= window.innerWidth + 1 &&
          rect.bottom <= window.innerHeight + 1;
        const intersects = (a: Bounds | null, b: Bounds | null) =>
          !!a &&
          !!b &&
          a.left < b.right &&
          a.right > b.left &&
          a.top < b.bottom &&
          a.bottom > b.top;
        const scene = element.querySelector(".storyboard-scene");
        const svg = scene?.querySelector("svg") ?? null;
        const vehicle = svg?.querySelector("[data-scene-vehicle]") ?? null;
        const wordmark = svg?.querySelector(".truck-scene__wordmark") ?? null;
        const road = svg?.querySelector(".truck-scene__road") ?? null;
        const heading = element.querySelector("h1, h2");
        const form = element.querySelector(".storyboard-track");
        const signs = [
          ...((svg?.querySelectorAll(".truck-scene__sign") ?? []) as NodeListOf<Element>),
        ].map(bounds);
        const posts = [
          ...((svg?.querySelectorAll(".truck-scene__km-post") ?? []) as NodeListOf<Element>),
        ].map(bounds);
        const wheels = [
          ...((vehicle?.querySelectorAll(".truck-scene__wheel") ?? []) as NodeListOf<Element>),
        ].map(bounds);
        const vehicleParts = vehicle
          ? [...vehicle.children]
              .filter(
                (child) =>
                  child.tagName.toLowerCase() !== "ellipse" &&
                  getComputedStyle(child).opacity !== "0",
              )
              .map(bounds)
              .filter((rect): rect is Bounds => rect !== null)
          : [];
        const sceneRect = bounds(scene);
        const vehicleRect =
          vehicleParts.length > 0
            ? {
                left: Math.min(...vehicleParts.map((rect) => rect.left)),
                top: Math.min(...vehicleParts.map((rect) => rect.top)),
                right: Math.max(...vehicleParts.map((rect) => rect.right)),
                bottom: Math.max(...vehicleParts.map((rect) => rect.bottom)),
              }
            : null;
        const headingRect = bounds(heading);
        const formRect = bounds(form);
        const roadRect = bounds(road);
        return {
          sceneWidth: sceneRect ? sceneRect.right - sceneRect.left : 0,
          pageWidth: document.documentElement.scrollWidth,
          sceneInsideViewport: insideViewport(sceneRect),
          vehicleInsideViewport: insideViewport(vehicleRect),
          wordmarkInsideViewport: insideViewport(bounds(wordmark)),
          headingInsideViewport: insideViewport(headingRect),
          formInsideViewport: formRect ? insideViewport(formRect) : true,
          formOverlapsVehicle: intersects(formRect, vehicleRect),
          textOverlapsRoad:
            intersects(headingRect, roadRect) || intersects(formRect, roadRect),
          signsInsideViewport: signs.every(insideViewport),
          signOverlapsVehicle: signs.some((sign) => intersects(sign, vehicleRect)),
          signOverlapsText: signs.some(
            (sign) => intersects(sign, headingRect) || intersects(sign, formRect),
          ),
          postsInsideViewport: posts.every(insideViewport),
          postOverlapsWheel: posts.some((post) =>
            wheels.some((wheel) => intersects(post, wheel)),
          ),
        };
      });

      expect(metrics.sceneWidth, screenshotName).toBeCloseTo(viewport.width, 0);
      expect(metrics.pageWidth, screenshotName).toBeLessThanOrEqual(
        viewport.width,
      );
      expect(metrics.sceneInsideViewport, screenshotName).toBe(true);
      expect(metrics.vehicleInsideViewport, screenshotName).toBe(true);
      expect(metrics.wordmarkInsideViewport, screenshotName).toBe(true);
      expect(metrics.headingInsideViewport, screenshotName).toBe(true);
      expect(metrics.formInsideViewport, screenshotName).toBe(true);
      expect(metrics.formOverlapsVehicle, screenshotName).toBe(false);
      expect(metrics.textOverlapsRoad, screenshotName).toBe(false);
      expect(metrics.signsInsideViewport, screenshotName).toBe(true);
      expect(metrics.signOverlapsVehicle, screenshotName).toBe(false);
      expect(metrics.signOverlapsText, screenshotName).toBe(false);
      expect(metrics.postsInsideViewport, screenshotName).toBe(true);
      expect(metrics.postOverlapsWheel, screenshotName).toBe(false);
    }
  }
});

test("truck and wordmark fit the viewBox at aspect-ratio breakpoints", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });

  for (const viewport of aspectRatioEdges) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const metrics = await page
      .locator('.storyboard-frame[data-frame="0"] .storyboard-scene')
      .evaluate((scene) => {
        const svg = scene.querySelector("svg");
        const vehicle = svg?.querySelector("[data-scene-vehicle]");
        const wordmark = svg?.querySelector(".truck-scene__wordmark");
        const inside = (element: Element | null | undefined) => {
          if (!element) return false;
          const rect = element.getBoundingClientRect();
          return (
            rect.left >= -1 &&
            rect.top >= -1 &&
            rect.right <= window.innerWidth + 1 &&
            rect.bottom <= window.innerHeight + 1
          );
        };
        const vehicleParts = vehicle
          ? [...vehicle.children].filter(
              (child) =>
                child.tagName.toLowerCase() !== "ellipse" &&
                getComputedStyle(child).opacity !== "0",
            )
          : [];
        const vehicleInside =
          vehicleParts.length > 0 &&
          vehicleParts.every((part) => inside(part));
        return {
          sceneWidth: scene.getBoundingClientRect().width,
          vehicleInside,
          wordmarkInside: inside(wordmark),
        };
      });

    expect(metrics.sceneWidth, `${viewport.width}x${viewport.height}`).toBeCloseTo(
      viewport.width,
      0,
    );
    expect(metrics.vehicleInside, `${viewport.width}x${viewport.height}`).toBe(
      true,
    );
    expect(metrics.wordmarkInside, `${viewport.width}x${viewport.height}`).toBe(
      true,
    );
  }
});

test("landing page uses its own compact header and focus-only skip link", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.locator(".site-header")).toHaveCount(0);
  await expect(page.locator(".landing-header")).toBeVisible();
  await expect(page.locator(".landing-header")).toContainText("Track");
  await expect(page.locator(".landing-header")).toContainText("Sign in");

  const skipLink = page.locator(".storyboard-skip");
  await expect(skipLink).toBeVisible();
  expect(
    await skipLink.evaluate((element) => {
      const style = getComputedStyle(element);
      return style.position === "absolute" && style.borderWidth !== "0px";
    }),
  ).toBe(false);
});

test("signed-in landing header links to the role-specific portal", async ({
  page,
}) => {
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({
      json: {
        id: 5,
        email: "agent@example.com",
        full_name: "Delivery Agent",
        role: "AGENT",
      },
    }),
  );
  await page.goto("/");

  await expect(
    page.getByRole("link", { name: "My portal", exact: true }),
  ).toHaveAttribute("href", "/app/tasks");
});
