# 可观测性（Observability）

## 0. 一句话结论

三家都提供结构化日志和请求上下文。
差别在底层库、追踪能力和本地面板：

- PHP 基于 Monolog，配 Telescope 看本地请求
- Go 基于标准库 `log/slog`，配 OpenTelemetry 导出追踪
- Rust 基于 `tracing`，配 OpenTelemetry 导出追踪

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 日志库 | Monolog，`Log` facade | `log/slog` | `tracing` 宏 |
| 默认入口 | `Log::info()` | `slog.InfoContext(ctx, ...)` | `tracing::info!(...)` |
| 配置文件 | `config/logging.php` | `.env` 的 `LOG_*` | `.env` 的 `LOG_*` + 可选 `src/config/logging.rs` |
| 常见 channel | `stack` / `single` / `daily` / `slack` | `stderr` / `stdout` / `daily` | `stderr` / `stdout` / `daily` |
| 请求 ID | 需中间件自己生成 | 自动生成，带头 `X-Request-Id` | 自动生成，带头 `X-Request-Id` |
| 共享上下文 | `Log::withContext()` / `shareContext()` | `log.With(ctx, ...)` | `context::add(...)` |
| 结构化字段 | 占位符加数组 | key/value 参数 | `field = value` |
| 分布式追踪 | 该实现暂无对应能力 | OpenTelemetry OTLP | OpenTelemetry OTLP |
| 本地面板 | Telescope | 该实现暂无对应能力 | 该实现暂无对应能力 |
| 实时看日志 | Pail | `laravel dev` 输出 | `laravel dev` 输出 |

心智锚点：
PHP 是「facade 写日志，数组给上下文」。
Go 是「`XxxContext` 写日志，key/value 给字段」。
Rust 是「宏写日志，span 自动带请求上下文」。
Go 与 Rust 的日志行自动带 request ID，PHP 要自己在中间件里加。

