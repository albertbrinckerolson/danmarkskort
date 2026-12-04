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

test("2026: the highlighted party is first when it matches the search", async ({ page }, testInfo) => {
  await page.goto("./2026/");
  await expect(page.locator("html")).toHaveAttribute("data-ready", "true");
  const rows = page.locator(".partyRow[data-uid]");
  const highlighted = page.locator(".partyRow--highlighted");
  const search = page.locator("#searchInput");
  const isMobile = testInfo.project.name !== "desktop";

  await expect(highlighted).toHaveCount(1);
  await expect(rows.first()).toHaveClass(/partyRow--highlighted/);
  if (isMobile) await page.locator("#sheetHandle").click();
  await page.waitForTimeout(4000); // let the map tiles paint before the screenshot
  await page.screenshot({ path: testInfo.outputPath("2026-highlighted.png") });

  // Also in sight when the list was scrolled down before the search.
  await rows.nth(100).scrollIntoViewIfNeeded();
  await expect(highlighted).not.toBeInViewport();
  await search.fill("copenhagen");
  await expect(rows).toHaveCount(23);
  await expect(rows.first()).toHaveClass(/partyRow--highlighted/);
  await expect(highlighted).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: testInfo.outputPath("2026-highlighted-search.png") });

  await search.fill("aarhus");
  await expect(highlighted).toHaveCount(0);
  await expect(rows).not.toHaveCount(0);

  await search.fill("");
  await expect(rows).toHaveCount(TOTAL);
  await expect(rows.first()).toHaveClass(/partyRow--highlighted/);
  await rows.first().click();
  await expect(isMobile ? page.locator("#details") : page.locator(".gm-style-iw")).toContainText("Fejring i Folketinget");
});
