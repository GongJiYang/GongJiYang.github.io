function decodeTarget(target: string): string | null {
  try {
    if (target.startsWith("file://")) {
      const url = new URL(target);
      return decodeURIComponent(url.pathname);
    }
    if (target.startsWith("~/")) {
      const home = Deno.env.get("HOME");
      return home ? `${home}/${decodeURIComponent(target.slice(2))}` : null;
    }
    if (target.startsWith("/") && !target.startsWith("//")) {
      return decodeURIComponent(target);
    }
  } catch {
    return null;
  }
  return null;
}

function stripCode(source: string): string {
  let result = "";
  let fence: string | null = null;
  for (const line of source.split(/(?<=\n)/)) {
    const marker = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      result += line.replace(/[^\r\n]/g, " ");
      if (
        marker && marker[1][0] === fence[0] && marker[1].length >= fence.length
      ) {
        fence = null;
      }
      continue;
    }
    if (marker) {
      fence = marker[1];
      result += line.replace(/[^\r\n]/g, " ");
      continue;
    }
    result += line.replace(
      /(`+)(.*?)\1/g,
      (whole) => whole.replace(/[^\r\n]/g, " "),
    );
  }
  return result;
}

export async function localize_images(
  post_path: string,
  assets_dir: string,
): Promise<string[]> {
  const source = await Deno.readTextFile(post_path);
  const visible = stripCode(source);
  const replacements: {
    start: number;
    end: number;
    target: string;
    path: string;
  }[] = [];
  const markdown = /!\[[^\]\n]*\]\([^\n]*\)/g;
  for (const match of visible.matchAll(markdown)) {
    const full = match[0];
    const open = full.indexOf("(");
    const body = full.slice(open + 1, -1).trim();
    const angle = body.startsWith("<") && body.endsWith(">");
    let target = angle ? body.slice(1, -1) : body;
    if (!angle) {
      const title = target.match(
        /^(.*?)(?:\s+(?:"[^\"]*"|'[^']*'|\([^)]*\)))$/,
      );
      if (title) target = title[1];
    }
    const relative = full.indexOf(target, open + 1);
    const start = match.index! + relative;
    const end = start + target.length;
    const path = decodeTarget(target);
    if (path) replacements.push({ start, end, target, path });
  }
  const html = /<img\b[^>]*?\bsrc\s*=\s*(["'])(.*?)\1[^>]*>/gi;
  for (const match of visible.matchAll(html)) {
    const target = match[2];
    const relative = match[0].indexOf(target);
    const start = match.index! + relative;
    const end = start + target.length;
    const path = decodeTarget(target);
    if (path) replacements.push({ start, end, target, path });
  }

  const postName = post_path.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, "");
  const bySource = new Map<string, string>();
  const copied: string[] = [];
  let output = source;
  for (const item of replacements.reverse()) {
    let filename = bySource.get(item.path);
    if (!filename) {
      try {
        const bytes = await Deno.readFile(item.path);
        const ext = item.path.match(/(\.[^.\\/]+)$/)?.[1].toLowerCase() ?? "";
        for (let n = 1;; n++) {
          const candidate = `${postName}-${n}${ext}`;
          const dest = `${assets_dir}/${candidate}`;
          try {
            const existing = await Deno.readFile(dest);
            if (
              existing.length === bytes.length &&
              existing.every((value, i) => value === bytes[i])
            ) {
              filename = candidate;
              break;
            }
          } catch (error) {
            if (!(error instanceof Deno.errors.NotFound)) throw error;
            await Deno.copyFile(item.path, dest);
            filename = candidate;
            copied.push(dest);
            break;
          }
        }
        bySource.set(item.path, filename);
      } catch (error) {
        if (error instanceof Deno.errors.NotFound) {
          console.error(`Missing local image in ${postName}: ${item.path}`);
          continue;
        }
        throw error;
      }
    }
    output = output.slice(0, item.start) + `../assets/${filename}` +
      output.slice(item.end);
  }
  if (output !== source) await Deno.writeTextFile(post_path, output);
  return copied;
}
