// @ts-expect-error markdown-it's CommonJS declaration describes its ESM default export incorrectly.
import MarkdownIt from "markdown-it";
import { highlight } from "./highlight.ts";
import type { Discussant } from "./main.ts";
import {
  discussants_html,
  HtmlString,
  subtitle_html,
  time_html,
} from "./templates.tsx";

type Token = ReturnType<InstanceType<typeof MarkdownIt>["parse"]>[number];
type RenderCtx = {
  date?: Date;
  subtitle?: string;
  summary?: string;
  title?: string;
  ai?: Discussant[];
};
type TokenList = Token[] & { env?: Record<string, unknown> };

const md = new MarkdownIt({
  html: true,
  linkify: true,
  breaks: true,
  typographer: false,
});

// CommonMark does not treat `中文**“引号”**中文` as emphasis, because the
// delimiter sits between a letter and punctuation. Chinese has no spaces
// between words, so let `*` open after, and close before, a CJK character.
const cjk =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const InlineState = md.inline.State;
const scanDelims = InlineState.prototype.scanDelims;
InlineState.prototype.scanDelims = function (
  start: number,
  canSplitWord: boolean,
) {
  const result = scanDelims.call(this, start, canSplitWord);
  if (this.src[start] !== "*") return result;
  const before = this.src[start - 1] ?? " ";
  const after = this.src[start + result.length] ?? " ";
  if (cjk.test(before) && !/\s/.test(after)) result.can_open = true;
  if (cjk.test(after) && !/\s/.test(before)) result.can_close = true;
  return result;
};

md.core.ruler.after(
  "linkify",
  "ascii_linkify_end",
  (state: { tokens: Token[] }) => {
    for (const token of state.tokens) {
      for (const child of token.children ?? []) {
        if (child.type !== "link_open" || child.markup !== "linkify") continue;
        const textIndex = token.children!.indexOf(child) + 1;
        const text = token.children![textIndex];
        if (text.type !== "text") continue;
        let asciiLength = 0;
        while (
          asciiLength < text.content.length &&
          text.content.charCodeAt(asciiLength) <= 0x7f
        ) asciiLength++;
        if (asciiLength === text.content.length) continue;
        const match = text.content.slice(0, asciiLength);
        const remainder = text.content.slice(match.length);
        text.content = match;
        child.attrSet("href", child.attrGet("href")!.slice(0, match.length));
        token.children!.splice(textIndex + 2, 0, {
          ...text,
          content: remainder,
        });
      }
    }
  },
);

// Margin notes use Obsidian's footnote syntax: `words^[note]`, or `words[^id]`
// with `[^id]: note` on its own line. `content/js/notes.js` lays them out.
// An id like `ai2-1` is a note by the second AI in the front matter.
type NoteEnv = {
  notes?: Map<string, string>;
  in_note?: boolean;
  ai?: Discussant[];
};

md.block.ruler.before(
  "reference",
  "note_definition",
  (
    // deno-lint-ignore no-explicit-any
    state: any,
    start: number,
    end: number,
    silent: boolean,
  ) => {
    const line = (n: number): string =>
      state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n]);
    if (state.sCount[start] - state.blkIndent >= 4) return false;
    const match = line(start).match(/^\[\^([^\]\s]+)\]:\s*(.*)$/);
    if (!match) return false;
    if (silent) return true;
    const text = [match[2]];
    let next = start + 1;
    for (; next < end; next++) {
      if (/^\[\^[^\]\s]+\]:/.test(line(next))) break;
      if (state.isEmpty(next)) {
        // Indented paragraphs after a blank line still belong to the note.
        const after = state.skipEmptyLines(next);
        if (after >= end || state.sCount[after] - state.blkIndent < 2) break;
        next = after;
        text.push("");
      }
      text.push(line(next));
    }
    const env = state.env as NoteEnv;
    env.notes ??= new Map();
    if (!env.notes.has(match[1])) {
      env.notes.set(match[1], text.join("\n").trim());
    }
    state.line = next;
    return true;
  },
  { alt: ["paragraph", "reference"] },
);

