# 限流（Rate Limiting）

## 0. 一句话结论

三家都把计数放在默认 cache store，超限返回 `429 Too Many Requests`。
差别在规则长什么样、挂在哪里、以及按谁计数怎么表达。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 规则形态 | `RateLimiter::for()` 命名闭包<br>返回 `Limit` 构建器 | `middleware.Throttle` 值 | `Throttle` 结构体 |
| 定义位置 | `AppServiceProvider::boot()` | 路由文件里直接构造 | 路由文件里直接构造 |
| 挂载 | `throttle:名称` 中间件 | `.Middleware(Throttle)` | `.middleware(Throttle)` |
| 时间窗 | `perMinute` / `perHour`<br>`perDay` / `none` | `ThrottlePerMinute`<br>`PerSecond` / `PerHour` / `PerDay` / `Per` | `per_minute` / `per_second`<br>`per_hour` / `per_day` / `per` |
| 按谁计数 | `Limit::by()` | 默认用户 ID 或 IP<br>`WithKey` 改 | 默认用户 ID 或 IP<br>`by` 改 |
| 多窗口 | 返回 `Limit` 数组 | `WithLimits` | `and(Limit)` |
| 全局共享 | 不设 `by` | `Globally()` | `global()` |
| 超限响应 | 429，可自定义 | 429 + `Retry-After` | 429 + `Retry-After` |
| 手动计数 | 本页未展开 | `rate.Attempt/Check/Hit/Clear` | `rate_limit::attempt/check/hit/clear` |

心智锚点：
PHP 先把规则注册成名字，再用 `throttle:名字` 挂到路由。
Go 与 Rust 直接把限流器当普通中间件值挂在路由上。
三家默认都按登录用户 ID 计数，访客按 IP 计数。
三家都用 token bucket，窗口结束时不一次性重置。

