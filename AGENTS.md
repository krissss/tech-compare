# AGENTS.md

本文档站在仓库根目录，对在本仓库工作的 AI agent 生效。
面向读者的项目介绍见 [README.md](./README.md)，这里只讲仓库约定。

## 仓库结构

```text
docs/
├── index.md              首页，即总览（Overview）
├── configuration.md      其余篇目平铺
├── ...
└── .vitepress/
    ├── config.mts        站点配置：sidebar、搜索、中文 UI
    └── theme/
        ├── index.ts      扩展默认主题，挂载 MyLayout
        ├── MyLayout.vue  通过 doc-before slot 注入 LangSync
        ├── LangSync.vue  生命周期中挂载联动逻辑
        ├── langSync.ts   跨代码块语言同步
        └── style.css     宽屏、表格折行、Tab 无跳动等样式
```

篇目平铺在 `docs/` 下，sidebar 用 `/xxx` 绝对路径。
不要改成子目录嵌套，那会破坏全站链接。

当前 33 篇，首页即总览。
历史上有过单独的 `overview.md`，已删除，总览内容并入 `index.md`。
不要在别处重建 `overview.md` 或让链接指回它。

## 技术约定（改动前先读）

**Tab 全局联动**由 `.vitepress/theme/langSync.ts` 实现。
它在 DOM 层监听点击，读 `label[data-title]`，写入 localStorage，再同步所有 `.vp-code-group`。
VitePress 没有暴露稳定的 code-group Vue 组件，所以不要试图换成组件层实现。
localStorage 的 key 是 `laravel-compare-lang`。

**Tab 无跳动**由 `style.css` 实现。
各语言块用 CSS Grid 叠在同一格（`grid-area: 1 / 1`）。
非当前语言用 `visibility: hidden` 而非 `display: none`。
这样组高固定为最高语言块，切 Tab 时页面不跳。
改动联动或样式前先确认这两处仍成立。

**首页是普通文档页**，不用 `layout: home`。
顶部已移除 nav 与 search，只保留主题切换。
不要在 config 里加回 `nav` 或 `search`。

## 写作规范

- 单行内容密度降低。多分号、多事项的一行拆成多行或逐步罗列。
- 有事实依据的结论，就近在文本后附来源链接，不要只在文末堆参考。
- 同一件事只在一处详述，其它位置留指针。
- mermaid 图中不用 `<br>` 换行。
- 文档正文不要写「面向谁」「本系列说明」这类元描述。
  定位与阅读方式放在首页和 README，正文直接进入内容。

## 新增篇目的固定格式

每篇严格按这个骨架写：

1. 一级标题 `# 中文（English）`。标题与 sidebar 菜单文字保持一致。
2. `## 0. 一句话结论`。简短结论 + 三家对比表（列固定为 维度 / PHP / Go / Rust）+ 心智锚点 + 来源链接行。
3. 正文各节 `## N. 标题 {#语义id}`。N 从 1 起。需要时用 `### N.M 子标题 {#语义id}`。
4. 三家代码对照用 `::: code-group`，内部依次是：
   ````md
   ```php [PHP]
   // ...
   ```

   ```go [Go]
   // ...
   ```

   ```rust [Rust]
   // ...
   ```
   ````
   PHP 代码必须写全，即使读者熟悉 PHP。三段顺序固定，不可缺段。
5. 每个事实性结论后附官方文档链接，指向具体章节 anchor 优先。
6. 末节 `## N. 迁移要点速查 {#xxx-migration}`，表格列为「要点 / 详见」，详见指向前文语义锚点。

内容必须来自三家官方文档，不要凭记忆编造 API。
抓官方文档用 WebFetch：

- PHP：`https://laravel.com/php/docs/{slug}`
- Go：`https://laravel.com/go/docs/{slug}`
- Rust：`https://laravel.com/rust/docs/{slug}`

某家确实没有对应组件时，写明「该实现暂无对应能力」，不要虚构代码。
常见的空档：PHP 无独立 Inertia / Workflows 页，Go / Rust 无 providers 页与 helpers 页。
404 时先试相邻 slug 或查文档导航和 sitemap，再下结论。

## VitePress 硬约束（踩过坑）

- 表格单元格的行内代码里不要写 `{{ ... }}`。
  VitePress 会把它当 Vue 插值表达式解析，导致构建失败。
  模板示例（Blade / Go template / Tera）放进 fenced code block 才安全。
- markdown 内的跨篇链接是硬校验，指向不存在的文件会直接让构建失败。
  sidebar 里的死链反而不检查。
  写跨篇指针前先确认目标文件存在；目标还没写就先用纯文字，目标篇完成后再补链接。
- 内部锚点用显式语义 id：`## 标题 {#cfg-read}`。
  不要写 `§3.1` 这类链接。
  数字开头的标题，VitePress 生成的 anchor 带下划线前缀，手写链接对不上。
- 库容量提示「chunks larger than 500 kB」是常规警告，不影响构建，不必处理。

## 工作流

- 动手前先读当前文件内容。
  用户可能在会话之外直接改文件，不要凭记忆覆盖。
- 多个写手并行时，各自只改分配给自己的文件。
  不要改 `config.mts`、首页、`.gitignore`，由协调方统一处理。
- 并行写手不要跑构建命令，会互相冲突。
  写完后由协调方统一跑 `npm run docs:build`。
- 构建后做这几项校验：
  逐篇比对 `::: code-group` 与 php / go / rust 代码块计数是否相等；
  grep 表格内 `{{` 是否为零；
  跨篇 md 链接目标是否存在；
  语义锚点引用与定义是否自洽。
- 提交前确认 `.gitignore` 生效，忽略项见该文件。
  本仓库对外公开，不要写入内部域名、内部仓库地址、真实项目名或人名。
