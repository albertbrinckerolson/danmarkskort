// App entry: wires data, map, markers and the two layouts.
// Layout is decided by config.mobileMediaQuery (or forced with ?view=desktop|mobile)
// and can switch live (e.g. phone rotation) without reloading the map.

import { config } from "./config.js";
import { eventsToFocus, filterEvents, loadEvents, resolveDataSource } from "./data.js";
import { renderDetails, renderListRow, renderMessageRow } from "./details.js";
import { normalizeText } from "./format.js";
import { boundsOf, fitBoundsView } from "./geo.js";
import { createMarkerLayer } from "./markers.js";
import { addOverlays } from "./overlays.js";
import { createSheet } from "./sheet.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const forcedView = ["desktop", "mobile"].includes(params.get("view")) ? params.get("view") : null;
const mobileQuery = matchMedia(config.mobileMediaQuery);
const reducedMotionQuery = matchMedia("(prefers-reduced-motion: reduce)");
const hoverQuery = matchMedia("(hover: hover) and (pointer: fine)");
const isMobile = () => (forcedView ? forcedView === "mobile" : mobileQuery.matches);
const currentView = () => (isMobile() ? config.views.mobile : config.views.desktop);

const state = {
  events: [],
  filtered: [],
  filter: { query: "", types: Object.fromEntries(config.partyTypes.map((t) => [t.key, true])) },
};

let map, infoWindow, markers, sheet;
let infoPinned = false;
let pointerOverInfo = false;
let hoverCloseTimer = null;
let searchMoveTimer = null;
let cameraFrame = null;
let movedBySearch = false;

// ---------- static UI ----------

function applyLayout() {
  document.documentElement.dataset.layout = isMobile() ? "mobile" : "desktop";
}

function buildStaticUi() {
  applyLayout();
  const t = config.texts;
  $("searchInput").placeholder = t.searchPlaceholder;
  $("detailsBack").textContent = `← ${t.back}`;
  for (const link of document.querySelectorAll(".home-link")) {
    link.href = config.links.home;
    link.setAttribute("aria-label", t.home);
  }
  for (const img of document.querySelectorAll(".home-link img")) img.src = config.images.logo;

  const chips = $("filterChips");
  for (const type of config.partyTypes) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = true;
    input.dataset.type = type.key;
    const icon = document.createElement("img");
    icon.src = config.flags[type.flag];
    icon.alt = "";
    icon.className = "toggleIcon";
    label.append(input, ` ${type.label} `, icon);
    chips.append(label);
  }
}

// ---------- list + counts ----------

function renderList() {
  const list = $("partyList");
  if (!state.filtered.length) {
    list.replaceChildren(renderMessageRow(config.texts.noResults));
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const event of state.filtered) {
    fragment.append(renderListRow(event, config, () => selectEvent(event, { fromList: true })));
  }
  list.replaceChildren(fragment);
}

function applyFilters() {
  state.filtered = filterEvents(state.events, state.filter);
  $("resultCount").textContent = config.texts.resultCount(state.filtered.length, state.events.length);
  $("sheetSummary").textContent = config.texts.sheetSummary(state.filtered.length);
  markers.show(state.filtered);
  renderList();
  // New results are read from the top (#panel scrolls on desktop, #panelBody on mobile).
  $("panel").scrollTop = 0;
  $("panelBody").scrollTop = 0;
}

// ---------- selection ----------

function showList() {
  $("details").hidden = true;
  $("partyList").hidden = false;
}

function showDetailsInSheet(event) {
  $("detailsContent").replaceChildren(renderDetails(event, config));
  $("partyList").hidden = true;
  $("details").hidden = false;
  $("panelBody").scrollTop = 0;
}

/** Latitude/longitude that puts `latLng` `dyPx` pixels above the map centre. */
function offsetCenter(latLng, dyPx) {
  const projection = map.getProjection();
  if (!projection) return latLng;
  const scale = 2 ** map.getZoom();
  const point = projection.fromLatLngToPoint(latLng);
  return projection.fromPointToLatLng(new google.maps.Point(point.x, point.y + dyPx / scale));
}

function openInfoWindow(event, marker, { pinned }) {
  clearTimeout(hoverCloseTimer);
  infoPinned = pinned;
  pointerOverInfo = false;
  const node = renderDetails(event, config);
  node.addEventListener("mouseenter", () => (pointerOverInfo = true));
  node.addEventListener("mouseleave", () => {
    pointerOverInfo = false;
    if (!infoPinned) scheduleHoverClose();
  });
  infoWindow.setContent(node);
  infoWindow.open({ map, anchor: marker, shouldFocus: false });
}