md.inline.ruler.before(
  "link",
  "margin_note",
  // deno-lint-ignore no-explicit-any
  (state: any, silent: boolean) => {
    const env = state.env as NoteEnv;
    if (env.in_note) return false;
    const rest = state.src.slice(state.pos, state.posMax);
    let text: string | undefined;
    let end = -1;
    let id = "";
    if (rest.startsWith("^[")) {
      const close = md.helpers.parseLinkLabel(state, state.pos + 1);
      if (close < 0) return false;
      text = state.src.slice(state.pos + 2, close);
      end = close + 1;
    } else {
      const match = rest.match(/^\[\^([^\]\s]+)\]/);
      if (!match) return false;
      id = match[1];
      text = env.notes?.get(id);
      end = state.pos + match[0].length;
    }
    if (!text?.trim()) return false;
    if (!silent) {
      const token = state.push("margin_note", "", 0);
      token.info = id;
      env.in_note = true;
      // Notes live inside a paragraph, so lists become lines with bullets.
      const lines = text.trim().replace(/^[ \t]*[-*+][ \t]+/gm, "• ");
      token.content = md.renderInline(lines, env);
      env.in_note = false;
    }
    state.pos = end;
    return true;
  },
);

md.renderer.rules.margin_note = (
  tokens: Token[],
  idx: number,
  _options: typeof md.options,
  env: NoteEnv,
) => {
  const { content, info } = tokens[idx];
  const ai = env.ai?.[Number(info.match(/^ai(\d+)-\d+$/)?.[1]) - 1];
  const by = ai && escapeAttr([ai.role, ai.model].filter(Boolean).join(" · "));
  return `<span class="note"${ai ? ` style="--note: ${ai.color}"` : ""}>` +
    `<button type="button" aria-expanded="false" aria-label="${
      by ? `${by} 的边注` : "边注"
    }"></button>` +
    `<small class="note-body"><span class="note-paren">（</span>${
      by
        ? `<span class="note-text">${content}</span> <cite>—— ${by}</cite>`
        : content
    }<span class="note-paren">）</span></small></span>`;
};

const defaultImage = md.renderer.rules.image;
md.renderer.rules.image = (
  tokens: Token[],
  idx: number,
  options: typeof md.options,
  env: unknown,
  self: Parameters<typeof defaultImage>[4],
) => {
  const image = tokens[idx];
  let src = image.attrGet("src") ?? "";
  if (src.startsWith("../assets/")) src = `/assets/${src.slice(10)}`;
  try {
    src = decodeURI(src);
  } catch { /* Keep malformed URI text unchanged. */ }
  src = src.replaceAll(" ", "%20");
  if (/\.(?:mp4|webm|mov)$/i.test(src)) {
    // `![loop](a.mp4)` plays silently, like a GIF.
    const mode = image.content.trim() === "loop"
      ? "autoplay muted loop"
      : 'controls preload="metadata"';
    return `<video src="${escapeAttr(src)}" ${mode} playsinline></video>`;
  }
  image.attrSet("src", src);
  return defaultImage!(tokens, idx, options, env, self);
};

function protectImageSpaces(source: string): string {
  const protectedParts: string[] = [];
  const nul = String.fromCharCode(0);
  const placeholder = (part: string) =>
    `${nul}${protectedParts.push(part) - 1}${nul}`;
  const withProtectedCode = source
    .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, placeholder)
    .replace(/(`+)([\s\S]*?)\1/g, placeholder)
    .replace(/^( {4}[^\n]*(?:\n|$))+?/gm, placeholder)
    .replace(/(?<=\d)\*(?=\d)/g, "\\*");
  const normalized = withProtectedCode.replace(
    /!\[([^\]]*)\]\((<[^>]*>|[^)\s]*[^)]*?)\)/g,
    (_whole, alt: string, target: string) => {
      const wrapped = target.startsWith("<") && target.endsWith(">");
      const dest = wrapped ? target.slice(1, -1) : target;
      return `![${alt}](${
        wrapped
          ? `<${dest.replaceAll(" ", "%20")}>`
          : dest.replaceAll(" ", "%20")
      })`;
    },
  );
  return normalized.replace(
    new RegExp(`${nul}(\\d+)${nul}`, "g"),
    (_, index: string) => protectedParts[Number(index)],
  );
}

export function parse(source: string) {
  const env = {};
  const tokens = md.parse(protectImageSpaces(source), env) as TokenList;
  Object.defineProperty(tokens, "env", { value: env });
  return tokens;
}

function escapeAttr(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll(
    "<",
    "&lt;",
  ).replaceAll(">", "&gt;");
}

function plain(tokens: Token[]): string {
  return tokens.map((t) =>
    t.type === "text" || t.type === "code_inline"
      ? t.content
      : t.type === "softbreak" || t.type === "hardbreak"
      ? "\n"
      : t.children
      ? plain(t.children)
      : ""
  ).join("");
}

/** Not just a link, or a label such as `参考：`. */
function is_summary(text: string): boolean {
  const words = text.replace(/https?:\/\/\S+/g, "").trim();
  return words.length >= 6 && !/[:：]$/.test(words);
}

function slug(text: string): string {
  return text.replaceAll('"', "").replace(
    /[\][~!@#$%^&*(){}`,.<>\\|=+/?\s]+/g,
    " ",
  ).trim()
    .replace(/ +/g, "-");
}

