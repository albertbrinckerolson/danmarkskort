// Decorative image overlays (waves, sun, swan, stork) placed in geographic units,
// so they scale with the map. Moved verbatim from the 2026 map.

export class SimpleImageOverlay {
  constructor(center, imageUrl, map, c_scale = 1.0) {
    this.center = center;
    this.imageUrl = imageUrl;
    this.map = map;
    this.c_scale = c_scale; // Custom scaling factor
    this.overlay = null;
    this.baseWidth = 500; // Base width in meters at scale 1.0
    this.aspectRatio = null; // Determined when the image loads
    this.loadImage();
  }

  loadImage() {
    const img = new Image();
    img.onload = () => {
      this.aspectRatio = img.width / img.height;
      this.createOverlay();
    };
    img.onerror = () => console.error("Failed to load overlay image:", this.imageUrl);
    img.src = this.imageUrl;
  }

  createOverlay() {
    if (!this.aspectRatio) return;
    const width = this.baseWidth * this.c_scale;
    const height = width / this.aspectRatio;
    const bounds = this.boundsFromCenter(this.center, width, height);
    this.overlay = new google.maps.GroundOverlay(this.imageUrl, bounds, { opacity: 1, clickable: false });
    this.overlay.setMap(this.map);
  }

  // Approximate degrees per meter at the given latitude.
  boundsFromCenter(center, widthInMeters, heightInMeters) {
    const latRadians = (center.lat * Math.PI) / 180;
    const metersPerDegreeLat = 111132.92;
    const metersPerDegreeLng = 111412.84 * Math.cos(latRadians);
    const latDelta = heightInMeters / metersPerDegreeLat / 2;
    const lngDelta = widthInMeters / metersPerDegreeLng / 2;
    return new google.maps.LatLngBounds(
      new google.maps.LatLng(center.lat - latDelta, center.lng - lngDelta),
      new google.maps.LatLng(center.lat + latDelta, center.lng + lngDelta),
    );
  }

  setScale(newScale) {
    this.c_scale = newScale;
    this.remove();
    this.createOverlay();
  }

  setCenter(newCenter) {
    this.center = newCenter;
    this.remove();
    this.createOverlay();
  }

  remove() {
    if (this.overlay) {
      this.overlay.setMap(null);
      this.overlay = null;
    }
  }
}

export function addOverlays(map, overlays) {
  return overlays.map((o) => new SimpleImageOverlay(o.center, o.imageUrl, map, o.c_scale));
}
