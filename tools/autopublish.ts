import { localize_images } from "./localize-images.ts";

const IDLE_MS = 10 * 60 * 1000;
const root = await Deno.realPath(new URL("..", import.meta.url));
const decoder = new TextDecoder();

// `--now content/posts/a.md` publishes just that post, without the idle wait.
const now_paths = Deno.args[0] === "--now" ? Deno.args.slice(1) : [];
const publish_now = now_paths.length > 0;

// The LaunchAgent and the Obsidian button may run at the same time.
const lock = await Deno.open(`${root}/.git/autopublish.lock`, {
  create: true,
  write: true,
});
await lock.lock(true);

async function run(
  program: string,
  args: string[],
  accepted = [0],
): Promise<Deno.CommandOutput> {
  const output = await new Deno.Command(program, {
    args,
    cwd: root,
    stdout: "inherit",
    stderr: "inherit",
  }).output();
  if (!accepted.includes(output.code)) {
    throw new Error(`${program} ${args.join(" ")} exited with ${output.code}`);
  }
  return output;
}

async function git_output(args: string[]): Promise<Deno.CommandOutput> {
  return await new Deno.Command("git", {
    args,
    cwd: root,
    stdout: "piped",
    stderr: "inherit",
  }).output();
}

/** Integrate remote commits, if any, then push. */
async function sync_and_push(): Promise<void> {
  await run("git", ["fetch", "origin", "main"]);
  const behind = await git_output([
    "rev-list",
    "--count",
    "HEAD..origin/main",
  ]);
  if (!behind.success) Deno.exit(behind.code);
  if (decoder.decode(behind.stdout).trim() !== "0") {
    try {
      await run("git", ["pull", "--rebase", "--autostash", "origin", "main"]);
    } catch (error) {
      // Leave the local commit intact so that the conflict can be fixed by hand.
      await run("git", ["rebase", "--abort"], [0, 128]);
      throw error;
    }
  }
  await run("git", ["push", "origin", "main"]);
}

const ahead = await git_output(["rev-list", "--count", "origin/main..HEAD"]);
if (ahead.success && decoder.decode(ahead.stdout).trim() !== "0") {
  console.log("Retrying unpublished local commit");
  await sync_and_push();
  if (!publish_now) Deno.exit(0);
}

const status = await git_output([
  "status",
  "--porcelain=v1",
  "--untracked-files=all",
  "-z",
  "--",
  "content/posts",
  "content/assets",
]);
if (!status.success) Deno.exit(status.code);

const records = decoder.decode(status.stdout).split("\0").filter(Boolean);
const all_changes = records
  .filter((record) => record.length > 3 && record[2] === " ")
  .map((record) => ({
    status: record.slice(0, 2),
    path: record.slice(3),
  }));

/** Text of the posts whose images may be published by this run. */
async function post_texts(): Promise<string[]> {
  const paths = [...now_paths];
  if (!publish_now) {
    for await (const entry of Deno.readDir(`${root}/content/posts`)) {
      if (entry.isFile) paths.push(`content/posts/${entry.name}`);
    }
  }
  return await Promise.all(
    paths.map((path) => Deno.readTextFile(`${root}/${path}`)),
  );
}

const texts = all_changes.length > 0 ? await post_texts() : [];
const changes = all_changes.filter(({ status, path }) => {
  if (path.startsWith("content/assets/")) {
    // Images pasted into private drafts live here too: leave them alone until
    // a post uses them.
    if (status !== "??" && !publish_now) return true;
    const name = path.slice("content/assets/".length);
    return texts.some((text) =>
      text.includes(name) || text.includes(encodeURI(name)) ||
      text.replaceAll("%20", " ").includes(name)
    );
  }
  return !publish_now || now_paths.includes(path);
});
if (changes.length === 0) {
  if (publish_now) console.log("Nothing to publish");
  Deno.exit(0);
}

// A renamed post shows up as a deletion plus a new file. Publishing only the
// new one would leave both online, so check every post even with `--now`.
const deleted_paths = all_changes
  .filter(({ status, path }) =>
    status.includes("D") &&
    (!publish_now || path.startsWith("content/posts/"))
  )
  .map((change) => change.path);
if (deleted_paths.length > 0) {
  console.error(
    "Refusing to publish files deleted or renamed directly. " +
      "Restore every listed file under its original name. " +
      "For an intentional article deletion, restore the post first and add " +
      "`delete: true` to its front matter:\n" +
      deleted_paths.map((path) => `- ${path}`).join("\n"),
  );
  Deno.exit(1);
}

const changed_paths = changes.map((change) => change.path);
const now = Date.now();
for (const path of changed_paths) {
  const stat = await Deno.stat(`${root}/${path}`);
  // Moving a draft into `posts` keeps its mtime but updates its ctime.
  const touched = Math.max(
    stat.mtime?.getTime() ?? 0,
    stat.ctime?.getTime() ?? 0,
  );
  if (!publish_now && now - touched < IDLE_MS) {
    console.log(`Waiting for ten idle minutes: ${path}`);
    Deno.exit(0);
  }
}

const marked_for_deletion: string[] = [];
const copied_images: string[] = [];
for (const path of changed_paths) {
  if (!/^content\/posts\/.+\.(?:dj|md)$/.test(path)) continue;
  const source = await Deno.readTextFile(`${root}/${path}`);
  const frontmatter = source.match(
    /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/,
  );
  if (
    frontmatter?.[1].split(/\r?\n/).some(
      (line) => /^delete:\s*true\s*$/i.test(line),
    )
  ) {
    marked_for_deletion.push(path);
  }
}

for (const path of changed_paths) {
  if (!/^content\/posts\/.+\.(?:dj|md)$/.test(path)) continue;
  const article = await Deno.readTextFile(`${root}/${path}`);
  const frontmatter = article.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (
    frontmatter?.[1].split(/\r?\n/).some((line) =>
      /^delete:\s*true\s*$/i.test(line)
    )
  ) continue;
  const copied = await localize_images(
    `${root}/${path}`,
    `${root}/content/assets`,
  );
  copied_images.push(...copied);
  for (const file of copied) {
    console.log(`Copied local image: ${file.split("/").pop()}`);
  }
}

console.log(`Publishing ${changed_paths.length} blog change(s)`);
await run(Deno.execPath(), ["task", "build"]);
for (const path of marked_for_deletion) {
  await Deno.remove(`${root}/${path}`);
  console.log(`Deleting marked post: ${path}`);
}
if (marked_for_deletion.length > 0) {
  await run("git", [
    "rm",
    "--cached",
    "--quiet",
    "--ignore-unmatch",
    "--",
    ...marked_for_deletion,
  ]);
}
const paths_to_add = changed_paths
  .filter((path) => !marked_for_deletion.includes(path))
  .concat(copied_images);
if (paths_to_add.length > 0) await run("git", ["add", "--", ...paths_to_add]);

const staged = await git_output(["diff", "--cached", "--quiet"]);
if (staged.code === 0) Deno.exit(0);
if (staged.code !== 1) Deno.exit(staged.code);

const date = new Date().toISOString().slice(0, 10);
await run("git", ["commit", "-m", `publish: blog changes ${date}`]);
await sync_and_push();
console.log("Published blog changes");
