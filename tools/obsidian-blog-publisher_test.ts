import { post_source, render_post } from "../src/main.ts";

// Obsidian loads the plugin as one CommonJS file; so does this test.
const code = await Deno.readTextFile(
  new URL("./obsidian-blog-publisher/main.js", import.meta.url),
);
const obsidian = new Proxy({}, { get: () => class {} });
const loaded = { exports: {} as Record<string, unknown> };
new Function("require", "module", code)(() => obsidian, loaded);

type Note = { quote: string; note: string };
type Speaker = { role: string; model: string; color: string; notes: Note[] };
const { insertNotes, noteEdit, parseNotes, postPath, setTitle, stripNotes } =
  loaded.exports as {
    noteEdit(line: string, from: number, to: number): {
      from?: number;
      to?: number;
      text?: string;
      cursor: number;
    };
    postPath(name: string): string;
    setTitle(source: string, title: string): string;
    insertNotes(
      source: string,
      speakers: Speaker[],
    ): { source: string; missed: number };
    parseNotes(reply: string, count: number): Note[];
    stripNotes(source: string): string;
  };

function equal(actual: unknown, expected: unknown) {
  const [a, b] = [actual, expected].map((it) => JSON.stringify(it, null, 1));
  if (a !== b) throw new Error(`Expected ${b}\ngot ${a}`);
}

function speaker(role: string, ...quotes: string[]): Speaker {
  return {
    role,
    model: "M",
    color: "b45309",
    notes: quotes.map((quote) => ({ quote, note: `评 ${quote}` })),
  };
}

function has(text: string, part: string) {
  if (!text.includes(part)) throw new Error(`Missing ${part}:\n${text}`);
}

const article = `---
subtitle: s
tags:
  - 思
---

# 标题就是一句话

学习的**本质是压缩信息**，不是记忆。

- 见 [官方的文档页面](https://a.b/c) 说明

\`\`\`js
const only_in_code = 1;
\`\`\`

我自己写的话^[我的边注内容]结束。带[^my]脚注。

[^my]: 自己的脚注定义
`;

Deno.test("AI notes land behind their quotes and can be removed", () => {
  const { source, missed } = insertNotes(article, [
    speaker("批判者", "不是记忆", "学习的本质是压缩", "const only_in_code"),
    speaker("没说到", "文章里没有的句子"),
    speaker(
      "延伸者",
      "官方的文档",
      "标题就是一句话",
      "自己的脚注定义",
      "不是 记忆",
    ),
  ]);
  equal(missed, 4);
  has(source, "学习的**本质是压缩信息**[^ai1-2]，不是记忆[^ai1-1][^ai2-2]。");
  has(source, "[官方的文档页面](https://a.b/c)[^ai2-1] 说明");
  has(source, 'ai:\n  - "批判者 | M | b45309"\n  - "延伸者 | M | b45309"\n---');
  equal(stripNotes(source), article);
  // Asking again replaces the earlier notes.
  equal(
    insertNotes(source, [speaker("批判者", "不是记忆")]),
    insertNotes(article, [speaker("批判者", "不是记忆")]),
  );

  const { body, ai } = post_source(source);
  const html = render_post("a.md", body, { ai }).value;
  equal(ai.map((it) => it.role), ["批判者", "延伸者"]);
  equal(html.match(/<cite>/g)?.length, 4);
  equal(html.includes("[^ai"), false);
});

Deno.test("removing AI notes leaves other articles alone", async () => {
  equal(stripNotes(article), article);
  for await (const { name } of Deno.readDir("content/posts")) {
    const source = await Deno.readTextFile(`content/posts/${name}`);
    if (!/^ai:/m.test(source)) equal(stripNotes(source), source);
  }
  equal(
    stripNotes(
      "# T\n\n甲[^ai1-1]\n\n[^ai1-1]: 一\n\n    二\n\n[^ai1-2]: 三\n我的后文\n",
    ),
    "# T\n\n甲\n\n我的后文\n",
  );
});

Deno.test("an article without front matter gets one, and loses it again", () => {
  const { source } = insertNotes("# T\n\n一句普通的话。\n", [
    speaker("批判者", "一句普通的话。"),
  ]);
  equal(post_source(source).ai.length, 1);
  equal(stripNotes(source), "# T\n\n一句普通的话。\n");
});

Deno.test("notes cannot bring HTML or extra paragraphs", () => {
  const { source } = insertNotes("# T\n\n一句普通的话。\n", [{
    ...speaker("甲"),
    notes: [{
      quote: "一句普通的话",
      note: "a\n\n# b <script>x</script> `<b>`",
    }],
  }]);
  const html = render_post("a.md", post_source(source).body, {}).value;
  equal(html.includes("<script>"), false);
  equal(html.includes("<h1># b"), false);
  has(html, "a # b &lt;script&gt;x&lt;/script&gt; <code>&lt;b&gt;</code>");
});

Deno.test("replies may be wrapped in other text", () => {
  const note = { quote: "q", note: "n" };
  const json = JSON.stringify([note, { quote: 1 }, note, note]);
  equal(
    parseNotes(`<think>[1]</think>好的：\n\`\`\`json\n${json}\n\`\`\``, 2),
    [
      note,
      note,
    ],
  );
  equal(parseNotes("[]", 2), []);
});

/** `<` and `>` mark the selection, `|` the cursor. */
function add_note(marked: string): string {
  const from = marked.indexOf("<");
  const to = marked.indexOf(">") - 1;
  const line = marked.replace(/[<>]/g, "");
  const edit = noteEdit(line, from, to);
  const result = edit.text === undefined
    ? line
    : line.slice(0, edit.from) + edit.text + line.slice(edit.to);
  return `${result.slice(0, edit.cursor)}|${result.slice(edit.cursor)}`;
}

Deno.test("the margin note shortcut puts the cursor into the note", () => {
  for (
    const [before, after] of [
      ["甲<>乙", "甲^[|]乙"],
      ["甲<重点 >乙", "甲**重点**^[|] 乙"],
      ["甲**<重点>**乙", "甲**重点**^[|]乙"],
      ["甲<**重点**>乙", "甲**重点**^[|]乙"],
      ["见<[a](/b)>", "见[a](/b)^[|]"],
      ["甲^[已经写<>]乙", "甲^[已经写]|乙"],
      ["<>", "^[|]"],
    ]
  ) equal(add_note(before), after);
});

Deno.test("titles are replaced outside of code, or added", () => {
  equal(
    setTitle("---\ntags: 学\n---\n\n```sh\n# no\n```\n# Old\n\n# B\n", "$& 新"),
    "---\ntags: 学\n---\n\n```sh\n# no\n```\n# $& 新\n\n# B\n",
  );
  equal(
    setTitle("---\ntags: 学\n---\n\n正文\n", "新"),
    "---\ntags: 学\n---\n\n# 新\n\n正文\n",
  );
  equal(postPath("2026-09-04-ctm.md"), "/2026/09/04/ctm.html");
});