function closeInfoWindow() {
  clearTimeout(hoverCloseTimer);
  infoPinned = false;
  infoWindow.close();
}

function scheduleHoverClose() {
  clearTimeout(hoverCloseTimer);
  hoverCloseTimer = setTimeout(() => {
    if (!infoPinned && !pointerOverInfo) infoWindow.close();
  }, 150);
}

function selectEvent(event, { fromList = false } = {}) {
  const marker = markers.get(event.uid);
  if (!marker) return;
  stopCamera();
  if (fromList) map.setZoom(Math.max(map.getZoom(), currentView().focusZoom));

  if (isMobile()) {
    showDetailsInSheet(event);
    sheet.snap("half");
    // keep the flag visible in the map area above the sheet
    map.panTo(offsetCenter(event.position, sheet.heightFor("half") / 2));
  } else {
    if (fromList) map.panTo(event.position);
    openInfoWindow(event, marker, { pinned: true });
  }
}

function onMarkerHover(event, marker) {
  if (isMobile() || !hoverQuery.matches || infoPinned) return;
  openInfoWindow(event, marker, { pinned: false });
}

function onMarkerHoverEnd() {
  if (!infoPinned) scheduleHoverClose();
}

// ---------- map ----------

function mapOptions() {
  return isMobile()
    ? { gestureHandling: "greedy", disableDefaultUI: true, clickableIcons: false }
    : { gestureHandling: "auto", disableDefaultUI: false, clickableIcons: true };
}

