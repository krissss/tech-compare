# Inertia

## 0. 一句话结论

三家都让 handler 返回「页面组件名 + props」。
首次访问拿到完整 HTML。
后续访问只拿 JSON。
差别在四个地方：

- Inertia 是内置能力还是外部包
- props 用什么容器构造
- 共享数据与根视图归谁管
- 延迟 props 的 API 形态

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 归属 | 外部社区包，官方站只在前端页给入口示例 | 框架内置 `inertia` 包 | 内置 `inertia` Cargo feature，默认开启 |
| 渲染入口 | `Inertia::render()` | `inertia.Render()` / `inertia.RenderPage()` | `inertia::render()` |
| 返回类型 | `Inertia\Response` | `*web.Response` | `Page` |
| props 容器 | PHP 关联数组 | `inertia.Props` 或带 `Component()` 的 struct | `props!` 宏或 `Serialize` struct |
| 共享数据 | 由 Inertia 包提供，官方 PHP 站未展开 | `Middleware.Share` 回调 | `Middleware::share` 方法 |
| 延迟 props | 由 Inertia 包提供，官方 PHP 站未展开 | `inertia.Defer` 等包装函数 | `inertia::defer` 等函数 |
| 根视图 | 由 Inertia 包提供，官方 PHP 站未展开 | 中间件字段 `RootView` | 中间件方法 `root_view` |
| 页面目录 | `resources/js/pages` | `resources/js/pages` | `resources/js/pages` |

心智锚点：
Go 与 Rust 把 Inertia 当框架的一等公民，中间件、props、根视图都写进官方参考。
PHP 把 Inertia 交给 inertiajs.com，Laravel 站只负责讲怎么接到路由和控制器。
三家都按名字定位页面组件。
`Users/Show` 对应 `resources/js/pages/Users/Show.tsx`。

