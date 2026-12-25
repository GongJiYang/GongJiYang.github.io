const { Modal, Notice, Plugin, Setting, TFile } = require("obsidian");
const { execFile } = require("child_process");
const fs = require("fs");
const path = require("path");

const DRAFTS = "drafts";
const POSTS = "posts";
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

class NewPostModal extends Modal {
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
    this.postTitle = "";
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
    let tagInput;
    new Setting(contentEl)
      .setName("标签")
      .setDesc("多个标签用逗号分隔，可以留空")
      .addText((input) => {
        tagInput = input;
        input.onChange((v) => this.tags = v);
        input.inputEl.style.width = "100%";
      });

    const known = this.plugin.knownTags();
    if (known.length) {
      const row = contentEl.createDiv();
      row.style.cssText =
        "display:flex;flex-wrap:wrap;gap:6px;margin-bottom:1em";
      for (const tag of known) {
        row.createEl("button", { text: tag }).onclick = () => {
          const tags = splitTags(this.tags);
          this.tags = (tags.includes(tag)
            ? tags.filter((it) =>
              it !== tag
            )
            : [...tags, tag]).join(", ");
          tagInput.setValue(this.tags);
        };
      }
    }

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
      await this.plugin.createPost(this.postTitle.trim(), this.tags);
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
    const publish = () => this.confirmPublish();
    this.addCommand({ id: "new", name: "新建文章", callback: create });
    this.addCommand({ id: "publish", name: "发布当前文章", callback: publish });
    this.addRibbonIcon("file-plus", "新建文章", create);
    this.addRibbonIcon("upload", "发布当前文章", publish);
    for (const [text, action] of [["＋ 新文章", create], ["↑ 发布", publish]]) {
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

  knownTags() {
    const tags = new Set();
    for (const file of this.app.vault.getMarkdownFiles()) {
      if (file.parent.path !== POSTS) continue;
      const cache = this.app.metadataCache.getFileCache(file);
      const value = cache && cache.frontmatter && cache.frontmatter.tags;
      const list = Array.isArray(value) ? value : splitTags(`${value || ""}`);
      for (const tag of list) if (tag) tags.add(`${tag}`);
    }
    return [...tags].sort();
  }

  async createPost(title, tags) {
    const drafts = path.join(this.app.vault.adapter.getBasePath(), DRAFTS);
    const created = await run("/usr/bin/osascript", [
      "-l",
      "JavaScript",
      path.join(this.repo(), "tools/new-post.js"),
      title,
      tags,
      drafts,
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
module.exports.check = check;
