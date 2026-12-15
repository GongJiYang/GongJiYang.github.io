import { localize_images } from "./localize-images.ts";

const assert = (condition: boolean, message: string) => {
  if (!condition) throw new Error(message);
};

Deno.test("localizes local image paths and preserves unrelated content", async () => {
  const dir = await Deno.makeTempDir();
  const posts = `${dir}/posts`;
  const assets = `${dir}/assets`;
  const local = `${dir}/本机图片`;
  await Deno.mkdir(posts);
  await Deno.mkdir(assets);
  await Deno.mkdir(local);
  const post = `${posts}/sample.md`;
  const image = `${local}/截图 a.png`;
  await Deno.writeFile(image, new TextEncoder().encode("image"));
  const source =
    `![截屏 a](<${image}>)\n![again](<${image}>)\n![angle](<${image}>)\n![file](file://${
      image.replaceAll(" ", "%20")
    })\n<img src="${image}">\n\n\`\`\`md\n![x](${image})\n\`\`\`\n\n\`![inline](${image})\`\n![web](https://example.com/a.png)\n![old](../assets/old.png)\n`;
  await Deno.writeTextFile(post, source);
  const copied = await localize_images(post, assets);
  assert(copied.length === 1, "one unique source should be copied once");
  assert(copied[0].endsWith("sample-1.png"), "expected article-based filename");
  const result = await Deno.readTextFile(post);
  assert(
    (result.match(/\.\.\/assets\/sample-1\.png/g) ?? []).length === 5,
    "all supported occurrences should be rewritten",
  );
  assert(
    result.includes(`\`\`\`md\n![x](${image})`),
    "fenced code should remain untouched",
  );
  assert(
    result.includes(`\`![inline](${image})\``),
    "inline code should remain untouched",
  );
  assert(
    result.includes("![web](https://example.com/a.png)"),
    "remote URL should remain untouched",
  );
  assert(
    result.includes("![old](../assets/old.png)"),
    "relative asset should remain untouched",
  );
});

Deno.test("suffixes collisions, reuses identical files, and leaves unresolved sources alone", async () => {
  const dir = await Deno.makeTempDir();
  const posts = `${dir}/posts`;
  const assets = `${dir}/assets`;
  await Deno.mkdir(posts);
  await Deno.mkdir(assets);
  const post = `${posts}/article.dj`;
  const source = `${dir}/source.png`;
  await Deno.writeFile(source, new TextEncoder().encode("new"));
  await Deno.writeFile(
    `${assets}/article-1.png`,
    new TextEncoder().encode("different"),
  );
  await Deno.writeTextFile(post, `![x](${source})\n`);
  const copied = await localize_images(post, assets);
  assert(
    copied.length === 1 && copied[0].endsWith("article-2.png"),
    "different collision should use next number",
  );
  await Deno.writeFile(
    `${assets}/article-1.png`,
    new TextEncoder().encode("new"),
  );
  await Deno.writeTextFile(post, `![x](${source})\n`);
  const reused = await localize_images(post, assets);
  assert(reused.length === 0, "identical content should not be copied");
  assert(
    (await Deno.readTextFile(post)).includes("../assets/article-1.png"),
    "identical filename should be reused",
  );
  const missingPost = `${posts}/missing.md`;
  await Deno.writeTextFile(missingPost, `![x](${dir}/absent.png)\n`);
  const before = await Deno.stat(missingPost);
  const missing = await localize_images(missingPost, assets);
  const after = await Deno.stat(missingPost);
  assert(missing.length === 0, "missing source should not copy");
  assert(
    (await Deno.readTextFile(missingPost)).includes("absent.png"),
    "missing source should remain unchanged",
  );
  assert(
    before.mtime?.getTime() === after.mtime?.getTime(),
    "unchanged file should not be written",
  );
});
