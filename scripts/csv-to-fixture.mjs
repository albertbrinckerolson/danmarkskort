#!/usr/bin/env node
// Converts an old-style Podio CSV export (2026 format) into the JSON data contract
// used by the map, so the app can be tested locally with real data.
//
//   npm run fixture:from-csv -- path/to/podio_export.csv            → site/data/local.json (git-ignored)
//   npm run fixture:from-csv -- path/to/export.csv --anonymise --out site/data/sample.json
//   npm run fixture:from-csv -- path/to/podio_export.csv --publish --out site/2026/data/events.json
//
// --publish writes the file a finished season is served from: planned events only, without e-mail addresses.
//
// Only public fields are written (no phone/e-mail columns). Columns are looked up by header name
// using the same aliases as the 2026 map.

import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";

const args = process.argv.slice(2);
const input = args.find((a) => !a.startsWith("--"));
const outIndex = args.indexOf("--out");
const output = outIndex >= 0 ? args[outIndex + 1] : "site/data/local.json";
const anonymise = args.includes("--anonymise");
const publish = args.includes("--publish");

if (!input) {
  console.error("Usage: node scripts/csv-to-fixture.mjs <export.csv> [--anonymise | --publish] [--out file.json]");
  process.exit(1);
}

/** Minimal RFC 4180 CSV parser (quoted fields, "" escapes, CRLF). */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== "")) rows.push(row);
  return rows;
}

const normalizeHeader = (v) =>
  String(v ?? "")
    .trim()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const stripHtml = (v) =>
  String(v ?? "")
    .replace(/<\/p>\s*<p>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&")
    .trim();

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;

// Same aliases as the 2026 map's getFirstCell() calls.
const ALIASES = {
  id: ["DK_FestID", "id", "DK_BrugerID", "BrugerID"],
  title: ["Festens overskrift", "title", "Udstillingens overskrift"],
  organisation: ["Organisation/Arrangør", "organisation", "Navn på bibliotek", "Navn p bibliotek"],
  party_type: ["Festens Karrakter", "Festens karakter", "flagUrl_thing"],
  kort_beskrivelse: ["Kort beskrivelse af arrangementet", "Kort beskrivelse"],
  lang_beskrivelse: ["Lang beskrivelse af arrangementet", "Lang beskrivelse"],
  adresse: ["adresse", "Festens Adresse (formatted)", "Festens Adresse", "Udstillingens Adresse"],
  dato: ["Dato", "Udstilling starter", "Startdato"],
  festdag: ["Festdag (uge 23)", "Festdag"],
  start_tid: ["start_tid", "Starttidspunkt", "Udstilling starter"],
  sluttid: ["sluttid", "Sluttidspunkt", "Udstilling slutter"],
  hjemmeside: ["Link til hjemmeside", "Link", "Hjemmeside"],
  engagement: ["Engagement"],
  lat: ["position_lat", "Festens Adresse (lat)", "Festens adresse latitude", "Udstillingens Adresse latitude"],
  lng: ["position_lng", "Festens Adresse (lng)", "Festens adresse longitude", "Udstillingens Adresse longitude"],
};

const [header, ...rows] = parseCsv(await readFile(input, "utf8"));
const lookup = new Map();
header.forEach((h, i) => {
  const key = normalizeHeader(h);
  if (!lookup.has(key)) lookup.set(key, []);
  lookup.get(key).push(i);
});

const cell = (row, aliases) => {
  for (const alias of aliases) {
    for (const i of lookup.get(normalizeHeader(alias)) ?? []) {
      const value = stripHtml(row[i]);
      if (value) return value;
    }
  }
  return "";
};

const engagementText = (raw) => {
  try {
    return JSON.parse(raw).text ?? raw;
  } catch {
    return raw;
  }
};

let events = rows.map((row, index) => {
  const event = Object.fromEntries(Object.entries(ALIASES).map(([key, aliases]) => [key, cell(row, aliases)]));
  event.engagement = engagementText(event.engagement);
  event.party_type = event.party_type.toLowerCase();
  if (anonymise) {
    event.id = String(9000 + index);
    event.title = `Eksempelfest ${index + 1}`;
    event.organisation = `Arrangør ${index + 1}`;
    event.kort_beskrivelse = "Eksempelbeskrivelse";
    event.lang_beskrivelse = "";
    event.hjemmeside = "";
    event.lat = (Math.round(parseFloat(event.lat) * 100) / 100).toString(); // ~1 km precision
    event.lng = (Math.round(parseFloat(event.lng) * 100) / 100).toString();
    event.adresse = event.adresse.replace(/^[^,]*,\s*/, ""); // drop street + number
  }
  return event;
});

if (publish) {
  events = events.filter((event) => event.engagement.toLowerCase().includes("fest planlagt"));
  for (const event of events) {
    if (event.hjemmeside.match(EMAIL)) event.hjemmeside = ""; // "http://name@example.dk" is an address, not a website
    for (const key of Object.keys(event)) event[key] = event[key].replace(EMAIL, "").trim();
  }
}

await writeFile(output, JSON.stringify({ generated_at: new Date().toISOString(), source: basename(input), events }, null, 2) + "\n");
console.log(`Wrote ${events.length} events to ${output}${anonymise ? " (anonymised)" : ""}`);
