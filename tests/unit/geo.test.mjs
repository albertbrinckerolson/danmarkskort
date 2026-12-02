import { test } from "node:test";
import assert from "node:assert/strict";
import { boundsOf, fitBoundsView } from "../../site/js/geo.js";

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

test("boundsOf: one or more positions, and a single point zooms to maxZoom", () => {
  const a = { lat: 55.7, lng: 12.5 };
  assert.deepEqual(boundsOf([a, { lat: 57.1, lng: 9.9 }]), { south: 55.7, west: 9.9, north: 57.1, east: 12.5 });
  const { zoom, center } = fitBoundsView(boundsOf([a]), { width: 400, height: 400 }, {}, { maxZoom: 12 });
  close(zoom, 12 - 0.05, 1e-9, "zoom");
  close(center.lat, a.lat, 1e-9, "lat");
});

test("minZoom stops zooming out when there is almost no room", () => {
  const { zoom } = fitBoundsView(DK, { width: 800, height: 200 }, { top: 190 }, { minZoom: 5 });
  assert.equal(zoom, 5);
});
