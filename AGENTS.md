# 项目说明

个人博客，Deno 2 + TypeScript 编写的静态站点生成器。写作和发布流程见
`README.md`。

- `src/main.ts`：入口，读取 `content/`，输出到 `out/www/`
- `src/markdown.ts`、`src/djot.ts`：`.md` 和 `.dj` 的渲染
- `src/templates.tsx`：页面模板；样式在 `content/css/main.css`
- `tools/`：新建文章、自动发布、Obsidian 插件
- `vendor/`：随仓库提交的依赖，不要手动修改

## 不要影响线上和写作环境

- `~/GongJiYang.github.io` 是另一份克隆，Obsidian 和自动发布都在使用它。
  不要在那里修改文件或切换分支；开发只在当前工作区进行。
- 不要运行 `deno task autopublish`（会提交并推送）和
  `deno task install-autopublish`（会把后台自动发布改为指向当前目录）。
- 推送到 `main` 会立即部署网站。在分支上开发，用户要求时才推送或合并。
- 不要直接删除或重命名 `content/posts` 中已发布的文章，也不要删除
  `content/assets` 中的图片；删除流程见 `README.md`。
- 除非用户要求，不要改写文章内容。

## 命令

```console
deno task build      # 构建到 out/www
deno task preview    # 监听 content/ 并预览，网址见输出；改动后手动刷新浏览器
deno task test       # 全部测试
deno task check      # 类型检查
deno fmt <文件>      # 只格式化自己改过的文件
```

改动后运行 `build`、`test` 和 `check`；样式或模板改动还要在预览中查看页面。

文章文件名必须是 `YYYY-MM-DD-slug.md`（或 `.dj`），否则整个网站构建失败。
