# 路由（Routing）

## 0. 一句话结论

三家都按 HTTP 方法加 URI 匹配路由。
差别在四个地方：

- 路由文件怎么挂进应用
- handler 怎么拿到路径参数
- 用什么给路由「起名」
- 资源路由靠约定还是靠显式登记

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 路由文件 | `routes/web.php` 等<br>闭包或 `[Controller::class, 'method']` | `routes.Web` / `routes.API` 函数<br>handler 为具名函数 | `src/routes/*.rs` 的 `routes()`<br>handler 为 async 函数 |
| 挂进应用 | `bootstrap/app.php` 的 `withRouting()` | `bootstrap/app.go` 的 `laravel.Routes` | `src/app.rs` 的 `with_routing()` |
| 读参数 | 回调参数按位置注入 | `r.PathValue()`<br>`r.PathInt()` | `Params<T>` 提取器 |
| 参数约束 | `whereNumber()` 等额外规则 | `.Where(..., routing.Number)` | 参数类型本身就是约束 |
| 路由标识 | 字符串名称 `->name()` | 字符串名称 `.Name()` | handler 函数即标识 |
| 生成 URL | `route('users.show')` | `urls.Route(r, "users.show", ...)` | `route!(users::show, ...)` |
| 路由组 | `Route::...->group(fn)` 链式配置 | `Prefix/Name/Middleware` 返回新 router | `prefix(...).group(\|route\| {})` 闭包 |
| 模型绑定 | 隐式，按类型提示自动查库 | 手动 `model.FromRoute[T]` | 隐式，handler 参数声明模型 |
| 资源路由 | `Route::resource()` 绑控制器类 | `routing.Resource{}` 显式列 handler | `resource!(module)` 宏按模块推导 |
| 路由缓存 | `route:cache`，闭包路由不可缓存 | 无 | 无 |

心智锚点：
PHP 给路由挂一个字符串名字，之后按名字查。
Go 也用字符串名字，但路由组是「返回新 router」的值语义。
Rust 不给路由起名，直接拿 handler 函数当身份证，改名时编译器帮你找全调用点。

