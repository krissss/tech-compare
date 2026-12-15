# AGENTS.md

本文档站在仓库根目录，对在本仓库工作的 AI agent 生效。
面向读者的项目介绍见 [README.md](./README.md)，这里只讲仓库约定。

## 路径约定

sidebar 用 `/{集合}/{分组}/{篇目}` 绝对路径，集合内跨篇链接用相对于当前文件的 `./` 路径。
跨集合链接用 `/{集合}/{篇目}`，写前确认目标篇目存在。
新增集合只改 `.vitepress/sets.ts`（config 与切换组件共用）；新增篇目先确认集合与分组归属，再改 `sets.ts`，最后全局校验链接。
站点首页只做集合索引；集合总览在 `{集合}/index.md`，不要重建 `overview.md`。

## 技术约定（改动前先读）

**Tab 全局联动**由 `.vitepress/theme/langSync.ts` 实现。
它在 DOM 层监听点击，读 `label[data-title]`，写入 localStorage，再同步所有 `.vp-code-group`。
VitePress 没有暴露稳定的 code-group Vue 组件，所以不要试图换成组件层实现。
允许值来自 `sets.ts` 当前集合的 `participants`：Laravel 三方为 PHP / Go / Rust，Laravel 与 webman 为 Laravel / webman。
各集合的 Tab 选择独立存储；Laravel 三方沿用旧 key `laravel-compare-lang`，新集合用 `tech-compare-tab:{集合名}`。

**Tab 无跳动**由 `style.css` 实现。
参与各方的代码块用 CSS Grid 叠在同一格（`grid-area: 1 / 1`）。
非当前方用 `visibility: hidden` 而非 `display: none`。
这样组高固定为最高块，切 Tab 时页面不跳。
改动联动或样式前先确认这两处仍成立。

**侧栏按集合显示**由 `config.mts` + `sets.ts` 生成的对象式 `sidebar` 实现。
key 是 `/{集合}/` 路径前缀；首页无侧栏，分篇页只显示文章分组，不显示集合名或返回项。
分组设 `collapsed: false`，默认展开但仍可手动折叠。
侧栏菜单文字写成 `中文<span class="sidebar-en">English</span>`：VitePress 用 `v-html` 渲染 menu text，英文副标题由 `style.css` 的 `.sidebar-en` 控制为另起一行、小字淡色，避免窄栏换行。
集合切换由 `nav-bar-title-after` 插槽的 `CollectionTitle.vue` 承担：左上角标题显示当前集合名，标题文字沿用顶部链接回首页，标题旁箭头按钮展开集合列表，选中跳目标集合首页。
`themeConfig.siteTitle: false` 关掉默认站点标题，文案取自 `sets.ts` 的 `siteTitle` 与集合 `text`。
不要恢复 nav / search，也不要把集合名塞进侧栏或正文。

**首页是普通文档页**，不用 `layout: home`。
顶部已移除 nav 与 search，只保留主题切换。
不要在 config 里加回 `nav` 或 `search`。

**文章元信息**（更新时间 + 字数）由 `ArticleMeta.vue` + `vitepress-plugin-word-count` 实现。
插件在渲染期把 `wordCount` 注入 frontmatter，`lastUpdated` 来自 config 的 `lastUpdated: true`（数据仍需开启）。
VitePress 没有「标题后」插槽，组件挂在 `doc-before`，靠 MutationObserver 等 h1 出现后把自身移到 h1 后面；首次挂载直接移会找不到 h1。
页脚那份更新时间由 `style.css` 的 `.VPDocFooter .last-updated` 隐藏，避免重复。
首页（`/`）用 `isHome` 隐藏元信息——它是集合索引，没有正文。
间距由 `.article-meta { margin: 12px 0 0 }` 与 `.article-meta + h2 { margin-top: 32px }` 控制：标题下方留白、与下一节的 48px 默认节奏收紧。

