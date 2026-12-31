/** @jsx h */
/** @jsxFrag Fragment */
// deno-lint-ignore-file no-explicit-any
import { escapeHtml, h, Raw, render, VNode } from "./tsx.ts";
import type { Discussant, Post as PostData } from "./main.ts";
import { FeedEntry as FeedEntryData } from "./blogroll.ts";

const site_url = "https://gongjiyang.github.io";
const site_name = "GongJiYang";
const author_name = "極";
const blurb = "GongJiYang's Arts&Crafts";

// Home page order of the tags, from abstract to concrete; see README.md.
const tag_order = [..."道理势法术技器学思"];

function compare_tags(left: string, right: string): number {
  const rank = (tag: string) =>
    tag_order.includes(tag) ? tag_order.indexOf(tag) : tag_order.length;
  return rank(left) - rank(right) || left.localeCompare(right);
}

export function html_ugly(node: VNode, doctype = "<!DOCTYPE html>"): string {
  return `${doctype}\n${render(node)}`;
}

function Fonts() {
  const style = `
  @font-face {
    font-family: 'JetBrains Mono'; src: url('/css/JetBrainsMono-400-Normal.woff2') format('woff2');
    font-weight: 400; font-style: normal;
  }
  @font-face {
    font-family: 'JetBrains Mono'; src: url('/css/JetBrainsMono-700-Normal.woff2') format('woff2');
    font-weight: 700; font-style: normal;
  }
  @font-face {
    font-family: 'EB Garamond'; src: url('/css/EBGaramond-400-Normal.woff2') format('woff2');
    font-weight: 400; font-style: normal;
  }
  @font-face {
    font-family: 'EB Garamond'; src: url('/css/EBGaramond-400-Italic.woff2') format('woff2');
    font-weight: 400; font-style: italic;
  }
  @font-face {
    font-family: 'EB Garamond'; src: url('/css/EBGaramond-700-Normal.woff2') format('woff2');
    font-weight: 700; font-style: normal;
  }
  @font-face {
    font-family: 'EB Garamond'; src: url('/css/EBGaramond-700-Italic.woff2') format('woff2');
    font-weight: 700; font-style: italic;
  }
`;
  return (
    <style>
      <Raw unsafe={style} />
    </style>
  );
}

// Browsers that support this load a page as soon as its link is hovered.
const prerender = JSON.stringify({
  prerender: [{ where: { href_matches: "/*.html" }, eagerness: "moderate" }],
});

function Base(
  { children, src, title, path, description, extra_css, published, image }: {
    children?: VNode[];
    src: string;
    title: string;
    description: string;
    path: string;
    extra_css?: string;
    published?: Date;
    image?: string;
  },
) {
  return (
    <html lang="zh-CN">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <meta name="description" content={description} />
        <meta property="og:site_name" content={site_name} />
        <meta property="og:type" content={published ? "article" : "website"} />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={`${site_url}${path}`} />
        {image && <meta property="og:image" content={`${site_url}${image}`} />}
        {published && (
          <meta
            property="article:published_time"
            content={yyyy_mm_dd(published)}
          />
        )}
        <meta
          name="twitter:card"
          content={image ? "summary_large_image" : "summary"}
        />
        <link rel="icon" href="/favicon.png" type="image/png" />
        <link rel="canonical" href={`${site_url}${path}`} />
        <link
          rel="alternate"
          type="application/rss+xml"
          title={site_name}
          href={`${site_url}/feed.xml`}
        />
        <Fonts />
        <link rel="stylesheet" href="/css/fonts.css" />
        <link rel="stylesheet" href="/css/main.css" />
        <script src="/js/transition.js" />
        <script type="speculationrules">
          <Raw unsafe={prerender} />
        </script>
        {extra_css && <link rel="stylesheet" href={`/css/${extra_css}`} />}
      </head>
      <body>
        <header>
          <nav>
            <a class="title" href="/">{site_name}</a>
            <a href="/about.html">About</a>
            <a href="/links.html">Links</a>
            <a href="/blogroll.html">Blogroll</a>
          </nav>
        </header>

        <main>
          {children}
        </main>

        <footer>
          <p>
            <a
              href={`https://github.com/GongJiYang/GongJiYang.github.io/edit/main${src}`}
            >
              Fix typo
            </a>

            <a href="/feed.xml">
              <FooterIcon name="rss" />
              Subscribe
            </a>

            <a href="/">All posts</a>

            <a href="https://github.com/GongJiYang">
              <FooterIcon name="github" />
              {site_name}
            </a>
          </p>
        </footer>
      </body>
    </html>
  );
}

