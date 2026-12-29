import type { Post } from "./main.ts";
import {
  diary_years,
  DiaryYear,
  feed_xml,
  html_ugly,
  HtmlString,
  PostList,
  sitemap_xml,
} from "./templates.tsx";

function post(year: number, title: string, tag: string): Post {
  return {
    year,
    month: 1,
    day: 2,
    slug: title,
    date: new Date(Date.UTC(year, 0, 2)),
    title,
    subtitle: "",
    path: `/${year}/01/02/${title}.html`,
    src: "",
    content: new HtmlString(""),
    summary: title,
    tags: [tag],
  };
}

Deno.test("diary entries are only listed in the archive of their year", () => {
  const posts = [
    post(2027, "20270102", "日记"),
    post(2026, "article", "学"),
    post(2026, "20260102", "日记"),
  ];
  const years = diary_years(posts);
  const home = html_ugly(PostList({ posts }));
  const archive = html_ugly(DiaryYear({ year: 2026, years }));
  const expected: [string, string, boolean][] = [
    [home, "article.html", true],
    [home, "20270102", false],
    [home, "20260102", false],
    [home, 'href="/diary/2026.html"', true],
    [home, 'href="/diary/2027.html"', true],
    [archive, "20260102.html", true],
    [archive, "20270102", false],
    [archive, "article", false],
    [archive, 'href="/diary/2027.html"', true],
    [feed_xml(posts), "20260102", false],
    [feed_xml(posts), "article", true],
    [sitemap_xml(posts), "/diary/2027.html", true],
  ];
  for (const [html, text, present] of expected) {
    if (html.includes(text) !== present) {
      throw new Error(
        `${present ? "Missing" : "Unexpected"} ${text}:\n${html}`,
      );
    }
  }
});
