# Danmarkskort — Grundlovsfesten

Google Map of Grundlovsdag parties for grundlovsfesten.dk. Static site (no build step) served from
GitHub Pages and embedded on the WordPress site in an iframe. Data comes from Podio via a WordPress
snippet that publishes a public JSON endpoint.

```
Podio ──(WP-cron, 15 min)──► WordPress snippet ──► /wp-json/danmarkskort/v1/events (public fields only)
                                                              │
GitHub (main) ──Actions──► GitHub Pages: site/ ──fetch────────┘
                                   ▲
grundlovsfesten.dk/danmarkskort… ──iframe (wordpress/elementor-embed.html)
```

| Folder | What |
|---|---|
| `site/` | The app, deployed as-is. `js/config.js` holds season settings (data URL, icons, overlays, texts). |
| `site/data/sample.json` | Fictional events used for local dev, tests and previews (`?data=sample`). |
| `site/2026/` | The finished 2026 map, served at `/2026/`: its own copy of the app and the final events (`data/events.json`). No Podio or WordPress data needed. |
| `wordpress/` | Snippet + Elementor embed. **Pasted manually** into WP-admin — see `wordpress/README.md`. |
| `tests/` | `unit/` (Node test runner) and `e2e/` (Playwright, desktop + mobile). |
| `scripts/csv-to-fixture.mjs` | Converts an old Podio CSV export to the JSON format, for local testing or a finished season (`--publish`). |

## Setup (once per machine)

```powershell
winget install Git.Git GitHub.cli OpenJS.NodeJS.LTS
npm install
npx playwright install chromium webkit
gh auth login
```

## Everyday commands

| Command | Does |
|---|---|
| `npm run dev` | Serves `site/` at http://localhost:5173 — open `/?data=sample` |
| `npm test` | Unit + end-to-end tests (desktop Chromium, Pixel 7, iPhone 14/WebKit) |
| `npm run lint` / `npm run format` | ESLint + Prettier check / fix |
| `npm run fixture:from-csv -- export.csv` | Real CSV → `site/data/local.json` (git-ignored), open `/?data=local` |
| `$env:BASE_URL="<preview url>"; npm run test:remote` | Runs the e2e tests against a deployed preview (PowerShell) |

URL switches: `?data=live|sample|local`, `?view=desktop|mobile` (force a layout).

## From change to live

1. Work on a branch, run `npm test`.
2. Push and open a PR → CI runs, and a **preview** is deployed to
   `https://albertbrinckerolson.github.io/danmarkskort/pr-preview/pr-<N>/` (link appears on the PR).
   Open it on your phone — it's the real web, real Maps key, real data endpoint.
3. Optional: Actions → **Deploy to staging** → pick the branch → it appears at `/staging/`,
   which the hidden WordPress test page iframes. Test inside the real site.
4. Merge → **production** (`/`) updates within a minute or two. Rollback = revert the commit.

Changes in `wordpress/` are **not** deployed by this — paste them into WP-admin by hand.

## One-time GitHub / Google setup

- **Repo**: public, on the personal account. After the first push to `main`, Settings → Pages →
  *Deploy from a branch* → `gh-pages` / root.
- **Branch protection** on `main`: require the CI check to pass.
- **Google Maps key** (Google Cloud Console → APIs & Services → Credentials): HTTP-referrer
  restrictions:
  - `https://grundlovsfesten.dk/*`
  - `https://albertbrinckerolson.github.io/*`
  - `http://localhost:5173/*` (local dev + CI tests)

  and set a daily quota cap. The key is visible in the browser by design — the restrictions are
  what protect it.

## New season checklist

1. In Podio, create/copy the new app. In WP-admin → Kortdata (Podio): add its app id + token,
   **Show Podio fields**, check every needed field maps to a key; if not, update
   `dk_map_field_map()` in `wordpress/danmarkskort-snippet.php` (PR) and re-paste the snippet.
2. **Refresh now**, then open the endpoint and check the JSON (no contact details!).
3. In `site/js/config.js`: `season`, `data.live` (the endpoint URL), `highlightedId` (the party that
   is always first in the list, or `null`), images/overlays/texts.
4. PR → check the preview on desktop + phone → merge.
5. Elementor: one HTML widget with `wordpress/elementor-embed.html`.