function loadGoogleMaps(apiKey) {
  if (window.google?.maps?.importLibrary) return Promise.resolve();
  return new Promise((resolve, reject) => {
    window.__dkMapsReady = resolve;
    window.gm_authFailure = () => console.error("Google Maps auth failed — check API key referrer restrictions.");
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=marker&loading=async&callback=__dkMapsReady`;
    script.async = true;
    script.onerror = () => reject(new Error("Google Maps script failed to load"));
    document.head.append(script);
  });
}

/** Distance from the top of the app to just below the floating controls (layout-based, scroll-proof). */
function topInset() {
  const bar = $("controlsBar");
  return bar.offsetTop + bar.offsetHeight + 8;
}

// Flags are drawn ~60px above their point, so the northernmost ones must clear the top bar too.
const FLAG_HEIGHT = 60;

function mapSize() {
  const div = map.getDiv();
  return { width: div.clientWidth, height: div.clientHeight };
}

/** Start view. Mobile: the configured bounds fitted between top bar and peeking sheet. */
function initialView() {
  const { center, zoom, bounds } = currentView();
  if (!isMobile() || !bounds) return { center, zoom };
  return fitBoundsView(bounds, mapSize(), { top: topInset() + FLAG_HEIGHT, bottom: 8, left: 8, right: 8 });
}

function fitInitialView() {
  if (isMobile()) map.setOptions(initialView());
}

/** View that shows the search results in the part of the map not covered by controls or the half-open sheet. */
function searchView() {
  const { maxZoom, maxZoomOut } = config.searchView;
  const bounds = boundsOf(eventsToFocus(state.filtered, state.filter.query).map((event) => event.position));
  const padding = isMobile()
    ? { top: topInset() + FLAG_HEIGHT, bottom: sheet.heightFor("half") - sheet.heightFor("peek") + 24, left: 44, right: 44 }
    : { top: FLAG_HEIGHT + 20, bottom: 60, left: 60, right: 60 };
  return fitBoundsView(bounds, mapSize(), padding, { minZoom: initialView().zoom - maxZoomOut, maxZoom });
}

/** Cancels a pending or running search movement, so it never fights the user. */
function stopCamera() {
  clearTimeout(searchMoveTimer);
  cancelAnimationFrame(cameraFrame);
}

function flyTo(target, duration = 600) {
  stopCamera();
  if (reducedMotionQuery.matches) return map.moveCamera(target);
  const from = { ...map.getCenter().toJSON(), zoom: map.getZoom() };
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, Math.max(0, (now - start) / duration));
    const eased = 1 - (1 - t) ** 3;
    const mix = (a, b) => a + (b - a) * eased;
    map.moveCamera({
      center: { lat: mix(from.lat, target.center.lat), lng: mix(from.lng, target.center.lng) },
      zoom: mix(from.zoom, target.zoom),
    });
    if (t < 1) cameraFrame = requestAnimationFrame(step);
  };
  cameraFrame = requestAnimationFrame(step);
}

/** Moves the map to the search results, or back to the start view when the search is cleared. */
function scheduleSearchMove() {
  stopCamera();
  searchMoveTimer = setTimeout(() => {
    const searching = normalizeText(state.filter.query) !== "";
    if (searching ? !state.filtered.length : !movedBySearch) return; // nothing to show / nothing to undo
    movedBySearch = searching;
    closeInfoWindow();
    flyTo(searching ? searchView() : initialView());
  }, config.searchView.delay);
}

function onLayoutChange() {
  stopCamera();
  applyLayout();
  map.setOptions(mapOptions());
  closeInfoWindow();
  showList();
  sheet.snap("peek");
  sheet.refresh();
  fitInitialView();
}

// ---------- wiring ----------

function wireControls() {
  let debounce = null;
  const search = $("searchInput");
  search.addEventListener("input", () => {
    clearTimeout(debounce);
    stopCamera();
    debounce = setTimeout(() => {
      state.filter.query = search.value;
      applyFilters();
      scheduleSearchMove();
    }, 160);
    if (isMobile()) {
      showList();
      if (sheet.state === "peek") sheet.snap("half");
    }
  });
  search.addEventListener("keydown", (e) => {
    if (e.key === "Enter") search.blur(); // hides the phone keyboard
  });

  $("filterChips").addEventListener("change", (e) => {
    const key = e.target.dataset.type;
    if (!key) return;
    state.filter.types[key] = e.target.checked;
    applyFilters();
    if (normalizeText(state.filter.query)) scheduleSearchMove();
  });

  $("detailsBack").addEventListener("click", showList);

  for (const type of ["pointerdown", "wheel"]) {
    $("map").addEventListener(type, stopCamera, { capture: true, passive: true });
  }

  map.addListener("click", () => {
    if (isMobile()) {
      showList();
      sheet.snap("peek");
    } else {
      closeInfoWindow();
    }
  });
  infoWindow.addListener("closeclick", () => (infoPinned = false));

  if (!forcedView) mobileQuery.addEventListener("change", onLayoutChange);
}

async function main() {
  buildStaticUi();

  const source = resolveDataSource(location.search, config);
  if (source.isSample) {
    $("sampleBanner").textContent = `${config.texts.sampleBanner} (${source.name})`;
    $("sampleBanner").hidden = false;
  }
  // Start the data request in parallel with Google Maps.
  const dataResult = loadEvents(source.url, config).then(
    (result) => ({ ok: true, ...result }),
    (error) => ({ ok: false, error }),
  );

  await loadGoogleMaps(config.google.apiKey);
  const [{ Map, InfoWindow }, { AdvancedMarkerElement }] = await Promise.all([
    google.maps.importLibrary("maps"),
    google.maps.importLibrary("marker"),
  ]);

  const view = currentView();
  map = new Map($("map"), {
    mapId: config.google.mapId,
    center: view.center,
    zoom: view.zoom,
    // Explicit: otherwise zooms set before the renderer is chosen get rounded (7.74 → 8).
    isFractionalZoomEnabled: true,
    ...mapOptions(),
  });
  infoWindow = new InfoWindow();
  google.maps.event.addListenerOnce(map, "tilesloaded", () => (document.documentElement.dataset.tiles = "loaded"));
  markers = createMarkerLayer({
    map,
    AdvancedMarkerElement,
    config,
    onSelect: (event) => selectEvent(event),
    onHover: onMarkerHover,
    onHoverEnd: onMarkerHoverEnd,
  });
  sheet = createSheet({
    panel: $("panel"),
    handle: $("sheetHandle"),
    container: $("appShell"),
    isActive: isMobile,
    getTopInset: topInset,
    onChange: (s) => {
      if (s === "peek") showList();
    },
  });
  sheet.refresh();
  fitInitialView();
  addOverlays(map, config.overlays);
  wireControls();

  // Fallback for browsers without overflow: clip — the shell must never scroll.
  $("appShell").addEventListener("scroll", (e) => {
    if (isMobile()) e.currentTarget.scrollTop = 0;
  });

  const result = await dataResult;
  if (result.ok) {
    state.events = result.events;
    applyFilters();
  } else {
    console.error("Error loading event data:", result.error);
    $("partyList").replaceChildren(renderMessageRow(config.texts.loadError));
    $("sheetSummary").textContent = config.texts.loadError;
  }
  sheet.refresh(); // handle height may have changed with the summary text

  // Debug/test handle (read-only use).
  window.__dk = { state, map, isMobile, sheet: () => sheet.state };
  document.documentElement.dataset.ready = "true";
}

main().catch((error) => {
  console.error(error);
  document.documentElement.dataset.ready = "error";
});
