// End-to-end tests against the sample data (?data=sample). Projects (playwright.config.js):
// "desktop" (Chromium 1280×800), "mobile" (Chromium, Pixel 7), "iphone" (WebKit, iPhone 14).
// Uses the real Google Maps API, so the API key must allow localhost referrers (see README.md).
import { expect, test } from "@playwright/test";

const VISIBLE = 21; // planned events with coordinates in site/data/sample.json

async function openMap(page, query = "") {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(`./?data=sample${query}`);
  await expect(page.locator("html")).toHaveAttribute("data-ready", "true");
  return errors;
}

const isMobileProject = (testInfo) => testInfo.project.name !== "desktop";

/**
 * Screenshot for human/agent review, saved next to the test results. Waits (best effort) for the
 * map tiles to paint — software WebGL is slow and "tilesloaded" is not reliable in every engine.
 */
async function snap(page, testInfo, name) {
  await page
    .locator('html[data-tiles="loaded"]')
    .waitFor({ state: "attached", timeout: 20_000 })
    .catch(() => {});
  await page.waitForTimeout(1500);
  await page.screenshot({ path: testInfo.outputPath(name) });
}

test("loads sample data without errors", async ({ page }, testInfo) => {
  const errors = await openMap(page);
  expect(errors).toEqual([]);
  await expect(page.locator(".partyRow[data-uid]")).toHaveCount(VISIBLE);
  await expect(page.locator("#sampleBanner")).toBeVisible();
  await snap(page, testInfo, "overview.png");
});

test("type filter and search update list and count", async ({ page }, testInfo) => {
  await openMap(page);
  await page.locator('#filterChips label:has(input[data-type="privat"])').click();
  await expect(page.locator(".partyRow[data-uid]")).toHaveCount(VISIBLE - 5);
  if (!isMobileProject(testInfo)) await expect(page.locator("#resultCount")).toHaveText(`Viser ${VISIBLE - 5} af ${VISIBLE}`);

  await page.locator("#searchInput").fill("aarhus");
  await expect(page.locator(".partyRow[data-uid]")).toHaveCount(1);
  await page.locator("#searchInput").fill("Copenhagen"); // alias: 6 parties in København, 2 of them private
  await expect(page.locator(".partyRow[data-uid]")).toHaveCount(4);
  await page.locator("#searchInput").fill("findes ikke");
  await expect(page.locator(".partyRow--message")).toBeVisible();
});

test("data is rendered as text, never as HTML", async ({ page }, testInfo) => {
  await openMap(page);
  await page.locator("#searchInput").fill("XSS-test");
  const row = page.locator(".partyRow[data-uid]");
  await expect(row).toHaveCount(1);
  if (isMobileProject(testInfo)) await page.locator("#sheetHandle").click(); // half → full so the row is reachable
  await row.click();

  const details = page.locator(".event-details").first();
  await expect(details.locator("h1")).toContainText("<img src=x");
  await expect(details.locator("img[src='x']")).toHaveCount(0);
  await expect(details.locator(".event-link")).toHaveCount(0); // javascript: URL dropped
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});

test("desktop: list click opens InfoWindow with details", async ({ page }, testInfo) => {
  test.skip(isMobileProject(testInfo), "desktop only");
  await openMap(page);
  await page.locator(".partyRow", { hasText: "Aarhus Grundlovsfest" }).click();
  const iw = page.locator(".gm-style-iw");
  await expect(iw).toContainText("Aarhus Grundlovsfest");
  await expect(iw).toContainText("5. Juni: 13:00 - 18:00");
  await expect(iw.locator(".event-link")).toHaveAttribute("href", "https://example.com/aarhus");
  await snap(page, testInfo, "desktop-infowindow.png");
});

test("mobile: full-screen app, no page scroll, sheet + details", async ({ page }, testInfo) => {
  test.skip(!isMobileProject(testInfo), "mobile only");
  await openMap(page);
  await expect(page.locator("html")).toHaveAttribute("data-layout", "mobile");

  // The document itself must never be scrollable (scrollTo works in every engine; mouse.wheel doesn't in mobile WebKit).
  const scroll = await page.evaluate(() => {
    window.scrollTo(0, 600);
    return { sh: document.scrollingElement.scrollHeight, ih: innerHeight, y: scrollY };
  });
  expect(scroll.sh).toBeLessThanOrEqual(scroll.ih);
  expect(scroll.y).toBe(0);

  const panel = page.locator("#panel");
  await expect(panel).toHaveAttribute("data-sheet", "peek");
  await expect(page.locator("#sheetSummary")).toHaveText(`${VISIBLE} fester på kortet`);
  await snap(page, testInfo, "mobile-peek.png");

  await page.locator("#sheetHandle").click();
  await expect(panel).toHaveAttribute("data-sheet", "half");

  await page.locator(".partyRow", { hasText: "Aarhus Grundlovsfest" }).click();
  await expect(page.locator("#details")).toBeVisible();
  await expect(page.locator("#details")).toContainText("5. Juni: 13:00 - 18:00");
  await expect(page.locator(".gm-style-iw")).toHaveCount(0); // no Google InfoWindow on mobile

  // Regression: focusing rows must not scroll the shell or grow the sheet.
  await page.waitForTimeout(400); // sheet transition
  const layout = await page.evaluate(() => ({
    shellScroll: document.getElementById("appShell").scrollTop,
    panelTop: document.getElementById("panel").getBoundingClientRect().top,
    innerH: innerHeight,
  }));
  expect(layout.shellScroll).toBe(0);
  expect(Math.abs(layout.panelTop - layout.innerH * 0.55)).toBeLessThan(4); // half = 45% visible
  await snap(page, testInfo, "mobile-details.png");

  await page.locator("#detailsBack").click();
  await expect(page.locator("#partyList")).toBeVisible();
});

