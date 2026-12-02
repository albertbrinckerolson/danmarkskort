import { test } from "node:test";
import assert from "node:assert/strict";
import { formatHumanDate, formatTime, formatWhenText, normalizeText, safeUrl } from "../../site/js/format.js";

test("normalizeText strips accents and whitespace", () => {
  assert.equal(normalizeText("  Søndag   Å  Æble"), "sondag a aeble");
  assert.equal(normalizeText(null), "");
});

test("formatHumanDate handles Podio category days and ISO dates", () => {
  assert.equal(formatHumanDate("søndag_d._7._juni"), "7. Juni");
  assert.equal(formatHumanDate("<p>lørdag_d._5._juni</p>"), "5. Juni");
  assert.equal(formatHumanDate("2027-06-05"), "5. juni");
  assert.equal(formatHumanDate("2027-06-05 23:00:00"), "5. juni");
  assert.equal(formatHumanDate(""), "");
  assert.equal(formatHumanDate("hele ugen"), "hele ugen");
});

test("formatTime extracts HH:MM", () => {
  assert.equal(formatTime("08:30"), "08:30");
  assert.equal(formatTime("2027-06-05 08:30:00"), "08:30");
  assert.equal(formatTime(""), "");
});

test("formatWhenText: party = day: start - end", () => {
  assert.equal(
    formatWhenText({ party_type: "privat", festdag: "lørdag_d._5._juni", dato: "2027-06-05", start_tid: "17:00", sluttid: "22:00" }),
    "5. Juni: 17:00 - 22:00",
  );
  assert.equal(formatWhenText({ party_type: "offentlig", festdag: "", dato: "2027-06-05", start_tid: "", sluttid: "" }), "5. juni");
});

test("formatWhenText: bibliotek = date range", () => {
  assert.equal(
    formatWhenText({ party_type: "bibliotek", dato: "2027-05-24", start_tid: "2027-05-24", sluttid: "2027-06-11" }),
    "24. maj - 11. juni",
  );
  assert.equal(formatWhenText({ party_type: "bibliotek", dato: "2027-06-03", sluttid: "" }), "3. juni");
});

test("safeUrl only allows http(s)", () => {
  assert.equal(safeUrl("https://example.com/x"), "https://example.com/x");
  assert.equal(safeUrl("http://HEY.dk"), "http://hey.dk/");
  assert.equal(safeUrl("www.example.dk"), "https://www.example.dk/");
  assert.equal(safeUrl("example.dk/side"), "https://example.dk/side");
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl("JaVaScRiPt:alert(1)"), "");
  assert.equal(safeUrl("data:text/html,hi"), "");
  assert.equal(safeUrl("mailto:a@b.dk"), "");
  assert.equal(safeUrl("ikke en url"), "");
  assert.equal(safeUrl(""), "");
});
