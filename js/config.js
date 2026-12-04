// Season configuration. Most yearly/visual changes should only touch this file.
// All asset paths must stay relative or absolute-https: the site is served from
// "/", "/staging/" and "/pr-preview/pr-N/" on GitHub Pages.

export const config = {
  season: 2027,

  google: {
    // Public by design (runs in the browser). Protected by HTTP-referrer
    // restrictions in Google Cloud Console — see README.md.
    apiKey: "AIzaSyAFjkrhG3ovo6SoHjKkgoygPRywkhNIBYw",
    mapId: "32c9590b22960d73",
  },

  // Data sources, selectable with ?data=<name>. "live" is the default.
  // live: WordPress REST endpoint served by wordpress/danmarkskort-snippet.php.
  //       Leave null until snippet v2 is installed — the app then falls back to "sample".
  data: {
    live: null, // e.g. "https://grundlovsfesten.dk/wp-json/danmarkskort/v1/events"
    sample: "data/sample.json", // anonymised fixture, committed
    local: "data/local.json", // real export converted locally, git-ignored
  },

  // Only events whose engagement/status contains this text are shown (null = all).
  requiredStatus: "fest planlagt",

  // Id of the party that is always first in the list when it matches the search and filters, and gets a
  // star and a coloured row (null = none). Pick an id that only one party has.
  highlightedId: null,

  // Layout breakpoint. Keep in sync with wordpress/elementor-embed.html.
  mobileMediaQuery: "(max-width: 767px), (max-height: 500px)",

  views: {
    desktop: { center: { lat: 56.3447964, lng: 11.5841498 }, zoom: 7.74, focusZoom: 9 },
    // Mobile fits these bounds (Denmark without Bornholm) between top bar and sheet,
    // so the initial view adapts to every phone size.
    mobile: { center: { lat: 56.15, lng: 10.4 }, zoom: 6.5, focusZoom: 9, bounds: { south: 54.55, west: 8.05, north: 57.75, east: 12.7 } },
  },

  // Other names people search for. Only add places that occur in the event addresses.
  // (å/aa and ø/oe are handled in data.js and need no entry here.)
  searchAliases: {
    københavn: ["copenhagen", "kbh", "cph"],
  },

  // Searching moves the map to the matching parties; clearing the search returns to the start view.
  searchView: {
    delay: 350, // ms after the list has updated, so the map doesn't jump on every keystroke
    maxZoom: 12, // closest zoom, e.g. for a single match
    maxZoomOut: 1.5, // how far below the start zoom it may go (the mobile sheet leaves little room)
  },

  links: {
    home: "https://grundlovsfesten.dk/",
  },

  images: {
    logo: "https://grundlovsfesten.dk/wp-content/uploads/2024/03/Grundlovsfesten_Logoer_RGB_mar2023_v01_Hvidgron-768x768.png",
    cluster: "https://grundlovsfesten.dk/wp-content/uploads/2025/05/NYblomsttilkort.png",
    // One is picked per event (id % length) for the details view.
    eventImages: [
      "https://grundlovsfesten.dk/wp-content/uploads/2025/06/mic.jpg",
      "https://grundlovsfesten.dk/wp-content/uploads/2025/06/late.jpg",
      "https://grundlovsfesten.dk/wp-content/uploads/2025/06/break.jpg",
    ],
  },

  flags: {
    white: "https://i.ibb.co/tb2d0dD/Flag-hvid.png",
    red: "https://i.ibb.co/pxwTjBw/flag-r-d.png",
  },

  // Party types: drives filter chips, flag icon and the type tag in the list.
  // `match` is tested against the normalised party_type text.
  partyTypes: [
    { key: "offentlig", label: "Offentlig", match: "offentlig", flag: "white" },
    { key: "privat", label: "Privat", match: "privat", flag: "red" },
    { key: "bibliotek", label: "Bibliotek", match: "bibliotek", flag: "white" },
  ],
  fallbackFlag: "red",

  cluster: { radius: 200 },

  texts: {
    searchPlaceholder: "Søg i titel, adresse, organisation, beskrivelse...",
    resultCount: (shown, total) => `Viser ${shown} af ${total}`,
    sheetSummary: (shown) => `${shown} ${shown === 1 ? "fest" : "fester"} på kortet`,
    noResults: "Ingen arrangementer matcher de valgte filtre.",
    loadError: "Kunne ikke indlæse data.",
    sampleBanner: "Viser eksempeldata",
    untitled: "Uden titel",
    unknownType: "ukendt",
    address: "Adresse",
    when: "Hvornår?",
    seeMore: "Se mere her:",
    website: "Visit Website",
    back: "Tilbage til listen",
    home: "GRUNDLOVSFESTEN, til forsiden",
  },

  // Decorative ground overlays (waves, sun, swan, stork). c_scale × 500 m = width.
  overlays: [
    { center: { lat: 56.3, lng: 11.59 }, imageUrl: "https://grundlovsfesten.dk/wp-content/uploads/2025/04/longwave-1.png", c_scale: 60.0 }, // sjælland
    { center: { lat: 56.57, lng: 11.4 }, imageUrl: "https://grundlovsfesten.dk/wp-content/uploads/2025/04/longwave-1.png", c_scale: 70.0 },
    {
      center: { lat: 56.05, lng: 11.15 },
      imageUrl: "https://grundlovsfesten.dk/wp-content/uploads/2025/04/whortwave-1.png",
      c_scale: 50.0,
    },
    { center: { lat: 57.64, lng: 8.34 }, imageUrl: "https://grundlovsfesten.dk/wp-content/uploads/2024/03/sol.png", c_scale: 110.0 },
    { center: { lat: 56.67, lng: 10.85 }, imageUrl: "https://grundlovsfesten.dk/wp-content/uploads/2024/03/svane-1.png", c_scale: 60.0 },
    { center: { lat: 56.3, lng: 13.7 }, imageUrl: "https://grundlovsfesten.dk/wp-content/uploads/2024/03/stork-1.png", c_scale: 60.0 },
    { center: { lat: 57.24, lng: 8.72 }, imageUrl: "https://grundlovsfesten.dk/wp-content/uploads/2025/04/whortwave-1.png", c_scale: 60.0 }, // nordjylland
    { center: { lat: 57.14, lng: 8.12 }, imageUrl: "https://grundlovsfesten.dk/wp-content/uploads/2025/04/whortwave-1.png", c_scale: 50.0 },
    { center: { lat: 55.44, lng: 7.81 }, imageUrl: "https://grundlovsfesten.dk/wp-content/uploads/2025/04/longwave-1.png", c_scale: 60.0 }, // sønderjylland
    { center: { lat: 55.54, lng: 7.51 }, imageUrl: "https://grundlovsfesten.dk/wp-content/uploads/2025/04/whortwave-1.png", c_scale: 70.0 },
    {
      center: { lat: 55.18, lng: 12.71 },
      imageUrl: "https://grundlovsfesten.dk/wp-content/uploads/2025/04/whortwave-1.png",
      c_scale: 50.0,
    },
    { center: { lat: 54.94, lng: 13.2 }, imageUrl: "https://grundlovsfesten.dk/wp-content/uploads/2025/04/longwave-1.png", c_scale: 60.0 },
    { center: { lat: 54.78, lng: 12.6 }, imageUrl: "https://grundlovsfesten.dk/wp-content/uploads/2025/04/whortwave-1.png", c_scale: 60.0 },
  ],
};