来源：[PHP 路由](https://laravel.com/php/docs/routing) · [Go 路由](https://laravel.com/go/docs/routing) · [Rust 路由](https://laravel.com/rust/docs/routing)

## 1. 路由文件与注册入口 {#route-files}

三家都把路由分成多个文件，再在应用入口集中注册。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 默认文件 | `routes/web.php`<br>`routes/api.php` | `routes/web.go`<br>`routes/api.go` | `src/routes/web.rs`<br>`src/routes/api.rs` |
| 注册位置 | `bootstrap/app.php` | `bootstrap/app.go` | `src/app.rs` |
| 无中间件组的路由 | `withRouting` 的 `then` 或 `using` | `laravel.Routes.Bare` | `.routes(...)` |
| API 前缀 | `apiPrefix: 'api/admin'` | `APIPrefix: "/api/v1"` | `.api_prefix("/api/v1")` |
| 健康检查 | `health: '/up'` | `Health: "/up"` | `.health("/up")` |

web 路由带 session、加密 cookie 与 CSRF 保护。
api 路由无状态，默认加 `/api` 前缀。
两者之外还可以注册裸路由，例如支付 webhook。

::: code-group

```php [PHP]
// bootstrap/app.php
return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        apiPrefix: 'api/v1',
        then: function () {
            Route::middleware('api')
                ->prefix('webhooks')
                ->name('webhooks.')
                ->group(base_path('routes/webhooks.php'));
        },
    )->create();
```

```go [Go]
// bootstrap/app.go
func Options() laravel.Options {
    return laravel.Options{
        Routes: laravel.Routes{
            Web:       routes.Web,
            API:       routes.API,
            Bare:      routes.Webhooks,
            APIPrefix: "/api/v1",
            Health:    "/up",
        },
    }
}
```

```rust [Rust]
// src/app.rs
Application::configure()
    .with_routing(|routing, config| {
        routing
            .web(routes::web::routes)
            .api(routes::api::routes)
            .api_prefix("/api/v1")
            .routes(routes::webhooks::routes)
            .health("/up");
    })
```

:::

Go 与 Rust 的路由函数都收到应用配置，因此能按环境决定注册哪些路由。
PHP 的等价写法在 `AppServiceProvider::boot()` 里用 `Route::pattern()` 等全局设置。

::: code-group

```php [PHP]
// routes/web.php
use Illuminate\Support\Facades\Route;

Route::get('/', [WelcomeController::class, 'show']);

if (app()->environment('local')) {
    Route::get('/mail-preview', [MailPreviewController::class, 'show']);
}
```

```go [Go]
// routes/web.go
func Web(route *routing.Router, cfg *config.Config) {
    route.Get("/", welcome.Show)

    if cfg.App.Env == config.Local {
        route.Get("/previews/welcome-email", previews.WelcomeEmail)
    }
}
```

```rust [Rust]
// src/app.rs
.with_routing(|routing, config| {
    routing.web(routes::web::routes);

    if config.app.debug {
        routing.web(routes::debug::routes);
    }
})
```

:::

来源：[PHP 路由定制](https://laravel.com/php/docs/routing#routing-customization) · [Go 默认路由文件](https://laravel.com/go/docs/routing#the-default-route-files) · [Rust 默认路由文件](https://laravel.com/rust/docs/routing#the-default-route-files)

## 2. 定义路由 {#route-basics}

一行一个 HTTP 方法。
简单页面可以直接写闭包，逻辑变多后移到独立 handler。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 闭包 | `Route::get('/x', fn () => ...)` | `route.Get("/x", func(r *web.Request) *web.Response {...})` | `route.get("/x", async \|\| ...)` |
| 具名 handler | `[UserController::class, 'index']` | `users.Index` | `users::index` |
| 单方法 | `get` / `post` / `put` / `patch` / `delete` / `options` | 同名大写方法 | 同名小写方法 |
| 多方法 | `Route::match([...], ...)` | `route.Match([]string{...}, ...)` | `route.on(&[Method::GET, ...], ...)` |
| 所有方法 | `Route::any(...)` | `route.Any(...)` | `route.any(...)` |

`GET` 路由同时响应 `HEAD`。
多个路由共享同一 URI 时，先写具体方法路由，再写 `any` 与 `match`。

::: code-group

```php [PHP]
use Illuminate\Support\Facades\Route;

Route::get('/greeting', function () {
    return 'Hello World';
});

Route::get('/users', [UserController::class, 'index']);

Route::match(['get', 'post'], '/search', [SearchController::class, 'show']);

Route::any('/webhooks/stripe', [StripeController::class, 'handle']);
```

```go [Go]
package routes

import (
    "net/http"

    "go.laravel.com/config"
    "go.laravel.com/routing"
    "go.laravel.com/web"

    "app/handlers/search"
    "app/handlers/users"
    "app/handlers/webhooks"
)

func Web(route *routing.Router, cfg *config.Config) {
    route.Get("/greeting", func(r *web.Request) *web.Response {
        return web.Text("Hello World")
    })

    route.Get("/users", users.Index)

    route.Match([]string{http.MethodGet, http.MethodPost}, "/search", search.Show)

    route.Any("/webhooks/stripe", webhooks.Stripe)
}
```

```rust [Rust]
use laravel::http::Method;
use laravel::prelude::*;

use crate::http::handlers::{search, users, webhooks};

pub fn routes(route: &mut Router) {
    route.get("/greeting", async || "Hello World");

    route.get("/users", users::index);

    route.on(&[Method::GET, Method::POST], "/search", search::show);

    route.any("/webhooks/stripe", webhooks::stripe);
}
```

:::

来源：[PHP 基础路由](https://laravel.com/php/docs/routing#basic-routing) · [Go 基础路由](https://laravel.com/go/docs/routing#basic-routing) · [Rust 基础路由](https://laravel.com/rust/docs/routing#basic-routing)

## 3. 路由参数 {#route-params}

参数都写在 `{}` 里，每段 URI 只能放一个。
真正拉开差距的是 handler 怎么取、怎么校验。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 读取 | 回调参数按位置注入 | `r.PathValue("user")` | `Params(u64)` 提取器 |
| 读整数 | 强转 `$id` | `r.PathInt("user")` 返回 `int64` + error | `Params<u64>` 直接解析 |
| 约束写法 | `->whereNumber('id')` | `.Where("id", routing.Number)` | 参数声明成 `u64` |
| 约束失败 | 404 | middleware 与 handler 之前 404 | handler 不执行，返回 404 |
| 可选参数 | `{name?}` + 默认值 | `{year?}` + 空字符串 | `{year?}` + `Option` |
| 通配符 | `{search}` 配 `where('search', '.*')` | `{path...}` | `{*path}` |
| 模型参数 | 类型提示自动查 | `model.FromRoute[T]` 手动查 | 参数声明模型自动查 |

Go 与 Rust 都按「固定片段 > 参数 > 通配符」选路由，不受注册顺序影响。
两个同优先级的路由同时匹配时，Go 直接拒绝启动并报出文件与行号。

### 3.1 必填与约束 {#route-constraints}

::: code-group

```php [PHP]
Route::get('/users/{id}', function (string $id) {
    return 'User '.$id;
})->whereNumber('id');

Route::get('/posts/{post}/comments/{comment}', function (
    string $postId,
    string $commentId,
) {
    // 参数按位置匹配，名字不承担匹配职责
});

Route::get('/categories/{category}', function (string $category) {
    // ...
})->whereIn('category', ['movies', 'songs', 'paintings']);
```

```go [Go]
import "go.laravel.com/routing"

route.Get("/users/{user}", users.Show).Where("user", routing.Number)

route.Get("/categories/{category}", categories.Show).
    Where("category", routing.In("movies", "songs", "paintings"))

route.Get("/posts/{slug}", posts.Show).
    Where("slug", routing.Matches(`[a-z0-9-]+`))
```

```rust [Rust]
use laravel::prelude::*;
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Category {
    Movies,
    Songs,
    Paintings,
}

pub async fn show_users(Params(id): Params<u64>) -> String {
    format!("User {id}")
}

pub async fn show_category(Params(category): Params<Category>) -> String {
    format!("{category:?}")
}
```

:::

Go 的内置约束有 `Number`、`Alpha`、`AlphaNumeric`、`UUID`、`ULID`、`In(...)` 与 `Matches(...)`。
约束本质是 `func(string) bool`，可以传自己的函数。

来源：[PHP 参数约束](https://laravel.com/php/docs/routing#regular-expression-constraints) · [Go 限制参数值](https://laravel.com/go/docs/routing#restricting-parameter-values) · [Rust 限制参数值](https://laravel.com/rust/docs/routing#restricting-parameter-values)

### 3.2 可选参数与通配符 {#route-optional}

::: code-group

```php [PHP]
Route::get('/user/{name?}', function (?string $name = null) {
    return $name ?? 'Guest';
});

// 编码斜杠要显式放开，且只能用于最后一段
Route::get('/search/{search}', function (string $search) {
    return $search;
})->where('search', '.*');
```

```go [Go]
route.Get("/archive/{year?}/{month?}", archive.Show)

func Show(r *web.Request) *web.Response {
    year := r.PathValue("year")
    if year == "" {
        return web.Text("All archives")
    }
    return web.Text("Archive for " + year)
}

route.Get("/files/{path...}", files.Show)
// /files/reports/2026/summary.pdf
// r.PathValue("path") == "reports/2026/summary.pdf"
```

```rust [Rust]
use laravel::prelude::*;
use serde::Deserialize;

#[derive(Deserialize)]
pub struct ArchiveParams {
    year: Option<u16>,
    month: Option<u8>,
}

pub async fn archive(Params(params): Params<ArchiveParams>) -> String {
    match params.year {
        Some(year) => format!("Archive for {year}, month {:?}", params.month),
        None => "All archives".to_owned(),
    }
}

route.get("/files/{*path}", files::show);
```

:::

通配符能读到 `..`，用它拼文件路径时要走限制在根目录内的 API，Go 文档指定 `os.OpenInRoot`。
可选参数在所有实现里都只能放路径末尾。

来源：[PHP 可选参数](https://laravel.com/php/docs/routing#optional-parameters) · [Go 可选参数](https://laravel.com/go/docs/routing#optional-parameters) · [Rust 可选参数](https://laravel.com/rust/docs/routing#optional-parameters)

### 3.3 当前路由信息 {#current-route}

::: code-group

```php [PHP]
if ($request->route()->named('profile')) {
    // ...
}

$name = $request->route()->getName();
$parameters = $request->route()->parameters();
```

```go [Go]
current := r.Route()

current.Name    // "users.show"
current.URI     // "/users/{user}"
current.Handler // "app/handlers/users.Show"

if r.RouteIs("admin.*") {
    // ...
}
```

```rust [Rust]
if let Some(route) = request.current_route() {
    route.uri();
    route.handler();
}

if request.route_is(users::show) {
    // ...
}

let user_id: u64 = request.route_as("user")?;
```

:::

全局 middleware 在路由匹配前运行，此时读不到当前路由。
路由 middleware 与 handler 才拿得到。

来源：[Go 访问当前路由](https://laravel.com/go/docs/routing#accessing-the-current-route) · [Rust 访问当前路由](https://laravel.com/rust/docs/routing#accessing-the-current-route)

## 4. 命名路由与生成 URL {#named-routes}

这一节是三家差异最大的地方。
PHP 与 Go 给路由挂字符串名字。
Rust 直接用 handler 函数当标识。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 定义 | `->name('users.show')` | `.Name("users.show")` | 无需定义，函数名就是名字 |
| 生成 URL | `route('users.show', ['user' => 1])` | `urls.Route(r, "users.show", "user", 1)` | `route!(users::show, 1)?` |
| 重定向 | `to_route('users.show', [...])` | `web.RedirectRoute("users.show", "user", 1)` | `redirect!(users::show, 1)` |
| 传模型 | 传主键值 | 传 `&post`，按 route key 解析 | 传 `&post`，按 route key 解析 |
| 改名影响 | 字符串静默失效，运行时才发现 | 字符串静默失效，运行时才发现 | 编译期报错，列出所有调用点 |
| 模板里 | Blade 的 `route()` | 模板的 `route` 函数 | 模板的 `route()` 宏 |

PHP 与 Go 的字符串名字要靠约定维护。
Rust 把这条约束交给编译器，代价是 URL 生成只能写成宏。

::: code-group

```php [PHP]
Route::get('/users/{user}/profile', function (string $user) {
    // ...
})->name('profile');

$url = route('profile', ['user' => 1]);

return to_route('profile', ['user' => 1]);

// 不在参数列表里的值会进入查询串
// /users/1/profile?photos=yes
$url = route('profile', ['user' => 1, 'photos' => 'yes']);
```

```go [Go]
route.Get("/users/{user}", users.Show).Name("users.show")

link, err := urls.Route(r, "users.show", "user", 7)
// http://localhost/users/7

return web.RedirectRoute("users.show", "user", 7)

// 传模型，按 RouteKeyName 或 {post:slug} 解析
link, err = urls.Route(r, "posts.show", "post", &post)

link, err = urls.Route(r, "comments.show", "post", &post, "comment", &comment)
```

```rust [Rust]
pub async fn show(user: User) -> impl IntoResponse {
    let url = route!(users::show, &user)?;
    let response = redirect!(users::show, &user);
    // ...
}

// 多参数按 URI 顺序传
let url = route!(comments::show, &post, &comment)?;

// 模板里用 route:list 输出的 handler 路径
// <a href="{{ route("posts::show", post) }}">{{ post.title }}</a>
```

:::

来源：[PHP 命名路由](https://laravel.com/php/docs/routing#named-routes) · [Go 命名路由](https://laravel.com/go/docs/routing#named-routes) · [Rust 链接到路由](https://laravel.com/rust/docs/routing#routes-are-identified-by-their-handlers)

## 5. 路由组 {#route-groups}

三家都能共享前缀、中间件、域名与名字前缀。
写法上一个比一个「函数化」：

- PHP 在 `Route` facade 上链式配置，最后传闭包
- Go 每次调用返回新 router，原 router 不变
- Rust 在闭包里重新拿到一个 `&mut Router`

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 前缀 | `Route::prefix('admin')->group(...)` | `route.Prefix("/admin")` | `route.prefix("/admin")` |
| 中间件 | `Route::middleware([...])->group(...)` | `route.Middleware(auth.Authenticate{})` | `route.middleware(Authenticate)` |
| 名字前缀 | `Route::name('admin.')->group(...)` | `route.Name("admin.")` | 无，handler 路径天然带模块 |
| 域名 | `Route::domain('{account}.example.com')` | `route.Domain(...)` | `route.domain(...)` |
| 排除中间件 | 无对应组级 API | `.Without(auth.Authenticate{})` | `.without_middleware::<Authenticate>()` |

::: code-group

```php [PHP]
Route::prefix('admin')
    ->middleware(['auth', 'verified'])
    ->name('admin.')
    ->group(function () {
        Route::get('/', [DashboardController::class, 'show'])->name('dashboard');

        Route::get('/billing', [BillingController::class, 'show'])
            ->name('billing');
    });

Route::domain('{account}.example.com')->group(function () {
    Route::get('/user/{id}', function (string $account, string $id) {
        // ...
    });
});
```

```go [Go]
import "go.laravel.com/auth"

admin := route.Prefix("/admin").Middleware(auth.Authenticate{})

admin.Get("/", dashboard.Show)
admin.Get("/billing", billing.Show).Middleware(auth.RequireVerifiedEmail{})
admin.Get("/status", status.Show).Without(auth.Authenticate{})

// 原 router 不受影响
route.Get("/somewhere", someHandler)

// 等价于变量写法
route.Prefix("/admin").Middleware(auth.Authenticate{}).Group(func(route *routing.Router) {
    route.Get("/", dashboard.Show)
})
```

```rust [Rust]
use laravel::auth::{Authenticate, RequireVerifiedEmail};
use laravel::prelude::*;

route.prefix("/admin").middleware(Authenticate).group(|route| {
    route.get("/", admin::dashboard);
    route.get("/billing", admin::billing).middleware(RequireVerifiedEmail);
    route.get("/status", admin::status).without_middleware::<Authenticate>();
});

route.domain("{account}.example.com").group(|route| {
    route.get("/users/{user}", users::show);
});
```

:::

Go 的 `Prefix`、`Name`、`Middleware`、`Domain` 都是纯函数式组合。
Rust 的组靠闭包嵌套。
两者都支持无限层级，内层前缀追加，内层路由执行内外两层中间件。

来源：[PHP 路由组](https://laravel.com/php/docs/routing#route-groups) · [Go 路由组](https://laravel.com/go/docs/routing#route-groups) · [Rust 路由组](https://laravel.com/rust/docs/routing#route-groups)

## 6. 模型绑定 {#model-binding}

路径参数是模型主键时，三家都支持自动查库。
PHP 与 Rust 把查找藏在参数解析里，Go 要显式调用。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 默认按主键 | `function (User $user)` | `model.FromRoute[models.User](r, "user")` | `user: User` |
| 换列查找 | `/posts/{post:slug}` | `/posts/{post:slug}` | `/posts/{post:slug}` |
| 查不到 | 自动 404 | 返回 error，交 `web.Fail` 转 404 | 自动 404 |
| 嵌套作用域 | 默认开启，按父模型限定 | 需自己按父 ID 查 | 可同时声明父、子模型 |
| 软删除 | `->withTrashed()` | 无对应 | 无对应 |
| 显式绑定 | `Route::model('user', User::class)` | 无对应 | 无对应 |

::: code-group

```php [PHP]
use App\Models\Post;
use App\Models\User;

Route::get('/users/{user}', function (User $user) {
    return $user->email;
});

Route::get('/posts/{post:slug}', function (Post $post) {
    return $post;
});

Route::get('/users/{user}/posts/{post}', function (User $user, Post $post) {
    return $post;
})->scopeBindings();

// 模型未找到时改写行为
Route::get('/locations/{location:slug}', [LocationsController::class, 'show'])
    ->missing(fn () => Redirect::route('locations.index'));
```

```go [Go]
import (
    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

func Show(r *web.Request) *web.Response {
    post, err := model.FromRoute[models.Post](r, "post")
    if err != nil {
        return web.Fail(err)
    }
    return web.JSON(post)
}
```

```rust [Rust]
use crate::models::{Comment, Photo};

pub async fn show(photo: Photo) -> String {
    photo.title
}

pub async fn show_comment(photo: Photo, comment: Comment) -> String {
    format!("{} on {}", comment.body, photo.title)
}

// middleware 等 handler 之外的地方手动取
let post: Post = request.model("post").await?;
```

:::

来源：[PHP 路由模型绑定](https://laravel.com/php/docs/routing#route-model-binding) · [Go 路由参数中的模型](https://laravel.com/go/docs/routing#models-in-route-parameters) · [Rust 路由参数中的模型](https://laravel.com/rust/docs/routing#records-in-route-parameters)

## 7. 资源路由 {#resource-routes}

CRUD 七个动作可以一次注册。
PHP 反射控制器方法，Go 显式提供 handler 表，Rust 从模块名推导。

| Method | URI | Action | 路由名 |
| --- | --- | --- | --- |
| GET | `/photos` | index | `photos.index` |
| GET | `/photos/create` | create | `photos.create` |
| POST | `/photos` | store | `photos.store` |
| GET | `/photos/{photo}` | show | `photos.show` |
| GET | `/photos/{photo}/edit` | edit | `photos.edit` |
| PUT / PATCH | `/photos/{photo}` | update | `photos.update` |
| DELETE | `/photos/{photo}` | destroy | `photos.destroy` |

Go 没设置的字段不生成路由。
Rust 模块里缺 `create` 或 `edit` 时自动跳过，适合 API。
三者都支持嵌套资源与只保留部分动作。

::: code-group

```php [PHP]
use App\Http\Controllers\PhotoController;

Route::resource('photos', PhotoController::class);

Route::resource('photos', PhotoController::class)->only([
    'index', 'show',
]);

Route::resource('photos', PhotoController::class)->except([
    'create', 'store', 'update', 'destroy',
]);
```

```go [Go]
import (
    "go.laravel.com/routing"

    "app/handlers/photos"
)

route.Resource("photos", routing.Resource{
    Index:  photos.Index,
    Show:   photos.Show,
    Store:  photos.Store,
    Update: photos.Update,
})

// 嵌套：/photos/{photo}/comments
route.Prefix("/photos/{photo}").Name("photos.").Resource("comments", routing.Resource{
    Index: comments.Index,
    Store: comments.Store,
    Show:  comments.Show,
})

// 单例：/profile，无 ID
route.Singleton("profile", routing.Singleton{
    Show:   profile.Show,
    Edit:   profile.Edit,
    Update: profile.Update,
})
```

```rust [Rust]
use laravel::auth::{Authenticate, RequireVerifiedEmail};
use laravel::routing::{Action, resource};

use crate::http::handlers::photos;

resource!(photos);

resource!(invoices::{index, show});

resource!(photos).except([Action::Create, Action::Edit]);

resource!(photos::comments).shallow();

resource!(profile).single();

route.middleware(Authenticate).group(|route| {
    resource!(photos)
        .middleware_for(
            [Action::Store, Action::Update, Action::Destroy],
            RequireVerifiedEmail,
        )
        .without_middleware_for::<Authenticate>([Action::Index, Action::Show]);
});
```

:::

Rust 的资源名来自模块名，`blog_posts` 对应 `/blog-posts/{blog_post}`。
目录层级不一定等于资源层级：`admin/users` 只是目录时，要用 `prefix("/admin")` 加 `resource!(users)`，否则会多出 `{admin}` 参数。

来源：[PHP 资源控制器](https://laravel.com/php/docs/controllers#resource-controllers) · [Go 资源路由](https://laravel.com/go/docs/routing#resource-routes) · [Rust 资源路由](https://laravel.com/rust/docs/routing#resource-routes)

## 8. 重定向、视图与兜底 {#special-routes}

这三类路由不需要完整 handler。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 302 重定向 | `Route::redirect('/here', '/there')` | `route.Redirect(...)` | `route.redirect(...)` |
| 301 重定向 | `Route::permanentRedirect(...)` | `route.PermanentRedirect(...)` | `route.permanent_redirect(...)` |
| 视图 | `Route::view('/welcome', 'welcome')` | `route.View("/about", "about", nil)` | `route.view("/about", "about")` |
| Inertia 页面 | 在 handler 里返回 Inertia 响应 | `route.Inertia("/pricing", "Pricing")` | `route.inertia("/pricing", "Pricing")` |
| 兜底 | `Route::fallback(...)` | `route.Fallback(...)` | `route.fallback(...)` |

`View` 与 `Inertia` 路由没有 handler，只能按 URI 链接。
需要数据库或请求数据时改写 handler。

::: code-group

```php [PHP]
Route::redirect('/here', '/there');

Route::permanentRedirect('/posts/{post}', '/articles/{post}');

Route::view('/welcome', 'welcome', ['name' => 'Taylor']);

Route::fallback(function () {
    return response()->view('errors.404', [], 404);
});
```

```go [Go]
route.Redirect("/here", "/there")

route.PermanentRedirect("/blog/{slug...}", "https://blog.example.com/{slug...}")

route.View("/about", "about", nil)

route.Inertia("/pricing", "Pricing")

route.Fallback(pages.NotFound)
```

```rust [Rust]
route.redirect("/here", "/there");

route.permanent_redirect("/blog/{*slug}", "https://blog.example.com/{*slug}");

route.view("/about", "about");

route.inertia("/pricing", "Pricing");

route.fallback(pages::not_found);
```

:::

兜底路由只处理 `GET` 与 `HEAD`，只作用于所在组的路径前缀。
API 未匹配请求三家都直接返回 JSON 404，无需自己写兜底。
静态文件优先于兜底路由。

来源：[PHP 重定向路由](https://laravel.com/php/docs/routing#redirect-routes) · [Go 重定向路由](https://laravel.com/go/docs/routing#redirect-routes) · [Rust 兜底路由](https://laravel.com/rust/docs/routing#fallback-routes)

## 9. 路由清单与缓存 {#route-inspect}

查看已注册路由用同一个子命令。
命令入口差异见[总览 §3.1](./index.md#app-commands)。

::: code-group

```bash [PHP]
php artisan route:list
php artisan route:list -v
php artisan route:list --path=api

php artisan route:cache
php artisan route:clear
```

```bash [Go]
laravel route:list
laravel route:list --middleware
laravel route:list --json
laravel route:list --path=admin
laravel route:list --name=users
```

```bash [Rust]
laravel route:list
laravel route:list -v
laravel route:list --json
laravel route:list --path=admin
laravel route:list --handler=users
```

:::

只有 PHP 提供路由缓存。
缓存把所有路由编译进一个文件，闭包路由无法缓存，会报 `Unable to prepare route ... for serialization`。
Go 与 Rust 是编译型实现，没有这一步。

来源：[PHP 路由清单](https://laravel.com/php/docs/routing#listing-your-routes) · [Go 路由清单](https://laravel.com/go/docs/routing#listing-your-routes) · [Rust 路由清单](https://laravel.com/rust/docs/routing#listing-your-routes)

## 10. 迁移要点速查 {#route-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 路由文件挂进应用的位置 | [§1](#route-files) |
| `Route::get` 换成 `route.Get` 或 `route.get` | [§2](#route-basics) |
| 回调参数注入换成显式读取或提取器 | [§3](#route-params) |
| `whereNumber` 换成类型或约束对象 | [§3.1](#route-constraints) |
| `route('name')` 换成 `urls.Route` 或 `route!` | [§4](#named-routes) |
| 路由组的三种组合方式 | [§5](#route-groups) |
| 隐式模型绑定在 Go 里要手动查 | [§6](#model-binding) |
| 资源路由按显式表或模块名生成 | [§7](#resource-routes) |
| `route:cache` 是 PHP 专属 | [§9](#route-inspect) |
