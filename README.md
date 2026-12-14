# Laravel 三方对照

Laravel 的 PHP、Go、Rust 三种实现，按核心概念逐篇对照。

三家同为 Laravel 官方出品，共享概念名词与 CLI，底层实现各不相同。
本站把同一个概念的三段写法并排放，方便对照着读。

PHP 代码也会完整写出，即使你已经熟悉 PHP。
这样三列始终对齐，不用在脑子里补齐缺的那一列。

## 本地运行

需要 Node.js 18+。

```bash
npm install
npm run docs:dev
```

打开终端显示的地址，默认是 `http://localhost:5173`。

生成静态站点并本地预览：

```bash
npm run docs:build
npm run docs:preview
```

产物在 `docs/.vitepress/dist/`。

## 阅读方式

三家关系、安装启动、部署与公共约定集中在总览篇，其余各篇不再重复。
每篇开头是差异结论表，正文按小节展开三段代码对照。

代码块右上角的 Tab 可切换 PHP / Go / Rust。
任意一处切换后，全站代码块同步切换，选择会保存在浏览器本地。

内容均基于三家官方文档整理，每个结论后面附了对应链接。
PHP 文档在 `laravel.com/php/docs`，Go 与 Rust 分别在 `laravel.com/go/docs` 和 `laravel.com/rust/docs`。
