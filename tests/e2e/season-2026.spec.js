// The finished 2026 map in site/2026/, with its real data. The app itself is covered by map.spec.js.
import { expect, test } from "@playwright/test";

const TOTAL = 367;

test("2026: shows the real events, search and details", async ({ page }, testInfo) => {
  const isMobile = testInfo.project.name !== "desktop";
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto("./2026/");
  await expect(page.locator("html")).toHaveAttribute("data-ready", "true");
  await expect(page.locator(".partyRow[data-uid]")).toHaveCount(TOTAL);
  await expect(page.locator("#sampleBanner")).toBeHidden();
  await expect(page.locator(".cluster-marker").first()).toBeVisible();
  await page.waitForTimeout(4000); // let the map tiles paint before the screenshot
  await page.screenshot({ path: testInfo.outputPath("2026-overview.png") });

  await page.locator("#searchInput").fill("copenhagen");
  await expect(page.locator(".partyRow[data-uid]")).toHaveCount(23);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: testInfo.outputPath("2026-search.png") });

  await page.locator(".partyRow[data-uid]").first().click();
  const details = isMobile ? page.locator("#details") : page.locator(".gm-style-iw");
  await expect(details.locator(".event-when")).toContainText(/(Maj|Juni)/);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: testInfo.outputPath("2026-details.png") });
  expect(errors).toEqual([]);
});
