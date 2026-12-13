# 错误处理（Error Handling）

## 0. 一句话结论

三家都把「主动抛出的客户端错误」和「意外的服务端故障」分开处理。
差别在载体和入口：

- PHP 用异常类，集中写在 `withExceptions`
- Go 用普通 `error` 值，handler 用 `web.Fail` 转成响应
- Rust 用 `Result`，靠 `?` 自动转成 `laravel::Error`

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 错误载体 | `Throwable` 异常 | `error` 接口值 | `Result<T, laravel::Error>` |
| handler 失败姿势 | `throw` / `abort()` | `return web.Fail(err)` | `?` / `return Err(...)` |
| 带状态码的主动错误 | `abort(404)` | `web.Abort` / `web.Errorf` | `abort!` / `abort_with` |
| 自定义错误 | 继承 `Exception` | 实现 `Error()` 方法 | `thiserror::Error` derive |
| 绑定 HTTP 状态 | Symfony `HttpException` | `StatusCode()` 方法 | `Status` derive / `#[status]` |
| 加上下文 | 异常 `context()` | `fmt.Errorf("...: %w")` | `context()` / `with_context()` |
| 上报但继续 | `report($e)` | `r.Report(err)` | `laravel::report(err)` |
| 集中配置 | `withExceptions` | `web.Errors` | `with_errors` |
| 忽略上报 | `dontReport` | `Ignore` | `dont_report` |
| Debug 开关 | `APP_DEBUG` | `APP_DEBUG` | `APP_DEBUG` |

心智锚点：
只有 `5xx` 算 failure，会被上报并隐藏内部消息。
`4xx` 是预期结果，不上报，JSON 里直接显示消息。
主动 `abort` 出来的 `503` 不算故障。
PHP 抛，Go 返回，Rust 用 `?` 传播。