export function render(tokens: Token[], ctx: RenderCtx): HtmlString {
  const env = (tokens as TokenList).env ?? {};
  env.ai = ctx.ai;
  let out = "";
  const sections: number[] = [];
  const ids = new Set<string>();
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    if (t.type === "heading_open") {
      const level = Number(t.tag.slice(1));
      const inline = tokens[i + 1];
      const text = plain(inline.children ?? []);
      const rendered = md.renderer.renderInline(
        inline.children ?? [],
        md.options,
        env,
      );
      if (level === 1) {
        ctx.title = text;
        out += ctx.date
          ? `<header>\n  <h1>${rendered}</h1>\n  ${
            subtitle_html(ctx.subtitle)
          }${time_html(ctx.date, "meta")}${
            discussants_html(ctx.ai)
          }\n</header>\n`
          : `<h1>${rendered}</h1>\n`;
      } else {
        while (sections.length && sections[sections.length - 1] >= level) {
          sections.pop();
          out += "</section>\n";
        }
        const base = slug(text);
        let id = base || "s";
        let count = 1;
        while (!base || ids.has(id)) {
          id = `${base || "s"}-${count++}`;
        }
        ids.add(id);
        sections.push(level);
        out += `<section id="${escapeAttr(id)}">\n<h${level}><a href="#${
          escapeAttr(id)
        }">${rendered}</a></h${level}>\n`;
      }
      i += 3;
      continue;
    }
    if (t.type === "paragraph_open") {
      const inline = tokens[i + 1];
      if (
        !t.hidden && inline.children?.length === 1 &&
        inline.children[0].type === "image"
      ) {
        out += `<figure>${
          md.renderer.renderInline(inline.children, md.options, env)
        }</figure>\n`;
      } else {
        if (!ctx.summary) {
          const text = plain(inline.children ?? []).trim();
          if (is_summary(text)) ctx.summary = text;
        }
        const rendered = md.renderer.renderInline(
          inline.children ?? [],
          md.options,
          env,
        );
        out += t.hidden ? rendered : `<p>${rendered}</p>\n`;
      }
      i += 3;
      continue;
    }
    if (t.type === "fence" || t.type === "code_block") {
      out += `<figure class="code-block">\n${
        highlight(t.content, t.info?.trim().split(/\s+/)[0]).value
      }\n</figure>\n`;
      i++;
      continue;
    }
    if (t.type === "blockquote_open") {
      let depth = 1, j = i + 1;
      for (; j < tokens.length && depth; j++) {
        if (tokens[j].type === "blockquote_open") depth++;
        if (tokens[j].type === "blockquote_close") depth--;
      }
      out += `<figure class="blockquote"><blockquote>${
        md.renderer.render(tokens.slice(i + 1, j - 1), md.options, env)
      }</blockquote></figure>\n`;
      i = j;
      continue;
    }
    out += md.renderer.render([t], md.options, env);
    i++;
  }
  while (sections.length) {
    sections.pop();
    out += "</section>\n";
  }
  return new HtmlString(out);
}
