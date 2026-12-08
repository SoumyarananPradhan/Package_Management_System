import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";

const positions = [0, 24, 56, 76, 100] as const;
const expectedChapters = [0, 1, 2, 3, 4] as const;

async function scrollToProgress(
  page: import("@playwright/test").Page,
  progress: number,
) {
  await page.evaluate((position) => {
    const region = document.querySelector<HTMLElement>(
      ".storyboard-scroll-region",
    );
    if (!region) throw new Error("The storyboard scroll region is missing.");

    const start = region.getBoundingClientRect().top + window.scrollY;
    const end =
      start + region.getBoundingClientRect().height - window.innerHeight;
    window.scrollTo(0, start + (end - start) * position);
  }, progress);
  await page.waitForTimeout(950);
}

test("pinned 3D motion stays continuous across the five chapters", async ({
  page,
}) => {
  const output = path.resolve("screenshots", "landing-motion", "light");
  await mkdir(output, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({
    colorScheme: "light",
    reducedMotion: "no-preference",
  });
  await page.goto("/");

  const root = page.locator(".landing-storyboard");
  await expect(root).toHaveClass(/is-animated/);

  for (let index = 0; index < positions.length; index += 1) {
    const position = positions[index];
    if (position === undefined) continue;

    await scrollToProgress(page, position / 100);
    const state = await root.evaluate((element) => {
      const pinnedScene = element.querySelector<HTMLElement>(
        "[data-pinned-scene]",
      );
      const canvasOrSvg = pinnedScene?.querySelector(
        ".truck-scene-3d__canvas, .truck-scene__art",
      );
      const portals = element.querySelector<HTMLElement>(
        "[data-chapter-portals]",
      );
      const telemetry = element.querySelector<HTMLElement>(
        ".storyboard-telemetry",
      );
      const activeOverlay = element.querySelector<HTMLElement>(
        `[data-chapter-overlay="${element.dataset.chapter}"]`,
      );
      const activeCopy = activeOverlay?.querySelector<HTMLElement>(
        ".storyboard-frame__copy",
      );
      const activeCopyRect = activeCopy?.getBoundingClientRect();
      const portalRect = portals?.getBoundingClientRect();
      const chapterOpacities = [
        ...element.querySelectorAll<HTMLElement>("[data-chapter-overlay]"),
      ].map((overlay) => Number.parseFloat(overlay.style.opacity || "0"));

      return {
        chapter: Number(element.dataset.chapter),
        chapterOpacityTotal: chapterOpacities.reduce(
          (sum, opacity) => sum + opacity,
          0,
        ),
        hasSceneElement: Boolean(canvasOrSvg),
        sceneWidth: pinnedScene?.getBoundingClientRect().width,
        pageWidth: document.documentElement.scrollWidth,
        activeCopyOpacity: activeOverlay
          ? Number.parseFloat(getComputedStyle(activeOverlay).opacity)
          : 0,
        activeCopyLeft: activeCopyRect?.left,
        activeCopyTop: activeCopyRect?.top,
        background: getComputedStyle(element).backgroundColor,
        telemetryText: telemetry?.textContent ?? "",
        portalsOpacity: portals?.style.opacity,
        portalsTop: portalRect?.top,
        portalsBottom: portalRect?.bottom,
      };
    });

    expect(state.chapter, `chapter at ${position}%`).toBe(
      expectedChapters[index],
    );
    expect(
      state.chapterOpacityTotal,
      `chapter opacity at ${position}%`,
    ).toBeCloseTo(1, 1);
    expect(state.hasSceneElement, `scene canvas/svg at ${position}%`).toBe(
      true,
    );
    expect(state.sceneWidth, `scene width at ${position}%`).toBeCloseTo(
      1440,
      0,
    );
    expect(state.pageWidth, `page width at ${position}%`).toBeLessThanOrEqual(
      1440,
    );
    expect(state.activeCopyOpacity, `copy at ${position}%`).toBeGreaterThan(0);
    expect(state.activeCopyLeft, `copy left at ${position}%`).toBeCloseTo(
      101,
      0,
    );
    expect(state.telemetryText).toContain("FLEET 0716");

    if (position === 100) {
      expect(state.chapter).toBe(4);
      expect(state.background).toBe("rgb(20, 23, 26)");
      expect(Number(state.portalsOpacity)).toBeCloseTo(1, 1);
      expect(state.portalsTop).toBeGreaterThanOrEqual(0);
      expect(state.portalsBottom).toBeLessThanOrEqual(900);
    }

    await page.screenshot({
      path: path.join(output, `1440x900-p${position}.png`),
      fullPage: false,
    });
  }

  await scrollToProgress(page, 0.17);
  const transitionOpacities = await root
    .locator("[data-chapter-overlay]")
    .evaluateAll((overlays) =>
      overlays.map((overlay) =>
        Number.parseFloat((overlay as HTMLElement).style.opacity || "0"),
      ),
    );
  expect(transitionOpacities[0]).toBeGreaterThan(0);
  expect(transitionOpacities[1]).toBeGreaterThan(0);
  expect(
    transitionOpacities.reduce((sum, opacity) => sum + opacity, 0),
  ).toBeCloseTo(1, 1);
});

test("reduced motion keeps the chapters as static stacked sections", async ({
  page,
}) => {
  const output = path.resolve(
    "screenshots",
    "landing-motion",
    "reduced-motion",
  );
  await mkdir(output, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  const root = page.locator(".landing-storyboard");
  await expect(root).not.toHaveClass(/is-animated/);

  for (const position of [0, 25, 50, 75, 100] as const) {
    const frame = page.locator(
      `.storyboard-frame[data-frame="${position}"]`,
    );
    await page.evaluate((element) => {
      const top = element.getBoundingClientRect().top + window.scrollY;
      window.scrollTo(0, top);
    }, await frame.elementHandle());
    await expect(frame).toBeInViewport();
    await page.screenshot({
      path: path.join(output, `1440x900-p${position}.png`),
      fullPage: false,
    });
  }
});

test("narrow screens retain the static landing fallback", async ({ page }) => {
  const output = path.resolve("screenshots", "landing-motion", "mobile");
  await mkdir(output, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");

  await expect(page.locator(".landing-storyboard")).not.toHaveClass(
    /is-animated/,
  );
  await expect(
    page.getByRole("heading", { name: /Follow recorded scans/ }),
  ).toBeVisible();
  await expect(page.getByLabel("Tracking number")).toBeVisible();
  await expect(page.getByRole("link", { name: "Skip to sign in" })).toBeVisible();

  for (const position of [0, 25, 50, 75, 100] as const) {
    const frame = page.locator(
      `.storyboard-frame[data-frame="${position}"]`,
    );
    await page.evaluate((element) => {
      const top = element.getBoundingClientRect().top + window.scrollY;
      window.scrollTo(0, top);
    }, await frame.elementHandle());
    await expect(frame).toBeInViewport();
    await page.screenshot({
      path: path.join(output, `390x844-p${position}.png`),
      fullPage: false,
    });
  }
});

test("the no-JavaScript page keeps tracking and portal actions available", async ({
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:8000",
    javaScriptEnabled: false,
  });
  const noJsPage = await context.newPage();
  await noJsPage.goto("/");

  await expect(
    noJsPage.getByRole("heading", { name: "QORIVO", level: 1 }),
  ).toBeVisible();
  await expect(noJsPage.getByLabel("Tracking number")).toBeVisible();
  await expect(
    noJsPage.getByRole("link", { name: "Sign in" }).first(),
  ).toHaveAttribute("href", "/login");
  await expect(
    noJsPage.getByRole("link", { name: "Track a shipment" }),
  ).toHaveAttribute("href", "/track");
  await context.close();
});
