import { test } from "node:test";
import assert from "node:assert/strict";
import { fitBoundsView } from "../../site/js/geo.js";

const DK = { south: 54.55, west: 8.05, north: 57.75, east: 12.7 };
const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) < eps, `${msg}: ${a} vs ${b}`);

test("phone portrait: width-limited fractional zoom", () => {
  const { zoom, center } = fitBoundsView(DK, { width: 412, height: 786 }, { top: 0, bottom: 0, left: 8, right: 8 });
  // log2(396px / 256 / (4.65° / 360°)) − 0.05 margin
  close(zoom, Math.log2(396 / 256 / (4.65 / 360)) - 0.05, 1e-9, "zoom");
  close(center.lng, (DK.west + DK.east) / 2, 1e-9, "lng centred");
  assert.ok(center.lat > DK.south && center.lat < DK.north);
});

test("top padding moves the centre north so the bounds sit below the top bar", () => {
  const plain = fitBoundsView(DK, { width: 412, height: 786 });
  const padded = fitBoundsView(DK, { width: 412, height: 786 }, { top: 120 });
  assert.ok(padded.center.lat > plain.center.lat);
});

test("landscape: height-limited", () => {
  const wide = fitBoundsView(DK, { width: 2000, height: 300 });
  const tall = fitBoundsView(DK, { width: 2000, height: 600 });
  close(tall.zoom - wide.zoom, 1, 1e-9, "doubling height adds one zoom level");
});

test("maxZoom caps tiny bounds", () => {
  const { zoom } = fitBoundsView({ south: 55, west: 12, north: 55.0001, east: 12.0001 }, { width: 400, height: 400 }, {}, { maxZoom: 14 });
  close(zoom, 14 - 0.05, 1e-9, "capped");
});
