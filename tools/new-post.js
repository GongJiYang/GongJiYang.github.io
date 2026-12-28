ObjC.import("Foundation");

const app = Application.currentApplication();
app.includeStandardAdditions = true;

const home = ObjC.unwrap($.NSHomeDirectory());
const vaultName = "Blog";
const draftsDirectory = `${home}/Documents/${vaultName}/drafts`;
const postsDirectory = `${home}/GongJiYang.github.io/content/posts`;

function prompt(message, defaultAnswer, button) {
  return app.displayDialog(message, {
    withTitle: "新建博客文章",
    defaultAnswer,
    buttons: ["取消", button],
    defaultButton: button,
    cancelButton: "取消",
  }).textReturned;
}

function shellQuote(value) {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function isCanceled(error) {
  const message = error && error.message ? String(error.message) : "";
  return Number(error.number) === -128 ||
    /用户已取消|User cancel(?:ed|led)/i.test(`${String(error)} ${message}`);
}

function articleTitle() {
  while (true) {
    const title = prompt("文章标题", "", "下一步").trim();
    if (title) return title;
    app.displayAlert("标题不能为空");
  }
}

function slugify(title) {
  const value = $.NSString.stringWithString(title)
    .stringByApplyingTransformReverse("Any-Latin; Latin-ASCII", false);
  return ObjC.unwrap(value)
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60)
    .replace(/-$/g, "") || "post";
}

function localDate(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${
    pad(date.getDate())
  }`;
}

function availablePath(directory, stem) {
  const manager = $.NSFileManager.defaultManager;
  let suffix = 1;
  let name;
  do {
    name = `${stem}${suffix === 1 ? "" : `-${suffix}`}.md`;
    suffix++;
  } while (
    manager.fileExistsAtPath(`${directory}/${name}`) ||
    manager.fileExistsAtPath(`${postsDirectory}/${name}`)
  );
  return `${directory}/${name}`;
}

function createPost(title, subtitle, tags, directory, shouldOpen) {
  const normalizedTags = tags
    .split(/[，,]/)
    .map((tag) => tag.trim())
    .filter(Boolean)
    .map((tag) => `\n  - ${tag}`)
    .join("");
  const stem = `${localDate(new Date())}-${slugify(title)}`;
  const path = availablePath(directory, stem);
  // A JSON string is also a valid YAML string.
  const subtitleValue = subtitle ? ` ${JSON.stringify(subtitle)}` : "";
  const content =
    `---\nsubtitle:${subtitleValue}\ntags:${normalizedTags}\n---\n\n# ${title}\n\n`;
  const error = Ref();
  const written = $.NSString.stringWithString(content)
    .writeToFileAtomicallyEncodingError(
      path,
      true,
      $.NSUTF8StringEncoding,
      error,
    );
  if (!written) {
    throw new Error(
      `无法创建文章：${ObjC.unwrap(error[0].localizedDescription)}`,
    );
  }

  if (shouldOpen) {
    const file = `drafts/${path.split("/").pop()}`;
    const url = `obsidian://open?vault=${encodeURIComponent(vaultName)}&file=${
      encodeURIComponent(file)
    }`;
    app.doShellScript(`/usr/bin/open ${shellQuote(url)}`);
  }
  return path;
}

function run(argv) {
  try {
    const interactive = argv.length === 0;
    const title = interactive ? articleTitle() : argv[0].trim();
    if (!title) throw new Error("标题不能为空");
    const subtitle = interactive
      ? prompt("副标题（可以留空）", "", "下一步").trim()
      : (argv[3] || "").trim();
    const tags = interactive
      ? prompt("标签：道 理 势 法 术 技 器 学 思，选一个", "", "创建")
      : (argv[1] || "");
    const directory = argv[2] || draftsDirectory;
    return createPost(title, subtitle, tags, directory, interactive);
  } catch (error) {
    if (isCanceled(error)) return "";
    if (argv.length === 0) {
      app.displayAlert("创建失败", { message: String(error) });
    }
    throw error;
  }
}
