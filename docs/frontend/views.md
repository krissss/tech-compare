# 视图（Views）

## 0. 一句话结论

三家都把视图文件放在 `resources/views`，handler 只负责加载数据并返回视图。

视图篇只管「怎么找到视图、怎么把数据交给它、怎么部署」；模板里的语法与复用见[模板（Templates）](./templates.md)。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 文件位置 | `resources/views` | 同左 | 同左 |
| 扩展名 | `.blade.php` | `.html` | `.html` |
| 返回视图 | `view()` 或 `View::make()` | `web.View()` | `view()` |
| 数据容器 | 数组或 `->with()` | 单个值，通常是 struct | `data!` 宏或 `Serialize` struct |
| 缺字段 | 输出空值 | 读不存在的字段得 500 | 得 500 |
| 全局共享 | `View::share()` | 模板里用 `config` helper | `views.share()` |
| 请求级共享 | view composer | `view.Share()` | `laravel::view::share()` |
| 判断存在 | `View::exists()` | `view.Exists(r, name)` | `laravel::view::exists()` |
| 渲染成字符串 | 无对应 API | `view.Render(r, name, data)` | `.render()?.into_string()` |
| 预编译 | `view:cache` | 非 debug 模式启动时编译 | 非 debug 模式首次渲染时编译 |
| 部署 | 随代码发布 | 模板运行时读取，随二进制一起部署 | 同 Go |

心智锚点：
PHP 把视图当「数组键 → 模板变量」。

Go 把视图当「一个只暴露导出字段的 struct」。

Rust 把视图当「`data!` 宏生成的变量集合」。