function FooterIcon({ name }: { name: string }) {
  return (
    <svg>
      <use href={`/assets/icons.svg#${name}`} />
    </svg>
  );
}

export function Page(name: string, content: HtmlString) {
  return (
    <Base
      path={`/${name}.html`}
      title={site_name}
      description={blurb}
      src={`/content/${name}.dj`}
      extra_css={name === "resume" ? "resume.css" : undefined}
    >
      <Raw unsafe={content.value} />
    </Base>
  );
}

const diary_tag = "日记";

/** Diary entries only show up in the archive page of their year. */
export function is_diary(post: PostData): boolean {
  return post.tags.includes(diary_tag);
}

export function diary_years(posts: PostData[]): Map<number, PostData[]> {
  return Map.groupBy(posts.filter(is_diary), (post) => post.year);
}

function diary_path(year: number): string {
  return `/diary/${year}.html`;
}

export function DiaryYear(
  { year, years }: { year: number; years: Map<number, PostData[]> },
) {
  const title = `${year} ${diary_tag}`;
  return (
    <Base
      path={diary_path(year)}
      title={title}
      description={title}
      src="/src/templates.tsx"
    >
      <h1>{title}</h1>
      <ul class="post-list">
        {(years.get(year) ?? []).map((post) => <PostListItem post={post} />)}
      </ul>
      {years.size > 1 && (
        <p class="diary-years">
          {[...years.keys()].filter((it) => it !== year).map((it) => (
            <a href={diary_path(it)}>{it}</a>
          ))}
        </p>
      )}
    </Base>
  );
}

function PostListItem({ post }: { post: PostData }) {
  return (
    <li>
      <Time className="meta" date={post.date} />
      <h2>
        <a href={post.path}>{post.title}</a>
      </h2>
      {post.subtitle && <p class="subtitle">{post.subtitle}</p>}
    </li>
  );
}

export function PostList({ posts: all_posts }: { posts: PostData[] }) {
  const posts = all_posts.filter((post) => !is_diary(post));
  const years = diary_years(all_posts);
  const list_items = posts.map((post) => <PostListItem post={post} />);

  const posts_by_tag = new Map<string, PostData[]>();
  for (const post of posts) {
    for (const tag of post.tags.length ? post.tags : ["Untagged"]) {
      const tagged_posts = posts_by_tag.get(tag) ?? [];
      tagged_posts.push(post);
      posts_by_tag.set(tag, tagged_posts);
    }
  }
  const tag_groups = [...posts_by_tag.entries()]
    .sort(([left], [right]) => compare_tags(left, right))
    .map(([tag, tagged_posts]) => (
      <section class="tag-group" id={`tag-${encodeURIComponent(tag)}`}>
        <h2>#{tag}</h2>
        <ul>
          {tagged_posts.map((post) => (
            <li>
              <a href={post.path}>{post.title}</a>
            </li>
          ))}
        </ul>
      </section>
    ));
  if (years.size) {
    tag_groups.push(
      <section class="tag-group" id={`tag-${encodeURIComponent(diary_tag)}`}>
        <h2>#{diary_tag}</h2>
        <ul>
          {[...years].map(([year, entries]) => (
            <li>
              <a href={diary_path(year)}>{year}</a> ({entries.length})
            </li>
          ))}
        </ul>
      </section>,
    );
  }

  return (
    <Base
      path=""
      title={site_name}
      description={blurb}
      src="/src/templates.tsx"
    >
      <ul class="post-list">
        {list_items}
      </ul>
      <section class="tag-index" aria-labelledby="tag-index-title">
        <h1 id="tag-index-title">Tags</h1>
        <div class="tag-groups">{tag_groups}</div>
      </section>
    </Base>
  );
}

export function Post({ post }: { post: PostData }) {
  return (
    <Base
      src={post.src}
      title={post.title}
      description={post.summary}
      published={post.date}
      image={post.content.value.match(/<img[^>]*\ssrc="(\/assets\/[^"]+)"/)
        ?.[1]}
      path={post.path}
    >
      <article>
        <Raw unsafe={post.content.value} />
      </article>
      {post.content.value.includes('class="note"') &&
        <script type="module" src="/js/notes.js" />}
      {is_diary(post) && (
        <p class="diary-years">
          <a href={diary_path(post.year)}>{post.year} {diary_tag}</a>
        </p>
      )}
    </Base>
  );
}

