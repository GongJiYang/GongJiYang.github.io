const {
  ItemView,
  Modal,
  Notice,
  Plugin,
  Setting,
  TFile,
  debounce,
  setTooltip,
} = require(
  "obsidian",
);
const { execFile } = require("child_process");
const fs = require("fs");
const path = require("path");

const DRAFTS = "drafts";
const POSTS = "posts";
const VIEW = "blog-posts";
const UNTAGGED = "未分类";
// The site's tags, from abstract to concrete; see README.md.
const TAGS = {
  道: "为什么、往哪去",
  理: "背后的原理",
  势: "趋势和时机",
  法: "可照做的规范流程",
  术: "策略和打法",
  技: "动手实录和踩坑",
  器: "工具介绍",
  学: "学习路线和资料",
  思: "随想和读后感",
  日记: "不进主页，只按年份归档",
};
// Diary entries stay out of the home page; the site archives them by year.
const DIARY = "日记";
const POST_NAME = /^\d{4}-\d{2}-\d{2}-.+\.md$/;

function run(program, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      program,
      args,
      { timeout: 180000, maxBuffer: 1 << 24, ...options },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout);
        const lines = `${stdout}\n${stderr}`.trim().split("\n");
        reject(new Error(lines.slice(-6).join("\n") || error.message));
      },
    );
  });
}

function splitTags(value) {
  return value.split(/[，,]/).map((tag) => tag.trim()).filter(Boolean);
}

/** Replace `from` with `to` (or drop it when `to` is empty), without duplicates. */
function replaceTag(tags, from, to) {
  return [...new Set(tags.map((it) => it === from ? to : it).filter(Boolean))];
}

function compareTags(a, b) {
  const order = Object.keys(TAGS);
  const rank = (tag) => order.includes(tag) ? order.indexOf(tag) : order.length;
  return rank(a) - rank(b) || a.localeCompare(b, "zh-CN");
}

/** [[tag, posts]], sorted by tag, with untagged posts last. */
function groupByTag(posts) {
  const groups = new Map();
  for (const post of posts) {
    for (const tag of post.tags.length ? post.tags : [UNTAGGED]) {
      if (!groups.has(tag)) groups.set(tag, []);
      groups.get(tag).push(post);
    }
  }
  return [...groups].sort(([a], [b]) =>
    (a === UNTAGGED) - (b === UNTAGGED) || compareTags(a, b)
  );
}

