// Pure Web-Mercator helpers (no Google) — unit tested in tests/unit/.

const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const latFromMercY = (y) => ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;

/** Smallest bounds containing all positions (at least one). */
export function boundsOf(positions) {
  const lats = positions.map((p) => p.lat);
  const lngs = positions.map((p) => p.lng);
  return { south: Math.min(...lats), west: Math.min(...lngs), north: Math.max(...lats), east: Math.max(...lngs) };
}

/**
 * Like map.fitBounds, but returns a *fractional* zoom (Google's fitBounds rounds down to
 * whole levels, which on phones leaves Denmark tiny). `padding` is in CSS px; the bounds
 * are centred inside the padded box.
 *
 * @returns {{ center: {lat:number,lng:number}, zoom: number }}
 */
export function fitBoundsView(bounds, size, padding = {}, { minZoom = 0, maxZoom = 18, margin = 0.05 } = {}) {
  const pad = { top: 0, bottom: 0, left: 0, right: 0, ...padding };
  const width = Math.max(1, size.width - pad.left - pad.right);
  const height = Math.max(1, size.height - pad.top - pad.bottom);

  const lngFraction = (bounds.east - bounds.west) / 360;
  const latFraction = (mercY(bounds.north) - mercY(bounds.south)) / (2 * Math.PI);
  const fitZoom = Math.min(maxZoom, Math.log2(width / 256 / lngFraction), Math.log2(height / 256 / latFraction)) - margin;
  const zoom = Math.max(minZoom, fitZoom);

  // Shift the centre so the bounds sit in the middle of the padded box, not the whole map.
  const scale = 256 * 2 ** zoom; // world size in px
  const midY = (mercY(bounds.north) + mercY(bounds.south)) / 2;
  const dyPx = (pad.top - pad.bottom) / 2;
  const dxPx = (pad.left - pad.right) / 2;
  return {
    zoom,
    center: {
      lat: latFromMercY(midY + (dyPx / scale) * 2 * Math.PI),
      lng: (bounds.west + bounds.east) / 2 - (dxPx / scale) * 360,
    },
  };
}
