# 可观测性（Observability）

## 0. 一句话结论

日志之外，三家还能给请求打上下文标记和自动上报错误。

分布式追踪只有 Go 与 Rust 内建，走 OpenTelemetry 以 OTLP 导出。

PHP 用 Telescope 做本地调试面板，日志写法见[日志（Logging）](./logging.md)。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 日志文件 | 有 | 有 | 有 |
| 错误自动上报 | 有 | 有 | 有 |
| 请求上下文标记 | 手动 | 自动 | 自动 |
| 分布式追踪 | 该实现暂无对应能力 | OpenTelemetry OTLP | OpenTelemetry OTLP |
| 追踪服务不可达 | 不涉及 | 应用继续跑，记一条警告 | 应用继续跑，记一条警告 |
| JSON 日志带 trace id | 不涉及 | 带 `trace_id` 与 `span_id` | 带 `trace_id` 与 `span_id` |
| 本地 Web 调试面板 | Telescope | 该实现暂无对应能力 | 该实现暂无对应能力 |

心智锚点：
日志回答「发生了什么」，追踪回答「这一条请求走了哪些环节」。

Go 与 Rust 把追踪做成默认可插拔能力，配了 endpoint 才记录 span。

PHP 的对应诊断入口是 Telescope，不是 OTLP 追踪。

来源：[Go 追踪](https://laravel.com/go/docs/tracing) · [Rust 追踪](https://laravel.com/rust/docs/tracing) · [PHP Telescope](https://laravel.com/php/docs/telescope)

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

## 2. 分布式追踪 {#obs-tracing}

### 2.1 导出配置 {#trace-export}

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

### 2.2 自定义 span {#trace-span}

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

## 3. 本地调试面板 {#obs-panel}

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
