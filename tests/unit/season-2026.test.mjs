// The finished 2026 map in site/2026/: checks the published data file with that season's own code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { config } from "../../site/2026/js/config.js";
import { filterEvents, normalizeEvents, resolveDataSource } from "../../site/2026/js/data.js";

const text = await readFile(new URL("../../site/2026/data/events.json", import.meta.url), "utf8");
const raw = JSON.parse(text);
const events = normalizeEvents(raw, config);

test("2026: all 367 planned events are shown, by default from the published file", () => {
  assert.equal(raw.events.length, 367);
  assert.equal(events.length, 367);
  assert.deepEqual(resolveDataSource("", config), { name: "live", url: "data/events.json", isSample: false });
});

test("2026: types and place search", () => {
  const count = (key) => events.filter((e) => e.typeKey === key).length;
  assert.deepEqual([count("offentlig"), count("privat"), count("bibliotek"), count("other")], [171, 172, 24, 0]);
  assert.equal(filterEvents(events, { query: "copenhagen" }).length, 23);
});

test("2026: the highlighted id belongs to exactly one party", () => {
  // Some parties share an id in the 2026 data.
  if (config.highlightedId !== null) assert.equal(events.filter((e) => e.highlighted).length, 1);
});

test("2026: every event has a title, address and time", () => {
  assert.deepEqual(
    events.filter((e) => !e.title || !e.adresse || !e.when).map((e) => e.uid),
    [],
  );
});

test("2026: the published file has no e-mail addresses, HTML or entities", () => {
  assert.equal(text.match(/[\w.+-]+@[\w-]+\.\w+/g), null);
  assert.equal(text.match(/<\/?[a-z]+[^>]*>|&#?\w+;/gi), null);
});

test("2026: organisers that were private people's names are left out", () => {
  // Cleared by hand after the CSV conversion, so running the conversion again would bring them back.
  const cleared = ["192", "220", "258", "288", "390", "433", "448", "556"];
  assert.deepEqual(
    raw.events.filter((e) => cleared.includes(e.id)).map((e) => e.organisation),
    cleared.map(() => ""),
  );
});
