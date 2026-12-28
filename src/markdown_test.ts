import { parse, render } from "./markdown.ts";
import { render_post } from "./main.ts";

function check(html: string, substring: string, present = true) {
  if (html.includes(substring) !== present) {
    throw new Error(
      `${present ? "Missing" : "Unexpected"} ${substring}:\n${html}`,
    );
  }
}

Deno.test("post renderer selects Markdown by extension", () => {
  const html = render_post("post.md", "a **b**", {}).value;
  check(html, "<strong>b</strong>");
  check(html, "<strong><strong>", false);
});

Deno.test("post renderer preserves Djot by extension", () => {
  check(render_post("post.dj", "a *b*", {}).value, "<strong>b</strong>");
});

Deno.test("bold is rendered once", () => {
  const html = render(parse("a **b** c"), {}).value;
  check(html, "<strong>b</strong>");
  check(html, "<strong><strong>", false);
});

Deno.test("bare URLs preserve underscores", () => {
  const html = render(parse("https://x.com/a_b_c"), {}).value;
  check(html, '<a href="https://x.com/a_b_c">');
  check(html, "<em>", false);
});

Deno.test("single newlines become breaks", () => {
  check(render(parse("line one\nline two"), {}).value, "<br>");
});

Deno.test("title, date and first paragraph metadata", () => {
  const ctx = {
    date: new Date(Date.UTC(2026, 11, 14)),
    title: "",
    summary: "",
  };
  const html = render(parse("# T\n\npara one\n\npara two"), ctx).value;
  check(html, "<header>");
  check(html, "<h1>T</h1>");
  check(html, '<time class="meta" datetime="2026-12-14">');
  if (ctx.title !== "T" || ctx.summary !== "para one") {
    throw new Error(JSON.stringify(ctx));
  }
});

Deno.test("subtitle is escaped and shown between title and date", () => {
  const date = new Date(Date.UTC(2026, 11, 14));
  for (const path of ["post.md", "post.dj"]) {
    const html = render_post(path, "# T\n\ntext", { date, subtitle: "a < b" })
      .value;
    if (!/<\/h1>\s*<p class="subtitle">a &lt; b<\/p>\s*<time/.test(html)) {
      throw new Error(`${path}:\n${html}`);
    }
    check(render_post(path, "# T", { date }).value, "subtitle", false);
  }
});

Deno.test("nested sections close before the next peer heading", () => {
  const html = render(
    parse("## Hello, World!\n\ntext\n\n### Sub 2.1\n\nx\n\n## 提问 (AI)\n\ny"),
    {},
  ).value;
  check(html, '<section id="Hello-World">');
  check(html, '<h2><a href="#Hello-World">Hello, World!</a></h2>');
  check(html, '<section id="Sub-2-1">');
  check(html, '<section id="提问-AI">');
  if (
    (html.match(/<section\b/g) ?? []).length !== 3 ||
    (html.match(/<\/section>/g) ?? []).length !== 3 ||
    !/<\/section>\s*<\/section>\s*<section id="提问-AI">/.test(html)
  ) {
    throw new Error(html);
  }
});

Deno.test("standalone images keep their alt text", () => {
  const html = render(parse("![截屏 a](../assets/x.png)"), {}).value;
  check(html, 'alt="截屏 a"');
});

Deno.test("standalone images become figures with asset paths", () => {
  const html = render(parse("![a](../assets/x.png)"), {}).value;
  check(html, "<figure>");
  check(html, 'src="/assets/x.png"');
});

Deno.test("images in list items are not wrapped in figures", () => {
  const html = render(parse("- ![b](../assets/y.png)\n- c"), {}).value;
  check(html, "<figure>", false);
  check(html, 'src="/assets/y.png"');
});

Deno.test("image destinations accept spaces with or without angle brackets", () => {
  for (
    const source of [
      "![a](../assets/截屏 1.png)",
      "![a](<../assets/截屏 1.png>)",
    ]
  ) {
    const html = render(parse(source), {}).value;
    check(html, "<figure>");
    check(html, 'src="/assets/截屏%201.png"');
  }
});

Deno.test("fenced code uses the existing highlighter", () => {
  const html = render(parse("```go\nfmt.Println(1)\n```"), {}).value;
  check(html, '<figure class="code-block">');
  check(html, '<span class="line">');
});

Deno.test("blockquotes keep the figure wrapper", () => {
  const html = render(parse("> quote"), {}).value;
  check(html, '<figure class="blockquote">');
  check(html, "<blockquote>");
});