来源：[PHP 限流](https://laravel.com/php/docs/routing#rate-limiting) · [Go 限流](https://laravel.com/go/docs/rate-limiting) · [Rust 限流](https://laravel.com/rust/docs/rate-limiting)

## 1. 计数存在哪里 {#rl-cache}

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 计数后端 | 默认 cache driver | 默认 cache store | 默认 cache store |
| `memory` | 未单列 | 仅本地开发与测试 | 仅本地开发与测试 |
| `database` | 未单列 | 生产可用，部署后保留 | 生产可用，部署后保留 |
| `redis` | `throttleWithRedis()` 显式切换 | 生产可用，多机共享 | 生产可用，多机共享 |
| 关闭限流 | 无对应 | `discard` store 不计数 | 无对应 |

生产环境应让计数在部署后保留，并被所有应用服务器共享。
Go 与 Rust 都把 `memory` 限定在本地开发与测试。

::: code-group

```php [PHP]
<?php

// bootstrap/app.php
->withMiddleware(function (Middleware $middleware): void {
    $middleware->throttleWithRedis();
})
```

```go [Go]
// 计数走默认 cache store。
// memory   本地开发、测试，重启后清零
// database 生产可用，计数可在部署后保留
// redis    生产可用，多台应用服务器共享
// discard  不保存任何计数，等于不限流
```

```rust [Rust]
// 计数走默认 cache store。
// memory   本地开发、测试，重启后清零
// database 生产可用，计数可在部署后保留
// redis    生产可用，多台应用服务器共享
```

:::

来源：[PHP Throttling With Redis](https://laravel.com/php/docs/routing#attaching-rate-limiters-to-routes) · [Go Cache configuration](https://laravel.com/go/docs/rate-limiting#cache-configuration) · [Rust Cache configuration](https://laravel.com/rust/docs/rate-limiting#cache-configuration)

## 2. 定义规则与时间窗 {#rl-define}

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 命名规则 | `RateLimiter::for('api', 闭包)` | 无命名注册表 | 无命名注册表 |
| 匿名规则 | 闭包直接返回 `Limit` | 直接构造 `Throttle` | 直接构造 `Throttle` |
| 每秒 | 无对应方法 | `ThrottlePerSecond` | `per_second` |
| 每分钟 | `Limit::perMinute(60)` | `ThrottlePerMinute(60)` | `Throttle::per_minute(60)` |
| 每小时 | `Limit::perHour(10)` | `ThrottlePerHour(10)` | `Throttle::per_hour(10)` |
| 每天 | `Limit::perDay(100)` | `ThrottlePerDay(100)` | `Throttle::per_day(100)` |
| 自定义跨度 | 无对应 | `ThrottlePer(100, 5*time.Minute)` | `Throttle::per(100, 5.minutes())` |
| 不限 | `Limit::none()` | 无对应 | 无对应 |

PHP 的限制数是每个时间窗内的最大请求数。
闭包返回的是 `Illuminate\Cache\RateLimiting\Limit` 实例。

::: code-group

```php [PHP]
<?php

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;

/**
 * Bootstrap any application services.
 */
public function boot(): void
{
    RateLimiter::for('api', function (Request $request) {
        return Limit::perMinute(60)->by($request->user()?->id ?: $request->ip());
    });

    RateLimiter::for('global', function (Request $request) {
        return Limit::perMinute(1000);
    });
}
```

```go [Go]
package routes

import (
    "go.laravel.com/middleware"
    "go.laravel.com/routing"
)

func API(route *routing.Router) {
    route.Post("/messages", messages.Store).
        Middleware(middleware.ThrottlePerMinute(60))
}
```

```rust [Rust]
use laravel::http::middleware::Throttle;

pub fn routes(route: &mut Router) {
    route
        .post("/messages", messages::store)
        .middleware(Throttle::per_minute(60));
}
```

:::

来源：[PHP Defining Rate Limiters](https://laravel.com/php/docs/routing#defining-rate-limiters) · [Go Throttling routes](https://laravel.com/go/docs/rate-limiting#throttling-routes) · [Rust Throttling routes](https://laravel.com/rust/docs/rate-limiting#throttling-routes)

## 3. 挂载到路由与组 {#rl-attach}

三家都能挂到单条路由、路由组和中间件组。
限流中间件属于中间件的一种，注册方式见[中间件](./middleware.md)。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 单条路由 | `->middleware('throttle:uploads')` | `.Middleware(Throttle)` | `.middleware(Throttle)` |
| 路由组 | `Route::middleware(...)->group(...)` | `route.Middleware(...).Group(...)` | `.middleware(...).group(...)` |
| `api` 组 | 在 provider 里定义 `api` 规则 | `m.API.Append(...)` | `api.append(...)` |
| 排除 | 见[中间件](./middleware.md) | `.Without(middleware.Throttle{})` | `.without_middleware::<Throttle>()` |
| 独立桶 | 给规则另起名字 | `WithBucket("uploads")` | `.bucket("uploads")` |

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Route;

Route::middleware(['throttle:uploads'])->group(function () {
    Route::post('/audio', function () {
        return response('ok');
    });

    Route::post('/video', function () {
        return response('ok');
    });
});
```

```go [Go]
// bootstrap/app.go：给整个 api 组加限流
Middleware: func(m *laravel.Middleware, cfg *config.Config) {
    m.API.Append(middleware.ThrottlePerMinute(60))
},

// routes/web.go：单条路由
route.Post("/messages", messages.Store).
    Middleware(middleware.ThrottlePerMinute(60))

// 健康检查排除组级限流
route.Get("/status", status.Show).Without(middleware.Throttle{})
```

```rust [Rust]
use laravel::http::middleware::Throttle;

// src/app.rs：给整个 api 组加限流
.with_middleware(|middleware, _| {
    middleware.api(|api| {
        api.append(Throttle::per_minute(60));
    });
})

// 单条路由
route.post("/messages", messages::store)
    .middleware(Throttle::per_minute(60));

// 健康检查排除组级限流
route.get("/status", status::show).without_middleware::<Throttle>();
```

:::

同名限制的路由默认共享每个客户端的计数。
要隔离就要另起桶名。

来源：[PHP Attaching Rate Limiters](https://laravel.com/php/docs/routing#attaching-rate-limiters-to-routes) · [Go Throttling routes](https://laravel.com/go/docs/rate-limiting#throttling-routes) · [Rust Throttling routes](https://laravel.com/rust/docs/rate-limiting#throttling-routes)

## 4. 按谁计数 {#rl-key}

| 客户端 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 已登录 | 用户 ID | 用户 ID | 用户 ID |
| 访客 | IP 地址 | IP 地址 | IP 地址 |
| 自定义 | `Limit::by('key')` | `WithKey("key")` | `.by("key")` |
| 覆盖多窗口 | `by('minute:'.$id)` | 每个 `rate.Limit` 自带跨度 | 每个 `Limit` 自带跨度 |

使用 request guard 时，限流要排在认证之后。
否则识别不到用户，会退回按 IP 计数。

::: code-group

```php [PHP]
RateLimiter::for('uploads', function (Request $request) {
    return $request->user()
        ? Limit::perMinute(100)->by($request->user()->id)
        : Limit::perMinute(10)->by($request->ip());
});
```

```go [Go]
import "go.laravel.com/auth"

route.Middleware(auth.Via(apitokens.User), middleware.ThrottlePerMinute(60)).
    Get("/me", users.Me)

// 按团队计数，替代默认的用户 ID 或 IP
middleware.ThrottlePerMinute(team.APIRequestsPerMinute).
    WithKey(fmt.Sprintf("team:%d", team.ID)).
    Handle(r, next)
```

```rust [Rust]
use laravel::auth::Authenticate;
use laravel::http::middleware::Throttle;

route
    .get("/api/me", users::me)
    .middleware(Authenticate::via::<ApiTokens>())
    .middleware(Throttle::per_minute(60));
```

:::

来源：[PHP Segmenting Rate Limits](https://laravel.com/php/docs/routing#defining-rate-limiters) · [Go How requests are counted](https://laravel.com/go/docs/rate-limiting#how-requests-are-counted) · [Rust How requests are counted](https://laravel.com/rust/docs/rate-limiting#how-requests-are-counted)

## 5. 独立桶、多窗口、全局 {#rl-scope}

| 目标 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 独立计数桶 | 另起规则名 | `WithBucket("uploads")` | `.bucket("uploads")` |
| 多窗口同时满足 | 返回 `Limit` 数组 | `WithLimits(rate.PerDay(100))` | `.and(Limit::per_day(100))` |
| 全局共享一个计数 | 规则里不设 `by` | `Globally()` | `.global()` |
| 每个 `by` 不冲突 | 加前缀 `'minute:'.$id` | 桶名区分 | 桶名区分 |

请求只有满足全部限制才会进入 handler。

::: code-group

```php [PHP]
<?php

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;

// 多窗口：每分钟 10 次，每天 1000 次
RateLimiter::for('uploads', function (Request $request) {
    return [
        Limit::perMinute(10)->by('minute:'.$request->user()->id),
        Limit::perDay(1000)->by('day:'.$request->user()->id),
    ];
});

// 全局：所有请求共享一个计数
RateLimiter::for('global', function (Request $request) {
    return Limit::perMinute(1000);
});
```

```go [Go]
// 多窗口
route.Prefix("/exports").
    Middleware(middleware.ThrottlePerMinute(10).WithLimits(rate.PerDay(100))).
    Group(func(route *routing.Router) {
        // ...
    })

// 独立桶
middleware.ThrottlePerMinute(60).WithBucket("uploads")

// 全局共享一个计数
middleware.ThrottlePerMinute(1000).WithBucket("signups").Globally()
```

```rust [Rust]
use laravel::http::middleware::Throttle;
use laravel::rate_limit::Limit;

// 多窗口
route
    .prefix("/exports")
    .middleware(Throttle::per_minute(10).and(Limit::per_day(100)))
    .group(|route| {});

// 独立桶
Throttle::per_minute(60).bucket("uploads")

// 全局共享一个计数
Throttle::per_minute(1_000).bucket("signups").global()
```

:::

来源：[PHP Multiple Rate Limits](https://laravel.com/php/docs/routing#defining-rate-limiters) · [Go Several limits](https://laravel.com/go/docs/rate-limiting#several-limits) · [Go One limit for every client](https://laravel.com/go/docs/rate-limiting#one-limit-for-every-client) · [Rust Several limits](https://laravel.com/rust/docs/rate-limiting#several-limits) · [Rust One limit for every client](https://laravel.com/rust/docs/rate-limiting#one-limit-for-every-client)

## 6. 按请求动态决定额度 {#rl-dynamic}

额度依赖调用方时，三家都在运行时构造规则。
PHP 沿用命名规则的闭包。
Go 写中间件调用 `Throttle.Handle`。
Rust 写 `#[middleware]` 函数调用 `.handle(...)`。

::: code-group

```php [PHP]
RateLimiter::for('uploads', function (Request $request) {
    return $request->user()?->vipCustomer()
        ? Limit::none()
        : Limit::perHour(10);
});
```

```go [Go]
package teams

import (
    "fmt"

    "go.laravel.com/auth"
    "go.laravel.com/middleware"
    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

type ThrottleAPI struct{}

func (ThrottleAPI) Handle(r *web.Request, next web.Next) *web.Response {
    if !auth.Check(r) {
        return middleware.ThrottlePerMinute(10).Handle(r, next)
    }

    user := r.User[models.User]()

    team, err := model.Find[models.Team](r, user.TeamID)
    if err != nil {
        return web.Fail(err)
    }

    return middleware.ThrottlePerMinute(team.APIRequestsPerMinute).
        WithKey(fmt.Sprintf("team:%d", team.ID)).
        Handle(r, next)
}
```

```rust [Rust]
use laravel::auth::Auth;
use laravel::http::middleware::Throttle;
use laravel::http::{middleware, Next, Request};
use laravel::prelude::*;

use crate::models::{Team, User};

#[middleware]
pub async fn throttle_api(
    auth: Auth<User>,
    request: Request,
    next: Next,
) -> laravel::Result<Response> {
    match auth.user().await? {
        Some(user) => {
            let team = Team::find_or_fail(user.team_id).await?;

            Throttle::per_minute(team.api_requests_per_minute)
                .by(format!("team:{}", team.id))
                .handle(request, next)
                .await
        }
        None => Throttle::per_minute(10).handle(request, next).await,
    }
}
```

:::

来源：[PHP Segmenting Rate Limits](https://laravel.com/php/docs/routing#defining-rate-limiters) · [Go Choosing a limit for each request](https://laravel.com/go/docs/rate-limiting#choosing-a-limit-for-each-request) · [Rust Choosing a limit for each request](https://laravel.com/rust/docs/rate-limiting#choosing-a-limit-for-each-request)

## 7. 响应头与自定义 429 {#rl-response}

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 上限头 | `X-RateLimit-Limit` | `X-RateLimit-Limit` | `X-RateLimit-Limit` |
| 剩余头 | `X-RateLimit-Remaining` | `X-RateLimit-Remaining` | `X-RateLimit-Remaining` |
| 重试等待 | 本页未展开 | `Retry-After` | `Retry-After` |
| 超限状态码 | 429 | 429 | 429 |
| 自定义响应 | `Limit::response()` | `web.Errors.Render` | `with_errors` |

未超过限制时请求进入 handler，并带上响应头。
超过限制时请求不进入 handler。
Go 的超限错误类型是 `*rate.TooManyAttemptsError`。
Rust 的是 `TooManyAttempts`，渲染入口在 `src/app.rs`。

::: code-group

```php [PHP]
RateLimiter::for('global', function (Request $request) {
    return Limit::perMinute(1000)->response(function (Request $request, array $headers) {
        return response('Custom response...', 429, $headers);
    });
});
```

```go [Go]
import (
    "errors"
    "math"

    "go.laravel.com/inertia"
    "go.laravel.com/rate"
    "go.laravel.com/web"
)

Errors: web.Errors{
    Render: func(r *web.Request, err error) *web.Response {
        tooMany, ok := errors.AsType[*rate.TooManyAttemptsError](err)
        if !ok || r.ExpectsJSON() {
            return nil
        }

        seconds := max(int(math.Ceil(tooMany.RetryAfter.Seconds())), 1)

        return inertia.Render("Errors/TooManyAttempts", inertia.Props{"seconds": seconds}).
            WithStatus(429)
    },
},
```

```rust [Rust]
use laravel::inertia::props;
use laravel::rate_limit::TooManyAttempts;

.with_errors(|errors, _| {
    errors.render(|error: &TooManyAttempts, request, status| {
        let seconds = error.retry_after().as_secs().max(1);

        Some(
            request
                .inertia()?
                .render("Errors/TooManyAttempts", props! { seconds => seconds })
                .with_status(status),
        )
    });
})
```

:::

来源：[Go Responses](https://laravel.com/go/docs/rate-limiting#responses) · [Rust Responses](https://laravel.com/rust/docs/rate-limiting#responses)

## 8. 路由之外的限流 {#rl-outside}

| 场景 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 手动记一次 | 本页未展开 | `rate.Attempt` | `rate_limit::attempt` |
| 只看不记 | 本页未展开 | `rate.Check` | `rate_limit::check` |
| 只记失败 | 本页未展开 | `rate.Hit` | `rate_limit::hit` |
| 成功后清零 | 本页未展开 | `rate.Clear` | `rate_limit::clear` |
| 按响应计数 | `Limit::after()` | 无对应 | 无对应 |
| 队列任务超限 | 本页未展开 | 返回错误后重新入队 | `??` 传播后重新入队 |

PHP 用 `after()` 决定是否把某个响应计入限制。
Go 与 Rust 提供独立的计数函数，可用于 handler 内部和队列任务。

::: code-group

```php [PHP]
<?php

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Symfony\Component\HttpFoundation\Response;

RateLimiter::for('resource-not-found', function (Request $request) {
    return Limit::perMinute(10)
        ->by($request->user()?->id ?: $request->ip())
        ->after(function (Response $response) {
            // 只把 404 计入限制，防止枚举
            return $response->status() === 404;
        });
});
```

```go [Go]
package messages

import (
    "context"
    "fmt"

    "go.laravel.com/rate"
    "go.laravel.com/web"

    "app/models"
)

func Store(r *web.Request) *web.Response {
    user := r.User[models.User]()

    if _, err := rate.Attempt(r, fmt.Sprintf("messages:%d", user.ID), rate.PerMinute(5)); err != nil {
        return web.Fail(err)
    }

    return web.Back()
}

// 只统计失败尝试
limit := rate.PerMinute(5)
key := "login:" + strings.ToLower(form.Email) + "|" + r.IP()
rate.Check(r, key, limit)
rate.Hit(r, key, limit)
rate.Clear(r, key)

// 队列任务中，返回限流错误会把任务放回队列
func (j SendNewsletter) Handle(ctx context.Context) error {
    if _, err := rate.Attempt(ctx, "newsletter", rate.PerSecond(14)); err != nil {
        return err
    }

    return nil
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::rate_limit::{self, Limit};

pub async fn store(user: Authenticated<User>) -> laravel::Result<Redirect> {
    rate_limit::attempt(&format!("messages:{}", user.id), Limit::per_minute(5)).await??;

    Ok(Redirect::back())
}

// 只统计失败尝试
let key = format!("login:{}|{}", login.email.to_lowercase(), login.request().ip());
let limit = Limit::per_minute(5);
rate_limit::check(&key, limit).await??;
rate_limit::hit(&key, limit).await?;
rate_limit::clear(&key).await?;

// 队列任务中，?? 传播 TooManyAttempts 会把任务放回队列
rate_limit::attempt("newsletter", Limit::per_second(14)).await??;
```

:::

来源：[PHP Response-Based Rate Limiting](https://laravel.com/php/docs/routing#defining-rate-limiters) · [Go Limiting your own code](https://laravel.com/go/docs/rate-limiting#limiting-your-own-code) · [Go Counting only some attempts](https://laravel.com/go/docs/rate-limiting#counting-only-some-attempts) · [Go Outside a request](https://laravel.com/go/docs/rate-limiting#outside-a-request) · [Rust Limiting your own code](https://laravel.com/rust/docs/rate-limiting#limiting-your-own-code) · [Rust Counting only some attempts](https://laravel.com/rust/docs/rate-limiting#counting-only-some-attempts) · [Rust Outside a request](https://laravel.com/rust/docs/rate-limiting#outside-a-request)

## 9. 测试 {#rl-testing}

每个测试用独立的 application 和空 cache，计数不会跨测试泄漏。
验证随时间恢复时用时间推进，不要真实 sleep。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 测试 cache | 本页未展开 | 空 `memory` | in-memory |
| 时间推进 | 本页未展开 | `client.Travel(...)` | `app.travel(...)` |
| 模拟访客 IP | 本页未展开 | `WithIP` | `with_ip` |
| 模拟登录用户 | 本页未展开 | `ActingAs` | `acting_as` |

::: code-group

```php [PHP]
<?php

// PHP 路由文档未展开限流测试章节。
// 可用通用响应断言检查 429 与响应头。
public function test_messages_are_throttled(): void
{
    $response = $this->postJson('/api/messages', ['body' => 'Hello']);

    $response->assertStatus(429);
}
```

```go [Go]
package feature_test

import (
    "testing"
    "time"

    "app/tests"
)

func TestMessagesAreThrottled(t *testing.T) {
    client := tests.New(t)

    for range 60 {
        client.PostJSON("/api/messages", map[string]any{"body": "Hello"}).AssertOK()
    }

    client.PostJSON("/api/messages", map[string]any{"body": "Hello"}).
        AssertTooManyRequests().
        AssertHeader("X-RateLimit-Remaining", "0")

    client.Travel(2 * time.Minute)

    client.WithIP("203.0.113.7").
        PostJSON("/api/messages", map[string]any{"body": "Hello"}).AssertOK()
}
```

```rust [Rust]
use laravel::rate_limit::TooManyAttempts;
use laravel::testing::prelude::*;

#[laravel::test]
async fn messages_are_throttled(app: Application) {
    for _ in 0..60 {
        app.post("/messages").await.assert_ok();
    }

    app.post("/messages")
        .await
        .assert_status(429)
        .assert_header("x-ratelimit-remaining", "0")
        .assert_error::<TooManyAttempts>();

    app.travel(2.minutes());

    app.post("/messages").with_ip([203, 0, 113, 7]).await.assert_ok();
}
```

:::

来源：[Go Testing](https://laravel.com/go/docs/rate-limiting#testing) · [Rust Testing](https://laravel.com/rust/docs/rate-limiting#testing)

## 10. 迁移要点速查 {#rate-limiting-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 命名规则换成直接构造的中间件值 | [§2](#rl-define) |
| 时间窗方法大小写不同 | [§2](#rl-define) |
| 路由挂载与组级追加 | [§3](#rl-attach) |
| 按用户 ID 或 IP 计数，request guard 要在前 | [§4](#rl-key) |
| 多窗口返回数组换成 `and` 或 `WithLimits` | [§5](#rl-scope) |
| 全局共享换成 `global` 或 `Globally` | [§5](#rl-scope) |
| 动态额度写成中间件 | [§6](#rl-dynamic) |
| 429 与响应头三家一致 | [§7](#rl-response) |
| 手动计数与队列内限流只有 Go/Rust 文档展开 | [§8](#rl-outside) |
| 测试用时间推进而不是 sleep | [§9](#rl-testing) |
