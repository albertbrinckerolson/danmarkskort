// Loading + normalising event data. Pure apart from fetch — unit tested in tests/unit/.
//
// Data contract (produced by wordpress/danmarkskort-snippet.php and scripts/csv-to-fixture.mjs):
// { "generated_at": "...", "events": [ {
//     "id", "title", "organisation", "party_type", "kort_beskrivelse", "lang_beskrivelse",
//     "adresse", "dato", "festdag", "start_tid", "sluttid", "hjemmeside", "engagement",
//     "lat", "lng" } ] }
// All values are plain text (no HTML). Unknown keys are ignored.

import { formatWhenText, normalizeText } from "./format.js";

const TEXT_FIELDS = [
  "title",
  "organisation",
  "party_type",
  "kort_beskrivelse",
  "lang_beskrivelse",
  "adresse",
  "dato",
  "festdag",
  "start_tid",
  "sluttid",
  "hjemmeside",
  "engagement",
];

/** Picks the data source from ?data=… ; falls back to sample when live is not configured. */
export function resolveDataSource(search, config) {
  const requested = new URLSearchParams(search).get("data") || "live";
  const name = config.data[requested] ? requested : "sample";
  return { name, url: config.data[name], isSample: name !== "live" };
}

export function typeKeyFor(partyType, config) {
  const normalized = normalizeText(partyType);
  const match = config.partyTypes.find((type) => normalized.includes(type.match));
  return match ? match.key : "other";
}

export function flagUrlFor(typeKey, config) {
  const type = config.partyTypes.find((t) => t.key === typeKey);
  return config.flags[type ? type.flag : config.fallbackFlag];
}

/**
 * Text to match a normalised query against: the normalised text, the same text with å/ø written
 * as aa/oe ("taarnby", "koebenhavn"), and any aliases for names it contains.
 */
export function searchableText(text, config) {
  const normalized = normalizeText(text);
  const spelledOut = normalizeText(String(text).toLowerCase().normalize("NFC").replaceAll("å", "aa").replaceAll("ø", "oe"));
  const aliases = Object.entries(config.searchAliases)
    .filter(([name]) => normalized.includes(normalizeText(name)))
    .flatMap(([, names]) => names.map(normalizeText));
  return [normalized, spelledOut, ...aliases].join(" | ");
}

export function normalizeEvents(payload, config) {
  const list = Array.isArray(payload) ? payload : payload?.events;
  if (!Array.isArray(list)) throw new Error("Data has no events array");

  const required = config.requiredStatus ? normalizeText(config.requiredStatus) : null;
  const images = config.images.eventImages;

  return list
    .map((raw, index) => {
      const event = { id: String(raw.id ?? "").trim() };
      for (const field of TEXT_FIELDS) event[field] = String(raw[field] ?? "").trim();
      event.party_type = event.party_type.toLowerCase();
      event.uid = `event-${index}-${event.id || "x"}`;
      event.highlighted = event.id !== "" && event.id === config.highlightedId;
      event.typeKey = typeKeyFor(event.party_type, config);
      event.flagUrl = flagUrlFor(event.typeKey, config);
      const numericId = parseInt(event.id, 10);
      event.infoImg = images[(Number.isFinite(numericId) ? numericId : index) % images.length];
      event.position = { lat: parseFloat(raw.lat), lng: parseFloat(raw.lng) };
      event.when = formatWhenText(event);
      event.address_blob = searchableText(event.adresse, config);
      event.search_blob = searchableText(
        [event.title, event.kort_beskrivelse, event.lang_beskrivelse, event.adresse, event.organisation, event.party_type, event.when].join(
          " ",
        ),
        config,
      );
      return event;
    })
    .filter(
      (event) =>
        Number.isFinite(event.position.lat) &&
        Number.isFinite(event.position.lng) &&
        (!required || normalizeText(event.engagement).includes(required)),
    )
    .sort((a, b) => b.highlighted - a.highlighted); // highlighted first, otherwise the order of the data
}

/** Applies search query + enabled type toggles. Unknown types ("other") are always shown. */
export function filterEvents(events, { query = "", types = {} } = {}) {
  const q = normalizeText(query);
  return events.filter((event) => (types[event.typeKey] ?? true) && (!q || event.search_blob.includes(q)));
}

/**
 * Which of the search results the map should zoom to. When at least half of them match on address,
 * the search is for a place ("københavn"), and a party elsewhere that only mentions it is left out.
 * Otherwise ("kage") it's all of them.
 */
export function eventsToFocus(results, query) {
  const q = normalizeText(query);
  const inAddress = results.filter((event) => event.address_blob.includes(q));
  return inAddress.length && inAddress.length >= results.length / 2 ? inAddress : results;
}

export async function loadEvents(url, config) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  const payload = await response.json();
  return { events: normalizeEvents(payload, config), generatedAt: payload?.generated_at ?? null };
}