Deno.test("intraword punctuation does not create emphasis", () => {
  check(render(parse("a_b_c 和 2*3*4"), {}).value, "<em>", false);
});

Deno.test("image normalization leaves code untouched", () => {
  const source = "![a](../assets/截屏 1.png)";
  for (
    const code of [
      `\`${source}\``,
      `\`\`\`text\n${source}\n\`\`\``,
      `    ${source}`,
    ]
  ) {
    const html = render(parse(code), {}).value;
    check(html, "截屏 1.png");
    check(html, "截屏%201.png", false);
  }
});

Deno.test("multiplication remains untouched in code", () => {
  const html = render(parse("```c\nx = 2*3*4;\n```\n\n`2*3*4`"), {}).value;
  check(html, "\\*", false);
  check(html, "<code>2*3*4</code>");
});

Deno.test("tight lists omit paragraph tags", () => {
  check(render(parse("- a\n- b"), {}).value, "<p>", false);
});

Deno.test("asset paths are normalized for inline and list images", () => {
  for (
    const source of [
      "- ![a](../assets/x.png)",
      "文字 ![a](../assets/x.png) 文字",
    ]
  ) {
    check(render(parse(source), {}).value, 'src="/assets/x.png"');
  }
});

Deno.test("reference links render using document definitions", () => {
  check(
    render(parse("见[文档][1]\n\n[1]: https://x.com"), {}).value,
    '<a href="https://x.com">文档</a>',
  );
});

Deno.test("malformed percent escapes in image paths do not throw", () => {
  render(parse("![a](../assets/100%.png)"), {});
});

Deno.test("heading IDs follow Djot slugging", () => {
  const html = render(
    parse(
      [
        "## 一、使用原则",
        "## Chapter 3: Io",
        "## Io 的 Future 到底是什么？",
        "## 4 投标模板（控制在 150 词以内）",
        "## 《Do Things That Don't Scale》",
        "## Hello, World!",
        "### Sub 2.1",
        "## A",
        "## A",
      ].join("\n\n"),
    ),
    {},
  ).value;
  for (
    const id of [
      "一、使用原则",
      "Chapter-3:-Io",
      "Io-的-Future-到底是什么？",
      "4-投标模板（控制在-150-词以内）",
      "《Do-Things-That-Don't-Scale》",
      "Hello-World",
      "Sub-2-1",
      "A",
      "A-1",
    ]
  ) check(html, `<section id="${id}">`);
});

Deno.test("linkified URLs stop before non-ASCII text", () => {
  const html = render(
    parse("开发一个专属的https://github.com/GongJiYang/xuegen学习agent,其实"),
    {},
  ).value;
  check(
    html,
    '<a href="https://github.com/GongJiYang/xuegen">https://github.com/GongJiYang/xuegen</a>学习agent',
  );
});

Deno.test("heading IDs omit double quotes but preserve apostrophes", () => {
  const html = render(
    parse(
      '## 3 关于"用 AI 做"这件事怎么说\n\n## 第二类：针对开发者的"面试投毒"\n\n## Don\'t',
    ),
    {},
  ).value;
  check(html, '<section id="3-关于用-AI-做这件事怎么说">');
  check(html, '<section id="第二类：针对开发者的面试投毒">');
  check(html, '<section id="Don\'t">');
});

Deno.test("heading IDs are unique and metadata uses plain text", () => {
  const ctx = { title: "", summary: "" };
  const html = render(
    parse(
      "# **Title**\n\n![a](x.png)\n\nA **bold** `word`\n\n## Hi\n\n## Hi\n\n## Hi-1\n\n## Hi",
    ),
    ctx,
  ).value;
  for (const id of ["Hi", "Hi-1", "Hi-1-1", "Hi-2"]) {
    check(html, `<section id="${id}">`);
  }
  if (ctx.title !== "Title" || ctx.summary !== "A bold word") {
    throw new Error(JSON.stringify(ctx));
  }
});

Deno.test("emphasis works next to CJK text and punctuation", () => {
  const html = (source: string) => render(parse(source), {}).value;
  for (
    const [source, expected] of [
      ["本质是**“计算（How）”**的", "本质是<strong>“计算（How）”</strong>的"],
      ["于**等价（Eq）**的结果", "于<strong>等价（Eq）</strong>的结果"],
      ["a **b** c", "a <strong>b</strong> c"],
    ]
  ) {
    const actual = html(source);
    if (!actual.includes(expected)) throw new Error(actual);
  }
  if (html("乘 2 ** 3 ** 4").includes("<strong>")) {
    throw new Error("spaced asterisks must stay literal");
  }
});
