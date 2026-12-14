# 控制器（Controllers）

## 0. 一句话结论

三家的控制器都是「把请求交给谁处理」的组织单位。

PHP 有显式的控制器类，由容器创建并调用方法。

Go 与 Rust 没有控制器类，对应的角色是包或模块里的 handler 函数。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 落地形态 | `app/Http/Controllers/UserController.php` 类 | `handlers/posts/posts.go` 包里的函数 | `src/http/handlers/posts.rs` 模块里的 async 函数 |
| 生成命令 | `php artisan make:controller` | 无对应命令，手写 Go 函数 | 无对应命令，手写 Rust 函数 |
| 最小单位 | 类上的 public 方法 | 导出函数，如 `Index`、`Show` | 普通 async fn，如 `index`、`show` |
| 单动作 | `__invoke()` 加 `--invokable` | 单函数包，路由直接指过去 | 单函数模块，路由直接指过去 |
| 资源动作 | `Route::resource()` 映射 7 个方法 | 同包 `Index/Create/Store/Show/Edit/Update/Destroy` 加 `route.Resource` | 同名函数加 `resource!(posts)` |
| 依赖来源 | 构造函数或方法参数由容器注入 | `services.From(r)` 从 context 取服务 | `Inject<T>` 提取器 |
| 参数顺序 | 注入依赖在前，路由参数在后 | 第一个参数固定 `*web.Request` | 读 body 的提取器必须放最后 |
| 中间件 | `HasMiddleware::middleware()` 或 Attribute | 路由上 `.Middleware(...)` | 路由上 `.middleware(...)` |

心智锚点：
PHP 把「一个控制器」当成一个可被容器解析的对象。

Go 把「一个控制器」摊平成包级函数，依赖从请求里取。

Rust 把「一个控制器」写成 async 函数，依赖在参数列表里声明。