来源：[PHP 视图](https://laravel.com/php/docs/views) · [Go 视图](https://laravel.com/go/docs/views) · [Rust 视图](https://laravel.com/rust/docs/views)

## 1. 创建与渲染 {#render}

模板文件放在 `resources/views`。
名称用点语法指向子目录。
`admin.profile` 对应 `resources/views/admin/profile.html` 或 `.blade.php`。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\View;

// resources/views/greeting.blade.php 由 make:view 或手工创建
// php artisan make:view greeting

Route::get('/', function () {
    return view('greeting', ['name' => 'James']);
});

// 也可用 Facade
return View::make('greeting', ['name' => 'James']);
```

```go [Go]
package greetings

import "go.laravel.com/web"

func Show(r *web.Request) *web.Response {
    return web.View("greeting", "James")
}

// 无数据的视图传 nil
// return web.View("about", nil)

// 无逻辑的静态页可直接在 routes/web.go 注册
// route.View("/about", "about", nil)
```

```rust [Rust]
use laravel::prelude::*;
use laravel::view::View;

pub async fn show() -> View {
    view("greeting", data! { name => "James" })
}

// 无数据的视图传空元组
// view("about", ())

// 无逻辑的静态页可直接注册路由
// route.view("/about", "about")
```

:::

Go 与 Rust 都支持点语法。
目录名不要包含 `.`。
来源：[PHP 创建视图](https://laravel.com/php/docs/views#creating-and-rendering-views) · [Go 创建视图](https://laravel.com/go/docs/views#creating-and-rendering-views) · [Rust 创建视图](https://laravel.com/rust/docs/views#creating-and-rendering-views)

三个最简模板如下。

::: code-group

```php [PHP]
<!-- resources/views/greeting.blade.php -->

<html>
    <body>
        <h1>Hello, {{ $name }}</h1>
    </body>
</html>
```

```go [Go]
<!-- resources/views/greeting.html -->

<html>
    <body>
        <h1>Hello, {{.}}</h1>
    </body>
</html>
```

```rust [Rust]
<!-- resources/views/greeting.html -->

<html>
    <body>
        <h1>Hello, {{ name }}</h1>
    </body>
</html>
```

:::

Go 读 handler 传入的那个值。
Rust 读 `data!` 给出的变量。
Blade 读数组键。
来源：[PHP Displaying Data](https://laravel.com/php/docs/blade#displaying-data) · [Go 视图简介](https://laravel.com/go/docs/views#introduction) · [Rust 视图简介](https://laravel.com/rust/docs/views#introduction)

视图不存在，或模板读了没传进来的值，Go 与 Rust 都返回 500。
debug 模式下错误页会指出模板文件和行号。
来源：[Go 创建视图](https://laravel.com/go/docs/views#creating-and-rendering-views) · [Rust 创建视图](https://laravel.com/rust/docs/views#creating-and-rendering-views)

## 2. 传数据给视图 {#data}

PHP 传关联数组，也可用 `with` 链式追加。
Go 传一个值，通常定义 struct 暴露导出字段。
Rust 用 `data!` 宏或派生 `Serialize` 的 struct。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 传值 API | `view('x', $data)` | `web.View("x", data)` | `view("x", data! { ... })` |
| 追加单值 | `->with('name', 'Victoria')` | 加 struct 字段 | 宏里加一项 |
| struct 支持 | 无对应 | 导出字段 | `#[derive(Serialize)]` |
| map 支持 | 数组即 map | `map[string]any` | 无对应 |
| 拼错键 | 输出空 | map 拼错输出空 | 编译期检查 struct 字段 |

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Support\Facades\View;

class UserController extends Controller
{
    public function index()
    {
        $users = User::orderBy('name')->get();

        return view('users.index', [
            'title' => 'Users',
            'users' => $users,
        ]);

        // 也可写成 view('users.index')->with('title', 'Users');
    }
}
```

```go [Go]
package users

import (
    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

type IndexPage struct {
    Title string
    Users []models.User
}

func Index(r *web.Request) *web.Response {
    users, err := model.Query[models.User]().OrderBy("name").Get(r)
    if err != nil {
        return web.Fail(err)
    }

    return web.View("users.index", IndexPage{Title: "Users", Users: users})
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::view::View;

use crate::models::User;

pub async fn index() -> laravel::Result<View> {
    let users = User::all().await?;

    Ok(view("users.index", data! { users, title => "Users" }))
}

// 多个 handler 渲染同一视图时可用 struct
#[derive(Serialize)]
struct UserList {
    title: &'static str,
    users: Vec<User>,
}
```

:::

Blade 用 `@foreach`。
Go 用 `range`。
Rust 用 `for`。

::: code-group

```php [PHP]
<h1>{{ $title }}</h1>

<ul>
    @foreach ($users as $user)
        <li>{{ $user->name }}</li>
    @endforeach
</ul>
```

```go [Go]
<h1>{{.Title}}</h1>

<ul>
    {{range .Users}}
        <li>{{.Name}}</li>
    {{end}}
</ul>
```

```rust [Rust]
<h1>{{ title }}</h1>

<ul>
    {% for user in users %}
        <li>{{ user.name }}</li>
    {% endfor %}
</ul>
```

:::

Go 视图只能读导出字段和方法，首字母要大写。
`map[string]any` 也能用，但拼错键只会渲染空。
Rust 的 struct 由编译器检查字段是否齐全。
来源：[PHP 传数据](https://laravel.com/php/docs/views#passing-data-to-views) · [Go 传数据](https://laravel.com/go/docs/views#passing-data-to-views) · [Rust 传数据](https://laravel.com/rust/docs/views#passing-data-to-views)

## 3. 共享数据 {#share}

每个视图都要用的值，不应由每个 handler 重复传。
配置值可在模板里直接读。
请求级的值在 middleware 里共享。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 全局共享 | `View::share()` | 模板里用 `config` helper | `views.share()` |
| 注册位置 | service provider 的 `boot` | 模板直接读配置 | `src/app.rs` 的 `with_views` |
| 每视图绑定 | view composer / creator | 无对应 | 无对应 |
| 请求级共享 | 无直接对应 | `view.Share(r, name, value)` | `laravel::view::share(name, value)` |
| 读取共享值 | 普通变量 | `shared` helper | 普通变量 |
| 优先级 | 传入数据覆盖共享 | 传入数据覆盖共享 | 传入 > 请求 > 全局 |

::: code-group

```php [PHP]
<?php

namespace App\Providers;

use Illuminate\Support\Facades;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        Facades\View::share('support_email', 'support@example.com');

        Facades\View::composer('profile', function ($view): void {
            $view->with('count', 42);
        });

        Facades\View::creator('dashboard', function ($view): void {
            // 视图实例化后立即执行
        });
    }
}
```

```go [Go]
package teams

import (
    "go.laravel.com/model"
    "go.laravel.com/view"
    "go.laravel.com/web"

    "app/models"
)

func ShareCurrent(r *web.Request, next web.Next) *web.Response {
    team, err := model.Find[models.Team](r, 1)
    if err != nil {
        return web.Fail(err)
    }

    return next(view.Share(r, "team", team))
}

// middleware 加到 web 组后在模板里读
// {{with shared "team"}}<span>{{.Name}}</span>{{end}}
```

```rust [Rust]
use laravel::foundation::ApplicationBuilder;
use laravel::http::{middleware, Next, Request, Response};
use laravel::prelude::*;

use crate::models::User;

pub fn configure() -> ApplicationBuilder {
    Application::configure()
        .with_views(|views, config| {
            views.share("support_email", config.mail.from.email());
        })
}

#[middleware]
pub async fn share_user(request: Request, next: Next) -> laravel::Result<Response> {
    let user: Option<User> = request.user().await?;

    laravel::view::share("user", user);

    Ok(next.run(request).await)
}
```

:::

PHP 的 composer 在视图渲染时执行，creator 在实例化后立即执行。
两者都通过服务容器解析依赖。
composer 可用通配符注册到所有视图。
来源：[PHP 共享数据](https://laravel.com/php/docs/views#sharing-data-with-all-views) · [PHP View Composers](https://laravel.com/php/docs/views#view-composers)

Go 的共享值随 request 传递。
`shared` 在没有该名字时返回空。
登录用户不用共享，`user` helper 在任意视图可取。
Rust 的优先级是传入数据、请求共享、全局共享。
来源：[Go 共享数据](https://laravel.com/go/docs/views#sharing-data-with-all-views) · [Rust 共享数据](https://laravel.com/rust/docs/views#sharing-data-with-all-views)

三家都可在 middleware 阶段注入数据。
见[中间件](../basics/middleware.md)。

## 4. 存在性、缓存与部署 {#deploy}

渲染前可先判断视图是否存在。
也可把视图渲染成字符串再存到文件系统。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 判断存在 | `View::exists()` | `view.Exists(r, name)` | `laravel::view::exists()` |
| 取第一个存在 | `View::first()` | 由代码自行判断 | 无对应 |
| 渲染成字符串 | 无对应 API | `view.Render(r, name, data)` | `.render()?.into_string()` |
| debug 模式 | 按需编译 | 每次渲染重读模板 | 每次渲染重读模板 |
| 非 debug 模式 | `view:cache` 预编译 | 启动时编译 | 首次渲染时编译 |
| 模板随二进制 | 不适用 | 否，运行时读取 | 否，运行时读取 |

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\View;

if (View::exists('admin.profile')) {
    return view('admin.profile');
}

return View::first(['custom.admin', 'admin']);
```

```go [Go]
package reports

import (
    "go.laravel.com/storage"
    "go.laravel.com/view"
    "go.laravel.com/web"
)

type Summary struct {
    Month  string
    Orders int
}

func Store(r *web.Request) *web.Response {
    html, err := view.Render(r, "reports.summary", Summary{Month: "October", Orders: 42})
    if err != nil {
        return web.Fail(err)
    }

    if err := storage.From(r).Put(r, "reports/october.html", html); err != nil {
        return web.Fail(err)
    }

    return web.Redirect("/reports")
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::storage;

pub async fn store() -> laravel::Result<Redirect> {
    let html = view("reports.summary", data! { month => "October", orders => 42 })
        .render()?
        .into_string();

    storage::put("reports/october.html", html).await?;

    Ok(Redirect::to("/reports"))
}
```

:::

Go 在 job 或 command 里要传 `ctx` 而不是 request。
没有 request 时，读 request 的 helper 会让渲染失败。
站点布局通常调用 `head`，这类视图不能在后台任务里渲染。
来源：[Go 渲染成字符串](https://laravel.com/go/docs/views#rendering-a-view-to-a-string)

部署时要把 `resources/views` 和二进制放在一起。
Laravel Cloud 会自动处理。
文件存储用法见[文件系统](../digging-deeper/filesystem.md)。
debug 模式的配置见[配置](../getting-started/configuration.md)。

来源：[PHP Optimizing Views](https://laravel.com/php/docs/views#optimizing-views) · [Go 重载与部署](https://laravel.com/go/docs/views#reloading-and-deploying-views) · [Rust 重载与部署](https://laravel.com/rust/docs/views#reloading-views)

## 5. 包视图、覆盖与自定义引擎 {#packages}

三方都能给包提供模板。
Rust 可把模板嵌进二进制并注册命名空间。
应用还能覆盖包视图。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 组件注册 | `Blade::component()` | 无对应 | 不适用 |
| 模板嵌入 | 不适用 | 不适用 | `laravel::embed!` |
| 命名空间 | 组件 namespace | 官方页列有该节 | `app.views().namespace()` |
| 应用覆盖 | 同名组件优先 | 官方页列有该节 | `resources/views/vendor/{包名}` |
| 自定义引擎 | 扩展 Blade | 无对应 | `laravel::view::Engine` |

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Blade;
use App\View\Components\Alert;

class AppServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        Blade::component('package-alert', Alert::class);
    }
}
// 模板里写 x-package-alert 标签
```

```go [Go]
// 官方视图页列有 Views from packages 一节
// 本次文档正文未展开该节
// 不要在 handler 之外假设有对应 API
```

```rust [Rust]
use laravel::container::Registrar;
use laravel::foundation::ServiceProvider;

pub struct BillingServiceProvider;

impl ServiceProvider for BillingServiceProvider {
    fn register(&self, app: &mut Registrar) {
        app.views().namespace("billing", laravel::embed!("resources/views"));
    }
}

// 引用 billing::invoice
// 覆盖路径 resources/views/vendor/billing/invoice.html
```

:::

Rust 注册 `.md` 引擎后，`view("about", ())` 会渲染 `about.md`。
引擎要实现 `render` 方法并返回 `Html`。
来源：[Rust Views from packages](https://laravel.com/rust/docs/views#views-from-packages) · [Rust Other template engines](https://laravel.com/rust/docs/views#other-template-engines)

PHP 的组件在 `app/View/Components` 与 `resources/views/components` 自动发现。
包组件要在 service provider 里手动注册。
来源：[PHP Components](https://laravel.com/php/docs/blade#components) · [PHP Manually Registering Package Components](https://laravel.com/php/docs/blade#manually-registering-package-components)
