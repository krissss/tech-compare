# Cookies

## 0. 一句话结论

Cookie 把小数据放在浏览器里，下次请求再读回来。

读从请求对象拿，写挂到响应对象上。

三家的 `web` 中间件组都会自动加密并签名 cookie，客户端改过的值会被丢弃。

需要留在服务端的数据用 [Session](./session.md)。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 请求侧读取 | `$request->cookie('name')` | `r.Cookie("name")` 返回 `*http.Cookie` | `request.cookie("name")` 返回 `Option<String>` |
| 读全部 | 文档未展开 | `r.Cookies()` | 文档未展开 |
| 挂到响应 | `response(...)->cookie(...)` | `.WithCookie(...)` | `.with_cookie(...)` |
| 先构造实例 | `cookie()` helper | `cookie.New` / `Session` / `Forever` 返回 `*http.Cookie` | `Cookie::new(...)` |
| 排队到最终响应 | `Cookie::queue(...)` | 无专门 API，由中间件挂到 `next` 的响应 | 无专门 API，由中间件挂到 `next.run` 的响应 |
| 删除 | `withoutCookie()` / `Cookie::expire()` | `WithoutCookie()` / `cookie.Forget()` | `without_cookie(...)` |
| 默认加密 | `EncryptCookies` 中间件 | `EncryptCookies` 中间件，仅 `web` 组 | `EncryptCookies` 中间件，仅 `web` 组 |
| 客户端篡改 | 视为无效 | 丢弃，返回 `http.ErrNoCookie` | 丢弃，返回 `None` |

心智锚点：

PHP 用一个 Request 对象读，用一个 Response 对象写。

还没拿到响应实例时用 `Cookie` facade 排队。

Go 用 `r.Cookie` / `r.Cookies` 读。

`cookie` 包负责构造 `*http.Cookie`，再用 `WithCookie` 挂到响应。

Rust 用 `request.cookie` 读，用 `with_cookie` 挂。

传元组得到会话级 cookie，要带属性就构造 `Cookie`。