来源：[PHP 控制器](https://laravel.com/php/docs/controllers) · [Go Handlers](https://laravel.com/go/docs/handlers) · [Rust Handlers](https://laravel.com/rust/docs/handlers)

## 1. 定义与挂路由 {#controller-basics}

PHP 用命令生成类，再在路由文件里用 `[类::class, '方法']` 指向方法。

Go 在 `handlers/posts/posts.go` 里写导出函数，路由文件用 `posts.Index` 指向函数。

Rust 在 `src/http/handlers/posts.rs` 里写 async 函数，先 `pub mod posts;`，再用 `posts::index` 指向函数。

::: code-group

```php [PHP]
// app/Http/Controllers/UserController.php
namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\View\View;

class UserController extends Controller
{
    public function show(string $id): View
    {
        return view('user.profile', [
            'user' => User::findOrFail($id),
        ]);
    }
}

// routes/web.php
use App\Http\Controllers\UserController;

Route::get('/user/{id}', [UserController::class, 'show']);
```

```go [Go]
// handlers/posts/posts.go
package posts

import (
    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

func Index(r *web.Request) *web.Response {
    posts, err := model.Query[models.Post]().Latest("created_at").Get(r)
    if err != nil {
        return web.Fail(err)
    }

    return web.JSON(posts)
}

// routes/web.go
route.Get("/posts", posts.Index).Name("posts.index")
```

```rust [Rust]
// src/http/handlers/posts.rs
use laravel::inertia::{self, Page, props};
use laravel::prelude::*;

use crate::models::Post;

pub async fn index() -> laravel::Result<Page> {
    let posts = Post::all().await?;

    Ok(inertia::render("Posts/Index", props! { posts }))
}

// src/http/handlers/mod.rs
pub mod posts;

// src/routes/web.rs
route.get("/posts", posts::index);
```

:::

来源：[PHP 写控制器](https://laravel.com/php/docs/controllers#writing-controllers) · [Go 写 handler](https://laravel.com/go/docs/handlers#writing-handlers) · [Rust 写 handler](https://laravel.com/rust/docs/handlers#writing-handlers)

## 2. 单动作与资源动作 {#controller-actions}

PHP 的单动作控制器用 `__invoke`，路由只传类名。

Go 与 Rust 没有这个语法，一个只导出一个函数的包或模块就是单动作。

资源动作三家共用同一组名字：`index`、`create`、`store`、`show`、`edit`、`update`、`destroy`。

PHP 由 `Route::resource()` 生成七条路由，Go 用 `route.Resource`，Rust 用 `resource!`。

API 资源路由在 PHP 里自动排除 `create` 与 `edit`。

::: code-group

```php [PHP]
// 单动作
php artisan make:controller ProvisionServer --invokable

class ProvisionServer extends Controller
{
    public function __invoke(): void
    {
        // ...
    }
}

Route::post('/server', ProvisionServer::class);

// 资源控制器
php artisan make:controller PhotoController --resource --model=Photo --requests

Route::resource('photos', PhotoController::class)
    ->only(['index', 'show']);

Route::apiResource('photos', PhotoController::class);
```

```go [Go]
// 一个包放一组资源 handler
func Index(r *web.Request) *web.Response { /* ... */ }
func Show(r *web.Request) *web.Response  { /* ... */ }
func Store(r *web.Request) *web.Response { /* ... */ }

// 用 route.Resource 一次注册同包的
// Index / Create / Store / Show / Edit / Update / Destroy
```

```rust [Rust]
// 一个模块放一组资源 handler
pub async fn index() -> Page { /* ... */ }
pub async fn show(post: Post) -> Page { /* ... */ }
pub async fn store(Valid(input): Valid<NewPost>) -> laravel::Result<Redirect> { /* ... */ }

resource!(posts);
```

:::

Go 与 Rust 的资源注册写法以官方文档的 resource 约定为准，路由细节见[路由（Routing）](./routing.md#resource-routes)。

来源：[PHP 单动作控制器](https://laravel.com/php/docs/controllers#single-action-controllers) · [PHP 资源控制器](https://laravel.com/php/docs/controllers#resource-controllers) · [Go Handlers 与路由](https://laravel.com/go/docs/handlers#handlers-and-routes) · [Rust Handlers 与路由](https://laravel.com/rust/docs/handlers#handlers-and-routes)

## 3. 依赖从哪来 {#controller-di}

PHP 的服务由容器解析，控制器在构造函数或方法参数里类型提示即可。

Go 的服务存在 `services/services.go` 的 `Services` 结构体里，handler 用 `services.From(r)` 取。

Rust 的服务注册进容器，handler 用 `Inject<T>` 提取器声明。

::: code-group

```php [PHP]
class PodcastController extends Controller
{
    public function __construct(
        protected AppleMusic $apple,
    ) {}

    public function show(string $id): View
    {
        return view('podcasts.show', [
            'podcast' => $this->apple->findPodcast($id),
        ]);
    }
}
```

```go [Go]
// services/services.go
type Services struct {
    Billing *billing.Client
}

func From(ctx context.Context) *Services {
    return laravel.ServicesOf[*Services](ctx)
}

// handlers/invoices/invoices.go
func Store(r *web.Request) *web.Response {
    if err := services.From(r).Billing.Charge(r, 2000); err != nil {
        return web.Fail(err)
    }

    return web.Back()
}
```

```rust [Rust]
// src/services/stripe.rs 注册后
use laravel::prelude::*;

use crate::services::stripe::Stripe;

pub async fn store(stripe: Inject<Stripe>) -> laravel::Result<Redirect> {
    stripe.charge(2_000).await?;

    Ok(Redirect::back())
}
```

:::

容器的完整写法见[容器（Container）](../architecture/container.md)。

来源：[PHP 依赖注入与控制器](https://laravel.com/php/docs/controllers#dependency-injection-and-controllers) · [Go Handlers with dependencies](https://laravel.com/go/docs/handlers#handlers-with-dependencies) · [Rust 在 handler 中使用服务](https://laravel.com/rust/docs/container#in-handlers)

## 4. 中间件挂在哪 {#controller-middleware}

PHP 可以在路由上挂，也可以实现 `HasMiddleware` 在控制器里声明，还可用 Attribute。

Go 与 Rust 只在路由上挂，没有控制器级的中间件声明。

::: code-group

```php [PHP]
Route::get('/profile', [UserController::class, 'show'])
    ->middleware('auth');

use Illuminate\Routing\Controllers\HasMiddleware;
use Illuminate\Routing\Controllers\Middleware;

class UserController implements HasMiddleware
{
    public static function middleware(): array
    {
        return [
            'auth',
            new Middleware('log', only: ['index']),
            new Middleware('subscribed', except: ['store']),
        ];
    }
}
```

```go [Go]
import "go.laravel.com/auth"

route.Post("/posts", posts.Store).
    Name("posts.store").
    Middleware(auth.Authenticate{})
```

```rust [Rust]
use laravel::auth::Authenticate;

route.post("/posts", posts::store).middleware(Authenticate);
```

:::

中间件本身的写法见[中间件（Middleware）](./middleware.md)。

来源：[PHP 控制器中间件](https://laravel.com/php/docs/controllers#controller-middleware) · [Go Handlers and routes](https://laravel.com/go/docs/handlers#handlers-and-routes) · [Rust Handlers and routes](https://laravel.com/rust/docs/handlers#handlers-and-routes)

## 5. 参数顺序与请求体 {#controller-params}

PHP 的控制器方法先写注入依赖，再写路由参数。

Go 的 handler 签名固定为 `func(r *web.Request) *web.Response`，请求是第一个参数。

Rust 的 handler 用提取器声明需要什么，`Valid<T>` 与 `Request` 都读 body，且必须放最后。

顺序错了 Rust 会在编译期报「this function can't handle requests」，可用 `#[debug_handler]` 定位。

::: code-group

```php [PHP]
public function update(Request $request, string $id): RedirectResponse
{
    // 依赖在前，路由参数在后
    return redirect('/user/' . $id);
}
```

```go [Go]
func Update(r *web.Request) *web.Response {
    form, err := r.Validate[EditProfile]()
    if err != nil {
        return web.Fail(err)
    }

    return web.Back()
}
```

```rust [Rust]
pub async fn update(
    Authenticated(mut user): Authenticated<User>,
    Valid(input): Valid<EditProfile>,
) -> laravel::Result<Redirect> {
    update!(user { ..input }).await?;

    Ok(Redirect::back())
}
```

:::

来源：[PHP 方法注入](https://laravel.com/php/docs/controllers#method-injection) · [Go Reading the request](https://laravel.com/go/docs/handlers#reading-the-request) · [Rust Handler arguments](https://laravel.com/rust/docs/handlers#handler-arguments)
