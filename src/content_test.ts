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

Deno.test("post images use repository assets", async () => {
  for (const path of await postFiles()) {
    const source = await Deno.readTextFile(path);
    for (const match of source.matchAll(imagePattern)) {
      const target = match[1] ?? match[2];
      if (/^(?:\/Users\/|file:|~)/.test(target)) {
        throw new Error(`${path}: image target must not be local: ${target}`);
      }
      if (target.startsWith("../assets/")) {
        const relativePath = decodeURIComponent(target.slice("../assets/".length));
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
