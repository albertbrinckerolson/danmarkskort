import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { config } from "../../site/js/config.js";
import { eventsToFocus, filterEvents, normalizeEvents, resolveDataSource, searchableText, typeKeyFor } from "../../site/js/data.js";

const sample = JSON.parse(await readFile(new URL("../../site/data/sample.json", import.meta.url), "utf8"));
const events = normalizeEvents(sample, config);

test("sample: drops not-planned and coordinate-less events", () => {
  assert.equal(sample.events.length, 24);
  assert.equal(events.length, 21);
  assert.ok(events.every((e) => !e.title.includes("IKKE")));
});

test("type keys, flags and counts per type", () => {
  const count = (key) => events.filter((e) => e.typeKey === key).length;
  assert.deepEqual([count("offentlig"), count("privat"), count("bibliotek"), count("other")], [12, 5, 3, 1]);
  assert.equal(typeKeyFor("Privat", config), "privat");
  const other = events.find((e) => e.typeKey === "other");
  assert.equal(other.flagUrl, config.flags[config.fallbackFlag]);
});

test("filterEvents: type toggles and accent-insensitive search", () => {
  assert.equal(filterEvents(events, { types: { privat: false } }).length, 16);
  assert.equal(filterEvents(events, { query: "AARHUS" }).length, 1);
  assert.equal(filterEvents(events, { query: "bornholmsk" }).length, 1);
  assert.equal(filterEvents(events, { query: "rønne" }).length, 1);
  assert.equal(filterEvents(events, { query: "ronne" }).length, 1);
  assert.equal(filterEvents(events, { query: "findes ikke" }).length, 0);
});

test("highlighted party: first when it matches the search and filters, otherwise absent", () => {
  const ids = (list) => list.map((e) => e.id);
  const highlightedId = "1014";
  const withHighlight = normalizeEvents(sample, { ...config, highlightedId });
  const others = ids(events).filter((id) => id !== highlightedId);
  assert.notEqual(events[0].id, highlightedId);
  assert.deepEqual(ids(withHighlight), [highlightedId, ...others]); // the rest keep their order
  assert.deepEqual(ids(withHighlight.filter((e) => e.highlighted)), [highlightedId]);

  assert.deepEqual(ids(filterEvents(withHighlight, { query: "kaffe" })), [highlightedId, "1001"]);
  assert.ok(!ids(filterEvents(withHighlight, { query: "aarhus" })).includes(highlightedId));
  const { typeKey } = withHighlight[0];
  assert.ok(!ids(filterEvents(withHighlight, { types: { [typeKey]: false } })).includes(highlightedId));

  for (const none of [null, "findes ikke"]) {
    const list = normalizeEvents(sample, { ...config, highlightedId: none });
    assert.deepEqual(ids(list), ids(events));
    assert.ok(list.every((e) => !e.highlighted));
  }
});

test("search finds alternative spellings", () => {
  const finds = (query, text) => filterEvents([{ search_blob: searchableText(text, config) }], { query }).length === 1;
  for (const query of ["København", "kobenhavn", "koebenhavn", "Copenhagen", "kbh", "cph"])
    assert.ok(finds(query, "1307 København K"), query);
  for (const query of ["Tårnby", "tarnby", "taarnby"]) assert.ok(finds(query, "2770 Tårnby"), query);
  for (const query of ["Århus", "aarhus", "arhus"]) assert.ok(finds(query, "8000 Aarhus C"), query);
  assert.ok(!finds("copenhagen", "8000 Aarhus C"));
});

test("eventsToFocus: place searches ignore parties elsewhere that only mention the place", () => {
  const at = (address) => ({ address_blob: searchableText(address, config) });
  const cph = [at("Kongens Have, 1307 København K"), at("Blågårdsgade 10, 2200 København N")];
  const aarhus = at("Rådhuspladsen, 8000 Aarhus C");
  assert.deepEqual(eventsToFocus([...cph, aarhus], "københavn"), cph);
  assert.deepEqual(eventsToFocus([...cph, aarhus], "Copenhagen"), cph);
  // "kage" in one street name must not hide the parties that serve cake
  const all = [at("Kagerupvej 1"), ...cph, aarhus];
  assert.deepEqual(eventsToFocus(all, "kage"), all);
  assert.deepEqual(eventsToFocus(cph, "fællessang"), cph);
  assert.deepEqual(eventsToFocus([], "x"), []);
});

test("normalizeEvents accepts a bare array and requires an events list", () => {
  assert.equal(normalizeEvents(sample.events, config).length, 21);
  assert.throws(() => normalizeEvents({ nope: [] }, config));
});

test("resolveDataSource falls back to sample when live is not configured", () => {
  const cfg = { data: { live: null, sample: "data/sample.json", local: "data/local.json" } };
  assert.deepEqual(resolveDataSource("", cfg), { name: "sample", url: "data/sample.json", isSample: true });
  assert.deepEqual(resolveDataSource("?data=local", cfg), { name: "local", url: "data/local.json", isSample: true });
  const live = { data: { ...cfg.data, live: "https://x/events" } };
  assert.deepEqual(resolveDataSource("", live), { name: "live", url: "https://x/events", isSample: false });
  assert.equal(resolveDataSource("?data=bogus", live).name, "sample");
});