来源：[PHP 错误处理](https://laravel.com/php/docs/errors) · [Go 错误处理](https://laravel.com/go/docs/errors) · [Rust 错误处理](https://laravel.com/rust/docs/errors)

## 1. 错误怎么表示与返回 {#error-repr}

三家的新项目都默认配好了错误处理。
handler 返回错误时，框架转成 JSON 或错误页。

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Database\Eloquent\ModelNotFoundException;

class UserController extends Controller
{
    public function show(string $id): User
    {
        // 找不到直接抛，异常自带 404
        return User::findOrFail($id);
    }

    public function find(string $id): ?User
    {
        try {
            return User::findOrFail($id);
        } catch (ModelNotFoundException $e) {
            report($e);
            return null;
        }
    }
}
```

```go [Go]
package users

import (
    "fmt"

    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

func Show(r *web.Request) *web.Response {
    user, err := model.FromRoute[models.User](r, "user")
    if err != nil {
        // 普通 error 默认 500
        return web.Fail(err)
    }

    // 加上下文用 %w，原始错误与状态码都保留
    post, err := model.Find[models.Post](r, 7)
    if err != nil {
        return web.Fail(fmt.Errorf("loading post 7: %w", err))
    }

    return web.JSON(map[string]any{"user": user, "post": post})
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::time::Dates;

use crate::models::User;

pub async fn show(Params(id): Params<i64>) -> laravel::Result<Json<User>> {
    // find_or_fail 失败时返回 500
    // 没找到返回 404，因为 ModelNotFound 自带状态码
    let user = User::find_or_fail(id).await?;

    Ok(Json(user))
}
```

:::

Go 的 `web.Fail` 会让没有状态码的错误变成 `500`。
Rust 的 `?` 会把任何实现 `std::error::Error` 的类型转成 `laravel::Error`。
PHP 的 `ModelNotFoundException` 自带 `404`。

来源：[PHP 错误处理](https://laravel.com/php/docs/errors) · [Go 错误处理](https://laravel.com/go/docs/errors) · [Rust 错误处理](https://laravel.com/rust/docs/errors)

## 2. 主动中断与 HTTP 错误 {#abort}

规则表达不了的问题，例如「邮箱已被邀请」，用主动中断。

### 2.1 基础中断 {#abort-basic}

::: code-group

```php [PHP]
<?php

// 直接中断，带状态文本
abort(404);
abort(403, 'You are not allowed.');

// 条件中断
abort_unless($request->user()->isAdmin(), 403);
abort_if($post->locked, 409);
```

```go [Go]
package posts

import (
    "net/http"

    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

func Destroy(r *web.Request) *web.Response {
    post, err := model.FromRoute[models.Post](r, "post")
    if err != nil {
        return web.Fail(err)
    }

    if post.UserID != models.CurrentUser(r).ID {
        return web.Abort(http.StatusForbidden)
    }

    return web.Abortf(http.StatusConflict, "The name %q is taken.", post.Title)
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::view::View;

use crate::models::{Post, User};

pub async fn edit(
    user: Authenticated<User>,
    Params(id): Params<i64>,
) -> laravel::Result<View> {
    let post = Post::find_or_fail(id).await?;

    laravel::abort_if(post.user_id != user.id, 403)?;
    laravel::abort!(404, "That post doesn't exist.");

    Ok(view("posts.edit", data! { post }))
}
```

:::

PHP 的 `abort()` 抛 `HttpException`。
Go 的 `web.Abort` 返回响应，只能由 handler 或 middleware 返回。
Rust 的 `abort!` 宏立即从 handler 返回。

来源：[PHP HTTP 异常](https://laravel.com/php/docs/errors#http-exceptions) · [Go HTTP 错误](https://laravel.com/go/docs/errors) · [Rust HTTP 错误](https://laravel.com/rust/docs/errors)

### 2.2 handler 以下的代码 {#abort-below}

handler 以下的代码不返回响应，只返回错误。

::: code-group

```php [PHP]
<?php

namespace App\Services;

use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

class TicketService
{
    public function resolve(int $id): void
    {
        $ticket = $this->find($id);

        if ($ticket->status === 'resolved') {
            throw new ConflictHttpException('Already resolved.');
        }
    }
}
```

```go [Go]
package billing

import (
    "context"
    "net/http"

    "go.laravel.com/web"

    "app/models"
)

func Resolve(ctx context.Context, ticket *models.Ticket) error {
    if ticket.Status == models.StatusResolved {
        return web.Errorf(http.StatusConflict, "Ticket #%d is already resolved.", ticket.ID)
    }

    return nil
}
```

```rust [Rust]
use laravel::prelude::*;

pub fn resolve(ticket: &Ticket) -> laravel::Result<()> {
    if ticket.status == Status::Resolved {
        return Err(laravel::Error::new(409, "Ticket is already resolved"));
    }

    Ok(())
}
```

:::

Go 的 `web.Errorf` 参数和 `web.Abortf` 一样。
调用方用 `web.Fail` 接住后，用户得到 `409`。
Rust 用 `laravel::Error::new(status, error)` 在返回处指定状态码。

来源：[Go HTTP 错误](https://laravel.com/go/docs/errors) · [Rust 给错误指定状态码](https://laravel.com/rust/docs/errors)

## 3. 自定义错误与状态码 {#error-custom}

### 3.1 定义错误类型 {#error-define}

::: code-group

```php [PHP]
<?php

namespace App\Exceptions;

use Exception;

class InvalidOrderException extends Exception
{
    public function __construct(
        public string $orderId,
    ) {
        parent::__construct("Order {$orderId} is invalid.");
    }

    public function context(): array
    {
        return ['order_id' => $this->orderId];
    }

    public function report(): void
    {
        // 自定义上报逻辑
    }

    public function render(Request $request): Response
    {
        return response()->view('errors.invalid-order', status: 500);
    }
}
```

```go [Go]
package billing

import "errors"

// ErrBelowMinimum 不需要携带详细信息时用 sentinel error
var ErrBelowMinimum = errors.New("The amount is below the minimum.")

// DeclinedError 携带原因
type DeclinedError struct {
    Reason string
}

func (e *DeclinedError) Error() string {
    return "The card was declined: " + e.Reason
}

func (e *DeclinedError) StatusCode() int {
    return http.StatusPaymentRequired
}
```

```rust [Rust]
use laravel::errors::Status;

#[derive(Debug, thiserror::Error)]
pub enum PaymentError {
    #[error("The card was declined: {reason}")]
    Declined { reason: String },

    #[error("The amount {0} is below the minimum")]
    BelowMinimum(u64),

    #[error("The receipt couldn't be saved")]
    Receipt(#[from] std::io::Error),
}
```

:::

PHP 把 `report` 与 `render` 写在异常类里，框架自动调用。
Go 的类型实现 `StatusCode()` 后，所有用它失败的 handler 都返回对应状态。
Rust 的 `#[from]` 让 `?` 把内部错误转成对应 variant，并保留原始 cause。

来源：[PHP 可上报可渲染异常](https://laravel.com/php/docs/errors#renderable-exceptions) · [Go 自定义错误](https://laravel.com/go/docs/errors) · [Rust 自定义错误](https://laravel.com/rust/docs/errors)

### 3.2 绑定状态码 {#error-status}

::: code-group

```php [PHP]
<?php

use Symfony\Component\HttpKernel\Exception\HttpException;

// 内置异常自带状态码
throw new HttpException(503, 'Service Unavailable');

// 也可在 bootstrap/app.php 里集中 render
->withExceptions(function (Exceptions $exceptions): void {
    $exceptions->render(function (NotFoundHttpException $e, Request $request) {
        if ($request->is('api/*')) {
            return response()->json(['message' => 'Record not found.'], 404);
        }
    });
})
```

```go [Go]
package billing

import (
    "net/http"

    "go.laravel.com/web"
)

// 第三方错误无法加方法时，用 web.Error 包装
func Wrap(err error) *web.Error {
    return &web.Error{
        Status: http.StatusServiceUnavailable,
        Err:    err,
    }
}

// 需要自定义响应时实现 web.Responder
func (subscriptionRequired) Respond(r *web.Request) *web.Response {
    if r.ExpectsJSON() {
        return web.Abort(http.StatusPaymentRequired)
    }
    return web.RedirectRoute("billing.plans")
}
```

```rust [Rust]
use laravel::errors::Status;

#[derive(Debug, thiserror::Error, Status)]
#[error("This time slot is already booked")]
#[status(409)]
pub struct BookingConflict;

// enum 可给每个 variant 不同状态
#[derive(Debug, thiserror::Error, Status)]
pub enum PaymentError {
    #[error("The card was declined: {reason}")]
    #[status(402)]
    Declined { reason: String },

    #[error("The amount {0} is below the minimum")]
    #[status(422)]
    BelowMinimum(u64),

    // 没标 #[status] 的默认 500
    Receipt(#[from] std::io::Error),
}
```

:::

Rust 不能给外部 crate 的错误 derive `Status`。
这种情况在 `with_errors` 里用 `errors.status::<T>(503)` 映射。

来源：[PHP 渲染异常](https://laravel.com/php/docs/errors#rendering-exceptions) · [Go 自定义错误](https://laravel.com/go/docs/errors) · [Rust 给错误指定状态码](https://laravel.com/rust/docs/errors)

## 4. 给错误加上下文 {#error-context}

底层错误如 `connection refused` 说不清当时在做什么。
给日志加上下文，不影响返回给用户的消息。

::: code-group

```php [PHP]
<?php

namespace App\Exceptions;

use Exception;

class InvalidOrderException extends Exception
{
    public function context(): array
    {
        return ['order_id' => $this->orderId];
    }
}

// bootstrap/app.php：全局上下文
->withExceptions(function (Exceptions $exceptions): void {
    $exceptions->context(fn () => ['tenant' => 'acme']);
})
```

```go [Go]
package posts

import (
    "fmt"

    "go.laravel.com/model"
    "go.laravel.com/web"
)

func Edit(r *web.Request) *web.Response {
    post, err := model.FromRoute[models.Post](r, "post")
    if err != nil {
        return web.Fail(fmt.Errorf("loading post %s for editing: %w", r.PathValue("post"), err))
    }

    return web.View("posts.edit", post)
}
```

```rust [Rust]
use laravel::prelude::*;

let post = Post::find_or_fail(id)
    .await
    .with_context(|| format!("the post `{id}` can't be loaded"))?;

let license = tokio::fs::read_to_string("license.txt")
    .await
    .context("the license can't be read")?;
```

:::

上下文只给开发者看。
三家都保留原始错误类型与状态码，所以带上下文的 `404` 仍是 `404`。
Go 的 `%w` 与 Rust 的 cause chain 让 `errors.Is` / `chain()` 仍可追溯。

来源：[PHP 异常日志上下文](https://laravel.com/php/docs/errors#exception-log-context) · [Go 给错误加上下文](https://laravel.com/go/docs/errors) · [Rust 给错误加上下文](https://laravel.com/rust/docs/errors)

## 5. 上报但继续请求 {#error-report}

失败不该中断整个请求时用这一组 API。
商品页缺推荐列表也能照常渲染。

::: code-group

```php [PHP]
<?php

public function isValid(string $value): bool
{
    try {
        // 校验逻辑
        return true;
    } catch (\Throwable $e) {
        report($e);
        return false;
    }
}
```

```go [Go]
package products

import (
    "fmt"

    "go.laravel.com/httpclient"
    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

func Show(r *web.Request) *web.Response {
    product, err := model.FromRoute[models.Product](r, "product")
    if err != nil {
        return web.Fail(err)
    }

    var recommendations []map[string]any
    url := fmt.Sprintf("https://recommendations.example.com/products/%d", product.ID)
    res, err := httpclient.EnsureSuccessful().Get(r, url)
    if err == nil {
        recommendations, err = res.JSON[[]map[string]any]()
    }
    if err != nil {
        r.Report(err)
    }

    return web.View("products.show", map[string]any{
        "Product":         product,
        "Recommendations": recommendations,
    })
}

// 非 request 上下文，例如 job
func Index(ctx context.Context, post *models.Post) {
    if err := search.Index(ctx, post); err != nil {
        laravel.Report(ctx, fmt.Errorf("indexing post %d: %w", post.ID, err))
    }
}
```

```rust [Rust]
use laravel::http::client;
use laravel::prelude::*;
use laravel::view::View;

use crate::models::Product;

pub async fn show(Params(id): Params<i64>) -> laravel::Result<View> {
    let product = Product::find_or_fail(id).await?;

    let recommendations = client::get(format!(
        "https://recommendations.example.com/products/{id}",
    ))
        .ensure_successful()
        .await
        .and_then(|response| response.json::<Vec<serde_json::Value>>())
        .unwrap_or_else(|error| {
            laravel::report(error);
            Vec::new()
        });

    Ok(view("products.show", data! { product, recommendations }))
}
```

:::

上报会跳过预期结果。
`r.Report` / `laravel::report` 报 `404` 不会产生任何日志。

来源：[PHP report helper](https://laravel.com/php/docs/errors#the-report-helper) · [Go 报告并继续](https://laravel.com/go/docs/errors) · [Rust 报告并继续](https://laravel.com/rust/docs/errors)

## 6. 集中配置 {#error-config}

### 6.1 上报与忽略 {#error-report-config}

::: code-group

```php [PHP]
<?php

use App\Exceptions\InvalidOrderException;
use PDOException;
use Psr\Log\LogLevel;

// bootstrap/app.php
->withExceptions(function (Exceptions $exceptions): void {
    // 自定义上报，stop 后不再走默认日志
    $exceptions->report(function (InvalidOrderException $e) {
        // ...
    })->stop();

    // 设置日志级别
    $exceptions->level(PDOException::class, LogLevel::CRITICAL);

    // 按类型忽略
    $exceptions->dontReport([InvalidOrderException::class]);

    // 同一实例只上报一次
    $exceptions->dontReportDuplicates();

    // 采样节流
    $exceptions->throttle(function (Throwable $e) {
        return Lottery::odds(1, 1000);
    });
})
```

```go [Go]
package bootstrap

import (
    laravel "go.laravel.com"
    "go.laravel.com/web"
)

func Options() laravel.Options {
    return laravel.Options{
        Errors: web.Errors{
            Ignore:  ignoreError,
            Report:  reportError,
            Render:  renderError,
            Respond: finishError,
        },
    }
}

func ignoreError(err error) bool {
    return errors.Is(err, search.ErrUnavailable)
}

func reportError(ctx context.Context, err error) {
    // 发到错误追踪服务
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::http::client;

Application::configure()
    .with_errors(|errors, _config| {
        // 按类型上报
        errors.report(|error: &PaymentError| {
            // 发到错误追踪服务
        });

        // 上报所有 failure
        errors.report_all(|error| {
            // ...
        });

        // 忽略某类型
        errors.dont_report::<client::Error>();

        // 映射外部 crate 错误的状态码
        errors.status::<laravel::db::DatabaseError>(503);
    })
```

:::

三家都默认记录 `5xx` 到 `error` 级别。
接了 `slog` 或 `tracing` 的错误追踪服务时，不必写自定义上报函数。
加对应 handler 或 layer 即可自动捕获。

来源：[PHP 上报异常](https://laravel.com/php/docs/errors#reporting-exceptions) · [Go 自定义错误处理器](https://laravel.com/go/docs/errors) · [Rust 自定义错误处理器](https://laravel.com/rust/docs/errors)

### 6.2 渲染与最终响应 {#error-render}

::: code-group

```php [PHP]
<?php

use Symfony\Component\HttpFoundation\Response;

// bootstrap/app.php
->withExceptions(function (Exceptions $exceptions): void {
    // 自定义渲染
    $exceptions->render(function (InvalidOrderException $e, Request $request) {
        return response()->view('errors.invalid-order', status: 500);
    });

    // 改最终响应
    $exceptions->respond(function (Response $response) {
        if ($response->getStatusCode() === 419) {
            return back()->with(['message' => 'The page expired.']);
        }
        return $response;
    });

    // 判断 HTML 还是 JSON
    $exceptions->shouldRenderJsonWhen(function (Request $request, Throwable $e) {
        return $request->expectsJson();
    });
})
```

```go [Go]
package bootstrap

func renderError(r *web.Request, err error) *web.Response {
    if web.StatusOf(err) == http.StatusNotFound && strings.HasPrefix(r.URL.Path, "/blog/") {
        return web.Redirect("https://blog.example.com" + strings.TrimPrefix(r.URL.Path, "/blog"))
    }

    // 返回 nil 表示用 Laravel 默认渲染
    return nil
}

func finishError(r *web.Request, res *web.Response, err error) *web.Response {
    return res.WithHeader("Cache-Control", "no-store")
}
```

```rust [Rust]
use laravel::inertia::props;
use serde_json::json;

errors.render(|error: &PaymentError, request, status| {
    let PaymentError::Declined { reason } = error else {
        return None;
    };

    if request.wants_json() {
        let body = json!({
            "message": error.to_string(),
            "reason": reason,
        });
        return Some((status, Json(body)).into_response());
    }

    let page = request
        .inertia()?
        .render("Billing/CardDeclined", props! { reason => reason });

    Some((status, page).into_response())
});

errors.respond(|response, _error, _request| {
    response.with_header("cache-control", "no-store")
});
```

:::

Rust 的 renderer 必须自己带上状态码，否则响应是 `200 OK`。
Go 的 `Render` 返回错误响应时要用 `WithStatus` 设置状态。
PHP 的 `render` 闭包没返回值时，回退到默认渲染。

来源：[PHP 自定义异常响应](https://laravel.com/php/docs/errors#customizing-the-exception-response) · [Go 自定义错误处理器](https://laravel.com/go/docs/errors) · [Rust 自定义错误渲染](https://laravel.com/rust/docs/errors)

## 7. Debug 模式与错误页面 {#error-page}

三家都用 `APP_DEBUG` 控制泄露多少细节。
生产环境必须设为 `false`。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 开关 | `config/app.php` 的 `debug` | `APP_DEBUG` | `APP_DEBUG` |
| debug 开 | 详细异常页 | 消息、类型、源码、stack | 消息、原因链、请求 |
| debug 关 | 隐藏内部消息 | 替换为 `Server Error` | 替换为 `Server Error` |
| JSON | 含 message | 含 `error` 与 `trace` | 含类型、文件、行号 |
| 自定义页面 | `resources/views/errors/404.blade.php` | `resources/views/errors/404.html` | `resources/views/errors/404.html` |
| 兜底页面 | `4xx.blade.php` / `5xx.blade.php` | `4xx.html` / `5xx.html` | `4xx.html` / `5xx.html` |
| 例外 | `abort` 的消息可见 | `web.Abort` 的消息可见 | `abort_with` 的消息可见 |

PHP 的兜底页面对 `401`、`402`、`403`、`404`、`419`、`429`、`500`、`503` 不生效。
这几类要单独建页面。

::: code-group

```php [PHP]
{{-- resources/views/errors/404.blade.php --}}
<h2>{{ $exception->getMessage() }}</h2>
```

```go [Go]
{{/* resources/views/errors/404.html */}}
{{template "layout" .}}

{{define "content"}}
    <h1>{{.Status}}</h1>
    <p>{{.Message}}</p>
{{end}}
```

```rust [Rust]
{# resources/views/errors/404.html #}
{% extends "layouts.app" %}

{% block content %}
    <h1>{{ status }}</h1>
    <p>{{ message }}</p>
{% endblock %}
```

:::

用 Inertia 时，三家都能在中间件里指定错误页组件。
Go 用 `inertia.Middleware` 的 `ErrorPage`，Rust 用 `error_page` 方法返回组件名。

来源：[PHP 错误页](https://laravel.com/php/docs/errors#custom-http-error-pages) · [Go 错误页](https://laravel.com/go/docs/errors) · [Rust 错误页](https://laravel.com/rust/docs/errors)

## 8. 迁移要点速查 {#error-handling-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 异常改成 error 值或 Result | [§1](#error-repr) |
| 主动中断三家 API 对照 | [§2.1](#abort-basic) |
| handler 以下的代码不返回响应 | [§2.2](#abort-below) |
| 自定义错误类型写法 | [§3.1](#error-define) |
| 状态码绑定方式 | [§3.2](#error-status) |
| `%w` 与 `with_context` 保留 cause | [§4](#error-context) |
| 上报但继续请求 | [§5](#error-report) |
| 集中配置入口与忽略 | [§6.1](#error-report-config) |
| renderer 要自己带状态码 | [§6.2](#error-render) |
| Debug 与兜底错误页 | [§7](#error-page) |