来源：[PHP 请求 Cookie](https://laravel.com/php/docs/requests#cookies) · [PHP 响应 Cookie](https://laravel.com/php/docs/responses#attaching-cookies-to-responses) · [PHP Cookie 与加密](https://laravel.com/php/docs/responses#cookies-and-encryption) · [Go Cookies](https://laravel.com/go/docs/cookies) · [Rust Cookies](https://laravel.com/rust/docs/cookies)

## 1. Cookie 与 Session 的关系 {#cookie-vs-session}

三家文档都把 Cookie 定位成「存一点数据到浏览器，后续请求读回」。

要留在服务端的数据改放 session。

`web` 中间件组自动加密签名。

组外路由发送的 cookie 不加密：Go 是 `routes/api.go`，Rust 是 `src/routes/api.rs`。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 数据落在哪 | 浏览器 | 浏览器 | 浏览器 |
| 敏感数据 | 改用 session | 改用 session | 改用 session |
| 组外路由 | 不经过 `EncryptCookies` 时不加密 | `routes/api.go` 不加密 | `src/routes/api.rs` 不加密 |

::: code-group

```php [PHP]
<?php

use Illuminate\Http\Request;

public function update(Request $request)
{
    // 留在服务端的数据放进 session
    $request->session()->put('theme', 'dark');

    // 放浏览器的小数据用 cookie
    return response('Saved')->cookie('theme', 'dark', 60);
}
```

```go [Go]
package settings

import (
    "time"

    "go.laravel.com/cookie"
    "go.laravel.com/web"
)

func Update(r *web.Request) *web.Response {
    // 留在服务端的数据放进 session
    r.Session().Put("theme", "dark")

    // 放浏览器的小数据用 cookie
    return web.Text("Saved").WithCookie(cookie.New("theme", "dark", 30*24*time.Hour))
}
```

```rust [Rust]
use laravel::prelude::*;

pub async fn update(session: Session) -> Response {
    // 留在服务端的数据放进 session
    session.put("theme", "dark");

    // 放浏览器的小数据用 cookie
    Response::new("Saved").with_cookie(("theme", "dark"))
}
```

:::

来源：[Go Cookies 简介](https://laravel.com/go/docs/cookies#introduction) · [Rust Cookies 简介](https://laravel.com/rust/docs/cookies#introduction) · [PHP Session](https://laravel.com/php/docs/session)

## 2. 请求侧读取 Cookie {#cookie-read}

Laravel 创建的 cookie 都加密并签名。

客户端改动过后，cookie 会被视为无效。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 按名读 | `$request->cookie('name')` | `r.Cookie("theme")` | `request.cookie("theme")` |
| 返回值 | cookie 的值 | `*http.Cookie` 或 `http.ErrNoCookie` | `Option<String>` |
| 读全部 | 文档未展开 | `r.Cookies()` | 文档未展开 |
| 加密后取值 | `cookie('name')` 直接拿到明文 | `c.Value` 自动是解密后的值 | `cookie(...)` 自动返回解密后的值 |
| 篡改后 | 视为无效 | `http.ErrNoCookie` | `None` |

::: code-group

```php [PHP]
<?php

use Illuminate\Http\Request;

public function show(Request $request): void
{
    $value = $request->cookie('name');

    if ($value === null) {
        // cookie 不存在，或已被客户端改动而视为无效
    }
}
```

```go [Go]
package settings

import (
    "fmt"

    "go.laravel.com/web"
)

func Show(r *web.Request) *web.Response {
    theme := "light"
    if c, err := r.Cookie("theme"); err == nil {
        theme = c.Value // web 组里已是解密后的值
    }

    all := r.Cookies()

    return web.Text(fmt.Sprintf("Your theme is %s (%d cookies)", theme, len(all)))
}
```

```rust [Rust]
use laravel::prelude::*;

pub async fn show(request: Request) -> String {
    let theme = request.cookie("theme").unwrap_or_else(|| "light".to_owned());

    format!("Your theme is {theme}")
}
```

:::

来源：[PHP 请求 Cookie](https://laravel.com/php/docs/requests#cookies) · [Go 读取 Cookie](https://laravel.com/go/docs/cookies#reading-cookies) · [Rust 读取 Cookie](https://laravel.com/rust/docs/cookies#reading-cookies)

## 3. 响应侧写入与排队 Cookie {#cookie-write}

Go 与 Rust 的同名替换规则明确：同 name、path、domain 的旧 cookie 被覆盖。

中间件也可以在 `next` 返回的响应上继续挂 cookie。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 挂到响应 | `response(...)->cookie('name', 'value', $minutes)` | `web.Text(...).WithCookie(...)` | `Response::new(...).with_cookie(...)` |
| 带更多参数 | 追加 `$path, $domain, $secure, $httpOnly` | 改 `*http.Cookie` 的字段 | 构造 `Cookie` 后链式设置 |
| 先构造后挂 | `cookie('name', 'value', $minutes)` | `cookie.New(...)` 返回 `*http.Cookie` | `Cookie::new(...)` |
| 排队 | `Cookie::queue(...)` | 无专门 API | 无专门 API |
| 所有响应类型 | 文档未展开 | 文本、重定向、视图、JSON 都支持 | 重定向、视图、`Json` 都支持 |

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Cookie;

// 直接挂到响应
$response = response('Hello World')->cookie('name', 'value', 60);

// 带 path / domain / secure / httpOnly
$response = response('Hello World')->cookie(
    'name', 'value', 60, $path, $domain, $secure, $httpOnly
);

// 还没拿到响应实例时排队
Cookie::queue('name', 'value', 60);

// 先生成实例，稍后再挂
$cookie = cookie('name', 'value', 60);
$response->cookie($cookie);
```

```go [Go]
package settings

import (
    "time"

    "go.laravel.com/cookie"
    "go.laravel.com/web"
)

func Update(r *web.Request) *web.Response {
    return web.Text("Saved").WithCookie(cookie.New("theme", "dark", 30*24*time.Hour))
}

func RedirectAfterUpdate(r *web.Request) *web.Response {
    return web.Redirect("/settings").WithCookie(cookie.New("theme", "dark", 30*24*time.Hour))
}

// 组外要排除加密的 cookie 时，也要清掉 HttpOnly
func PublicTheme(r *web.Request) *web.Response {
    theme := cookie.Forever("theme", "dark")
    theme.HttpOnly = false

    return web.Text("Saved").WithCookie(theme)
}
```

```rust [Rust]
use laravel::prelude::*;

pub async fn update() -> Response {
    Response::new("Saved").with_cookie(("theme", "dark"))
}

pub async fn redirect_after_update() -> Redirect {
    Redirect::to("/settings").with_cookie(("theme", "dark"))
}

pub async fn with_attributes() -> Response {
    Response::new("Saved").with_cookie(
        Cookie::new("theme", "dark").max_age(30.days()),
    )
}
```

:::

来源：[PHP 挂 Cookie 到响应](https://laravel.com/php/docs/responses#attaching-cookies-to-responses) · [Go 发送 Cookie](https://laravel.com/go/docs/cookies#sending-cookies) · [Rust 发送 Cookie](https://laravel.com/rust/docs/cookies#sending-cookies)

## 4. Cookie 属性 {#cookie-attributes}

Go 的 `cookie` 函数返回标准 `*http.Cookie`，字段可以直接改。

Rust 用 `Cookie` 的链式方法来设置。

两家都会从 session 配置继承 `Path`、`Domain`、`Secure`、`SameSite`，并默认开启 `HttpOnly`。

| 属性 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 存活时长 | `$minutes` | `cookie.New(name, value, lifetime)`，`lifetime` 是 `time.Duration` | `max_age(span)`，如 `30.days()` |
| 会话级 | 文档未展开 | `cookie.Session(name, value)`，或给 `cookie.New` 传 `0` | 传 `(name, value)` 元组 |
| 最长时长 | 文档未展开 | `cookie.Forever(name, value)`，400 天 | `forever()`，400 天 |
| 到期时刻 | 文档未展开 | `Expires` 字段，如 `date.EndOfDay(date.Now(r))` | `expires(time)`，如 `laravel::now().end_of_day()?` |
| Path | `$path` | `Path` 字段 | `path(path)` |
| Domain | `$domain` | `Domain` 字段 | `domain(domain)` |
| Secure | `$secure` | `Secure` 字段 | `secure(bool)` |
| HttpOnly | `$httpOnly` | `HttpOnly` 字段，默认开启 | `http_only(bool)`，默认开启 |
| SameSite | 响应页未列出该参数 | `SameSite` 字段：`http.SameSiteLaxMode` / `StrictMode` / `NoneMode` | `same_site(SameSite)`：`Lax` / `Strict` / `None` |

::: code-group

```php [PHP]
<?php

// 常用参数：name / value / minutes / path / domain / secure / httpOnly
$response = response('Hello World')->cookie(
    'name', 'value', 60, '/', null, true, true
);

$cookie = cookie('name', 'value', 60, '/', null, true, true);
```

```go [Go]
package settings

import (
    "net/http"
    "time"

    "go.laravel.com/cookie"
    "go.laravel.com/web"
)

func Update(r *web.Request) *web.Response {
    embed := cookie.Session("embed", "1")
    embed.SameSite = http.SameSiteNoneMode
    embed.Secure = true

    return web.Text("Saved").
        WithCookie(cookie.New("theme", "dark", 30*24*time.Hour)).
        WithCookie(cookie.Forever("cookie_consent", "accepted")).
        WithCookie(embed)
}
```

```rust [Rust]
use laravel::cookie::{Cookie, SameSite};
use laravel::prelude::*;

pub async fn update() -> Response {
    Response::new("Saved")
        .with_cookie(Cookie::new("theme", "dark").max_age(30.days()))
        .with_cookie(Cookie::new("cookie_consent", "accepted").forever())
        .with_cookie(Cookie::new("embed", "1").same_site(SameSite::None).secure(true))
}
```

:::

来源：[PHP 响应 Cookie 参数](https://laravel.com/php/docs/responses#attaching-cookies-to-responses) · [Go Cookie 属性](https://laravel.com/go/docs/cookies#cookie-attributes) · [Rust Cookie 属性](https://laravel.com/rust/docs/cookies#cookie-attributes)

## 5. 删除与提前过期 {#cookie-expire}

Laravel 通过发一个已过期的同名 cookie 让浏览器删除它。

原 cookie 带自定义 path 或 domain 时，删除请求也要带同样的 path 或 domain。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 从响应移除 | `withoutCookie('name')` | `WithoutCookie("name")` | `without_cookie("name")` |
| 批量移除 | `withoutCookies([...])` | 文档未展开 | 文档未展开 |
| 无响应实例时 | `Cookie::expire('name')` | 文档未展开 | 文档未展开 |
| 带 path / domain 删除 | 文档未展开 | `cookie.Forget("name")` 改字段后用 `WithCookie` | `without_cookie(Cookie::new(...).path(...))` |

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Cookie;

$response = response('Hello World')->withoutCookie('name');

$response = response('Hello World')->withoutCookies([
    'name',
    'email',
    'preferences',
]);

// 还没拿到响应实例时
Cookie::expire('name');
```

```go [Go]
package settings

import (
    "go.laravel.com/cookie"
    "go.laravel.com/web"
)

func Dismiss(r *web.Request) *web.Response {
    return web.Text("Dismissed").WithoutCookie("tour")
}

func DismissAdminTour(r *web.Request) *web.Response {
    tour := cookie.Forget("tour")
    tour.Path = "/admin"

    return web.Text("Dismissed").WithCookie(tour)
}
```

```rust [Rust]
use laravel::cookie::Cookie;
use laravel::prelude::*;

pub async fn dismiss() -> Response {
    Response::new("Dismissed").without_cookie("tour")
}

pub async fn dismiss_admin_tour() -> Response {
    Response::new("Dismissed")
        .without_cookie(Cookie::new("tour", "").path("/admin"))
}
```

:::

来源：[PHP 提前过期 Cookie](https://laravel.com/php/docs/responses#expiring-cookies-early) · [Go 删除 Cookie](https://laravel.com/go/docs/cookies#deleting-cookies) · [Rust 删除 Cookie](https://laravel.com/rust/docs/cookies#deleting-cookies)

## 6. 加密、签名与客户端篡改 {#cookie-encryption}

`EncryptCookies` 排在 `web` 中间件组的第一位。

响应经过它时cookie 被加密；浏览器回传时先解密再交给 handler。

如果 cookie 被篡改而解密失败，框架直接丢弃它。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 中间件 | `EncryptCookies` | `EncryptCookies`，`web` 组第一个 | `EncryptCookies`，`web` 组第一个 |
| 加密范围 | Laravel 生成的 cookie 默认加密并签名 | 只加密经过它的响应上的 cookie | 只加密经过它的响应上的 cookie |
| 排除部分 cookie | `bootstrap/app.php` 的 `encryptCookies(except:)` | `bootstrap/app.go` 里 `m.Replace(...)` | `src/app.rs` 里 `middleware.replace(...)` |
| 让 JS 可读 | 排除加密；该页未给关闭 HttpOnly 的写法 | 排除加密并设 `HttpOnly = false` | 排除加密并设 `.http_only(false)` |
| 篡改后 | 视为无效 | `r.Cookie` 返回 `http.ErrNoCookie` | `request.cookie` 返回 `None` |
| 组外或全局中间件 | 文档未展开 | 发出的 cookie 不加密 | 发出的 cookie 不加密 |

排除加密只适合不含敏感数据的 cookie。

未加密的 cookie 会被访客读取和修改，值要当不可信输入处理。

::: code-group

```php [PHP]
<?php

// bootstrap/app.php：排除个别 cookie 的加密
->withMiddleware(function (Middleware $middleware): void {
    $middleware->encryptCookies(except: [
        'cookie_name',
    ]);
})
```

```go [Go]
package main

import (
    laravel "go.laravel.com"
    "go.laravel.com/config"
    "go.laravel.com/middleware"
)

// bootstrap/app.go：替换掉默认的 EncryptCookies
Middleware: func(m *laravel.Middleware, cfg *config.Config) {
    m.Replace(middleware.EncryptCookies{Except: []string{"theme"}})
},

// 同时让 JavaScript 能读到它
// theme := cookie.Forever("theme", "dark")
// theme.HttpOnly = false
```

```rust [Rust]
use laravel::cookie::EncryptCookies;
use laravel::prelude::*;

Application::configure()
    .with_middleware(|middleware, _| {
        middleware.replace(EncryptCookies::except(["theme"]));
    })
```

:::

来源：[PHP Cookies 与加密](https://laravel.com/php/docs/responses#cookies-and-encryption) · [Go Cookies 与加密](https://laravel.com/go/docs/cookies#cookies-and-encryption) · [Rust Cookies 与加密](https://laravel.com/rust/docs/cookies#cookies-and-encryption)

## 7. 测试 {#cookie-testing}

测试里可以直接用明文传 cookie，不用自己加解密。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 请求携带单个 | `withCookie('color', 'blue')` | `client.WithCookie("theme", "dark")` | `app.get("/").cookie("theme", "dark")` |
| 请求携带多个 | `withCookies([...])` | 文档未展开 | 文档未展开 |
| 断言响应 cookie | 该页未展开 | `AssertCookie("theme", "dark")` | `assert_cookie("theme", "dark")` |
| 断言已过期 | 该页未展开 | `AssertCookieExpired("tour")` | `assert_cookie_expired("tour")` |

::: code-group

```php [PHP]
<?php

public function test_interacting_with_cookies(): void
{
    $response = $this->withCookie('color', 'blue')->get('/');

    $response = $this->withCookies([
        'color' => 'blue',
        'name'  => 'Taylor',
    ])->get('/');
}
```

```go [Go]
package feature_test

import (
    "testing"

    "app/tests"
)

func TestTheThemeCanBeChanged(t *testing.T) {
    client := tests.New(t)

    client.WithCookie("theme", "dark").Get("/").AssertSee("Your theme is dark")

    client.Post("/theme", nil).AssertCookie("theme", "dark")

    client.Post("/tour/dismiss", nil).AssertCookieExpired("tour")
}
```

```rust [Rust]
use laravel::testing::prelude::*;

#[laravel::test]
async fn the_theme_can_be_changed(app: Application) {
    app.get("/").cookie("theme", "dark").await.assert_see("Your theme is dark");

    app.post("/theme").await.assert_cookie("theme", "dark");

    app.post("/tour/dismiss").await.assert_cookie_expired("tour");
}
```

:::

来源：[PHP 测试 Cookie](https://laravel.com/php/docs/http-tests#cookies) · [Go 测试 Cookie](https://laravel.com/go/docs/cookies#testing) · [Rust 测试 Cookie](https://laravel.com/rust/docs/cookies#testing)