来源：[PHP 前端 · Inertia](https://laravel.com/php/docs/frontend#inertia) · [Go Inertia](https://laravel.com/go/docs/inertia) · [Rust Inertia](https://laravel.com/rust/docs/inertia)

## 1. 能力边界 {#availability}

PHP 官方站没有独立的 Inertia 文档页。
`https://laravel.com/php/docs/inertia` 返回 404。
Inertia 被列在[前端页](https://laravel.com/php/docs/frontend#inertia)的 `Using React, Svelte, or Vue` 一节。
Inertia 本体是 inertiajs.com 上的社区包。
Laravel 官方的 React / Svelte / Vue  starter kits 负责脚手架。
官方 PHP 站未展开 props、共享数据、根视图等服务端 API。

Go 的 `inertia` 包随框架提供。
新应用自带 React、TypeScript、Tailwind 与 Vite。
新应用自动挂载 Inertia middleware。
来源：[Go Inertia 简介](https://laravel.com/go/docs/inertia#introduction)

Rust 通过 `inertia` Cargo feature 启用，默认开启。
新应用预配置 React、TypeScript、Tailwind 与 Vite Plus。
新应用自动注册 Inertia middleware。
来源：[Rust Inertia 简介](https://laravel.com/rust/docs/inertia#introduction)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 官方参考形态 | 前端页内一节 | 独立 inertia 页 | 独立 inertia 页 |
| 安装来源 | 外部包，见 inertiajs.com | 内置包，无需安装 | feature 默认开启 |
| 脚手架 | 官方 starter kits | 新应用默认配置 | 新应用默认配置 |

来源：[PHP 前端 · Inertia](https://laravel.com/php/docs/frontend#inertia) · [Go Inertia](https://laravel.com/go/docs/inertia) · [Rust Inertia](https://laravel.com/rust/docs/inertia)

## 2. 渲染页面 {#render}

handler 给出组件名和 props。
组件名映射到 `resources/js/pages` 下的文件。

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use App\Models\User;
use Inertia\Inertia;
use Inertia\Response;

class UserController extends Controller
{
    /**
     * Show the profile for a given user.
     */
    public function show(string $id): Response
    {
        return Inertia::render('users/show', [
            'user' => User::findOrFail($id),
        ]);
    }
}
```

```go [Go]
package users

import (
    "go.laravel.com/inertia"
    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

func Show(r *web.Request) *web.Response {
    user, err := model.FromRoute[models.User](r, "user")
    if err != nil {
        return web.Fail(err)
    }

    return inertia.Render("Users/Show", inertia.Props{"user": user})
}
```

```rust [Rust]
use laravel::inertia::{self, Page, props};

use crate::models::User;

pub async fn show(user: User) -> Page {
    inertia::render("Users/Show", props! { user })
}
```

:::

页面组件是一个 React、Vue 或 Svelte 组件。
`Inertia::render` 给出的数组会成为组件的 props。
`inertia.Render` 的 map 与 `props!` 的输出作用相同。

不需要 props 时三家都可省略。
PHP 写 `Inertia::render('dashboard')`。
Go 写 `inertia.Render("Dashboard")`。
Rust 写 `inertia::render("Dashboard", ())`。
来源：[Go 渲染页面](https://laravel.com/go/docs/inertia#rendering-pages) · [Rust 渲染页面](https://laravel.com/rust/docs/inertia#rendering-pages)

Rust 还可跳过 handler，直接注册 Inertia 路由。
写法是 `route.inertia("/about", "About")`。
见[路由](./routing.md)。

来源：[PHP 前端 · Inertia](https://laravel.com/php/docs/frontend#inertia) · [Go 简介](https://laravel.com/go/docs/inertia#introduction) · [Rust 简介](https://laravel.com/rust/docs/inertia#introduction)

## 3. 中间件与共享数据 {#share}

共享数据是每个页面都要带的数据。
典型例子是导航栏里的登录用户。
页面自己的 prop 覆盖同名共享 prop。
共享数据会进入每一个响应，应保持精简。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 载体 | 外部包提供 | `inertia.Middleware` 字段 | `inertia::Middleware` trait 实现 |
| 注册位置 | starter kit 配置 | `bootstrap/app.go` | `src/app.rs` |
| 共享入口 | 官方 PHP 站未展开 | `Share` 函数字段 | `share` 方法 |
| 错误页 | 官方 PHP 站未展开 | `ErrorPage: "Error"` | `error_page()` 返回 `Some("Error")` |
| 局部共享 | 官方 PHP 站未展开 | `inertia.Share` | 页面自身 props 覆盖 |

::: code-group

```php [PHP]
// 共享数据由 Inertia 包提供
// Laravel 官方 PHP 文档未展开这部分 API
// 见 https://inertiajs.com
```

```go [Go]
// bootstrap/app.go
package bootstrap

import (
    laravel "go.laravel.com"
    "go.laravel.com/auth"
    "go.laravel.com/config"
    "go.laravel.com/inertia"
    "go.laravel.com/web"

    "app/models"
    "app/resources"
)

func Options() laravel.Options {
    return laravel.Options{
        Views: resources.Views,
        Middleware: func(m *laravel.Middleware, cfg *config.Config) {
            m.Web.Append(auth.Session[models.User]{})
            m.Web.Append(inertia.Middleware{
                Share:     share,
                ErrorPage: "Error",
            })
        },
    }
}

func share(r *web.Request) (inertia.Props, error) {
    return inertia.Props{
        "name":      config.From(r).App.Name,
        "auth.user": models.CurrentUser(r),
    }, nil
}
```

```rust [Rust]
// src/http/middleware.rs
use laravel::inertia::{self, Props, props};
use laravel::prelude::*;

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
    async fn share(&self, _request: &Request) -> laravel::Result<Props> {
        Ok(props! {
            name => laravel::config().app.name.clone(),
        })
    }

    fn error_page(&self) -> Option<&str> {
        Some("Error")
    }
}

// src/app.rs
Application::configure()
    .with_middleware(|middleware, _| {
        middleware.web(|web| {
            web.append(inertia::middleware(HandleInertiaRequests));
        });
    })
```

:::

Go 的 `Share` 签名是 `func(r *web.Request) (inertia.Props, error)`。
Rust 的 `share` 是 async 方法，可返回 `laravel::Result`。
来源：[Go 共享数据](https://laravel.com/go/docs/inertia#shared-data) · [Rust 共享数据](https://laravel.com/rust/docs/inertia#shared-data)

只有跑了 Inertia middleware 的路由才能渲染页面。
在 `web` 组之外调用渲染函数会返回 server error。
Go 与 Rust 的 middleware 都挂在 `web` 组。
见[中间件](./middleware.md)。

来源：[Go Inertia middleware](https://laravel.com/go/docs/inertia#the-inertia-middleware) · [Rust Inertia middleware](https://laravel.com/rust/docs/inertia#the-inertia-middleware)

## 4. 根视图 {#root-view}

用户第一次访问收到完整 HTML 文档，即根视图。
根视图负责启动前端并挂载页面组件。
后续访问只获取下一页的 JSON。
默认路径是 `resources/views/app.html`。

Go 的默认根视图：

```html
<!DOCTYPE html>
<html lang="en">
    <head>
        <meta charset="utf-8">
        {{viteReactRefresh}}
        {{vite "resources/js/app.tsx" (print "resources/js/pages/" .Component ".tsx")}}
        {{.Head}}
    </head>
    <body>
        {{.Body}}
    </body>
</html>
```

Rust 的默认根视图：

```html
<!DOCTYPE html>
<html lang="en">
    <head>
        <meta charset="utf-8">
        {{ vite_react_refresh() }}
        {{ vite("resources/js/app.tsx", "resources/js/pages/" ~ page.component ~ ".tsx") }}
        {{ inertia_head }}
    </head>
    <body>
        {{ inertia }}
    </body>
</html>
```

根视图数据由框架提供。
Go 的数据是 `inertia.Root`，Rust 的数据是 `page` 对象。

| 用途 | Go 字段 | Rust 字段 |
| --- | --- | --- |
| 页面挂载点 | `.Body` | `inertia` |
| head 元数据 | `.Head` | `inertia_head` |
| 组件名 | `.Component` | `page.component` |
| props | `.Props` | `page.props` |
| URL | `.URL` | `page.url` |
| 版本号 | `.Version` | `page.version` |
| handler 额外数据 | `.Data` | 由 `with_view_data` 提供 |

来源：[Go 根视图](https://laravel.com/go/docs/inertia#the-root-view) · [Rust 根视图](https://laravel.com/rust/docs/inertia#the-root-view)

有时根视图需要页面组件不需要的值。
例如给 `html` 元素加暗色主题 class。
这个值不应作为 Inertia prop 发到前端。

::: code-group

```php [PHP]
// 官方 PHP 站未展开根视图 API
// 该能力由 Inertia 包提供，见 inertiajs.com
```

```go [Go]
package dashboard

import (
    "go.laravel.com/inertia"
    "go.laravel.com/web"
)

func Show(r *web.Request) *web.Response {
    inertia.ViewData(r, "theme", "dark")

    return inertia.Render("Dashboard")
}
```

```rust [Rust]
use laravel::inertia::{self, Page, props};

pub async fn dashboard() -> Page {
    inertia::render("Dashboard", ()).with_view_data("theme", "dark")
}
```

:::

Go 用 `RootView` 字段换根视图。
Rust 覆盖中间件的 `root_view` 方法。
非 debug 模式下 Laravel 启动时读取一次前端构建产物。
重建前端资源后需要重启应用。

来源：[Go 换根视图](https://laravel.com/go/docs/inertia#using-another-root-view) · [Rust 换根视图](https://laravel.com/rust/docs/inertia#using-another-root-view) · [Go ViewData](https://laravel.com/go/docs/inertia#the-root-view) · [Rust with_view_data](https://laravel.com/rust/docs/inertia#the-root-view)

## 5. Props 与延迟求值 {#props}

每个 prop 都会发到浏览器。
查看页面的人能看到全部 prop。
只发送页面需要的数据。
私有字段要显式排除。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 基本构造 | 关联数组 | `inertia.Props` map | `props!` 宏 |
| 点号 key | 官方 PHP 站未展开 | `"auth.permissions"` | 加引号的键名 |
| 条件 prop | 官方 PHP 站未展开 | 先建 map 再赋值 | 宏内 `if` / `if let` |
| 延迟求值 | 官方 PHP 站未展开 | `inertia.Defer` | `inertia::defer` |
| 滚动到才加载 | 官方 PHP 站未展开 | `inertia.Optional` | `inertia::optional` |
| 仅在响应包含时算 | 官方 PHP 站未展开 | `inertia.Lazy` | `inertia::lazy` |
| 追加到列表 | 官方 PHP 站未展开 | `inertia.Merge` | `inertia::merge` |
| 只解析一次 | 官方 PHP 站未展开 | `inertia.Once` | `inertia::once` |
| 私有字段排除 | 由包提供 | `json:"-"` | `serde(skip)` |

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use App\Models\User;
use Inertia\Inertia;
use Inertia\Response;

class UserController extends Controller
{
    public function show(string $id): Response
    {
        return Inertia::render('users/show', [
            'user' => User::findOrFail($id),
        ]);
    }
}
// 延迟 props 与共享数据见 inertiajs.com
```

```go [Go]
package users

import (
    "go.laravel.com/inertia"
    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

func Show(r *web.Request) *web.Response {
    user, err := model.FromRoute[models.User](r, "user")
    if err != nil {
        return web.Fail(err)
    }

    posts := model.Query[models.Post]().
        WhereEq("user_id", user.ID).
        Latest("created_at")

    return inertia.Render("Users/Show", inertia.Props{
        "user":  user,
        "posts": inertia.Defer(posts.Get),
    })
}
```

```rust [Rust]
use laravel::inertia::{self, Page, props};

use crate::models::{Post, User};

pub async fn show(user: User) -> Page {
    let user_id = user.id;

    inertia::render("Users/Show", props! {
        user,
        posts => inertia::defer(async move || {
            Post::query().filter(Post::user_id.eq(user_id)).get().await
        }),
    })
}
```

:::

prop 函数在 handler 返回之后运行。
Rust 的回调不能借用 handler 的局部变量，要用 `async move`。
Go 的 prop 函数接收 `context.Context`，可直接传 query 的 `Get` 方法。
来源：[Go Props](https://laravel.com/go/docs/inertia#props) · [Go Deferred props](https://laravel.com/go/docs/inertia#deferred-props) · [Rust Props](https://laravel.com/rust/docs/inertia#props) · [Rust Deferred props](https://laravel.com/rust/docs/inertia#deferred-props)

Go 想要编译期类型检查时，定义带 `json` tag 和 `Component()` 方法的 struct。
再用 `inertia.RenderPage` 返回。
Rust 可传任意 `Serialize` struct 替代 `props!`。
来源：[Go 渲染页面](https://laravel.com/go/docs/inertia#rendering-pages) · [Rust Props](https://laravel.com/rust/docs/inertia#props)

延迟 prop 由前端配合消费。
Go 与 Rust 都用 `<Deferred>` 显示 fallback。
滚动到才加载的 prop 用 `<WhenVisible>`。
客户端可用 `router.reload({ only: ['posts'] })` 只刷新部分 prop。
来源：[Go Load when visible](https://laravel.com/go/docs/inertia#load-when-visible) · [Rust Load when visible](https://laravel.com/rust/docs/inertia#load-when-visible)

## 6. 表单、验证错误与重定向 {#forms}

前端的 `<Form>` 与 `useForm` 提交普通 HTTP 请求。
浏览器不做完整重载。
handler 负责验证、保存并返回 redirect。
验证失败时框架 redirect back，并填充页面的 `errors` prop。
用户输入保持不变。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 表单组件 | 由前端包提供 | `<Form>` / `useForm` | `<Form>` / `useForm` |
| 服务端校验 | 官方 PHP 站未展开 | `r.Validate[StorePost]()` | `Valid<T>` / `request.validate::<T>()` |
| 手动报错 | 官方 PHP 站未展开 | 官方页未展开 | `invalid!` |
| flash 消息 | 官方 PHP 站未展开 | 官方页未展开 | `inertia::flash` |
| 外部跳转 | 官方 PHP 站未展开 | 官方页未展开 | `inertia::location` |
| PUT 后的 302 | 官方 PHP 站未展开 | 官方页未展开 | 自动转 303 |

::: code-group

```php [PHP]
// 表单流程由 Inertia 包与前端组件提供
// Laravel 官方 PHP 文档未展开这部分 API
// 见 inertiajs.com
```

```go [Go]
package posts

import (
    "go.laravel.com/auth"
    "go.laravel.com/model"
    "go.laravel.com/validation"
    "go.laravel.com/validation/rule"
    "go.laravel.com/web"

    "app/models"
)

type StorePost struct {
    Title string `json:"title"`
    Body  string `json:"body"`
}

func (StorePost) Authorize(r *web.Request) error {
    return auth.Authenticated(r)
}

func (f *StorePost) Rules() validation.Rules {
    return validation.For(f,
        rule.Field(&f.Title, rule.Required, rule.Max(255)),
        rule.Field(&f.Body, rule.Required),
    )
}

func Store(r *web.Request) *web.Response {
    form, err := r.Validate[StorePost]()
    if err != nil {
        return web.Fail(err)
    }

    post := models.Post{
        UserID: models.CurrentUser(r).ID,
        Title:  form.Title,
        Body:   form.Body,
    }
    if err := model.Create(r, &post); err != nil {
        return web.Fail(err)
    }

    return web.RedirectRoute("posts.show", "post", post.ID)
}
```

```rust [Rust]
use laravel::model::create;
use laravel::prelude::*;

use crate::models::{Post, User};

#[laravel::input(fills = Post)]
#[validate(authenticated)]
pub struct NewPost {
    #[validate(required, max_length(255))]
    pub title: String,
    #[validate(required)]
    pub body: String,
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<NewPost>,
) -> laravel::Result<Redirect> {
    let post = create!(Post { user: &user, ..input }).await?;

    Ok(redirect!(posts::show, &post))
}
```

:::

Go 的表单校验见[验证](./validation.md)。
Rust 的 `invalid!` 会 redirect back 并填好 `errors`。
来源：[Go Forms](https://laravel.com/go/docs/inertia#forms) · [Rust Forms](https://laravel.com/rust/docs/inertia#forms) · [Rust Validation errors](https://laravel.com/rust/docs/inertia#validation-errors)

Inertia 的 XHR visit 不能跟随 redirect 到另一个域名。
跳外部站点要用专用函数。

```rust
use laravel::inertia::{self, HttpResponse};

pub async fn billing() -> laravel::Result<HttpResponse> {
    inertia::location("https://billing.stripe.com/p/session/test_123")
}
```

Rust 还有 `inertia::flash`。
值放在页面的 `flash` 字段，不放在 props 里。
用户按浏览器返回键时消息不会重现。
来源：[Rust Flash data](https://laravel.com/rust/docs/inertia#flash-data) · [Rust Redirects](https://laravel.com/rust/docs/inertia#redirects)

## 7. 客户端与边界 {#client}

前端组件来自 Inertia 自己的包。
三家共用同一套 React / Vue / Svelte 组件。

| 能力 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 链接 | 前端包提供 `<Link>` | 前端包提供 `<Link>` | 前端包提供 `<Link>` |
| 预取 | 前端包提供 | 前端包提供 `prefetch` | 前端包提供 `prefetch` |
| 轮询 | 前端包提供 | 官方页未展开 | `usePoll` |
| live props | 前端包提供 | 官方页未展开 | `.live(inertia::on(...))` |
| 大整数 | 官方站未展开 | `PreserveBigIntegers` | 官方页未展开 |
| SSR | 指向 inertiajs.com | 官方页列有该节 | 官方页列有该节 |

Rust 可用 broadcast event 驱动 live prop 刷新。
事件要声明 broadcast channel。
prop 用 `.live(inertia::on(...))` 监听。
来源：[Rust Live props](https://laravel.com/rust/docs/inertia#live-props)

Go 要留意 JavaScript 的整数上限。
超过 `9007199254740991` 的整数默认会丢精度。
可在中间件设置 `PreserveBigIntegers: true`。
也可在单个 handler 调 `inertia.PreserveBigIntegers(r)`。
来源：[Go Props](https://laravel.com/go/docs/inertia#props)

Laravel Cloud 与 Forge 可托管 Inertia 的 SSR 进程。
来源：[PHP 前端 · Server-Side Rendering](https://laravel.com/php/docs/frontend#inertia) · [Go SSR](https://laravel.com/go/docs/inertia#server-side-rendering) · [Rust SSR](https://laravel.com/rust/docs/inertia#server-side-rendering)

## 8. 迁移要点速查 {#inertia-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| PHP 的 Inertia 是外部包 | [§1](#availability) |
| 渲染入口与页面目录 | [§2](#render) |
| 共享数据从数组回调换成 trait 方法或字段 | [§3](#share) |
| 必须在 web 组挂载 middleware | [§3](#share) |
| 根视图与仅根视图的数据 | [§4](#root-view) |
| props 容器与延迟求值 | [§5](#props) |
| 私有字段显式排除 | [§5](#props) |
| 表单、flash 与外部跳转 | [§6](#forms) |
| 大整数与 SSR 的边界 | [§7](#client) |
