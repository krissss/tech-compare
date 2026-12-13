# 中间件（Middleware）

## 0. 一句话结论

三家都把中间件当成「请求进入 handler 前的一层过滤」。
差别在四个地方：

- 中间件长成类、结构体还是函数
- 放行请求叫什么
- 注册入口集中还是分散
- 参数怎么传进去

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 定义形态 | `handle(Request, Closure $next)` 方法 | `Handle(r, next) *web.Response` 方法 | `#[middleware]` async 函数 |
| 放行 | `$next($request)` | `next(r)` | `next.run(request).await` |
| 响应阶段 | 写在 `$next()` 之后 | 写在 `next(r)` 之后 | 写在 `next.run()` 之后 |
| 生成命令 | `make:middleware` | 无，手写结构体 | 无，手写函数 |
| 全局注册 | `bootstrap/app.php` 的 `withMiddleware()` | `laravel.Options.Middleware` | `with_middleware()` |
| 路由注册 | `->middleware(X::class)` | `.Middleware(X{})` | `.middleware(X)` |
| 排除 | `withoutMiddleware()` | `.Without(X{})` | `.without_middleware::<X>()` |
| 参数 | `X::class.':editor,publisher'` | 结构体字段 | `next` 之后的额外参数 |
| 顺序控制 | `priority()` 优先级列表 | 注册顺序 | 注册顺序 |
| 请求后执行 | `terminate()` | 无对应 | 无对应 |

心智锚点：
三家的执行顺序一致：全局 → web/api 组 → 路由组 → 单条路由，响应阶段反着走。
PHP 把中间件当「服务类」管理，有别名与优先级表。
Go 把中间件当「带 Handle 的值」，靠 struct 字段带参数。
Rust 把中间件当「async 函数」，靠参数位置区分依赖与自定义参数。

