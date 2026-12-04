// Mobile bottom sheet with three snap points: peek (handle only), half, full.
// Dragging happens on the handle; the body scrolls natively with
// overscroll-behavior: contain, so no gesture ever reaches the host page.

const ORDER = ["peek", "half", "full"];
const TAP_NEXT = { peek: "half", half: "full", full: "peek" };

export function createSheet({ panel, handle, container, isActive, getTopInset, onChange }) {
  let state = "peek";
  let drag = null;

  const peekHeight = () => handle.offsetHeight;
  const fullHeight = () => Math.max(peekHeight(), container.clientHeight - getTopInset());
  const heightFor = (s) =>
    s === "full" ? fullHeight() : s === "half" ? Math.min(fullHeight(), Math.round(container.clientHeight * 0.45)) : peekHeight();
  const offsetFor = (s) => fullHeight() - heightFor(s);

  function apply({ animate = true } = {}) {
    if (!isActive()) {
      panel.style.removeProperty("height");
      panel.style.removeProperty("transform");
      panel.classList.remove("is-dragging");
      delete panel.dataset.sheet;
      return;
    }
    document.documentElement.style.setProperty("--sheet-peek", `${peekHeight()}px`);
    panel.classList.toggle("is-dragging", !animate);
    panel.style.height = `${fullHeight()}px`;
    panel.style.transform = `translateY(${offsetFor(state)}px)`;
    panel.dataset.sheet = state;
    handle.setAttribute("aria-expanded", String(state !== "peek"));
  }

  function snap(next) {
    const changed = next !== state;
    state = next;
    apply();
    if (changed) onChange?.(state);
  }

  handle.addEventListener("pointerdown", (e) => {
    if (!isActive() || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag = {
      startY: e.clientY,
      startOffset: offsetFor(state),
      offset: offsetFor(state),
      lastY: e.clientY,
      lastT: e.timeStamp,
      v: 0,
      moved: false,
    };
    handle.setPointerCapture(e.pointerId);
    panel.classList.add("is-dragging");
  });

  handle.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dy) > 6) drag.moved = true;
    drag.offset = Math.min(Math.max(drag.startOffset + dy, 0), offsetFor("peek"));
    const dt = e.timeStamp - drag.lastT || 1;
    drag.v = (e.clientY - drag.lastY) / dt; // px per ms, positive = downwards
    drag.lastY = e.clientY;
    drag.lastT = e.timeStamp;
    panel.style.transform = `translateY(${drag.offset}px)`;
  });

  const endDrag = () => {
    if (!drag) return;
    const { moved, offset, v } = drag;
    drag = null;
    panel.classList.remove("is-dragging");
    if (!moved) return snap(TAP_NEXT[state]);
    const projected = offset + v * 180; // fling a bit further in the swipe direction
    const nearest = ORDER.reduce((best, s) => (Math.abs(offsetFor(s) - projected) < Math.abs(offsetFor(best) - projected) ? s : best));
    snap(nearest);
    if (nearest === state) apply();
  };
  handle.addEventListener("pointerup", endDrag);
  handle.addEventListener("pointercancel", endDrag);
  handle.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      snap(TAP_NEXT[state]);
    }
  });

  window.addEventListener("resize", () => apply({ animate: false }));

  return {
    snap,
    refresh: () => apply({ animate: false }),
    get state() {
      return state;
    },
    heightFor,
  };
}
