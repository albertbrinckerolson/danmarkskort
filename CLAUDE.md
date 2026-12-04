# Danmarkskort: agent guide

Google Map of Grundlovsdag parties, embedded on grundlovsfesten.dk (WordPress + Elementor) in an iframe.
`site/` is a static app on GitHub Pages. A WordPress snippet reads Podio and publishes the events as JSON.
Setup, deploy flow and the new-season checklist are in `README.md`; the WordPress side is in `wordpress/README.md`.

```
Podio → WordPress snippet (cron) → /wp-json/danmarkskort/v1/events → site/ on GitHub Pages → iframe in WordPress
```

## Where to change what

| Change | File |
|---|---|
| Data URL, map ID, start view, icons, filters, overlays, highlighted party, all UI text | `site/js/config.js` |
| Event fields, filtering, search (the JSON contract is documented at the top) | `site/js/data.js` |
| Date/time text, URL safety | `site/js/format.js` |
| Event details and list rows (shared by both layouts) | `site/js/details.js` |
| Flags and clusters / decorative images | `site/js/markers.js` / `site/js/overlays.js` |
| Mobile bottom sheet / initial mobile zoom | `site/js/sheet.js` / `site/js/geo.js` |
| Wiring, selection, layout switching | `site/js/main.js` |
| Styling | `site/css/base.css` (shared), `desktop.css`, `mobile.css` |
| Podio fields that get published | `dk_map_field_map()` in `wordpress/danmarkskort-snippet.php` |

## Commands

- `npm run dev`: serves http://localhost:5173, open `/?data=sample` (add `&view=mobile` to force a layout)
- `npm run lint`, `npm run format`
- `npm test`: unit + e2e, takes a few minutes. Single test: `npx playwright test --project=mobile -g "flag"`
- Against a deployed preview (PowerShell): `$env:BASE_URL="<url>/"; npm run test:remote`. Keep the trailing slash.

## Rules

- This repo is public. Never commit secrets, Podio credentials, real exports (`.csv`, `.xlsx`, `local.json`) or
  organiser contact details. `site/data/sample.json` must stay fictional.
  The only exception is `site/2026/data/events.json`, the final 2026 events, approved by the user. It must
  not contain e-mail addresses, phone numbers or the names of private people.
- `site/2026/` is the finished 2026 map: a separate copy of the app with its own config and data. Change it only
  when the user asks for a change to 2026, and don't carry work on the current season over to it.
- No build step. `site/` is deployed as-is, as plain ES modules.
- Use relative URLs inside `site/`. It is served from `/danmarkskort/`, `/staging/` and `/pr-preview/pr-N/`.
- Event data is untrusted. Insert it as text with `h()` from `details.js`, pass links through `safeUrl()`,
  and never put it in `innerHTML`.
- On mobile the page must never scroll; only `#panelBody` does. Keep `overflow: clip` on `#appShell`.
- Every change must work in both layouts. The mobile breakpoint exists twice: `mobileMediaQuery` in `config.js`
  and the media query in `wordpress/elementor-embed.html`. Keep them identical.
- UI text is Danish and lives in `config.texts`. Code, comments, commits and PRs are in English.

## Ask the user first

Get approval before making any of these, unless the user's request already specifies the change:

- anything in `wordpress/` (pasted by hand into production, and it controls which Podio data is public)
- the Google API key, map ID or data URLs in `config.js`
- new npm dependencies, external scripts, CDNs or image hosts
- visual design: colours, fonts, layout, branding

## Git

Work on a branch, commit, push and open a PR without asking. Never push to `main`, merge, or force-push;
the user merges, and merging publishes to production. If `wordpress/` changed, say in the PR that it must be
pasted into WP-admin.

## Done means

1. `npm run lint` and `npm test` pass, with tests added or updated for the change.
2. You have opened and looked at the desktop, mobile and iPhone screenshots in `test-results/`.
3. The PR is open, its preview is deployed, and `test:remote` passes against the preview URL.
4. You have given the user the preview link and said what the tests don't cover for this change.

## Gotchas

- The Maps key must allow `http://localhost:5173/*`, or the e2e tests fail.
- e2e runs full Chromium with software WebGL to get Google's vector map. The default headless shell falls back
  to raster. Keep `workers: 2`; more browsers starve the map and cause timeouts.
- `isFractionalZoomEnabled: true` is needed, or early zoom values are rounded.
- `markerClusterer` is a global from the script tag in `index.html`. Its `addListener` console warning is harmless.
- While `config.data.live` is `null`, the app shows sample data with a banner.
- Not covered by tests: swipe gestures on the sheet, desktop hover, the WordPress embed, and the PHP snippet
  (it has only been syntax-checked, never run).
