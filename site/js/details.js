// DOM builders for event details (InfoWindow on desktop, bottom sheet on mobile)
// and list rows. Data is only ever inserted as text — never as HTML.

import { safeUrl } from "./format.js";

/** Tiny element helper: h("p", { class: "x" }, "text", childNode, [more]) */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false || child === "") continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

export function renderDetails(event, config) {
  const t = config.texts;
  const url = safeUrl(event.hjemmeside);
  return h(
    "div",
    { class: "event-details" },
    h("h1", {}, event.title || t.untitled),
    event.organisation && h("p", { class: "event-org" }, event.organisation),
    h("img", { class: "event-image", src: event.infoImg, alt: "" }),
    event.kort_beskrivelse && h("h3", { class: "event-short" }, event.kort_beskrivelse),
    event.lang_beskrivelse && h("p", { class: "event-long" }, event.lang_beskrivelse),
    event.adresse && [h("h3", { class: "event-label" }, t.address), h("p", { class: "event-address" }, event.adresse)],
    event.when && [h("h3", { class: "event-label" }, t.when), h("p", { class: "event-when" }, event.when)],
    url && [
      h("h3", { class: "event-label" }, t.seeMore),
      h("a", { class: "event-link", href: url, target: "_blank", rel: "noopener noreferrer" }, t.website),
    ],
  );
}

export function renderListRow(event, config, onClick) {
  const t = config.texts;
  return h(
    "button",
    { type: "button", class: event.highlighted ? "partyRow partyRow--highlighted" : "partyRow", "data-uid": event.uid, onclick: onClick },
    h("span", { class: "partyTitle" }, event.title || t.untitled),
    event.organisation && h("span", { class: "partyMeta" }, event.organisation),
    h("span", { class: "partyTypeTag" }, event.party_type || t.unknownType),
  );
}

export function renderMessageRow(text) {
  return h("div", { class: "partyRow partyRow--message" }, text);
}