test("clicking a flag on the map opens its details", async ({ page }, testInfo) => {
  await openMap(page);
  const flag = page.locator('img.custom-flag-marker[data-id="1017"]'); // Skagen: unclustered in all initial views
  await expect(flag).toBeVisible();
  // The whole flag must be clear of the floating controls (it's drawn ~60px above its point).
  const flagTop = (await flag.boundingBox()).y;
  const barBottom = (await page.locator("#controlsBar").boundingBox()).y + (await page.locator("#controlsBar").boundingBox()).height;
  if (isMobileProject(testInfo)) expect(flagTop).toBeGreaterThan(barBottom);
  await flag.click();
  if (isMobileProject(testInfo)) {
    await expect(page.locator("#details")).toContainText("Skagen Midsommer-grundlov");
    await expect(page.locator("#panel")).toHaveAttribute("data-sheet", "half");
  } else {
    await expect(page.locator(".gm-style-iw")).toContainText("Skagen Midsommer-grundlov");
  }
  await snap(page, testInfo, "flag-click.png");
});

test("clicking a flower cluster zooms in", async ({ page }) => {
  await openMap(page);
  const cluster = page.locator(".cluster-marker").first();
  await expect(cluster).toBeVisible();
  const zoom = () => page.evaluate(() => window.__dk.map.getZoom());
  const before = await zoom();
  await cluster.click();
  await expect.poll(zoom, { timeout: 10_000 }).toBeGreaterThan(before);
});

test("mobile: typing in search opens the sheet", async ({ page }, testInfo) => {
  test.skip(!isMobileProject(testInfo), "mobile only");
  await openMap(page);
  await page.locator("#searchInput").fill("odense");
  await expect(page.locator("#panel")).toHaveAttribute("data-sheet", "half");
  await expect(page.locator(".partyRow[data-uid]")).toHaveCount(2);
});

test("search moves the map to the matching parties and back", async ({ page }, testInfo) => {
  await openMap(page);
  const view = () => page.evaluate(() => ({ zoom: window.__dk.map.getZoom(), ...window.__dk.map.getCenter().toJSON() }));
  const zoom = async () => (await view()).zoom;
  const start = await view();

  // A place: zooms in close.
  await page.locator("#searchInput").fill("københavn");
  await expect.poll(zoom).toBeGreaterThan(start.zoom + 2);
  await page.waitForTimeout(1000); // camera animation
  const copenhagen = await view();
  expect(Math.abs(copenhagen.lng - 12.57)).toBeLessThan(0.1);
  await snap(page, testInfo, "search-place.png");

  // Not a place: parties in København and Vejle, both fully visible between the controls and the sheet.
  await page.locator("#searchInput").fill("kaffe");
  await expect.poll(zoom).toBeLessThan(copenhagen.zoom - 1);
  await page.waitForTimeout(1000);
  const bar = await page.locator("#controlsBar").boundingBox();
  const panel = await page.locator("#panel").boundingBox();
  const map = await page.locator("#map").boundingBox();
  for (const id of ["1001", "1014"]) {
    const flag = page.locator(`img.custom-flag-marker[data-id="${id}"]`);
    await expect(flag).toBeVisible();
    const box = await flag.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(map.x);
    expect(box.x + box.width).toBeLessThanOrEqual(map.x + map.width);
    expect(box.y).toBeGreaterThanOrEqual(isMobileProject(testInfo) ? bar.y + bar.height : map.y);
    expect(box.y + box.height).toBeLessThanOrEqual(isMobileProject(testInfo) ? panel.y : map.y + map.height);
  }
  await snap(page, testInfo, "search-topic.png");

  // No matches: the map stays put.
  const before = await view();
  await page.locator("#searchInput").fill("findes ikke");
  await expect(page.locator(".partyRow--message")).toBeAttached();
  await page.waitForTimeout(1200);
  expect(await view()).toEqual(before);

  // Cleared: back to the start view.
  await page.locator("#searchInput").fill("");
  await expect.poll(async () => Math.abs((await zoom()) - start.zoom)).toBeLessThan(0.01);
  await expect.poll(async () => Math.abs((await view()).lat - start.lat)).toBeLessThan(0.01);
});
