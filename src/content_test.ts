import { post_source } from "./main.ts";

const imagePattern = /!\[[^\]]*\]\((?:<([^>]+)>|([^)]*))\)/g;

async function postFiles(): Promise<string[]> {
  const files: string[] = [];
  for await (const entry of Deno.readDir("content/posts")) {
    if (entry.isFile && /\.(?:md|dj)$/.test(entry.name)) {
      files.push(`content/posts/${entry.name}`);
    }
  }
  return files;
}

Deno.test("post front matter specifies Typora image directory", async () => {
  for (
    const path of (await postFiles()).filter((path) =>
      path.endsWith(".md") && !path.endsWith("2026-09-04-ctm.md")
    )
  ) {
    const source = await Deno.readTextFile(path);
    if (
      !/^---\r?\n[\s\S]*^typora-copy-images-to: \.\.\/assets\r?\n[\s\S]*^---/m
        .test(source)
    ) {
      throw new Error(`${path}: missing typora-copy-images-to`);
    }
  }
});

Deno.test("post_source preserves single-line and list tags", async () => {
  const single = await Deno.readTextFile(
    "content/posts/2026-09-03-x.md",
  );
  const list =
    `---\ntags:\n  - Language\n  - Learning\ntypora-copy-images-to: ../assets\n---\n\n# title\n`;
  if (post_source(single).tags.join("\0") !== "知识体系") {
    throw new Error("single-line tags changed");
  }
  if (post_source(list).tags.join("\0") !== "Language\0Learning") {
    throw new Error("list tags changed");
  }
});

Deno.test("post images use repository assets", async () => {
  for (
    const path of (await postFiles()).filter((path) =>
      !path.endsWith("2026-09-04-ctm.md")
    )
  ) {
    const source = await Deno.readTextFile(path);
    for (const match of source.matchAll(imagePattern)) {
      const target = match[1] ?? match[2];
      if (/^(?:\/Users\/|file:|~)/.test(target)) {
        throw new Error(`${path}: image target must not be local: ${target}`);
      }
      if (target.startsWith("../assets/")) {
        const relativePath = decodeURIComponent(
          target.slice("../assets/".length),
        );
        const assetPath = `content/assets/${relativePath}`;
        try {
          const info = await Deno.stat(assetPath);
          if (!info.isFile) throw new Error("not a file");
        } catch {
          throw new Error(`${path}: missing image asset ${assetPath}`);
        }
      }
    }
  }
});
