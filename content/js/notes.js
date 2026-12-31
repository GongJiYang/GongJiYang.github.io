// Margin notes. The HTML has every note right after the words it explains:
//   <strong>words</strong><span class="note"><button/><small class="note-body">
// With room beside the text, notes move there and get a hand-drawn arrow.
// Otherwise the button toggles the note below its line. Without JavaScript
// (feed readers) the note stays in the text, in parentheses.
const GAP = 64; // Between the text and a note; the arrow lives here.
const MAX_SHIFT = 110; // A note further than this from its words stays a button.
const MIN_WIDTH = 170;
const MAX_WIDTH = 270;
const SVG = "http://www.w3.org/2000/svg";

const article = document.querySelector("article");
const notes = [...article.querySelectorAll(".note")].map((el, index) => ({
  el,
  index,
  button: el.querySelector("button"),
  body: el.querySelector(".note-body"),
  text: el.querySelector(".note-text"), // Only in notes by an AI.
}));
const svg = document.createElementNS(SVG, "svg");
svg.setAttribute("class", "note-arrows");
svg.setAttribute("aria-hidden", "true");
article.append(svg);

for (const { el, button } of notes) {
  button.addEventListener("click", () => {
    const open = el.classList.toggle("open");
    button.setAttribute("aria-expanded", String(open));
  });
}

// Long notes by an AI show a few lines in the margin. The full text opens on
// top of the notes below it, so that nothing else has to move.
function unfold(note, open) {
  note.el.classList.toggle("unfolded", open);
  note.more.textContent = open ? "收起" : "展开";
  note.more.setAttribute("aria-expanded", String(open));
}
const foldable = notes.filter((note) => note.text);
for (const note of foldable) {
  note.more = document.createElement("button");
  note.more.type = "button";
  note.more.className = "note-more";
  note.text.after(note.more);
  note.more.addEventListener("click", () => {
    const open = !note.el.classList.contains("unfolded");
    for (const other of foldable) unfold(other, other === note && open);
  });
}

/** Offers to unfold the note if its text does not fit. */
function fold(note) {
  if (!note.text) return;
  note.more.hidden = false;
  note.more.hidden = note.text.scrollHeight <= note.text.clientHeight + 2;
}

/** Deterministic wobble in [-1, 1], so arrows do not change on resize. */
function wobble(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/** The emphasized words directly before the note, if any. */
function phrase(el) {
  const prev = el.previousSibling;
  return prev?.nodeType === 1 && prev.matches("strong, em, a, code, mark")
    ? prev
    : null;
}

function draw(note, points, extra = "") {
  const path = document.createElementNS(SVG, "path");
  // Notes by an AI bring their own colour.
  path.style.stroke = note.el.style.getPropertyValue("--note");
  path.setAttribute("d", points);
  if (extra) path.setAttribute("class", extra);
  svg.append(path);
}

/** The free spot of this height that is closest to `wanted`. */
function free_spot(taken, wanted, height) {
  return [wanted, ...taken.flatMap(([start, end]) => [end, start - height])]
    .filter((top) =>
      top >= 0 &&
      taken.every(([start, end]) => top >= end || top + height <= start)
    )
    .sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0];
}

/** A loose arc, drawn twice like a pen going over it, with an open head. */
function arrow(note, from, tip) {
  const w = (n) => wobble(note.index * 13 + n);
  const [dx, dy] = [tip.x - from.x, tip.y - from.y];
  const bow = Math.min(18, Math.abs(dx) * 0.28) + w(1) * 3;
  const c1 = { x: from.x + dx * 0.3, y: from.y + dy * 0.1 - bow };
  const c2 = { x: from.x + dx * 0.72, y: from.y + dy * 0.8 - bow };
  for (const pass of [0, 1]) {
    const v = (n) => pass * w(n + 10) * 2.2;
    draw(
      note,
      `M ${from.x + v(1)} ${from.y + v(2)} C ${c1.x + v(3)} ${c1.y + v(4)} ` +
        `${c2.x + v(5)} ${c2.y + v(6)} ${tip.x} ${tip.y}`,
    );
  }
  const angle = Math.atan2(tip.y - c2.y, tip.x - c2.x) + Math.PI;
  for (const [turn, size] of [[0.48, 13], [-0.42, 12]]) {
    const a = angle + turn + w(size) * 0.06;
    const end = [tip.x + size * Math.cos(a), tip.y + size * Math.sin(a)];
    const mid = [
      tip.x + size * 0.5 * Math.cos(a + turn * 0.25),
      tip.y + size * 0.5 * Math.sin(a + turn * 0.25),
    ];
    draw(note, `M ${tip.x} ${tip.y} Q ${mid.join(" ")} ${end.join(" ")}`);
  }
}

/** Left and right end of the text on the line at `rect`. */
function line_extent(el, rect) {
  const range = document.createRange();
  range.selectNodeContents(el.closest("p, li, td, th, h2, h3, h4") ?? article);
  const middle = (rect.top + rect.bottom) / 2;
  const boxes = [...range.getClientRects()].filter((box) =>
    box.width > 0 && box.top < middle && box.bottom > middle
  );
  const bullet = el.closest("p, li")?.tagName === "LI" ? 24 : 0;
  return {
    left: Math.min(rect.left, ...boxes.map((box) => box.left)) - bullet,
    right: Math.max(rect.right, ...boxes.map((box) => box.right)),
  };
}

