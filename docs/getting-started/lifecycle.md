# 生命周期（Lifecycle）

## 0. 一句话结论

三家都是「入口 → 内核 → 中间件 → 路由 → 处理器 → 响应原路返回」。
差别在应用何时构建，以及常驻进程怎么复用。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 入口 | `public/index.php` | `main.go` 的 `laravel.Run` | `src/main.rs` 的 `run` |
| 底层服务器 | Apache / Nginx + FPM，或 Octane | Go `net/http` | Axum + Tokio |
| 应用构建 | 每请求由内核引导 | 进程启动时按 `Options` 构建一次 | 进程启动时按 `configure` 构建一次 |
| 请求对象 | `Request` 由内核交给路由 | `*http.Request` 包成 `web.Request` | 内核给请求挂 context |
| 启动扩展点 | 服务提供者的 `register` / `boot` | `Configure`、`Register`、`Middleware` | provider 的 `register` / `boot` 加 `booted` |
| 响应出口 | `handleRequest` 调 `send` | 内核写出，`r.OnFinish` 收尾 | 内核记录状态与耗时后写出 |

心智锚点：把 Go 的 `laravel.Run(bootstrap.Options())` 与 Rust 的 `app::configure().run()` 看成 PHP 里「`index.php` 反复做的那次引导」，只是它只做一次。