**侧栏分组引导线与选中高亮**由 `style.css` 两条规则实现：
- `.VPSidebarItem.level-0 > .items` 加 `border-left` + `padding-left: 16px`（VitePress 默认只给 level-1+ 的 `.items` 加）。竖线落在 `.items` 左边缘，正好与一级分组标题 `.text` 的文字左边缘同一 x；不要加 `margin-left`，否则竖线会跑到标题左侧。子项文字靠 padding 缩进 17px，默认 `.indicator { left: -17px }` 因此自动压回竖线上。
- `.VPSidebarItem.level-1.is-active > .item > .indicator` 给选中项竖线上品牌色；VitePress 默认只给 level-2+ 上色，本站文章是 level-1，必须单独补。
改这两处前先确认竖线 x 与一级标题文字 x 相等、选中高亮仍在。

**Mermaid 图**由 `vitepress-plugin-mermaid` 支持。
config.mts 用 `withMermaid(defineConfig({...}))` 包装，配置里留了空的 `mermaid: {}`。
插件自动注册 `Mermaid.vue`，明暗主题随 body 的 `dark` class 切换，无需在 theme 里注册组件或引 CSS。
依赖是 `vitepress-plugin-mermaid` + `mermaid@^11`（插件 peer 只到 mermaid 11，别升到 12）。
` ```mermaid ` 围栏会被渲染成组件，不要改成别的写法。

**dev 白屏坑**：插件自带的 `optimizeDeps.include` 漏了 mermaid 本身。
不补的话 dev 加载 mermaid 原始 ESM，其内联的 fastdom 子路径报
`does not provide an export named 'default'`，`#app` 挂不上，整页白屏。
生产构建（Rollup）不受影响，所以只在 `npm run docs:dev` 暴露。
修法：config 里加 `vite.optimizeDeps.include: ['mermaid']`。
改完需让 Vite 重启并重建预构建（改 config 会触发；必要时删 `.vitepress/cache/deps` 再触发一次 config 改动）。

## 写作规范

- 单行内容密度降低。多分号、多事项的一行拆成多行或逐步罗列。
- 有事实依据的结论，就近在文本后附来源链接，不要只在文末堆参考。
- 同一件事只在一处详述，其它位置留指针。
- mermaid 图中不用 `<br>` 换行。
- 文档正文不要写「面向谁」「本系列说明」这类元描述。
  定位与阅读方式放在首页和 README，正文直接进入内容。

## 新增篇目的固定格式

每篇严格按这个骨架写：

1. 一级标题 `# 中文（English）`。标题的中文部分与 sidebar 菜单文字的中文部分一致。
2. `## 0. 一句话结论`。简短结论 + 各方对比表（列固定为 维度 + 本篇参与方）+ 心智锚点 + 来源链接行。
3. 正文各节 `## N. 标题 {#语义id}`。N 从 1 起。需要时用 `### N.M 子标题 {#语义id}`。
4. 各方代码对照用 `::: code-group`，内部依次是：
   ````md
   ```a [参与方 A]
   // ...
   ```

   ```b [参与方 B]
   // ...
   ```
   ````
   各方代码都必须写全，即使读者熟悉其中一方。段数与顺序按本篇参与方固定，不可缺段。
5. 每个事实性结论后附官方文档链接，指向具体章节 anchor 优先。
6. 不要写「迁移要点速查」这类总结节。本站的目标是概念对照，不是迁移指南。

内容必须来自各方官方文档，不要凭记忆编造 API。
抓官方文档用 WebFetch，按篇目在对应官方文档站定位到具体章节。
某方确实没有对应能力时，写明「该实现暂无对应能力」，不要虚构代码。
404 时先试相邻 slug 或查文档导航和 sitemap，再下结论。

## VitePress 硬约束（踩过坑）

- 表格单元格或正文行内代码里不要写 `{{ ... }}`，只有 fenced code block 内安全。
  VitePress 会把围栏外的双花括号当 Vue 插值表达式解析，导致构建失败。
  模板示例放进 fenced code block 才安全。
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
  逐篇核对 `::: code-group` 内代码块数量与本篇参与方数量一致，各方齐备、顺序固定；
  grep 表格内 `{{` 是否为零；
  跨篇 md 链接目标是否存在；
  语义锚点引用与定义是否自洽；
  `sets.ts` 中每个 `name` 都有同名集合目录，分组为 `collapsed: false`。
- 提交前确认 `.gitignore` 生效，忽略项见该文件。
  本仓库对外公开，不要写入内部域名、内部仓库地址、真实项目名或人名。