function layout() {
  // Turning a note into a button moves the text, so start over after each one.
  const collapsed = new Set();
  for (let misfit; (misfit = place(collapsed));) collapsed.add(misfit);
}

/** Returns the first note without a good spot, if any. */
function place(collapsed) {
  svg.replaceChildren();
  article.style.paddingBottom = "";
  for (const note of foldable) unfold(note, false);
  for (const { el, body } of notes) {
    el.classList.remove("aside");
    body.removeAttribute("style");
  }

  const base = article.getBoundingClientRect();
  const probe = [
    ...article.querySelectorAll(":scope > p, :scope > section > p"),
  ]
    .map((p) => p.getBoundingClientRect().right);
  const text_right = probe.length ? Math.max(...probe) : base.right;
  const page = document.documentElement.clientWidth;
  const room = {
    right: Math.min(MAX_WIDTH, page - text_right - GAP - 16),
    left: Math.min(MAX_WIDTH, base.left - GAP - 16),
  };
  const sides = ["right", "left"].filter((side) => room[side] >= MIN_WIDTH);
  if (!sides.length) return;
  const shown = notes.filter((note) => !collapsed.has(note));
  for (const { el } of shown) el.classList.add("aside");
  // The buttons may have moved the text.
  const { top: base_top, height: base_height } = article
    .getBoundingClientRect();

  // Tables, code and pictures may be wider than the text.
  const wide = [...article.querySelectorAll("table, figure, h1, h2, h3")]
    .map((el) => {
      const box = el.getBoundingClientRect();
      if (!/^H/.test(el.tagName)) return box;
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect();
    })
    .filter((box) => box.right > text_right + GAP / 2)
    .map((box) => [box.top - base_top - 12, box.bottom - base_top + 12]);
  const taken = { right: wide, left: [] };

  // First read every position, then write.
  const placed = shown.map((note) => {
    const words = phrase(note.el);
    const rects = [...(words ?? note.button).getClientRects()];
    const [first, last] = [rects[0], rects.at(-1)];
    if (!first) return {};
    return {
      note,
      words,
      first,
      last,
      // Notes inside tables point from the edge of the table.
      extent: {
        left: (note.el.closest("table")?.getBoundingClientRect() ??
          line_extent(note.el, first)).left,
        right: (note.el.closest("table")?.getBoundingClientRect() ??
          line_extent(note.el, last)).right,
      },
    };
  }).filter((it) => it.first);

  let bottom = 0;
  for (const { note, words, first, last, extent } of placed) {
    const options = sides.map((side) => {
      const anchor = side === "right" ? last : first;
      note.body.style.maxWidth = `${room[side]}px`;
      fold(note);
      const height = note.body.offsetHeight;
      const wanted = Math.max(0, anchor.top - base_top - 4);
      const top = free_spot(taken[side], wanted, height);
      const shift = Math.abs(top - wanted);
      // Prefer the margin that is closer to the words.
      const far = side === "right"
        ? text_right - anchor.right
        : anchor.left - base.left;
      const cost = shift + far / 20;
      return { side, anchor, height, top, shift, cost };
    }).filter((it) => it.shift <= MAX_SHIFT).sort((a, b) => a.cost - b.cost);
    if (!options.length) return note;
    const { side, anchor, height, top } = options[0];
    taken[side].push([top - 14, top + height + 14]);
    bottom = Math.max(bottom, top + height);

    const left = text_right - base.left + GAP;
    Object.assign(note.body.style, {
      maxWidth: `${room[side]}px`,
      top: `${top}px`,
      ...(side === "right"
        ? { left: `${left}px` }
        : { right: `${base.width + GAP}px` }),
    });
    fold(note);

    // A red stroke under the words, or under the last bit of text before the
    // note when nothing is emphasized.
    const under = anchor.bottom - base_top + 1;
    const x2 = anchor.right - base.left;
    const x1 = words ? anchor.left - base.left : Math.max(0, x2 - 36);
    const bend = under + 1 + wobble(note.index + 5) * 2;
    draw(
      note,
      `M ${x1} ${under} Q ${(x1 + x2) / 2} ${bend} ${x2} ${under}`,
      "words",
    );

    const middle = (anchor.top + anchor.bottom) / 2 - base_top;
    arrow(
      note,
      side === "right"
        ? { x: extent.right - base.left + 8, y: middle }
        : { x: extent.left - base.left - 8, y: middle },
      { x: side === "right" ? left - 8 : -GAP + 8, y: top + 13 },
    );
  }
  const extra = bottom - base_height;
  if (extra > 0) article.style.paddingBottom = `${extra + 16}px`;
}

let pending = 0;
function schedule() {
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(layout);
}
let size = "";
new ResizeObserver(() => {
  // Ignore the padding that `layout` itself adds.
  const padding = parseFloat(article.style.paddingBottom) || 0;
  const now = `${document.documentElement.clientWidth} ${article.clientWidth} ${
    Math.round(article.clientHeight - padding)
  }`;
  if (now === size) return;
  size = now;
  schedule();
}).observe(article);
addEventListener("resize", schedule);
document.fonts.ready.then(schedule);
document.fonts.addEventListener("loadingdone", schedule);
