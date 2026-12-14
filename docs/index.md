# 总览（Overview）

本系列逐篇对照 Laravel 的 PHP、Go、Rust 三种实现，按核心组件组织。
本篇先交代三者关系与通用基础。
后续各篇只讨论组件本身，公共信息不再重复。

## 1. 关系定位 {#relation}

三者同为 Laravel 官方出品，共享概念名词、CLI、Inertia 与 Laravel Cloud。

PHP 是成熟母体。
Go 与 Rust 是新兴实现，目前均为 beta。

差异集中在底层基座、并发模型与交付物。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 角色定位 | 母体、生产主力 | 新语言实现，beta | 新语言实现，beta |
| 成熟度 | 稳定，13.x | beta，1.0 前 API 与配置可能变 | beta，1.0 前 API 与配置可能变 |
| 底层基座 | Symfony 组件栈 | Go 标准库 `net/http`<br>app 即 `http.Handler` | Axum + Tokio<br>全异步 |
| 并发模型 | 请求生命周期（FPM / Octane） | 每请求一个 goroutine | async/await 全程非阻塞 |
| 交付物 | 源码 + PHP 运行时 | 单一二进制<br>含 migrations / seeders / views | 单一二进制<br>含 migrations / seeders / views |
| 模块 / 包名 | 无强约束 | Go module 恒为 `app`<br>导入用 `app/...` | library 恒为 `app`<br>导入用 `app::` |
| 语言版本 | PHP 8.5 | Go 1.27+ | Rust 1.99+ |
| 前端方案 | Inertia + Vite（可选） | 内置 Inertia<br>React / TS / Tailwind + Vite Plus | 内置 Inertia<br>React / TS / Tailwind + Vite Plus |
| 默认数据库 | 依 starter kit | PostgreSQL | PostgreSQL |
| 部署平台 | Laravel Cloud / 自建 PHP 环境 | Laravel Cloud / 任意 Linux 服务器 | Laravel Cloud / 任意 Linux 服务器 |
| 许可证 | MIT | MIT | MIT |