/** Problems that block publishing, and ones that only deserve a warning. */
function check(name, source) {
  const errors = [];
  const warnings = [];
  if (!POST_NAME.test(name)) {
    errors.push("文件名必须是 YYYY-MM-DD-英文或拼音.md");
  }
  const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");
  const text = body
    .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, "")
    .replace(/`[^`\n]*`/g, "");
  const titles = text.match(/^# .+$/gm) || [];
  if (titles.length === 0) errors.push("缺少“# 标题”");
  if (titles.length > 1) warnings.push("有多个一级标题，网页标题可能不对");
  if (!text.replace(/^# .+$/gm, "").trim()) errors.push("正文是空的");
  if (/\[\[[^\]]+\]\]/.test(text)) warnings.push("网站不支持 [[双链]]");
  if (/^>\s*\[!/m.test(text)) warnings.push("网站不支持 callout");
  if (/==[^=\s][^=\n]*==/.test(text)) warnings.push("网站不支持 ==高亮==");
  return {
    errors,
    warnings,
    title: titles.length ? titles[0].slice(2).trim() : name,
  };
}

/** A tag input, plus a button for every existing tag to toggle it. */
function addTagField(parent, known, initial, onChange) {
  let value = initial;
  let input;
  const update = (next) => {
    value = next;
    onChange(next);
  };
  new Setting(parent)
    .setName("标签")
    .setDesc("选一个最贴切的，鼠标停在按钮上看说明")
    .addText((text) => {
      input = text;
      text.setValue(initial).onChange(update);
      text.inputEl.style.width = "100%";
    });
  if (!known.length) return;
  const row = parent.createDiv();
  row.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;margin-bottom:1em";
  for (const tag of known) {
    const button = row.createEl("button", { text: tag });
    if (TAGS[tag]) {
      setTooltip(button, TAGS[tag], { placement: "top", delay: 100 });
    }
    button.onclick = () => {
      const tags = splitTags(value);
      update(
        (tags.includes(tag) ? replaceTag(tags, tag, "") : [...tags, tag])
          .join(", "),
      );
      input.setValue(value);
    };
  }
}

class EditTagsModal extends Modal {
  constructor(plugin, post) {
    super(plugin.app);
    this.plugin = plugin;
    this.post = post;
    this.value = post.tags.join(", ");
  }

  onOpen() {
    this.titleEl.setText(`标签：${this.post.title}`);
    addTagField(
      this.contentEl,
      this.plugin.knownTags(),
      this.value,
      (v) => this.value = v,
    );
    new Setting(this.contentEl).addButton((b) =>
      b.setButtonText("保存").setCta().onClick(async () => {
        this.close();
        const tags = [...new Set(splitTags(this.value))];
        await this.plugin.setTags([[this.post.file, tags]]);
      })
    );
  }

  onClose() {
    this.contentEl.empty();
  }
}

class ManageTagModal extends Modal {
  constructor(plugin, tag, posts) {
    super(plugin.app);
    this.plugin = plugin;
    this.tag = tag;
    this.posts = posts;
    this.value = tag;
  }

  onOpen() {
    const { contentEl } = this;
    this.titleEl.setText(`管理标签：${this.tag}`);
    contentEl.createEl("p", {
      text:
        `会修改 ${this.posts.length} 篇文章。已发布的文章停止编辑 10 分钟后自动更新到网站。`,
    });
    new Setting(contentEl)
      .setName("新名称")
      .setDesc("填写已有的标签，就会合并过去")
      .addText((text) =>
        text.setValue(this.value).onChange((v) => this.value = v)
      );
    new Setting(contentEl)
      .addButton((b) =>
        b.setButtonText("从所有文章移除").setWarning().onClick(() =>
          this.apply("")
        )
      )
      .addButton((b) =>
        b.setButtonText("改名").setCta().onClick(() => {
          const names = splitTags(this.value);
          if (names.length !== 1) {
            new Notice("请填写一个标签名，不能包含逗号");
            return;
          }
          this.apply(names[0]);
        })
      );
  }

  async apply(to) {
    this.close();
    if (to === this.tag) return;
    await this.plugin.setTags(
      this.posts.map((it) => [it.file, replaceTag(it.tags, this.tag, to)]),
    );
  }

  onClose() {
    this.contentEl.empty();
  }
}

class PostsView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.closed = new Set();
  }

  getViewType() {
    return VIEW;
  }

  getDisplayText() {
    return "文章";
  }

  getIcon() {
    return "tags";
  }

  async onOpen() {
    this.render();
  }

  render() {
    const { contentEl } = this;
    contentEl.empty();
    const posts = this.plugin.posts();
    const drafts = posts.filter((it) => it.draft);
    const published = posts.filter((it) => !it.draft);
    if (drafts.length) this.group("草稿", drafts, false);
    for (const [tag, list] of groupByTag(published)) {
      this.group(tag, list, tag !== UNTAGGED);
    }
    if (!posts.length) contentEl.createEl("p", { text: "还没有文章" });
  }

  group(name, posts, editable) {
    const box = this.contentEl.createEl("details");
    box.open = !this.closed.has(name);
    box.style.marginBottom = "0.6em";
    box.ontoggle = () =>
      box.open ? this.closed.delete(name) : this.closed.add(name);
    const head = box.createEl("summary");
    head.style.cursor = "pointer";
    head.createEl("strong", { text: name });
    head.createSpan({ text: ` ${posts.length} ` }).style.color =
      "var(--text-muted)";
    if (editable) {
      this.link(
        head,
        "管理",
        () => new ManageTagModal(this.plugin, name, posts).open(),
      );
    }
    for (const post of posts) {
      const row = box.createDiv();
      row.style.cssText =
        "display:flex;gap:8px;justify-content:space-between;padding:3px 0 3px 1.1em";
      const title = row.createEl("a", { text: post.title });
      title.title = post.file.name;
      title.onclick = () =>
        this.app.workspace.getLeaf(false).openFile(post.file);
      this.link(row, "标签", () => new EditTagsModal(this.plugin, post).open());
    }
  }

  link(parent, text, action) {
    const link = parent.createEl("a", { text });
    link.style.cssText =
      "flex-shrink:0;font-size:var(--font-ui-smaller);color:var(--text-faint)";
    link.onclick = (event) => {
      event.preventDefault(); // Do not toggle the enclosing <details>.
      action();
    };
  }
}

class NewPostModal extends Modal {
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
    this.postTitle = "";
    this.subtitle = "";
    this.tags = "";
  }

  onOpen() {
    this.titleEl.setText("新建文章");
    const { contentEl } = this;
    new Setting(contentEl).setName("标题").addText((input) => {
      input.setPlaceholder("文章标题").onChange((v) => this.postTitle = v);
      input.inputEl.style.width = "100%";
      setTimeout(() => input.inputEl.focus(), 0);
    });
    new Setting(contentEl).setName("副标题").addText((input) => {
      input.setPlaceholder("可以留空").onChange((v) => this.subtitle = v);
      input.inputEl.style.width = "100%";
    });
    addTagField(contentEl, this.plugin.knownTags(), "", (v) => this.tags = v);

    new Setting(contentEl).addButton((button) =>
      button.setButtonText("创建").setCta().onClick(() => this.submit())
    );
    contentEl.addEventListener("keydown", (event) => {
      if (
        event.key === "Enter" && !event.isComposing &&
        event.target.tagName === "INPUT"
      ) {
        event.preventDefault();
        this.submit();
      }
    });
  }

  async submit() {
    if (this.busy) return;
    if (!this.postTitle.trim()) {
      new Notice("请填写标题");
      return;
    }
    this.busy = true;
    try {
      await this.plugin.createPost(
        this.postTitle.trim(),
        this.subtitle.trim(),
        this.tags,
      );
      this.close();
    } catch (error) {
      new Notice(`创建失败：${error.message}`, 10000);
    } finally {
      this.busy = false;
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

class PublishModal extends Modal {
  constructor(plugin, file, result) {
    super(plugin.app);
    this.plugin = plugin;
    this.file = file;
    this.result = result;
  }

  onOpen() {
    const { contentEl, file, result } = this;
    const isDraft = file.parent.path === DRAFTS;
    this.titleEl.setText(isDraft ? "发布文章" : "更新文章");
    contentEl.createEl("p", { text: result.title }).style.fontWeight = "bold";
    contentEl.createEl("p", { text: file.name });
    for (const text of result.errors) {
      contentEl.createEl("p", { text: `✗ ${text}` }).style.color =
        "var(--text-error)";
    }
    for (const text of result.warnings) {
      contentEl.createEl("p", { text: `! ${text}` });
    }
    if (!result.errors.length) {
      contentEl.createEl("p", { text: "确认后会立即公开到网站。" });
    }
    const buttons = new Setting(contentEl);
    buttons.addButton((b) =>
      b.setButtonText("取消").onClick(() => this.close())
    );
    if (!result.errors.length) {
      buttons.addButton((b) =>
        b.setButtonText(isDraft ? "发布" : "更新").setCta().onClick(() => {
          this.close();
          this.plugin.publish(file);
        })
      );
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = class BlogPublisher extends Plugin {
  onload() {
    const create = () => new NewPostModal(this).open();
    const diary = () => this.openDiary();
    this.addCommand({ id: "diary", name: "写今天的日记", callback: diary });
    const publish = () => this.confirmPublish();
    this.addCommand({ id: "new", name: "新建文章", callback: create });
    this.addCommand({ id: "publish", name: "发布当前文章", callback: publish });
    const show = () => this.showPosts();
    this.registerView(VIEW, (leaf) => new PostsView(leaf, this));
    this.addCommand({ id: "posts", name: "按标签查看文章", callback: show });
    const refresh = debounce(() => {
      for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) {
        if (leaf.view instanceof PostsView) leaf.view.render();
      }
    }, 300);
    this.app.workspace.onLayoutReady(() => {
      this.registerEvent(this.app.metadataCache.on("changed", refresh));
      this.registerEvent(this.app.metadataCache.on("resolved", refresh));
      this.registerEvent(this.app.vault.on("rename", refresh));
      this.registerEvent(this.app.vault.on("delete", refresh));
      refresh();
    });
    this.addRibbonIcon("tags", "按标签查看文章", show);
    this.addRibbonIcon("file-plus", "新建文章", create);
    this.addRibbonIcon("calendar-plus", "写今天的日记", diary);
    this.addRibbonIcon("upload", "发布当前文章", publish);
    for (
      const [text, action] of [
        ["☰ 文章", show],
        ["＋ 新文章", create],
        ["＋ 日记", diary],
        ["↑ 发布", publish],
      ]
    ) {
      const item = this.addStatusBarItem();
      item.setText(text);
      item.addClass("mod-clickable");
      this.registerDomEvent(item, "click", action);
    }
  }

  /** The repository is wherever the `posts` symlink leads. */
  repo() {
    const vault = this.app.vault.adapter.getBasePath();
    return path.resolve(fs.realpathSync(path.join(vault, POSTS)), "../..");
  }

  /** Posts and drafts, newest first. */
  posts() {
    return this.app.vault.getMarkdownFiles()
      .filter((file) => [DRAFTS, POSTS].includes(file.parent.path))
      .map((file) => {
        const cache = this.app.metadataCache.getFileCache(file) || {};
        const heading = (cache.headings || []).find((it) => it.level === 1);
        // Not `getAllTags`: Obsidian rejects tags with spaces, the site does not.
        const value = cache.frontmatter && cache.frontmatter.tags;
        const list = Array.isArray(value) ? value : [value];
        return {
          file,
          title: heading ? heading.heading : file.basename,
          tags: [
            ...new Set(
              list.flatMap((it) => it == null ? [] : splitTags(`${it}`)),
            ),
          ],
          draft: file.parent.path === DRAFTS,
        };
      })
      .sort((a, b) => b.file.name.localeCompare(a.file.name));
  }

  knownTags() {
    const used = this.posts().flatMap((it) => it.tags);
    return [...new Set([...Object.keys(TAGS), ...used])].sort(compareTags);
  }

  async setTags(changes) {
    let done = 0;
    try {
      for (const [file, tags] of changes) {
        await this.app.fileManager.processFrontMatter(file, (matter) => {
          matter.tags = tags;
        });
        done++;
      }
      new Notice(`已更新 ${done} 篇文章的标签`);
    } catch (error) {
      new Notice(`更新了 ${done} 篇后出错：${error.message}`, 10000);
    }
  }

  async showPosts() {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW)[0];
    if (!leaf) {
      leaf = workspace.getLeftLeaf(false);
      await leaf.setViewState({ type: VIEW, active: true });
    }
    workspace.revealLeaf(leaf);
  }

  /** Opens today's entry, creating it first if there is none. */
  async openDiary() {
    if (this.openingDiary) return;
    this.openingDiary = true;
    try {
      const now = new Date();
      const pad = (value) => String(value).padStart(2, "0");
      const date = [
        now.getFullYear(),
        pad(now.getMonth() + 1),
        pad(now.getDate()),
      ];
      const title = date.join("");
      const name = `${date.join("-")}-${title}.md`;
      const file = [DRAFTS, POSTS]
        .map((it) => this.app.vault.getAbstractFileByPath(`${it}/${name}`))
        .find((it) => it instanceof TFile);
      if (file) await this.app.workspace.getLeaf(false).openFile(file);
      else await this.createPost(title, "", DIARY);
    } catch (error) {
      new Notice(`创建失败：${error.message}`, 10000);
    } finally {
      this.openingDiary = false;
    }
  }

  async createPost(title, subtitle, tags) {
    const drafts = path.join(this.app.vault.adapter.getBasePath(), DRAFTS);
    const created = await run("/usr/bin/osascript", [
      "-l",
      "JavaScript",
      path.join(this.repo(), "tools/new-post.js"),
      title,
      tags,
      drafts,
      subtitle,
    ]);
    const name = `${DRAFTS}/${path.basename(created.trim())}`;
    for (let i = 0; i < 30; i++) {
      const file = this.app.vault.getAbstractFileByPath(name);
      if (file instanceof TFile) {
        await this.app.workspace.getLeaf(false).openFile(file);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    new Notice(`已创建 ${name}`);
  }

  async confirmPublish() {
    const file = this.app.workspace.getActiveFile();
    if (
      !file || file.extension !== "md" ||
      ![DRAFTS, POSTS].includes(file.parent.path)
    ) {
      new Notice("请先打开 drafts 或 posts 里的一篇文章");
      return;
    }
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      if (leaf.view.file === file && leaf.view.save) await leaf.view.save();
    }
    const source = await this.app.vault.read(file);
    new PublishModal(this, file, check(file.name, source)).open();
  }

  async publish(file) {
    if (this.publishing) {
      new Notice("上一次发布还没结束");
      return;
    }
    this.publishing = true;
    const progress = new Notice("正在构建并发布……", 0);
    try {
      if (file.parent.path === DRAFTS) {
        const target = `${POSTS}/${file.name}`;
        if (this.app.vault.getAbstractFileByPath(target)) {
          throw new Error(`${target} 已存在`);
        }
        await this.app.fileManager.renameFile(file, target);
      }
      const repo = this.repo();
      const deno = ["/opt/homebrew/bin/deno", "/usr/local/bin/deno"]
        .find((it) => fs.existsSync(it));
      if (!deno) throw new Error("没有找到 deno");
      const output = await run(deno, [
        "run",
        "-A",
        "tools/autopublish.ts",
        "--now",
        `content/posts/${file.name}`,
      ], {
        cwd: repo,
        env: {
          ...process.env,
          PATH: `${path.dirname(deno)}:/usr/local/bin:/usr/bin:/bin`,
          GIT_TERMINAL_PROMPT: "0",
        },
      });
      new Notice(
        output.includes("Published blog changes")
          ? "已发布，约 1～2 分钟后上线"
          : "没有新的改动，或后台已经发布",
        8000,
      );
    } catch (error) {
      new Notice(`发布失败：\n${error.message}`, 20000);
    } finally {
      progress.hide();
      this.publishing = false;
    }
  }
};
Object.assign(module.exports, { check, groupByTag, replaceTag });