来源：[PHP 生命周期](https://laravel.com/php/docs/lifecycle) · [Go 生命周期](https://laravel.com/go/docs/lifecycle) · [Rust 生命周期](https://laravel.com/rust/docs/lifecycle)

## 1. 全流程一览 {#flow}

请求到响应的主干三家一致。
分叉只在「应用何时构建」这一步。

```mermaid
flowchart TD
    A[请求进入入口] --> B[内核包装请求]
    B --> C[全局中间件]
    C --> D{路由匹配}
    D -->|命中| E[路由组中间件]
    D -->|未命中| F[public 静态文件或 fallback 或 404]
    E --> G[路由自身中间件]
    G --> H[控制器或 handler]
    H --> I[生成响应]
    I --> J[响应逆向穿过中间件]
    J --> K[内核写出并记录耗时]
    K --> L[客户端]
```

PHP 每请求从 `public/index.php` 重走一遍。
Go 与 Rust 只在启动时构建应用，之后共享已经建好的服务。[PHP First Steps](https://laravel.com/php/docs/lifecycle#first-steps) · [Go 创建应用](https://laravel.com/go/docs/lifecycle#creating-the-application) · [Rust 创建应用](https://laravel.com/rust/docs/lifecycle#creating-the-application)

## 2. 入口文件 {#entry}

::: code-group

```php [PHP]
<?php
// public/index.php —— 所有请求的入口
// Web 服务器（Apache / Nginx）把请求全部指向这里
$app = require_once __DIR__.'/../bootstrap/app.php';

// Composer 自动加载已由 bootstrap/app.php 之前的引导装入
// 应用实例调用 handleRequest，内部转给 HTTP 内核
$response = $app->handleRequest(
    Illuminate\Http\Request::capture()
);

$response->send();
```

```go [Go]
// main.go
func main() {
    laravel.Run(bootstrap.Options())
}
```

```rust [Rust]
// src/main.rs
use std::process::ExitCode;

fn main() -> ExitCode {
    app::configure().run()
}
```

:::

PHP 的 `index.php` 代码很少，只负责装载框架并取出应用实例。
第一个动作是创建应用 / 服务容器。[PHP First Steps](https://laravel.com/php/docs/lifecycle#first-steps)

Go 的 `laravel.Run` 无参数时跑 `serve`，默认监听 `127.0.0.1:8000`；带命令名时跑那条命令。[Go Running a command](https://laravel.com/go/docs/lifecycle#running-a-command)

Rust 的 `run` 同理，无参数启动服务，带命令名跑命令。[Rust Booting](https://laravel.com/rust/docs/lifecycle#booting)

## 3. 启动阶段：构建应用 {#startup}

三家都在这一阶段收集配置、路由与中间件，并在出错时一次性列出问题。

### 3.1 PHP：服务提供者 {#startup-provider}

请求按类型交给 HTTP 内核或 console 内核，内核先跑一组 bootstrappers。
这些 bootstrappers 配置错误处理、日志、环境检测等。[PHP Kernels](https://laravel.com/php/docs/lifecycle#http-console-kernels)

内核加载服务提供者时，先实例化，再对所有提供者调 `register`，全部注册完才逐个调 `boot`。
这样 `boot` 里能依赖任何已注册的容器绑定。[PHP Service Providers](https://laravel.com/php/docs/lifecycle#service-providers)

用户提供者放在 `app/Providers`，清单在 `bootstrap/providers.php`。

::: code-group

```php [PHP]
<?php
// bootstrap/providers.php 列出用户与第三方服务提供者
// app/Providers/AppServiceProvider.php
namespace App\Providers;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // 先对全部 provider 调 register，绑定进容器
    }

    public function boot(): void
    {
        // register 全部完成后才逐个 boot
    }
}
```

```go [Go]
// bootstrap/app.go
func Options() laravel.Options {
    return laravel.Options{
        Configure:  configure,
        Register:   register,
        Middleware: middleware,
        // Services 也在这里给出
    }
}

// main.go 把 Options 交给 laravel.Run
func main() {
    laravel.Run(bootstrap.Options())
}
```

```rust [Rust]
// src/app.rs
// configure 收集 providers、路由、中间件，再由 main.rs 调 run()
pub fn configure() {
    let builder = Application::configure()
        .with_services(|services| { /* ... */ })
        .with_routing(|route| { /* ... */ })
        .with_middleware(|middleware| { /* ... */ })
        .booted(|app| { /* ... */ });
    // 把 builder 交给 run()
}
```

:::

### 3.2 Go 与 Rust 的启动顺序 {#startup-order}

Go 的顺序是配置 → package 注册 → 应用注册 → 检查结果。
配置阶段读环境变量与 `.env`，再跑 `Configure`。
package 看到最终配置后追加自己的路由、中间件、视图、migration 与命令。[Go 创建应用](https://laravel.com/go/docs/lifecycle#creating-the-application)

应用自己的 `Register` 在 package 之后跑，中间件清单也在此时最后定稿。
数据库、缓存、session、队列先备好，但连库推迟到第一次查询。
最后检查坏环境变量或冲突路由，一次性报错并退出。[Go 创建应用](https://laravel.com/go/docs/lifecycle#creating-the-application)

Rust 的顺序是配置 → provider 注册 → 应用注册 → 检查 → boot。
配置阶段让配置文件覆盖 provider 设的默认值。
应用回调 `with_services`、`with_routing`、`with_middleware` 在全部 provider 之后跑。[Rust 创建应用](https://laravel.com/rust/docs/lifecycle#creating-the-application)

boot 阶段所有 provider 的 `boot` 先跑，再跑 `src/app.rs` 的 `booted` 回调。
应用只 boot 一次，之后每个请求与命令共享服务。
服务本身是懒构建的，第一次被 `Inject` 取用时才建。[Rust Booting](https://laravel.com/rust/docs/lifecycle#booting)

Go 把应用放进每个请求、job、命令的 context，不留全局状态。
Rust 的 `laravel::config()` 等 helper 从请求 context 读取。[Go 创建应用](https://laravel.com/go/docs/lifecycle#creating-the-application) · [Rust 内核](https://laravel.com/rust/docs/lifecycle#the-kernel)

## 4. 内核 {#kernel}

内核对整个应用来说是个黑盒：喂进请求，吐出响应。
HTTP 内核的 `handle` 接收 `Request`、返回 `Response`。[PHP Kernels](https://laravel.com/php/docs/lifecycle#http-console-kernels)

Go 的标准库服务器用 `*http.Request` 调应用，内核把它包成 `web.Request`。
内核只在请求来自可信代理时读 `X-Forwarded-*`，并分配 request ID、去掉路径末尾斜杠，再把应用塞进 context。[Go 内核](https://laravel.com/go/docs/lifecycle#the-kernel)

Rust 的内核对服务器而言就是整个应用。
它同样剥离不可信的转发头、分配 request ID 与 context。[Rust 内核](https://laravel.com/rust/docs/lifecycle#the-kernel)

Go 的 `/up` 健康检查在内核阶段就应答，早于任何中间件。[Go 内核](https://laravel.com/go/docs/lifecycle#the-kernel)

## 5. 全局中间件与路由匹配 {#middleware-routing}

全局中间件跑在路由之前。
它们加安全头、拒绝不服务的 Host、应答 CORS、裁剪表单字符串。
因为先于路由，method spoofing 才能把表单 `POST` 变成 `PUT` 或 `DELETE`。[Go 全局中间件与路由](https://laravel.com/go/docs/lifecycle#global-middleware-and-routing) · [Rust 全局中间件与路由](https://laravel.com/rust/docs/lifecycle#global-middleware-and-routing)

路由匹配的结果分三种：

- 路径匹配但方法不对，返回 `405`（Go 文档明确列出）[Go 全局中间件与路由](https://laravel.com/go/docs/lifecycle#global-middleware-and-routing)
- 没有路由命中，先找 `public/` 下的文件
- 仍无匹配，交给 fallback 路由，否则 `404`

PHP 的中间件栈由 HTTP 内核负责穿过，处理 session、维护模式与 CSRF。
请求通过后再交给 router 分发。[PHP Kernels](https://laravel.com/php/docs/lifecycle#http-console-kernels)

## 6. 路由中间件与处理器 {#route-handler}

路由命中后，先跑路由文件所在组的中间件，再跑路由自己的中间件，最后才是处理器。
`web` 组解密 cookie、开 session、查 CSRF；`api` 组默认无中间件。[Go The route](https://laravel.com/go/docs/lifecycle#the-route) · [Rust The route](https://laravel.com/rust/docs/lifecycle#the-route)

::: code-group

```php [PHP]
// routes/web.php
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\UserController;

Route::get('/users/{user}', [UserController::class, 'show'])
    ->middleware('auth');

// app/Http/Controllers/UserController.php
public function show(Request $request, User $user): Response
{
    // 到此处时 session、CSRF、认证中间件已跑完
    return response()->view('users.show', compact('user'));
}
```

```go [Go]
// routes/web.go
route.Get("/users/{user}", users.Show)

// handlers/users/show.go
func Show(r *web.Request) *web.Response {
    // 组的中间件与 auth.Authenticate 已跑完
    return inertia.Render("Users/Show", props)
}
```

```rust [Rust]
// src/routes/web.rs
route.get("/users/{user}", users::show);

// src/http/handlers/users.rs
pub async fn show() -> impl IntoResponse {
    // web 组中间件与 Authenticate 已跑完
    inertia::render("Users/Show", props)
}
```

:::

Go 在调 handler 前先读请求体，畸形或过大的 body 到不了业务代码。[Go The route](https://laravel.com/go/docs/lifecycle#the-route)

## 7. 响应返回 {#response}

响应沿原路逆向穿过路由中间件，每层都能改状态码、头与 cookie。
handler 返回错误或 panic 时，先被渲染成 `404` / `500` 之类的普通响应，中间件看到的仍是正常响应。[Go 发送响应](https://laravel.com/go/docs/lifecycle#sending-the-response) · [Rust 发送响应](https://laravel.com/rust/docs/lifecycle#sending-the-response)

PHP 的响应逐层退回路由中间件后，内核的 `handle` 把响应交回应用实例的 `handleRequest`，再调 `send` 把内容发给浏览器。[PHP Finishing Up](https://laravel.com/php/docs/lifecycle#finishing-up)

Go 的 session 在内核写响应前已保存，所以流式响应与文件从此刻才开始发送。
随后内核跑 `r.OnFinish` 回调并记录状态码与耗时。[Go 发送响应](https://laravel.com/go/docs/lifecycle#sending-the-response)

Rust 的内核记录状态码与耗时后写出响应。[Rust 发送响应](https://laravel.com/rust/docs/lifecycle#sending-the-response)

中间件失败或 panic 也会转成错误响应，单个请求失败不会拖垮服务器。

## 8. FPM 与 Octane {#octane}

传统 PHP 下，每个请求都从 `public/index.php` 重新走一遍引导。
FPM 进程模型即如此。

Octane 用 FrankenPHP、Open Swoole、Swoole 或 RoadRunner 服务应用。
它只 boot 一次，把应用常驻内存，再把请求高速喂进去。[Octane 介绍](https://laravel.com/php/docs/octane)

因为实例复用，服务提供者的 `register` 与 `boot` 只在 worker 首次启动时跑一次。
不要把容器或请求注入单例对象的构造函数，否则后续请求拿到的是旧容器或旧请求。
全局 `request` helper 始终返回当前请求，可安全使用。[Octane 依赖注入](https://laravel.com/php/docs/octane#dependency-injection-and-octane)

常驻内存还意味着静态数组会累积成内存泄漏，本地开发时应盯着内存占用。[Octane 内存泄漏](https://laravel.com/php/docs/octane#managing-memory-leaks)

部署后用 `octane:reload` 优雅重启 worker，让新代码载入内存。
改路由后刷新浏览器不会生效，开发时可用 `--watch` 自动重启。[Octane 重载](https://laravel.com/php/docs/octane#reloading-the-workers)

```bash
php artisan octane:start --watch
php artisan octane:reload
```

Go 与 Rust 是常驻二进制，天然只构建一次，没有 Octane 这一层。
两者收到 `SIGTERM` 会停止接新连接，给在途请求最多 `SERVER_SHUTDOWN_TIMEOUT`（默认 20 秒）收尾。[Go 关闭](https://laravel.com/go/docs/lifecycle#shutting-down)
