import { localize_images } from "./localize-images.ts";

const assert = (condition: boolean, message: string) => {
  if (!condition) throw new Error(message);
};

async function setup() {
  const dir = await Deno.makeTempDir();
  const posts = `${dir}/posts`;
  const assets = `${dir}/assets`;
  const local = `${dir}/Library/Application Support/typora-user-images`;
  await Deno.mkdir(posts);
  await Deno.mkdir(assets);
  await Deno.mkdir(local, { recursive: true });
  return { dir, posts, assets, local };
}

Deno.test("localizes an absolute path with spaces and Chinese", async () => {
  const { posts, assets } = await setup();
  const local = "/Users/gjy/Library/Application Support/typora-user-images";
  const dir = await Deno.makeTempDir();
  const image =
    `${dir}/Users/gjy/Library/Application Support/typora-user-images/截屏2026-12-15 20.44.02.png`;
  await Deno.mkdir(
    `${dir}/Users/gjy/Library/Application Support/typora-user-images`,
    { recursive: true },
  );
  await Deno.writeTextFile(image, "image");
  const post = `${posts}/sample.md`;
  await Deno.writeTextFile(post, `![截屏2026-12-15 20.44.02](${image})`);
  const copied = await localize_images(post, assets);
  assert(
    copied.length === 1 && copied[0].endsWith("sample-1.png"),
    "absolute path should copy",
  );
  assert(
    (await Deno.readTextFile(post)) ===
      "![截屏2026-12-15 20.44.02](../assets/sample-1.png)",
    "absolute path should be replaced",
  );
  assert(
    local.includes("Application Support"),
    "test path should contain the Typora directory name",
  );
});

Deno.test("localizes angle-bracket, file URL, and HTML image targets", async () => {
  const { posts, assets, local } = await setup();
  const image = `${local}/图 1.png`;
  await Deno.writeTextFile(image, "image");
  const encoded = image.replaceAll(" ", "%20");
  const post = `${posts}/sample.md`;
  await Deno.writeTextFile(
    post,
    `![a](<${image}>)\n![b](file://${encoded})\n<img src="${image}">`,
  );
  const copied = await localize_images(post, assets);
  const result = await Deno.readTextFile(post);
  assert(copied.length === 1, "equivalent targets should copy once");
  assert(
    (result.match(/\.\.\/assets\/sample-1\.png/g) ?? []).length === 3,
    "all target forms should change",
  );
});

Deno.test("copies one file once when it appears twice", async () => {
  const { posts, assets, local } = await setup();
  const image = `${local}/same.png`;
  await Deno.writeTextFile(image, "same");
  const post = `${posts}/sample.md`;
  await Deno.writeTextFile(post, `![a](${image})\n![b](${image})`);
  assert(
    (await localize_images(post, assets)).length === 1,
    "duplicate source should copy once",
  );
});

Deno.test("uses suffixes for different content and reuses identical content", async () => {
  const { posts, assets, local } = await setup();
  const image = `${local}/x.png`;
  await Deno.writeTextFile(image, "new");
  await Deno.writeTextFile(`${assets}/sample-1.png`, "old");
  const post = `${posts}/sample.md`;
  await Deno.writeTextFile(post, `![x](${image})`);
  assert(
    (await localize_images(post, assets))[0].endsWith("sample-2.png"),
    "different content should use -2",
  );
  await Deno.writeTextFile(`${assets}/sample-1.png`, "new");
  await Deno.writeTextFile(post, `![x](${image})`);
  assert(
    (await localize_images(post, assets)).length === 0,
    "identical content should be reused",
  );
  assert(
    (await Deno.readTextFile(post)).includes("sample-1.png"),
    "reused name should be selected",
  );
});

Deno.test("does not change fenced code", async () => {
  const { posts, assets, local } = await setup();
  const image = `${local}/x.png`;
  await Deno.writeTextFile(image, "x");
  const post = `${posts}/sample.md`;
  const source = `~~~\n![x](${image})\n~~~`;
  await Deno.writeTextFile(post, source);
  await localize_images(post, assets);
  assert(
    (await Deno.readTextFile(post)) === source,
    "fenced code should remain unchanged",
  );
});

Deno.test("does not change remote or relative targets", async () => {
  const { posts, assets } = await setup();
  const post = `${posts}/sample.md`;
  const source = "![a](https://example.com/a.png)\n![b](../assets/old.png)";
  await Deno.writeTextFile(post, source);
  assert(
    (await localize_images(post, assets)).length === 0,
    "non-local targets should not copy",
  );
  assert(
    (await Deno.readTextFile(post)) === source,
    "non-local targets should remain",
  );
});

Deno.test("leaves missing source unchanged without throwing", async () => {
  const { posts, assets, local } = await setup();
  const post = `${posts}/sample.md`;
  const source = `![x](${local}/missing.png)`;
  await Deno.writeTextFile(post, source);
  await localize_images(post, assets);
  assert(
    (await Deno.readTextFile(post)) === source,
    "missing source should remain",
  );
});

Deno.test("does not write when there is no replacement", async () => {
  const { posts, assets } = await setup();
  const post = `${posts}/sample.md`;
  await Deno.writeTextFile(post, "![x](https://example.com/x.png)");
  const before = (await Deno.stat(post)).mtime?.getTime();
  await new Promise((resolve) => setTimeout(resolve, 20));
  await localize_images(post, assets);
  assert(
    (await Deno.stat(post)).mtime?.getTime() === before,
    "mtime should remain unchanged",
  );
});

Deno.test("preserves a markdown title", async () => {
  const { posts, assets, local } = await setup();
  const image = `${local}/x.png`;
  await Deno.writeTextFile(image, "x");
  const post = `${posts}/sample.md`;
  await Deno.writeTextFile(post, `![a](${image} "t")`);
  await localize_images(post, assets);
  assert(
    (await Deno.readTextFile(post)) === `![a](../assets/sample-1.png "t")`,
    "title should remain",
  );
});

Deno.test("does not change inline code", async () => {
  const { posts, assets, local } = await setup();
  const image = `${local}/x.png`;
  await Deno.writeTextFile(image, "x");
  const post = `${posts}/sample.md`;
  const source = `\`![x](${image})\``;
  await Deno.writeTextFile(post, source);
  await localize_images(post, assets);
  assert(
    (await Deno.readTextFile(post)) === source,
    "inline code should remain unchanged",
  );
});