来源：[PHP 日志](https://laravel.com/php/docs/logging) · [PHP Telescope](https://laravel.com/php/docs/telescope) · [Go 日志](https://laravel.com/go/docs/logging) · [Go 追踪](https://laravel.com/go/docs/tracing) · [Rust 日志](https://laravel.com/rust/docs/logging) · [Rust 追踪](https://laravel.com/rust/docs/tracing)

## 1. 三条观测线 {#obs-lines}

官方文档把观测拆成三块。
三家的覆盖面不一样。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 结构化日志 | 有 | 有 | 有 |
| 请求上下文标记 | 手动 | 自动 | 自动 |
| 错误自动上报 | 有 | 有 | 有 |
| 分布式追踪 | 该实现暂无对应能力 | 有 | 有 |
| Web 调试面板 | Telescope | 该实现暂无对应能力 | 该实现暂无对应能力 |

Go 与 Rust 的日志和追踪共用同一套 context。
请求、命令、队列任务、workflow 步骤各自带标记。
事件与任务本身见事件、队列、调度章节。

来源：[Go 日志](https://laravel.com/go/docs/logging) · [Rust 日志](https://laravel.com/rust/docs/logging) · [PHP Telescope](https://laravel.com/php/docs/telescope)

## 2. 通道与配置 {#obs-config}

### 2.1 默认配置 {#obs-config-default}

新应用默认把 `info` 及以上写到标准错误，不写文件。

::: code-group

```php [PHP]
<?php

// config/logging.php
'default' => env('LOG_CHANNEL', 'stack'),

'channels' => [
    'stack' => [
        'driver' => 'stack',
        'channels' => ['single'],
        'ignore_exceptions' => false,
    ],

    'single' => [
        'driver' => 'single',
        'path' => storage_path('logs/laravel.log'),
        'level' => env('LOG_LEVEL', 'debug'),
    ],
],
```

```go [Go]
// .env
LOG_CHANNEL=stderr
LOG_LEVEL=info
LOG_FORMAT=text

// 同时写两个 channel
// LOG_CHANNEL=stderr,daily
// LOG_DAILY_LEVEL=warning
// LOG_DAILY_FORMAT=json
```

```rust [Rust]
// .env
LOG_CHANNEL=stderr
LOG_LEVEL=info
LOG_FORMAT=text
// RUST_LOG 与 LOG_LEVEL 都支持 filter，RUST_LOG 优先

// 同时写两个 channel 并各自设级别
// LOG_CHANNEL=stderr,daily
// LOG_DAILY_LEVEL=warn
```

:::

PHP 的默认 channel 是 `stack`，再把多个 channel 聚合起来。
Go 与 Rust 用逗号分隔 channel 名。
三家都支持 `daily` 轮转，默认保留 14 天。

来源：[PHP 日志配置](https://laravel.com/php/docs/logging#configuration) · [Go 日志配置](https://laravel.com/go/docs/logging#configuration) · [Rust 日志配置](https://laravel.com/rust/docs/logging#configuration)

### 2.2 级别与格式 {#obs-levels}

::: code-group

```php [PHP]
<?php

// RFC 5424，从高到低
// emergency alert critical error warning notice info debug

use Illuminate\Support\Facades\Log;

Log::debug('An informational message.');
Log::emergency('The system is down!');

// JSON 与 Slack 由通道配置决定
```

```go [Go]
// 级别：debug info warning error
LOG_LEVEL=info,app/orders=debug,sms=warning
LOG_FORMAT=json

// 常见包单独设级别
// 完整 import path 或尾部路径片段都可匹配
```

```rust [Rust]
// 级别：trace debug info warn error
LOG_LEVEL=info,app=debug,hyper=warn
LOG_FORMAT=json

// 完全关闭日志
// LOG_LEVEL=off
```

:::

Go 的 `LOG_LEVEL` 支持按包覆盖，用逗号追加 `package=level`。
Rust 用 `tracing` 的 filter 语法，`RUST_LOG` 优先于 `LOG_LEVEL`。
PHP 用通道的 `level` 选项控制阈值。

来源：[PHP 日志级别](https://laravel.com/php/docs/logging#log-levels) · [Go 日志级别](https://laravel.com/go/docs/logging#log-levels) · [Rust 日志级别](https://laravel.com/rust/docs/logging#log-levels)

## 3. 写日志 {#obs-write}

### 3.1 基本写法 {#obs-write-basic}

Go 必须用名字带 `Context` 的函数，否则日志不带请求标记。

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Support\Facades\Log;

class UserController extends Controller
{
    public function show(string $id): void
    {
        Log::info('Showing the user profile for user: {id}', ['id' => $id]);

        $user = User::findOrFail($id);
        Log::channel('slack')->info('Profile viewed', ['id' => $user->id]);
    }
}
```

```go [Go]
package orders

import (
    "log/slog"

    "go.laravel.com/web"
)

func Store(r *web.Request) *web.Response {
    slog.DebugContext(r, "Looking up the user.")
    slog.InfoContext(r, "Order placed.")
    slog.WarnContext(r, "The mail provider is slow.")
    slog.ErrorContext(r, "The welcome email couldn't be sent.")

    return web.NoContent()
}

// 非 request 代码传 ctx
func Index(ctx context.Context) {
    slog.InfoContext(ctx, "Indexing started.")
}
```

```rust [Rust]
use laravel::prelude::*;

tracing::trace!("Checking the post's tags");
tracing::debug!("Looking up the user");
tracing::info!("Post published");
tracing::warn!("The mail provider is slow");
tracing::error!("The welcome email couldn't be sent");
```

:::

PHP 写 `slog.Info` 这种不带 context 的函数没有对应问题。
Go 不传 context 的 `slog.Info` 会丢掉请求标记。
Rust 的请求 span 自动包裹 handler，宏不用显式传 context。

来源：[PHP 写日志](https://laravel.com/php/docs/logging#writing-log-messages) · [Go 写日志](https://laravel.com/go/docs/logging#writing-log-messages) · [Rust 写日志](https://laravel.com/rust/docs/logging#writing-log-messages)

### 3.2 结构化字段 {#obs-fields}

把 ID 这类值作为字段传，不要拼进消息。
消息固定才方便搜索和统计。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Log;

// 占位符加数组
Log::info('User {id} failed to login.', ['id' => $user->id]);

// 临时 channel
Log::stack(['single', 'slack'])->info('Something happened!');
```

```go [Go]
package orders

import (
    "log/slog"

    "go.laravel.com/web"
)

func Store(r *web.Request) *web.Response {
    slog.InfoContext(r, "Order placed.", "order", 1042, "total", 4999)

    slog.InfoContext(r, "Order placed.",
        "order", 1042,
        slog.Group("customer", "id", 7, "email", "a@example.com"),
    )

    return web.NoContent()
}
```

```rust [Rust]
use laravel::model::update;
use laravel::prelude::*;

use crate::models::{Post, User};

pub async fn publish(
    Authenticated(user): Authenticated<User>,
    mut post: Post,
) -> laravel::Result<Redirect> {
    update!(post { published_at: laravel::now() }).await?;

    tracing::info!(post.id = post.id, user.id = user.id, "Post published");

    // 非基础类型加 % 用 Display，加 ? 用 Debug
    tracing::warn!(%user.email, ?user.email_verified_at, "The welcome email bounced");

    Ok(Redirect::back())
}
```

:::

Rust 的字段只支持数字、字符串、布尔。
其它类型不加 `%` 或 `?` 会编译不过。
Go 的字段是 key/value 成对出现，`slog.Group` 用来分组。

来源：[PHP 上下文信息](https://laravel.com/php/docs/logging#contextual-information) · [Go 结构化字段](https://laravel.com/go/docs/logging#structured-fields) · [Rust 结构化字段](https://laravel.com/rust/docs/logging#structured-fields)

## 4. 请求上下文与请求 ID {#obs-context}

### 4.1 自动生成与读取 {#obs-request-id}

Go 与 Rust 自动生成请求 ID。
PHP 要在中间件里自己造。

::: code-group

```php [PHP]
<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class AssignRequestId
{
    public function handle(Request $request, Closure $next): Response
    {
        $requestId = (string) Str::uuid();

        Log::shareContext(['request-id' => $requestId]);

        $response = $next($request);
        $response->headers->set('Request-Id', $requestId);

        return $response;
    }
}
```

```go [Go]
package requests

import (
    "go.laravel.com/web"
)

func Show(r *web.Request) *web.Response {
    // 响应已自动带 X-Request-Id
    // 上游带了该 header 时 Laravel 会保留
    return web.Text("Your request was " + r.ID())
}

// 只拿到 context 的代码
func Lookup(ctx context.Context) string {
    return web.RequestID(ctx)
}
```

```rust [Rust]
use laravel::http::RequestId;

// 每个 response 自动带 X-Request-Id
// 上游带了该 header 时 Laravel 会保留
pub async fn show(id: RequestId) -> String {
    format!("Your request was {id}")
}
```

:::

PHP 的 `shareContext` 作用于所有通道，`withContext` 只作用于当前通道。

来源：[PHP 上下文共享](https://laravel.com/php/docs/logging#contextual-information) · [Go 请求 ID](https://laravel.com/go/docs/logging#request-ids) · [Rust 请求 ID](https://laravel.com/rust/docs/logging#request-ids)

### 4.2 添加共享上下文 {#obs-add-context}

多租户应用常把 tenant 加到请求期间的每条日志。

::: code-group

```php [PHP]
<?php

// 中间件里设置，后续日志都带上
Log::withContext([
    'tenant' => $request->user()->tenant_id,
]);
```

```go [Go]
package middleware

import (
    "strings"

    "go.laravel.com/log"
    "go.laravel.com/web"
)

func IdentifyTenant(r *web.Request, next web.Next) *web.Response {
    tenant, _, _ := strings.Cut(r.Host, ".")

    return next(r.WithContext(log.With(r, "tenant", tenant)))
}

// 只在 context 里存、不写进日志用 log.WithHidden
```

```rust [Rust]
use laravel::context::add;

// request 期间后续每条日志都带上
// reported errors 也会带上
add("tenant", "acme");

// 只存不写进日志用 add_hidden
```

:::

Go 加到 context 的值会传播到派生出的队列任务。
Rust 的 context value 也会进 reported errors。
请求完成那行日志用的是请求开始时的 context。

来源：[Go 添加上下文](https://laravel.com/go/docs/logging#adding-context) · [Rust 添加上下文](https://laravel.com/rust/docs/logging#adding-context) · [PHP 日志上下文](https://laravel.com/php/docs/logging#contextual-information)

## 5. 错误与 panic 记录 {#obs-errors}

### 5.1 自动记录 {#obs-error-auto}

只有 `5xx` 会以 `error` 级别记录。
`404` 和验证失败这类预期结果不记。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 记录级别 | 由异常配置决定 | `error` | `error` |
| 定位字段 | 异常 trace | `location` 与 `type` | `type` 与 `location` |
| panic 记录 | 无对应说法 | 带 `stack` | 带 panic 位置 |
| 客户端错误 | 默认忽略 | 不记录 | 不记录 |

来源：[Go 错误与 panic](https://laravel.com/go/docs/logging#errors-and-panics) · [Rust 错误与 panic](https://laravel.com/rust/docs/logging#errors-and-panics) · [PHP 异常日志级别](https://laravel.com/php/docs/errors#exception-log-levels)

### 5.2 框架日志行 {#obs-framework-lines}

框架自己也写日志，大多在 `debug` 级别。

::: code-group

```php [PHP]
<?php

// Pail 实时看日志
// php artisan pail
// php artisan pail --level=error
// php artisan pail --filter="QueryException"

// Telescope 里也能按 watcher 看查询、任务、通知
```

```go [Go]
# 打开框架 debug 日志
LOG_LEVEL=debug

# 本地开启 request line
LOG_LEVEL=info,web=debug

# request 行含 method path status duration_ms
# 另有 query cache hit mail sent process finished 等行
```

```rust [Rust]
# 按 target 打开框架日志
LOG_LEVEL=info,laravel::cache=debug,laravel::http::client=debug

# 生产环境重开 request line
LOG_LEVEL=info,laravel::request=debug

# request 行含 status 与 duration_ms
# 另有 laravel::queue laravel::mail laravel::view 等 target
```

:::

Go 的 request line 本地在 `info`，其它环境在 `debug`。
Rust 的 `laravel::request` 同理。
客户端提前断开时 Rust 记 `499`。

来源：[Go 框架日志行](https://laravel.com/go/docs/logging#framework-log-lines) · [Rust 框架日志行](https://laravel.com/rust/docs/logging#framework-log-lines) · [PHP Pail](https://laravel.com/php/docs/logging#tailing-log-messages-using-pail)

## 6. 分布式追踪 {#obs-tracing}

### 6.1 导出配置 {#trace-export}

Go 与 Rust 用 OpenTelemetry，通过 OTLP 导出。
配了 endpoint 才开始记录 span，没配时零开销。

::: code-group

```php [PHP]
<?php

// 该实现暂无对应能力
// PHP 官方这些页面未提供内建 OTLP 追踪
// 本地诊断用 Telescope，日志用 Log facade 与 Pail
```

```go [Go]
// .env
OTEL_SERVICE_NAME=storefront
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318

// 只留 10% 的 trace
OTEL_TRACES_SAMPLER=parentbased_traceidratio
OTEL_TRACES_SAMPLER_ARG=0.1
```

```rust [Rust]
# Cargo.toml
# laravel-rust = { version = "0.1", features = ["database-postgres", "opentelemetry"] }

# .env
OTEL_SERVICE_NAME=storefront
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
OTEL_TRACES_SAMPLER=parentbased_traceidratio
OTEL_TRACES_SAMPLER_ARG=0.1
```

:::

两家都自动追踪请求、命令、队列任务、数据库查询、缓存操作、出站请求。
span 在后台批量导出，请求不等追踪服务。
追踪服务不可达时应用继续跑，只记一条警告。
启用后 JSON 日志行会带上 `trace_id` 和 `span_id`，方便从日志跳到 trace。

来源：[Go 追踪](https://laravel.com/go/docs/tracing) · [Rust 追踪](https://laravel.com/rust/docs/tracing)

### 6.2 自定义 span {#trace-span}

内建 span 看不出是哪段业务代码触发了慢查询。
包一层自己的 span 就能看到。

::: code-group

```php [PHP]
<?php

// 该实现暂无对应能力
// PHP 官方这些页面未提供自定义 span 的写法
```

```go [Go]
package digest

import (
    "context"

    "go.laravel.com/model"
    "go.laravel.com/tracing"

    "app/models"
)

func PopularPosts(ctx context.Context, user models.User) ([]models.Post, error) {
    ctx, span := tracing.Start(ctx, "PopularPosts", "user.id", user.ID)
    defer span.End()

    return model.Query[models.Post]().
        WhereEq("user_id", user.ID).
        WhereGt("votes", 100).
        Get(ctx)
}
```

```rust [Rust]
use laravel::prelude::*;

use crate::models::{Post, User};

#[tracing::instrument(skip_all, fields(user.id = user.id))]
pub async fn popular_posts(user: &User) -> laravel::Result<Vec<Post>> {
    let posts = Post::query()
        .filter(Post::user_id.eq(user.id) & Post::votes.gt(100))
        .limit(5)
        .get()
        .await?;

    Ok(posts)
}
```

:::

`skip_all` 避免把敏感字段记进 span，只显式记 `user.id`。
跨服务用 W3C `traceparent` 传播，队列任务也会续上派发时的 trace。
SQL 参数、Redis 参数、手机号、邮件正文会被脱敏。
请求路径、cache key 和自己写的日志消息不会脱敏，别放密钥。

来源：[Go 自定义 span](https://laravel.com/go/docs/tracing#your-own-spans) · [Rust 自定义 span](https://laravel.com/rust/docs/tracing#your-own-spans)

## 7. 本地调试面板 {#obs-panel}

只有 PHP 提供 Web 面板。
Go 与 Rust 靠日志、追踪工具和 debug 错误页。

::: code-group

```php [PHP]
<?php

// 安装
// composer require laravel/telescope --dev
// php artisan telescope:install
// php artisan migrate

// 访问 /telescope
// config/telescope.php 配 watcher
'watchers' => [
    Watchers\QueryWatcher::class => [
        'enabled' => env('TELESCOPE_QUERY_WATCHER', true),
        'slow' => 50,
    ],
],

// 只记 error 及以上
Watchers\LogWatcher::class => [
    'level' => 'debug',
],
```

```go [Go]
// 该实现暂无对应能力
// 没有 Web 调试面板
// 用 LOG_LEVEL=debug 加 Jaeger 等 OTLP 工具
```

```rust [Rust]
// 该实现暂无对应能力
// 没有 Web 调试面板
// 用 tracing 宏加 Jaeger 等 OTLP 工具
```

:::

Telescope 记录请求、异常、日志、查询、队列任务、邮件、通知、缓存、调度任务。
默认只在 `local` 环境可访问。
非 `local` 环境靠 `viewTelescope` gate 授权。
查询超过 100 毫秒会被标成 `slow`，阈值可改。

来源：[PHP Telescope](https://laravel.com/php/docs/telescope)

## 8. 迁移要点速查 {#observability-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 三家观测能力覆盖范围 | [§1](#obs-lines) |
| 通道与默认配置 | [§2.1](#obs-config-default) |
| 级别与 filter 语法差异 | [§2.2](#obs-levels) |
| Go 必须用 `XxxContext` 函数 | [§3.1](#obs-write-basic) |
| 结构化字段写法 | [§3.2](#obs-fields) |
| 请求 ID 自动生成与读取 | [§4.1](#obs-request-id) |
| 共享上下文添加方式 | [§4.2](#obs-add-context) |
| 错误与 panic 自动记录 | [§5.1](#obs-error-auto) |
| 打开框架日志行 | [§5.2](#obs-framework-lines) |
| OTLP 追踪导出配置 | [§6.1](#trace-export) |
| 自定义 span 与脱敏 | [§6.2](#trace-span) |
| 本地面板只有 PHP 有 | [§7](#obs-panel) |
