// Pure text helpers (no DOM, no Google) — unit tested in tests/unit/.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/;

/** Lowercase, fold Danish letters + accents, collapse whitespace — used for search and type matching. */
export function normalizeText(value) {
  return String(value ?? "")
    .toLowerCase()
    .replaceAll("ø", "o")
    .replaceAll("æ", "ae")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Human date: "søndag_d._7._juni" → "7. Juni", "2027-06-05" → "5. juni".
 * Anything else is returned cleaned but unchanged.
 */
export function formatHumanDate(value) {
  const cleaned = String(value ?? "")
    .replace(/<[^>]+>/g, "")
    .replaceAll("_", " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";

  const iso = cleaned.match(ISO_DATE);
  if (iso) {
    const date = new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3]));
    return new Intl.DateTimeFormat("da-DK", { day: "numeric", month: "long", timeZone: "UTC" }).format(date);
  }

  const dayMonth = cleaned.match(/(\d{1,2})\.?\s+([A-Za-zÀ-ſ]+)/);
  if (dayMonth) {
    const month = dayMonth[2];
    return `${dayMonth[1]}. ${month.charAt(0).toUpperCase()}${month.slice(1)}`;
  }
  return cleaned;
}

/** Time-of-day: "08:30", "2027-06-05 08:30:00" → "08:30"; other text cleaned. */
export function formatTime(value) {
  const cleaned = String(value ?? "")
    .replaceAll("_", " ")
    .replace(/\s+/g, " ")
    .trim();
  const iso = cleaned.match(ISO_DATE);
  if (iso && iso[4]) return `${iso[4]}:${iso[5]}`;
  return cleaned;
}

/** "Hvornår?" line. Same rules as the 2026 map (bibliotek = date range, others = day: time range). */
export function formatWhenText(event) {
  const type = normalizeText(event.party_type);
  const dateValue = formatHumanDate(event.dato);
  const festDayValue = formatHumanDate(event.festdag);

  if (type.includes("bibliotek")) {
    const parts = [dateValue || formatHumanDate(event.start_tid), formatHumanDate(event.sluttid)].filter(Boolean);
    return parts.join(" - ");
  }

  const readableDate = festDayValue || dateValue;
  const timeRange = [formatTime(event.start_tid), formatTime(event.sluttid)].filter(Boolean).join(" - ");
  return [readableDate, timeRange].filter(Boolean).join(": ");
}

/**
 * Returns an absolute http(s) URL or "" — never javascript:, data:, etc.
 * "www.example.dk" and "example.dk" get https:// prepended.
 */
export function safeUrl(value) {
  let raw = String(value ?? "").trim();
  if (!raw) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    if (!/^[^\s/]+\.[^\s/]+/.test(raw)) return "";
    raw = `https://${raw.replace(/^\/+/, "")}`;
  }
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}
