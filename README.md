# GongJiYang.github.io

个人博客源码，网站地址为
[gongjiyang.github.io](https://gongjiyang.github.io)。站点生成器和设计基于
[matklad/matklad.github.io](https://github.com/matklad/matklad.github.io)，并增加了
Markdown、标签分类、Obsidian 写作和自动发布流程。

## 日常写作

文章在 Obsidian 的 `~/Documents/Blog` 库中编辑，仓库位于
`~/GongJiYang.github.io`：

```text
~/Documents/Blog/
  drafts/      草稿，只在本机，不进入仓库
  templates/   文章模板，只在本机
  posts/    -> ~/GongJiYang.github.io/content/posts
  assets/   -> ~/GongJiYang.github.io/content/assets
```

### 快捷键

都是 `⌥⌘` 加一个键。记不住时按 `⌥⌘/`
打开写作面板，在面板里只按最后一个键即可执行。

| 键  | 作用                     | 键  | 作用                 |
| --- | ------------------------ | --- | -------------------- |
| `N` | 新建文章                 | `B` | 边注；在边注里则跳出 |
| `J` | 今天的日记               | `K` | 插入站内文章链接     |
| `O` | 按标题、标签或日期打开   | `2` | 二级标题             |
| `L` | 按标签查看文章           | `3` | 三级标题             |
| `E` | 改标题、副标题和标签     | `0` | 取消标题             |
| `R` | 在浏览器预览，保存即刷新 | `C` | 代码块               |
| `A` | 请 AI 来讨论             | `'` | 引用                 |
| `P` | 发布                     | `Z` | 专注：收起两侧       |

可以在 Obsidian 设置的“快捷键”里搜索 Blog Publisher
修改。预览只在本机打开，草稿不会 公开。

### 新建文章

点击 Obsidian 状态栏的“＋ 新文章”，填写标题、副标题和标签。也可以在终端运行：

```console
osascript -l JavaScript ~/GongJiYang.github.io/tools/new-post.js
```

脚本会询问标题、副标题和标签，在 `drafts` 中创建文章并用 Obsidian
打开。文件名格式为 `YYYY-MM-DD-pinyin-slug.md`，中文标题会转换为拼音；同名时追加
`-2`、`-3`。

```markdown
---
subtitle: "显示在标题下方，可以留空"
tags:
  - 学
---

# Post title

第一段正文会作为首页和订阅源中的摘要。
```

`subtitle` 会显示在文章页和首页的标题下方；已有文章加上这一行也会生效。
标签也可以写成一行 `tags: 学`。源文件可以是 `.md` 或上游兼容的 `.dj`。

### 日记

点击状态栏的“＋ 日记”，会打开今天的日记；还没有时自动新建，标题就是日期，例如
`20261229`。写完后和文章一样点“↑ 发布”。

带有“日记”标签的文章不会出现在首页文章列表和订阅源中。首页底部的标签区只列出年份，
点进去是那一年的归档（`/diary/2026.html`）。新的年份会自动出现。

日记发布后仍然是公开的，任何人都能从归档页打开；不想公开的内容请留在 `drafts`。

### 标签规则

每篇文章只选一个标签，看它**最想回答什么问题**，而不是看它属于什么领域：

| 标签 | 回答的问题                 | 例子                         |
| ---- | -------------------------- | ---------------------------- |
| 道   | 为什么做、往哪去？         | 人生方向、价值取舍、长期原则 |
| 理   | 它为什么是这样？           | 计算模型、体系结构、算法原理 |
| 势   | 局面在往哪走？             | 行业趋势、时机判断           |
| 法   | 有什么固定规矩可以照做？   | 规范、流程、检查清单         |
| 术   | 用什么打法更有效？         | 策略、技巧、工作流           |
| 技   | 我是怎么动手做出来的？     | 部署实录、调试、踩坑         |
| 器   | 这个工具是什么、好不好用？ | 软件、库、网站介绍           |
| 学   | 这门东西怎么学？           | 学习路线、资料清单、学习方法 |
| 思   | 我最近在想什么？           | 随想、读后感、日记           |

“漫勉”是独立标签，不参与上面的分类。

拿不准时，从上往下问，选第一个能概括全文大半内容的；都不合适就用“思”。
主题词（AI、Go、创业）写进标题或副标题，不作为标签。某个标签超过约 15
篇、并且明显分成两类时，再考虑增加新标签。

### 发布文章

点击状态栏的“↑ 发布”并确认：文章会从 `drafts` 移到 `posts`，并立即构建和推送，约
1～2 分钟后上线。这些按钮来自本地插件 `tools/obsidian-blog-publisher`，它链接在
`~/Documents/Blog/.obsidian/plugins/blog-publisher`。

状态栏的“☰
文章”会打开按标签分组的文章面板，可以修改单篇文章的标题、副标题和标签，也可以给标签
改名、合并或移除。

也可以手动把文章移到 `posts`，等待自动发布。文件名必须是 `YYYY-MM-DD-slug.md`，
否则整个网站会构建失败。

LaunchAgent `com.gongjiyang.blog-autopublish` 每分钟检查一次 `content/posts` 和
`content/assets`：

1. 只要任一文件在最近十分钟内修改过，就继续等待。
2. 连续十分钟没有修改后，运行 `deno task build`；失败则不提交。
3. 提交文章和图片。远端有新提交时先 `git pull --rebase`，再 `git push`。
4. GitHub Actions 再次构建并部署 GitHub Pages。

因此文章通常在最后一次保存后的 **11～13 分钟**上线。变基遇到冲突时会撤销变基并
保留本地提交，需要手动处理。

### 图片和语法

图片粘贴后保存在 `assets`，以 `../assets/image.png` 引用，构建时转换为
`/assets/image.png`。只在草稿中使用的新图片不会被发布。指向本机其他位置的图片会在发布前复制进
`content/assets`。

单独一行的图片和视频会显示为圆角。视频写法与图片相同，支持
`.mp4`、`.webm`、`.mov`； `![loop](../assets/a.mp4)` 会静音循环播放，像 GIF
一样。

### 边注

用 Obsidian
自带的脚注语法，可以在正文旁边的空白处写补充说明，网站会画一条手绘箭头指过去：

```markdown
这样的函数叫做**闭包**^[函数加上它能看到的变量。]，之后的正文照常写。

内容较长时分开写，**引用透明**[^rt]也是一样。

[^rt]: 表达式可以直接替换成它的值。 换行后缩进四格，就能继续写第二行。

    - 也可以写列表

    空一行再缩进，就是新的一段。
```

紧挨在前面的加粗、斜体、链接或代码会画上下划线；没有时，箭头从脚注所在位置出发。
边注自动选择左右两侧，并避开宽表格、代码和图片。屏幕较窄或旁边放不下时显示为“+”，点击展开；
订阅源中显示为括号里的文字。`.dj` 文章不支持边注。

### AI 讨论

写完后点状态栏的“✎ AI 讨论”，选择几位 AI、各自的角色和每位最多写几条。它们会各自
阅读全文，把意见写成边注；先预览，去掉不想要的，再点“写入文章”。标题下方会列出参与
的角色和模型，每条边注末尾有落款，颜色跟随模型。较长的边注在网页上只露出开头几行，
点“展开”看全文。

第一次使用时，在 Obsidian 设置的“Blog Publisher”里：

1. 填写至少一家的 API Key。Key 存在 Obsidian 的密钥库，不进入仓库。
2. 添加模型：选厂商，点“选择”从列表里挑，再设定署名和颜色。
3. 按需要修改角色的提示词，或添加自己的角色。

默认角色各看论证的一个部分，避免互相重复：

| 角色   | 只看           |
| ------ | -------------- |
| 溯源者 | 前提和隐含假设 |
| 批判者 | 推理的薄弱环节 |
| 实证者 | 证据和检验办法 |
| 延伸者 | 推论和新问题   |
| 实践者 | 行动和代价     |
| 初学者 | 哪里看不懂     |

写入的内容就是普通脚注，可以直接修改或删除；再次讨论会替换全部旧的 AI
边注，自己写的 边注不受影响：

```markdown
---
ai:
  - "批判者 | Claude Opus 5.6 | b45309"
---

努力就一定会有回报[^ai1-1]。

[^ai1-1]: `ai1-1` 表示列表中第 1 位的第 1 条。
```

文章全文会发送给所选的厂商，按各家价格计费。

网站不支持 Obsidian 的 `[[双链]]`、`![[嵌入]]`、callout 和 `==高亮==`。
链接站内文章时使用网址，例如 `/2026/09/04/ctm.html`。

## 安全删除文章

不要直接在 Obsidian 或 Finder 中删除、重命名已发布的文章，也不要直接删除
`content/assets`
中的图片。直接删除会被自动发布程序拒绝，其他尚未发布的文章和图片也会
暂停上传，防止误删立即同步到网站。

误删时，从 macOS 废纸篓恢复到原来的 `content/posts` 或 `content/assets`
目录即可。

确实需要删除文章时，在该文章的 Front Matter 中加入：

```yaml
---
tags: 学
delete: true
---
```

保存后等待十分钟。自动发布程序会先构建网站；构建成功后才删除该源文件、提交删除并推送。
本地构建和预览会忽略带有 `delete: true`
的文章。文章引用过的图片不会自动删除，以免影响其他文章。

## 本地使用

需要 Deno 2、Git、GitHub CLI，以及已经配置好写入权限的 `origin`
远端。新建文章脚本和 LaunchAgent 仅用于 macOS；站点构建本身可在其他系统运行。

```console
# 构建到 out/www
deno task build

# 监听源码并在浏览器中预览；需要本机可用的 live-server
deno task serve

# 立即执行一次自动发布检查
deno task autopublish
```

### GitHub 登录

第一次使用时登录一次：

```console
gh auth login --hostname github.com --git-protocol https
```

访问令牌由 GitHub CLI 保存在 macOS 钥匙串中，不写入仓库或 LaunchAgent 配置。
`deno task install-autopublish` 会把 GitHub CLI 设置为 Git
的凭据助手；后台发布会自动 从钥匙串取得令牌。LaunchAgent 同时禁用 Git
的交互式密码提示：令牌失效时只写入日志， 不会每十分钟弹出密码窗口。

## LaunchAgent

发布脚本 `tools/autopublish.ts` 和安装器 `tools/install-autopublish.ts`
均保存在仓库中。 实际的
`~/Library/LaunchAgents/com.gongjiyang.blog-autopublish.plist` 包含当前用户、
Deno 和仓库的绝对路径，因此由安装器在本机生成，不直接提交机器专用副本。

安装或更新 LaunchAgent：

```console
deno task install-autopublish
```

查看运行状态和日志：

```console
launchctl print gui/$(id -u)/com.gongjiyang.blog-autopublish
tail -f ~/Library/Logs/gongjiyang-blog-autopublish.log
```

安装器会配置 GitHub CLI 凭据助手、卸载旧配置，根据当前目录和 Deno 路径重新生成
plist，然后启动新配置。

## 部署

`.github/workflows/ci.yml` 在 `main`
分支有新提交时运行，也会每天定时运行一次。工作流 使用 Deno 构建 `out/www`，上传
GitHub Pages artifact，并由 `actions/deploy-pages` 发布。

主要目录：

```text
content/posts/    文章源文件
content/assets/   文章图片
content/css/      网站样式
src/              站点生成器
tools/            新文章、自动发布及安装脚本
out/www/          本地构建结果，不提交 Git
```
