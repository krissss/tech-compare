# Laravel 三方对照

Laravel 的 PHP、Go、Rust 三种实现，按核心概念逐篇对照。

三家同为 Laravel 官方出品，共享概念名词与 CLI，底层实现各不相同。
本站把同一个概念的三段写法并排放，方便对照着读。

PHP 代码也会完整写出，即使你已经熟悉 PHP。
这样三列始终对齐，不用在脑子里补齐缺的那一列。

## 内容

共 34 篇，按 8 组组织：

| 分组 | 篇目 |
| --- | --- |
| 基础 | 总览、配置、多语言 |
| 请求 | 路由、请求与响应、中间件、验证、Sessions & Cookies、限流 |
| 数据 | 模型与查询、迁移、缓存、文件存储 |
| 用户与安全 | 认证、授权、社交登录、安全 |
| 页面 | Inertia、视图模板 |
| 后台任务 | 事件、队列、定时任务、并发、工作流、广播、通知 |
| 扩展 | 服务提供者、外部插件开发 |
| 工具与诊断 | 命令行、测试、HTTP 客户端、辅助函数与小工具、错误处理、可观测性 |

每篇开头是一张差异结论表，正文按小节展开三段代码对照，结尾是迁移要点速查。
完整目录见 [docs/index.md](./docs/index.md)。

三家关系、安装启动、部署与公共约定集中在「总览」篇，其余各篇不再重复。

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

代码块右上角的 Tab 可切换 PHP / Go / Rust。
任意一处切换后，全站代码块同步切换，选择会保存在浏览器本地。

内容均基于三家官方文档整理，每个结论后面附了对应链接。
PHP 文档在 `laravel.com/php/docs`，Go 与 Rust 分别在 `laravel.com/go/docs` 和 `laravel.com/rust/docs`。