export function BlogRoll({ posts }: { posts: FeedEntryData[] }) {
  function domain(url: string): string {
    return new URL(url).host;
  }

  const list_items = posts.map((post) => (
    <li>
      <span class="meta">
        <Time date={post.date} />, {domain(post.url)}
      </span>
      <h2>
        <a href={post.url}>{post.title}</a>
      </h2>
    </li>
  ));

  return (
    <Base
      path="/blogroll.html"
      title={site_name}
      description={blurb}
      src="/src/templates.tsx"
    >
      <ul class="post-list">
        {list_items}
      </ul>
    </Base>
  );
}

function Time(
  { date, className = undefined }: { date: Date; className?: string },
) {
  const human = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const machine = yyyy_mm_dd(date);
  return <time class={className} datetime={machine}>{human}</time>;
}
function yyyy_mm_dd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function time_html(date: Date, className: string) {
  return render(<Time date={date} className={className} />);
}

/** Goes below the title in the article header; empty without a subtitle. */
export function subtitle_html(subtitle?: string): string {
  return subtitle ? render(<p class="subtitle">{subtitle}</p>) : "";
}

/** Which AIs wrote margin notes, and in which role; empty without any. */
export function discussants_html(ai: Discussant[] = []): string {
  if (!ai.length) return "";
  return render(
    <p class="discussants">
      AI 讨论：
      {ai.map(({ role, model, color }) => (
        <span style={`--note: ${color}`}>
          {[role, model].filter(Boolean).join(" · ")}
        </span>
      ))}
    </p>,
  );
}

export function Redirect({ path }: { path: string }) {
  return (
    <html lang="en-US">
      <meta charset="utf-8" />
      <title>Redirecting…</title>
      <link rel="canonical" href={path} />
      <script>
        <Raw unsafe={`location="${path}"`} />
      </script>
      <meta http-equiv="refresh" content={`0; url=${path}`} />
      <meta name="robots" content="noindex" />
      <h1>Redirecting…</h1>
      <a href={path}>Click here if you are not redirected.</a>
    </html>
  );
}

export function sitemap_xml(posts: PostData[]): string {
  const paths = [
    "/",
    "/about.html",
    "/links.html",
    "/blogroll.html",
    ...[...diary_years(posts).keys()].map(diary_path),
    ...posts.map((post) => post.path),
  ];
  return html_ugly(
    <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      {paths.map((path) => (
        <url>
          <loc>{site_url + path}</loc>
        </url>
      ))}
    </urlset>,
    `<?xml version="1.0" encoding="utf-8"?>`,
  );
}

export function feed_xml(posts: PostData[]): string {
  return html_ugly(
    Feed({ posts }),
    `<?xml version="1.0" encoding="utf-8"?>`,
  );
}

function Feed({ posts }: { posts: PostData[] }) {
  const entries = posts.filter((post) => !is_diary(post)).slice(0, 10).map((
    post,
  ) => FeedEntry({ post }));

  return (
    <feed xmlns="http://www.w3.org/2005/Atom">
      <link
        href={`${site_url}/feed.xml`}
        rel="self"
        type="application/atom+xml"
      />
      <link href={site_url} rel="alternate" type="text/html" />
      <updated>{new Date().toISOString()}</updated>
      <id>{`${site_url}/feed.xml`}</id>
      <title type="html">{site_name}</title>
      <subtitle>{blurb}</subtitle>
      <author>
        <name>{author_name}</name>
      </author>
      {entries}
    </feed>
  );
}

function FeedEntry({ post }: { post: PostData }) {
  return (
    <entry>
      <title type="text">{post.title}</title>
      <link
        href={`${site_url}${post.path}`}
        rel="alternate"
        type="text/html"
        title={post.title}
      />
      <published>{yyyy_mm_dd(post.date)}T00:00:00+00:00</published>
      <updated>{yyyy_mm_dd(post.date)}T00:00:00+00:00</updated>
      <id>{`${site_url}${post.path.replace(".html", "")}`}</id>
      <author>
        <name>{author_name}</name>
      </author>
      <summary type="html">
        <Raw unsafe={`<![CDATA[${post.summary}]]>`} />
      </summary>
      <content type="html" xml:base={`${site_url}${post.path}`}>
        <Raw unsafe={`<![CDATA[${post.content.value}]]>`} />
      </content>
    </entry>
  );
}

export function html(
  strings: ArrayLike<string>,
  ...values: any[]
): HtmlString {
  function content(value: any): string[] {
    if (value === undefined) return [];
    if (value instanceof HtmlString) return [value.value];
    if (Array.isArray(value)) return value.flatMap(content);
    return [escapeHtml(value)];
  }
  return new HtmlString(
    String.raw({ raw: strings }, ...values.map((it) => content(it).join(""))),
  );
}

export class HtmlString {
  constructor(public value: string) {
  }
  push(other: HtmlString) {
    this.value = `${this.value}\n${other.value}`;
  }
}
