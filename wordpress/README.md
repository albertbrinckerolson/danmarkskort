# WordPress side

Nothing in this folder is deployed automatically — there is no SFTP/SSH, only WP-admin.
When a file here changes, a human pastes it into WordPress (say so in the PR description).

## `danmarkskort-snippet.php` → Code Snippets

Fetches items from Podio, keeps **only whitelisted public fields**, and publishes them as JSON at
`https://grundlovsfesten.dk/wp-json/danmarkskort/v1/events`.

Install / update:
1. WP-admin → Snippets → Add New (first time) or edit **"Danmarkskort v2"**.
2. Paste everything **below** the `<?php` line. Choose *Run snippet everywhere*. Save and activate.
3. Danmarkskort → **Kortdata (Podio)** (or Tools → Kortdata if the CPT is gone):
   - Enter Podio client id + secret and one row per Podio app (app id, app token,
     optional default type such as `bibliotek` for an app with no type field).
   - **Show Podio fields** → check every field you expect has an "Exported as" key.
     If a field isn't matched, add its label to `dk_map_field_map()` in the snippet (via a PR) and re-paste.
   - **Refresh now** → the log shows items / exported / skipped counts and warnings.
4. Open the endpoint URL and check: no phone numbers or e-mails, coordinates present.

Behaviour:
- WP-cron refreshes every 15 min (only when the site gets traffic — normal for WP-cron).
- If any Podio call fails, the previous data stays published (stale beats empty).
- Field types `contact`, `email`, `phone`, `app`, `image` are never exported, even if mapped.
- Runs alongside the old "Export Podio CSV" snippet; delete the old snippet and
  `/wp-content/uploads/podio_exports/podio_export.csv` once the 2026 map is retired.

Security notes:
- Credentials live in `wp_options` (entered on the admin page), never in this repo.
- The old snippet contained the Podio client secret in plain text — rotate it in Podio
  (Account settings → API keys) and enter the new one here.

Checking CORS (the map on GitHub Pages fetches this endpoint cross-origin):
```
curl -sI -H "Origin: https://albertbrinckerolson.github.io" https://grundlovsfesten.dk/wp-json/danmarkskort/v1/events
```
Expect `access-control-allow-origin: https://albertbrinckerolson.github.io` (WordPress adds it for REST routes).
If it's missing, a security plugin may block/alter the REST API for anonymous users — allow
the `danmarkskort/v1` namespace there.

## `elementor-embed.html` → Elementor HTML widget

One iframe for desktop and mobile (replaces the two CSS-toggled iframes — hidden iframes still
load Google Maps and are billed). On phones the iframe covers the screen and the page stops
scrolling.

Test first on a hidden/password-protected page (e.g. `/danmarkskort-test`) whose iframe points
at `https://albertbrinckerolson.github.io/danmarkskort/staging/`.