来源：[PHP](https://laravel.com/php) · [Go](https://laravel.com/go) · [Rust](https://laravel.com/rust)

### 1.1 换语言不用重学的

- 概念名：routing、models、migrations、cache、filesystem、queues、workflows、auth、authorization、notifications、broadcasting、Inertia
- CLI：同一个 `laravel` 命令
- 配置来源：同一套环境变量与 `.env` 机制
- 命令语义：`config:`、`migrate`、`queue:work`
- 托管平台：Laravel Cloud

### 1.2 要重新建立肌肉记忆的

| 方面 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 类型系统 | 动态 | 静态强类型 | 静态强类型<br>所有权 + 编译期查询校验 |
| 并发写法 | 同步请求 | goroutine<br>`task.Run` / `task.Both` | async<br>`task::try_join!` |
| 代码形态 | 数组配置 / Facade | 结构体字段<br>显式传 context | 派生宏<br>全局函数 |
| 部署单元 | 源码解释执行 | 编译成单二进制 | 编译成单二进制 |

来源：[Go 首页](https://laravel.com/go) · [Rust 首页](https://laravel.com/rust)

### 1.3 官方 benchmark

Rust 首页给出一组 Laravel Cloud 同负载数据：

- 吞吐：Rust 1774 req/s，PHP 97 req/s
- 内存：Rust 16 MB，PHP 134 MB
- 冷启动：Rust 154 ms，PHP 712 ms

这是厂商基准，方向性参考即可。
Go 首页主打毫秒级编译与每请求一个 goroutine，未给出同类数字。

来源：[Rust benchmark](https://laravel.com/rust) · [Go 首页](https://laravel.com/go)

## 2. 安装

三家共用同一个 Laravel CLI。

```bash
curl -fsSL https://laravel.com/install.sh | sh
```

Windows 用 PowerShell：

```powershell
powershell -ExecutionPolicy Bypass -c "irm https://laravel.com/install.ps1 | iex"
```

CLI 装在 `~/.laravel/bin`。
若机器上装过 Herd 或旧版 Composer installer，用 `laravel --version` 确认输出以 `Laravel CLI` 开头。
冲突时按文档调整 shell 配置里的 `PATH` 顺序。

来源：[PHP 安装](https://laravel.com/php/docs/installation) · [Go 安装](https://laravel.com/go/docs/installation) · [Rust 安装](https://laravel.com/rust/docs/installation)

### 2.1 前置依赖

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 语言运行时 | PHP 8.5 + Composer | Go 1.27+ | Rust 1.99+（rustup） |
| 前端 | Node/NPM 或 Bun | Node.js（LTS） | Node.js（LTS） |
| 其它 | Git | Git | Git |

PHP 与 Composer 可用官方脚本安装：

```bash
/bin/bash -c "$(curl -fsSL https://php.new/install/mac/8.5)"
```

Go 与 Rust 分别走 [go.dev/dl](https://go.dev/dl/) 与 [rustup.rs](https://rustup.rs)。

来源：[PHP 安装](https://laravel.com/php/docs/installation) · [Go 安装](https://laravel.com/go/docs/installation) · [Rust 安装](https://laravel.com/rust/docs/installation)

### 2.2 创建项目

命令相同，语言靠提示或参数选择。

```bash
laravel new example-app
cd example-app
```

交互提示里选 PHP、Go 或 Rust。
想跳过提示就传 `--php`、`--go` 或 `--rust`。

CLI 会自动完成三件事：

- 生成 `.env`，其中含 `APP_KEY`
- 安装前端依赖
- 编译前端

三家默认都带 Inertia、React、TypeScript、Tailwind 与 Vite。
Go 与 Rust 用的是 Vite Plus。

命名约定有个高频困惑点：

- Go 项目 module 恒为 `app`，自己的包从 `app/...` 导入
- Rust library 恒为 `app`，从 `app::...` 导入
- 与目录名无关，PHP 无此约束

来源：[Go 安装](https://laravel.com/go/docs/installation) · [Rust 安装](https://laravel.com/rust/docs/installation)

## 3. 启动（本地开发）

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 启动命令 | `composer run dev` | `laravel dev` | `laravel dev` |
| 一次拉起 | dev server<br>queue worker<br>Vite | app<br>queue worker<br>Vite Plus | app<br>queue worker<br>Vite Plus |
| 访问地址 | `http://localhost:8000` | `http://127.0.0.1:8000` | `http://127.0.0.1:8000` |
| 首次准备 | `npm install`<br>`npm run build` | 无需，CLI 已装好 | 无需，CLI 已装好 |
| 改动后 | Vite HMR<br>PHP 改动刷新 | 自动重建重启<br>浏览器刷新 | 自动重建重启<br>浏览器刷新 |

::: code-group

```bash [PHP]
cd example-app
npm install && npm run build
composer run dev
```

```bash [Go]
cd example-app
laravel dev
```

```bash [Rust]
cd example-app
laravel dev
```

:::

来源：[PHP 安装](https://laravel.com/php/docs/installation) · [Go 安装](https://laravel.com/go/docs/installation) · [Rust 安装](https://laravel.com/rust/docs/installation)

### 3.1 应用内命令的入口 {#app-commands}

后续各篇的示例命令会反复出现这个差异。

PHP 走 artisan。
Go 与 Rust 走 `laravel` 子命令，CLI 会先编译应用，只在编译失败时输出编译器信息。
生产环境直接调二进制。

::: code-group

```bash [PHP]
php artisan route:list
php artisan migrate
```

```bash [Go]
laravel route:list
laravel migrate

# 生产
./app route:list
```

```bash [Rust]
laravel route:list
laravel migrate

# 生产
./example-app route:list
```

:::

自检命令三家一致。

```bash
laravel list          # 列出全部命令
npm run check         # 前端格式、lint、类型检查
npm run check:fix     # 应用可自动修复项
```

来源：[Go 安装](https://laravel.com/go/docs/installation) · [Rust 安装](https://laravel.com/rust/docs/installation)

## 4. 部署

### 4.1 构建产物

PHP 部署源码，由运行时解释。
Go 与 Rust 编译成单一二进制，把 migrations、seeders 与 views 一起编进去。

PHP 部署源码，Web 服务器指向 `public/`。
Go 与 Rust 编译成二进制，Rust 产物在 `target/release/` 以项目名命名。

::: code-group

```bash [PHP]
composer install --optimize-autoloader --no-dev
php artisan config:cache
```

```bash [Go]
npm run build
go build -o app .

# 跨平台交叉编译
GOOS=linux GOARCH=amd64 go build -o app .
```

```bash [Rust]
npm run build
cargo build --release
```

:::

用 SSR 时三家都改跑 `npm run build:ssr`，并在生产环境设 `INERTIA_SSR=true`。
同时并行运行 `node bootstrap/ssr/app.js`。

来源：[Go 部署](https://laravel.com/go/docs/deployment) · [Rust 部署](https://laravel.com/rust/docs/deployment)

### 4.2 服务器上的目录

Go 与 Rust 的二进制之外还要放几个目录。

| | Go | Rust |
| --- | --- | --- |
| 二进制 | `app` | `example-app`（在 `target/release/`） |
| 配套目录 | `public/`<br>`storage/`<br>SSR 时 `bootstrap/ssr/` | `public/`<br>`resources/views/`<br>`storage/`<br>SSR 时 `bootstrap/ssr/` |
| 启动位置 | 从含 `public/`、`storage/` 的目录启动<br>进程管理器异地启动时设 `APP_BASE_PATH` | 同左 |
| 存储 | 本地 `storage/` 属于单机<br>生产改用 S3 兼容盘或 Cloud Object Storage | 同左 |

来源：[Go 部署](https://laravel.com/go/docs/deployment) · [Rust 部署](https://laravel.com/rust/docs/deployment)

### 4.3 生产环境变量 {#prod-env}

三家共用一套约定。

```dotenv
APP_ENV=production
APP_DEBUG=false
APP_KEY=base64:...
APP_URL=https://example.com
DATABASE_URL=postgres://user:pass@db.example.com/example
```

几条要点：

- 服务器或进程管理器的环境变量优先于 `.env`
- `APP_KEY` 生产必须与本地不同，Go 用 `./app key:generate --show` 生成，Cloud 按环境自动生成
- `APP_DEBUG` 生产必须为 `false`，开启会把错误与堆栈展示给访客
- Go 在未设 `APP_ENV` 时按 `production` 处理
- 生产环境跑破坏性命令（如 `migrate`）会要求确认

来源：[Go 部署](https://laravel.com/go/docs/deployment) · [Rust 部署](https://laravel.com/rust/docs/deployment)

### 4.4 运行与进程管理 {#run-server}

::: code-group

```bash [Go]
./app
```

```bash [Rust]
./example-app
```

:::

两者默认监听 `127.0.0.1:8000`。
容器或跨机访问时监听所有网卡：

```dotenv
SERVER_HOST=0.0.0.0
SERVER_PORT=8000
```

进程管理要点：

- 交给 systemd 或容器平台托管，开机自启、崩溃重启
- 发新版等于替换二进制加重启进程
- 收到 `SIGTERM` 后停止接新连接，给在途请求时间收尾
- 优雅关闭超时默认 20 秒，用 `SERVER_SHUTDOWN_TIMEOUT` 调整，需小于进程管理器的 kill 宽限期
- 超时请求返回 `503`
- 健康检查走内置 `/up`，启动完成后返回 `200`
- 连接数上限默认 8192，用 `SERVER_MAX_CONNECTIONS` 调整，`0` 表示不限
- Rust 另有 `SERVER_IDLE_TIMEOUT`，默认 75 秒空闲断连，需高于反向代理的 upstream 超时

来源：[Go 部署](https://laravel.com/go/docs/deployment) · [Rust 部署](https://laravel.com/rust/docs/deployment)

### 4.5 迁移、队列、定时

::: code-group

```bash [Go]
./app migrate --force
./app queue:work

# 每分钟一条 cron
* * * * * cd /path/to/app && ./app schedule:run >> /dev/null 2>&1
```

```bash [Rust]
./example-app migrate --force
./example-app queue:work

# 每分钟一条 cron
* * * * * cd /path/to/example-app && ./example-app schedule:run >> /dev/null 2>&1
```

:::

部署时的几条规则：

- `migrate` 生产需 `--force`
- 多机部署只在一台或一个部署步骤跑，迁移过程会持数据库锁
- 队列 worker 用启动时的代码运行，每次部署都要随二进制一起重启
- Go 另有 `./app queue:restart`，让 worker 优雅退出重启
- sub-minute 任务在替换二进制后跑 `schedule:interrupt`，避免旧代码继续跑到分钟结束

来源：[Go 部署](https://laravel.com/go/docs/deployment) · [Rust 部署](https://laravel.com/rust/docs/deployment)

### 4.6 Laravel Cloud

Git push 即构建、跑迁移、无损滚动。
包含自动扩缩容与 scale-to-zero、PR 预览环境、托管数据库、缓存、队列、WebSocket、对象存储，以及 HTTPS、边缘网络、日志与指标。

Go/Rust 因为是二进制，在 Cloud 上自动监听给定地址端口、信任代理、按环境生成 `APP_KEY`，无需设 `SERVER_HOST` 与 `SERVER_PORT`。

::: code-group

```bash [Go]
# Build commands
npm ci && npm run build
go build -o app .

# Deploy commands
./app migrate --force
```

```bash [Rust]
# Build commands
cargo build --release
npm ci && npm run build

# Deploy commands
example-app migrate --force
```

:::

来源：[Go 部署](https://laravel.com/go/docs/deployment) · [Rust 部署](https://laravel.com/rust/docs/deployment)

## 5. 公共约定速查

前文已展开的约定，这里只列指针。

| 约定 | 详见 |
| --- | --- |
| CLI 与命令入口 | [§3.1](#app-commands) |
| 环境变量与生产必备项 | [§4.3](#prod-env) |
| 健康检查、监听地址、优雅关闭 | [§4.4](#run-server) |
| 模块命名与交付物 | [§1](#relation) |
| 项目目录结构 | [目录结构](./getting-started/structure.md) |
| 配置读取 | [配置](./getting-started/configuration.md) |
| 请求从入口到响应的流程 | [生命周期](./getting-started/lifecycle.md) |
| 数据源支持与连接配置 | [数据库入门](./database/getting-started.md) |
| 会话与 Cookie | [Session](./basics/session.md) · [Cookies](./basics/cookies.md) |