来源：[PHP 中间件](https://laravel.com/php/docs/middleware) · [Go 中间件](https://laravel.com/go/docs/middleware) · [Rust 中间件](https://laravel.com/rust/docs/middleware)

## 1. 定义一个中间件 {#define}

::: code-group

```php [PHP]
namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureTokenIsValid
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->input('token') !== 'my-secret-token') {
            return redirect('/home');
        }

        // 响应阶段逻辑写在 next 之后
        $response = $next($request);

        return $response;
    }
}
```

```go [Go]
type Subscribed struct{}

func (Subscribed) Handle(r *web.Request, next web.Next) *web.Response {
    user := r.User[models.User]()
    subscribed, err := store.HasSubscription(r, user.ID)
    if err != nil {
        return web.Fail(err)
    }
    if !subscribed {
        return web.Redirect("/pricing")
    }

    // 响应阶段逻辑写在 next 之后
    return next(r)
}

// 简单场景可用函数
func noIndex(r *web.Request, next web.Next) *web.Response {
    return next(r).WithHeader("X-Robots-Tag", "noindex")
}
```

```rust [Rust]
use laravel::http::{middleware, Next, Request, Response};

#[middleware]
pub async fn ensure_token_is_valid(
    request: Request,
    next: Next,
) -> laravel::Result<Response> {
    if request.header("x-api-token") != Some("my-secret-token") {
        laravel::abort!(403);
    }

    // 响应阶段逻辑写在 next.run 之后
    Ok(next.run(request).await)
}
```

:::

PHP 通过构造函数做依赖注入。
Rust 把普通依赖放在 `request` 之前，由容器解析。
Go 通常在 `Handle` 里用 `r` 取依赖。

来源：[PHP 定义中间件](https://laravel.com/php/docs/middleware#defining-middleware) · [Go 中间件](https://laravel.com/go/docs/middleware) · [Rust 中间件](https://laravel.com/rust/docs/middleware)

## 2. 注册到应用 {#register}

三家都分全局、组、路由三层。
PHP 集中写在 `bootstrap/app.php`，Go 与 Rust 也各有一个集中入口，但路由级注册写在路由文件里。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 全局追加 | `$middleware->append(X::class)` | `m.Global.Append(X{})` | `middleware.append(x)` |
| 全局前置 | `$middleware->prepend(X::class)` | `m.Global.Prepend(X{})` | `middleware.prepend(x)` |
| web 组 | `$middleware->web(append: [...])` | `m.Web.Append(X{})` | `middleware.web.append(x)` |
| api 组 | `$middleware->api(prepend: [...])` | `m.API.Append(X{})` | `middleware.api.append(x)` |
| 替换组项 | `$middleware->web(replace: [...])` | `m.Replace(...)` | 无对应 |
| 别名 | `$middleware->alias([...])` | 无对应 | 无对应 |
| 顺序表 | `$middleware->priority([...])` | 按注册顺序 | 按注册顺序 |

::: code-group

```php [PHP]
// bootstrap/app.php
->withMiddleware(function (Middleware $middleware): void {
    $middleware->append(EnsureTokenIsValid::class);

    $middleware->web(append: [EnsureUserIsSubscribed::class]);
    $middleware->api(prepend: [EnsureTokenIsValid::class]);

    $middleware->web(replace: [
        \Illuminate\Session\Middleware\StartSession::class => StartCustomSession::class,
    ]);

    $middleware->alias([
        'subscribed' => EnsureUserIsSubscribed::class,
    ]);
})
```

```go [Go]
// bootstrap/app.go
func Options() laravel.Options {
    return laravel.Options{
        Middleware: func(m *laravel.Middleware, cfg *config.Config) {
            m.Global.Append(metrics.Timing{})
            m.Web.Append(metrics.Timing{})
            m.API.Append(apikeys.Required{})
        },
    }
}
```

```rust [Rust]
// src/app.rs
use crate::http::middleware::add_server_timing;

Application::configure()
    .with_middleware(|middleware, _| {
        middleware.append(add_server_timing);
    })
```

:::

PHP 的别名让路由上写短名字，改实现时只改一处。
Go 与 Rust 直接按类型引用，IDE 的重命名就是全局改动。

来源：[PHP 注册中间件](https://laravel.com/php/docs/middleware#registering-middleware) · [Go 中间件组](https://laravel.com/go/docs/middleware#middleware-groups) · [Rust 中间件](https://laravel.com/rust/docs/middleware)

## 3. 路由与路由组上挂载 {#route-middleware}

路由级注册见[路由 §5](./routing.md#route-groups)，这里只列中间件特有的能力。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 单条路由 | `->middleware(X::class)` | `.Middleware(X{})` | `.middleware(X)` |
| 多条 | `->middleware([A::class, B::class])` | `.Middleware(A{}, B{})` | 用 `MiddlewareGroup` |
| 排除 | `->withoutMiddleware([...])` | `.Without(X{})` | `.without_middleware::<X>()` |
| 排除范围 | 只能排除路由中间件 | 不能排除全局 | 不能排除全局 |

::: code-group

```php [PHP]
Route::get('/profile', [ProfileController::class, 'show'])
    ->middleware(EnsureTokenIsValid::class);

Route::middleware([First::class, Second::class])->group(function () {
    Route::get('/', function () {
        // ...
    })->withoutMiddleware([First::class]);
});
```

```go [Go]
func Web(route *routing.Router, cfg *config.Config) {
    route.Get("/profile", profile.Show).Middleware(auth.Authenticate{})

    account := route.Middleware(auth.Authenticate{})
    account.Get("/invoices", invoices.Index)

    account.Get("/billing", subscriptions.Edit).
        Without(billing.Subscribed{})
}
```

```rust [Rust]
use laravel::auth::{Authenticate, RequireVerifiedEmail};
use laravel::http::MiddlewareGroup;

pub fn verified() -> MiddlewareGroup {
    MiddlewareGroup::new()
        .with(Authenticate)
        .with(RequireVerifiedEmail)
}

pub fn routes(route: &mut Router) {
    route.get("/profile", profile::show).middleware(Authenticate);

    route.prefix("/billing").middleware(verified()).group(|route| {
        route.get("/", billing::show);
    });

    route.post("/webhooks/stripe", webhooks::stripe)
        .without_middleware::<PreventRequestForgery>();
}
```

:::

Rust 用 `MiddlewareGroup` 把一组中间件打包复用。
Go 用「返回新 router」的方式复用，见[路由组](./routing.md#route-groups)。

来源：[PHP 路由中间件](https://laravel.com/php/docs/middleware#assigning-middleware-to-routes) · [Go 路由中间件](https://laravel.com/go/docs/middleware) · [Rust 路由中间件](https://laravel.com/rust/docs/middleware)

## 4. 传参数 {#parameters}

中间件需要在不同路由上表现不同时，三家走三条路。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 传法 | `X::class.':editor,publisher'` | `X{Name: "team"}` | `x(Role::Editor)` |
| 接收 | `handle(..., string $role)` | 结构体字段 | `next` 之后的具名参数 |
| 多参数 | 逗号分隔，按位置接收 | 多个字段 | 多个参数 |
| 类型检查 | 运行时 | 编译期 | 编译期 |

::: code-group

```php [PHP]
class EnsureUserHasRole
{
    public function handle(Request $request, Closure $next, string $role): Response
    {
        if (! $request->user()->hasRole($role)) {
            return redirect('/home');
        }

        return $next($request);
    }
}

Route::put('/post/{id}', function (string $id) {
    // ...
})->middleware(EnsureUserHasRole::class.':editor,publisher');
```

```go [Go]
type Plan struct {
    Name string
}

func (m Plan) Handle(r *web.Request, next web.Next) *web.Response {
    user := r.User[models.User]()
    plan, err := store.PlanOf(r, user.ID)
    if err != nil {
        return web.Fail(err)
    }
    if plan != m.Name {
        return web.Abort(http.StatusForbidden)
    }
    return next(r)
}

team.Get("/team/members", members.Index).
    Middleware(billing.Plan{Name: "team"})
```

```rust [Rust]
use laravel::auth::Auth;
use laravel::http::{middleware, Next, Request, Response};

#[derive(Clone, Copy, PartialEq)]
pub enum Role {
    Editor,
    Admin,
}

#[middleware]
pub async fn ensure_role(
    auth: Auth<User>,
    request: Request,
    next: Next,
    role: Role,
) -> laravel::Result<Response> {
    let user = auth.user().await?;
    laravel::abort_unless(user.is_some_and(|u| u.role == role), 403)?;

    Ok(next.run(request).await)
}

route.put("/posts/{post}", posts::update).middleware(ensure_role(Role::Editor));
route.delete("/posts/{post}", posts::destroy).middleware(ensure_role(Role::Admin));
```

:::

Rust 的自定义参数类型要实现 `Clone`，因为每次请求都会克隆一份。
PHP 的参数是字符串，复杂值要自己解析。

来源：[PHP 中间件参数](https://laravel.com/php/docs/middleware#middleware-parameters) · [Go 中间件](https://laravel.com/go/docs/middleware) · [Rust 中间件参数](https://laravel.com/rust/docs/middleware)

## 5. 执行顺序与响应阶段 {#order}

::: code-group

```php [PHP]
->withMiddleware(function (Middleware $middleware): void {
    $middleware->priority([
        \Illuminate\Cookie\Middleware\EncryptCookies::class,
        \Illuminate\Session\Middleware\StartSession::class,
        \Illuminate\Routing\Middleware\ThrottleRequests::class,
        \Illuminate\Routing\Middleware\SubstituteBindings::class,
        \Illuminate\Auth\Middleware\AuthenticatesRequests::class,
    ]);

    $middleware->prependToPriorityList(
        before: \Illuminate\Routing\Middleware\SubstituteBindings::class,
        prepend: \App\Http\Middleware\EnsureTokenIsValid::class,
    );
})
```

```go [Go]
// 顺序即注册顺序
admin := route.Prefix("/admin").Middleware(
    auth.Authenticate{},
    billing.Subscribed{},
)

// 响应阶段反序执行
// Authenticate 前处理 → Subscribed 前处理 → handler
// → Subscribed 后处理 → Authenticate 后处理
```

```rust [Rust]
// 顺序即 .with(...) 的注册顺序
pub fn verified() -> MiddlewareGroup {
    MiddlewareGroup::new()
        .with(Authenticate)
        .with(RequireVerifiedEmail)
}

// 响应阶段反序执行，与 Go 一致
```

:::

PHP 单独维护一张优先级表，因为路由上挂载顺序不一定等于期望执行顺序。
`SubstituteBindings` 负责路由模型绑定，排在它前面的中间件读不到绑定后的模型。
Go 与 Rust 没有这张表，顺序由注册处决定。

来源：[PHP 中间件优先级](https://laravel.com/php/docs/middleware#middleware-priority) · [Go 中间件](https://laravel.com/go/docs/middleware) · [Rust 中间件](https://laravel.com/rust/docs/middleware)

## 6. 请求结束后执行 {#terminable}

只有 PHP 提供 `terminate()`。
它在响应发送给浏览器之后运行，适合写日志、清理统计。

```php
namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class TerminatingMiddleware
{
    public function handle(Request $request, Closure $next): Response
    {
        return $next($request);
    }

    public function terminate(Request $request, Response $response): void
    {
        // 响应已发出
    }
}
```

要用 `terminate()`，需把中间件注册成单例，否则拿到的是新实例。

```php
use App\Http\Middleware\TerminatingMiddleware;

public function register(): void
{
    $this->app->singleton(TerminatingMiddleware::class);
}
```

Web 服务器需要走 FastCGI 才能触发。
Go 的等价做法是在 handler 里用 `r.OnFinish(...)`，见[请求与响应 §8](./request-response.md#streaming)。
Rust 无对应入口，类似逻辑放队列或 drop guard。

来源：[PHP 可终止中间件](https://laravel.com/php/docs/middleware#terminable-middleware) · [Go 请求结束回调](https://laravel.com/go/docs/responses)

## 7. 迁移要点速查 {#middleware-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 类改成结构体方法或 async 函数 | [§1](#define) |
| 集中注册入口 | [§2](#register) |
| 别名与优先级表在 Go/Rust 没有 | [§2](#register) · [§5](#order) |
| 路由挂载与排除 | [§3](#route-middleware) |
| 参数从字符串改成类型化值 | [§4](#parameters) |
| 响应阶段仍是 `next` 之后的代码 | [§5](#order) |
| `terminate()` 是 PHP 专属 | [§6](#terminable) |
