# Sessions & Cookies

## 0. 一句话结论

三家的 session 都靠 `StartSession` 中间件挂到 `web` 路由组。
`api` 路由默认没有 session。
差别集中在配置落点、读写入口的类型、独立 Cookie 的能力边界。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 配置落点 | `config/session.php` 返回数组 | `SESSION_*` 环境变量<br>`bootstrap/app.go` 的 `configure` | `SESSION_*` 环境变量<br>`src/config/session.rs` 的 section |
| 默认驱动 | `database` | `database`<br>未设 `SESSION_DRIVER` 时是 `cookie` | `database`<br>未设 `SESSION_DRIVER` 时是 `cookie` |
| 拿到 session | `$request->session()`<br>全局 `session()` helper | `r.Session()`<br>先 `r.HasSession()` | handler 注入 `Session`<br>或 `request.session()` |
| 读单值 | `get('key', 默认值)` | `Value[string]("key")` 返回 `(值, ok)` | `get("key")` 返回 `Option<T>` |
| 写 | `put('key', 'value')` | `Put("key", value)` | `put("key", value)` |
| 判断存在 | `has()` / `exists()` / `missing()` | `Has()` / `Exists()` | `has()` / `exists()` |
| Flash | `flash` / `reflash` / `keep` / `now` | `Flash` / `Reflash` / `Keep` / `Now` | `flash` / `reflash` / `keep` / `now` |
| 清空 | `flush()` | `Flush()` 保留 CSRF token | `flush()` 保留 CSRF token |
| 换 ID | 本页未展开 | `Regenerate()` / `Invalidate()` | `regenerate()` / `invalidate()` |
| 独立 Cookie | 读、写、排队、过期齐全 | 会话文档未展开 | 会话文档未展开 |
| 测试 | `assertSessionHas` | `WithSession` / `AssertSessionHas` | `with_session` / `assert_session_has` |

心智锚点：
三家的数据存取面几乎一一对应。
PHP 是「字符串 key + 数组」，读取时自己指定默认值。
Go 是 `r.Session()` 加方括号类型 `Value[T]`，第二个返回值表示命中。
Rust 是把 `Session` 当参数注入，类型从 `Option<T>` 注解推断。
独立 Cookie 的读写 API 只有 PHP 文档给了完整集合。

来源：[PHP Session](https://laravel.com/php/docs/session) · [Go Session](https://laravel.com/go/docs/session) · [Rust Session](https://laravel.com/rust/docs/session) · [PHP 请求 Cookie](https://laravel.com/php/docs/requests#cookies) · [PHP 响应 Cookie](https://laravel.com/php/docs/responses#attaching-cookies-to-responses)

## 1. 配置与驱动 {#session-config}

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 配置文件 | `config/session.php` | 无 session 配置文件<br>读 `SESSION_*` | `src/config/session.rs` |
| 默认驱动 | `database` | `database`<br>未设时为 `cookie` | `database`<br>未设时为 `cookie` |
| 内置驱动 | `file` / `cookie` / `database`<br>`memcached` / `redis` / `dynamodb` / `array` | `database` / `redis`<br>`file` / `cookie` / `memory` | `database` / `redis`<br>`file` / `cookie` / `memory` |
| 建表命令 | `php artisan make:session-table` | `laravel make:migration create_sessions_table` | 写一行 `session::table!()` |
| 建表 API | migration 里建 `sessions` 表 | `session.CreateTable(ctx)` | `laravel::session::table!()` |
| 过期清理 | 读请求时按 `lottery` 触发 lottery | `cfg.Session.Lottery` | section 里的 `lottery` 字段 |

::: code-group

```php [PHP]
<?php

// config/session.php
return [
    'driver'          => env('SESSION_DRIVER', 'database'),
    'lifetime'        => (int) env('SESSION_LIFETIME', 120),
    'expire_on_close' => (bool) env('SESSION_EXPIRE_ON_CLOSE', false),
    'encrypt'         => (bool) env('SESSION_ENCRYPT', false),
    'connection'      => env('SESSION_CONNECTION'),
    'table'           => 'sessions',
    'cookie'          => env('SESSION_COOKIE', 'laravel_session'),
    'domain'          => env('SESSION_DOMAIN'),
    'secure'          => env('SESSION_SECURE_COOKIE'),
    'same_site'       => env('SESSION_SAME_SITE', 'lax'),
];

// database 驱动需要 sessions 表。
// php artisan make:session-table
// php artisan migrate
```

```go [Go]
// bootstrap/app.go
import (
    "go.laravel.com/config"
    "go.laravel.com/lottery"
)

func configure(cfg *config.Config, env *config.Env) {
    // SESSION_DRIVER / SESSION_LIFETIME / SESSION_ENCRYPT 已读进 cfg.Session
    // 这里只覆盖需要改的字段
    cfg.Session.Lottery = lottery.Odds(1, 50)
}
```

```rust [Rust]
// src/config/session.rs
use laravel::config::session::Session;
use laravel::config::{self, Env};
use laravel::lottery::Lottery;

#[config::section]
fn session(env: &Env) -> Session {
    Session {
        lottery: Lottery::odds(1, 50),
        ..Session::from_env(env)
    }
}
```

:::

三家共用的环境变量。

```dotenv
SESSION_DRIVER=database
SESSION_LIFETIME=120
SESSION_ENCRYPT=false
SESSION_CONNECTION=
SESSION_TABLE=sessions
```

Redis 驱动三家都支持。
Rust 需要在 `Cargo.toml` 里加 `redis` feature。
`memory` 驱动只在 Go 与 Rust 内置，适合测试。

`web` 路由组包含 `StartSession`，所以路由自动有 session。
没有运行 `StartSession` 的 `api` 路由访问 session 会失败。
中间件组见[中间件](./middleware.md)。

来源：[PHP 配置](https://laravel.com/php/docs/session#configuration) · [Go 配置](https://laravel.com/go/docs/session#configuration) · [Go 建表](https://laravel.com/go/docs/session#the-database-session-table) · [Rust 配置](https://laravel.com/rust/docs/session#configuration) · [Rust 建表](https://laravel.com/rust/docs/session#the-database-session-table) · [Rust Redis](https://laravel.com/rust/docs/session#redis-sessions)

## 2. 在请求里读写 Session {#session-access}

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 入口 | `$request->session()`<br>`session('key')` | `r.Session()` | 注入 `Session`<br>`request.session()` 返回 `Result` |
| 读单值 | `get('key', 默认值)` | `Value[string]("key")` | `get("key")` 返回 `Option<T>` |
| 读原始 | 无对应 | `Get("key")` 返回 JSON 解码值 | `get` 本身就是反序列化 |
| 读全部 | `all()` | `All()` | `all()` |
| 读子集 | `only([...])` / `except([...])` | 无专门方法 | 无专门方法 |
| 存在 | `has()` / `exists()` / `missing()` | `Has()` / `Exists()` | `has()` / `exists()` |
| 写入 | `put()` / `push()` | `Put()` | `put()` |
| 取后删 | `pull()` | `Pull[T]()` | `pull()` |
| 数字增减 | `increment()` / `decrement()` | 无对应 | 无对应 |

Go 的 `Get` 返回 JSON 解码后的值。
存进去的 `int` 会变成 `float64`，struct 会变成 `map[string]any`。
要具体类型时用 `Value[T]`。

::: code-group

```php [PHP]
<?php

use Illuminate\Http\Request;

public function show(Request $request): void
{
    // 两种入口等价，都能用 assertSessionHas 测试
    $session = $request->session();
    $value = $session->get('key');
    $value = $session->get('key', 'default');
    $value = $session->get('key', function () {
        return 'default';
    });

    $value = session('key');
    $value = session('key', 'default');
    session(['key' => 'value']);

    $all = $session->all();
    $subset = $session->only(['username', 'email']);
    $rest = $session->except(['username', 'email']);

    if ($session->has('users')) {
        // 存在且不为 null
    }
    if ($session->exists('users')) {
        // key 存在，即使值为 null
    }
    if ($session->missing('users')) {
        // key 不存在
    }

    $session->put('key', 'value');
    $session->push('user.teams', 'developers');
    $value = $session->pull('key', 'default');

    $session->increment('count');
    $session->increment('count', $incrementBy = 2);
    $session->decrement('count');
    $session->decrement('count', $decrementBy = 2);
}
```

```go [Go]
package settings

import (
    "fmt"

    "go.laravel.com/web"
)

func Show(r *web.Request) *web.Response {
    // api 路由没有 session，先检查
    if !r.HasSession() {
        return web.Text("no session")
    }

    theme, ok := r.Session().Value[string]("settings.theme")
    if !ok {
        theme = "light"
    }

    status := r.Session().Get("status") // JSON 解码，int 会变 float64

    if r.Session().Has("settings") {
        // 存在且不为 nil
    }
    if r.Session().Exists("settings") {
        // key 存在，即使值为 nil
    }

    coupon, ok := r.Session().Pull[string]("coupon")
    data := r.Session().All()

    r.Session().Put("theme", "dark")

    return web.Text(fmt.Sprintf("%s %v %v %v", theme, status, coupon, data))
}
```

```rust [Rust]
use laravel::prelude::*;

pub async fn show(session: Session) -> String {
    let theme: Option<String> = session.get("settings.theme");
    let locale: String = session
        .get("settings.locale")
        .unwrap_or_else(|| "en".to_owned());

    if session.has("settings") {
        // 存在且不为 null
    }
    if session.exists("settings") {
        // key 存在，即使值为 null
    }

    let coupon: Option<String> = session.pull("coupon");
    let _data = session.all();

    session.put("theme", "dark");

    format!("{} {}", locale, theme.unwrap_or_default())
}
```

:::

### 2.1 嵌套值与类型 {#session-nested}

三家都支持点语法写嵌套值。
Go 与 Rust 之后可以整体读回一个结构体。

::: code-group

```php [PHP]
<?php

use Illuminate\Http\Request;

public function store(Request $request): void
{
    $request->session()->put('settings.theme', 'dark');
    $request->session()->put('settings.locale', 'fr');

    // PHP 没有整体反序列化的专门 API，按 key 逐项取
    $theme = $request->session()->get('settings.theme');
    $locale = $request->session()->get('settings.locale');
}
```

```go [Go]
type Settings struct {
    Theme  string `json:"theme"`
    Locale string `json:"locale"`
}

r.Session().Put("settings.theme", "dark")
r.Session().Put("settings.locale", "fr")

settings, ok := r.Session().Value[Settings]("settings")
```

```rust [Rust]
use laravel::prelude::*;

#[derive(Deserialize)]
pub struct Settings {
    pub theme: String,
    pub locale: String,
}

session.put("settings.theme", "dark");
session.put("settings.locale", "fr");

let settings: Option<Settings> = session.get("settings");
```

:::

来源：[PHP 读写](https://laravel.com/php/docs/session#interacting-with-the-session) · [Go 读](https://laravel.com/go/docs/session#retrieving-data) · [Go 写](https://laravel.com/go/docs/session#storing-data) · [Rust 读](https://laravel.com/rust/docs/session#retrieving-data) · [Rust 写](https://laravel.com/rust/docs/session#storing-data)

## 3. Flash 数据 {#session-flash}

Flash 数据在当前请求和下一次请求可见，之后被删除。
常用于表单提交后的状态消息。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 只下一次请求 | `flash()` | `Flash()` | `flash()` |
| 多留一次请求 | `reflash()` | `Reflash()` | `reflash()` |
| 只留指定 key | `keep(['a', 'b'])` | `Keep("a", "b")` | `keep(["a", "b"])` |
| 只当前请求 | `now()` | `Now()` | `now()` |
| 重定向时带上 | `redirect()->with()` | `web.Redirect(...).With()` | `Redirect::to(...).with()` |

::: code-group

```php [PHP]
<?php

use Illuminate\Http\Request;

public function store(Request $request)
{
    $request->session()->flash('status', 'Task was successful!');
    $request->session()->reflash();
    $request->session()->keep(['username', 'email']);
    $request->session()->now('status', 'Task was successful!');

    return redirect('/posts')->with('status', 'Post published!');
}
```

```go [Go]
package posts

import "go.laravel.com/web"

func Store(r *web.Request) *web.Response {
    r.Session().Flash("status", "Post published!")
    r.Session().Reflash()
    r.Session().Keep("status", "error")
    r.Session().Now("status", "Post published!")

    return web.Redirect("/posts").With("status", "Post published!")
}
```

```rust [Rust]
use laravel::prelude::*;

pub async fn store(session: Session) -> laravel::Result<Redirect> {
    session.flash("status", "Post published!");
    session.reflash();
    session.keep(["status", "error"]);
    session.now("status", "Post published!");

    Ok(Redirect::to("/posts").with("status", "Post published!"))
}
```

:::

来源：[PHP Flash](https://laravel.com/php/docs/session#interacting-with-the-session) · [Go Flash](https://laravel.com/go/docs/session#flash-data) · [Rust Flash](https://laravel.com/rust/docs/session#flash-data)

## 4. 删除数据与换 ID {#session-id}

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 删单项 | `forget('name')` | `Forget("coupon")` | `forget("coupon")` |
| 删多项 | `forget(['name', 'status'])` | 传多个 key | 逐项调用 | 
| 清空 | `flush()` | `Flush()` | `flush()` |
| 清空保留 CSRF | 本页未展开 | 明确保留 | 明确保留 |
| 换 ID 保留数据 | 本页未展开 | `Regenerate()` | `regenerate()` |
| 清空并换 ID | 本页未展开 | `Invalidate()` | `invalidate()` |

Go 与 Rust 的 `Flush` 保留 CSRF token，用户已打开的表单仍能提交。
两者都会生成新的 CSRF token。
服务端驱动下旧 ID 立即失效。
`cookie` driver 不在服务端存状态，旧 cookie 副本在过期前仍有效。

::: code-group

```php [PHP]
<?php

use Illuminate\Http\Request;

public function destroy(Request $request)
{
    $request->session()->forget('name');
    $request->session()->forget(['name', 'status']);
    $request->session()->flush();
}
```

```go [Go]
package sessions

import "go.laravel.com/web"

func Destroy(r *web.Request) *web.Response {
    r.Session().Forget("coupon")
    r.Session().Flush() // 保留 CSRF token

    // 自定义登录流程：保留数据，换新 ID
    r.Session().Regenerate()

    // 登出：清空数据，换新 ID
    r.Session().Invalidate()

    return web.Redirect("/")
}
```

```rust [Rust]
use laravel::prelude::*;

pub async fn destroy(session: Session) -> laravel::Result<Redirect> {
    session.forget("coupon");
    session.flush(); // 保留 CSRF token

    session.regenerate()?; // 保留数据，换新 ID
    session.invalidate()?; // 清空数据，换新 ID

    Ok(Redirect::to("/"))
}
```

:::

来源：[PHP 删除](https://laravel.com/php/docs/session#interacting-with-the-session) · [Go 删除](https://laravel.com/go/docs/session#deleting-data) · [Go 换 ID](https://laravel.com/go/docs/session#regenerating-the-session-id) · [Rust 删除](https://laravel.com/rust/docs/session#deleting-data) · [Rust 换 ID](https://laravel.com/rust/docs/session#regenerating-the-session-id)

## 5. Session Cookie 与加密 {#session-cookie-config}

三家共用同一批环境变量。

| 变量 | 含义 | 默认值 |
| --- | --- | --- |
| `SESSION_COOKIE` | cookie 名称 | 应用名，如 `laravel_session` |
| `SESSION_DOMAIN` | cookie 的 `Domain` | 无 |
| `SESSION_SECURE_COOKIE` | 是否只经 HTTPS 发送 | 请求经 HTTPS 到达时 |
| `SESSION_SAME_SITE` | cookie 的 `SameSite` | `lax` |
| `SESSION_EXPIRE_ON_CLOSE` | 关闭浏览器时是否结束 session | `false` |
| `SESSION_ENCRYPT` | 是否加密非 `cookie` 驱动的 session 数据 | `false` |

`cookie` 驱动总是加密 session 数据。
浏览器忽略大于 4 KB 的 cookie。
这个上限包含 flashed 的 old input 和 validation errors。
debug 模式与测试中超限会让请求失败。
解决办法是少存数据，或改用 `database` / `redis` 驱动。

::: code-group

```php [PHP]
<?php

// config/session.php 里逐项读环境变量，见 §1
// 'cookie'    => env('SESSION_COOKIE', 'laravel_session'),
// 'domain'    => env('SESSION_DOMAIN'),
// 'secure'    => env('SESSION_SECURE_COOKIE'),
// 'same_site' => env('SESSION_SAME_SITE', 'lax'),

// bootstrap/app.php：排除个别 cookie 的加密
->withMiddleware(function (Middleware $middleware): void {
    $middleware->encryptCookies(except: [
        'cookie_name',
    ]);
})
```

```go [Go]
// Go 的 session cookie 由 SESSION_* 环境变量控制。
// SESSION_COOKIE / SESSION_DOMAIN / SESSION_SECURE_COOKIE
// SESSION_SAME_SITE / SESSION_EXPIRE_ON_CLOSE / SESSION_ENCRYPT
// cookie 驱动总是加密；其它驱动用 SESSION_ENCRYPT=true 加密。
// 超过约 4 KB 时浏览器会忽略该 cookie。
```

```rust [Rust]
// src/config/session.rs 通过 Session::from_env(env) 读入同名变量。
// cookie 名称、Domain、Secure、SameSite、ExpireOnClose 都在 SESSION_* 里。
// cookie 驱动总是加密；其它驱动用 SESSION_ENCRYPT=true 加密。
// 超过约 4 KB 时浏览器会忽略该 cookie。
```

:::

来源：[PHP Response Cookie 与加密](https://laravel.com/php/docs/responses#cookies-and-encryption) · [Go Cookie 配置](https://laravel.com/go/docs/session#configuration) · [Rust Cookie 配置](https://laravel.com/rust/docs/session#configuration)

## 6. 独立的 Cookie 读写 {#cookies}

这里说的是与 session 无关的普通 Cookie。
PHP 文档给了完整集合，Go 与 Rust 的会话文档没有展开对应 API，本对照按暂无对应能力处理。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 读请求 Cookie | `$request->cookie('name')` | 会话文档未展开 | 会话文档未展开 |
| 挂到响应 | `response()->cookie(...)` | 会话文档未展开 | 会话文档未展开 |
| 排队 | `Cookie::queue(...)` | 会话文档未展开 | 会话文档未展开 |
| 生成实例 | `cookie()` helper | 会话文档未展开 | 会话文档未展开 |
| 过期 | `withoutCookie()` / `Cookie::expire()` | 会话文档未展开 | 会话文档未展开 |
| 客户端改过 | 视为无效 | 会话文档未展开 | 会话文档未展开 |

Laravel 框架创建的 cookie 都加密并签名。
客户端改动后 cookie 会被视为无效。
请求侧与响应侧的更多细节见[请求与响应](./request-response.md)。

::: code-group

```php [PHP]
<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cookie;

public function handle(Request $request)
{
    // 读：Laravel 创建的 cookie 都加密并签名
    $value = $request->cookie('name');

    // 写：直接挂到响应
    $response = response('Hello World')->cookie('name', 'value', 60);
    $response = response('Hello World')->cookie(
        'name', 'value', 60, $path, $domain, $secure, $httpOnly
    );

    // 写：还没拿到响应实例时排队
    Cookie::queue('name', 'value', 60);

    // 生成实例，稍后再挂
    $cookie = cookie('name', 'value', 60);
    $response->cookie($cookie);

    // 过期
    $response->withoutCookie('name');
    $response->withoutCookies(['name', 'email', 'preferences']);
    Cookie::expire('name');
}
```

```go [Go]
// Go 的 Session 文档未提供独立的请求 Cookie 读取与响应 Cookie 写入 API。
// 本对照按暂无对应能力处理，不做推测。
```

```rust [Rust]
// Rust 的 Session 文档未提供独立的请求 Cookie 读取与响应 Cookie 写入 API。
// 本对照按暂无对应能力处理，不做推测。
```

:::

来源：[PHP 读 Cookie](https://laravel.com/php/docs/requests#retrieving-cookies-from-requests) · [PHP 写 Cookie](https://laravel.com/php/docs/responses#attaching-cookies-to-responses)

## 7. 自定义 Session 存储 {#session-store}

内置驱动不够时三家都能扩展。
PHP 实现 `SessionHandlerInterface` 并用 `Session::extend` 注册。
Go 实现 `session.Store`，Rust 实现 `SessionStore` trait。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 接口 | `SessionHandlerInterface` | `session.Store` | `SessionStore` |
| 读 | `read($sessionId)` | `Read(ctx, id)` | `read(id, lifetime)` |
| 写 | `write($sessionId, $data)` | `Write(ctx, id, payload, write)` | `write(id, payload, lifetime, identity, write)` |
| 删 | `destroy($sessionId)` | `Destroy(ctx, id)` | `destroy(id)` |
| GC | `gc($lifetime)` | 可选 `session.GarbageCollector` | 可选 `collect_garbage` |
| 按用户删 | 无对应 | 可选 `session.UserSessions` | 可选 `destroy_others` |
| 注册 | `Session::extend('mongo', ...)` | `app.SessionStore("memcached", store)` | `app.sessions().extend(...)` |

序列化由框架处理。
自定义 store 只原样保存并返回 payload。

::: code-group

```php [PHP]
<?php

namespace App\Providers;

use App\Extensions\MongoSessionHandler;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Support\Facades\Session;
use Illuminate\Support\ServiceProvider;

class SessionServiceProvider extends ServiceProvider
{
    public function register(): void
    {
    }

    public function boot(): void
    {
        Session::extend('mongo', function (Application $app) {
            return new MongoSessionHandler;
        });
    }
}

// 之后用 SESSION_DRIVER=mongo 或在 config/session.php 里写 'mongo'
```

```go [Go]
package sessions

import (
    "context"
    "time"

    "go.laravel.com/session"
)

type MemcachedStore struct {
    Addr     string
    Lifetime time.Duration
}

func (s *MemcachedStore) Read(ctx context.Context, id string) ([]byte, error) {
    return nil, nil
}

func (s *MemcachedStore) Write(
    ctx context.Context,
    id string,
    payload []byte,
    write session.Write,
) error {
    return nil
}

func (s *MemcachedStore) Destroy(ctx context.Context, id string) error {
    return nil
}

// bootstrap/app.go 的 Register 里注册
Register: func(app *laravel.Registrar) error {
    app.SessionStore("memcached", &sessions.MemcachedStore{
        Addr:     app.Env().String("MEMCACHED_ADDR", "127.0.0.1:11211"),
        Lifetime: 2 * time.Hour,
    })
    return nil
},
```

```rust [Rust]
use std::time::Duration;

use laravel::prelude::*;
use laravel::session::{Identity, SessionStore, Write};

pub struct MemcachedStore;

impl SessionStore for MemcachedStore {
    async fn read(&self, id: &str, lifetime: Duration) -> laravel::Result<Option<String>> {
        todo!()
    }

    async fn write(
        &self,
        id: &str,
        payload: String,
        lifetime: Duration,
        identity: &Identity,
        write: Write,
    ) -> laravel::Result<()> {
        todo!()
    }

    async fn destroy(&self, id: &str) -> laravel::Result<()> {
        todo!()
    }
}

Application::configure()
    .with_services(|app| {
        app.sessions().extend("memcached", |_app| async { Ok(MemcachedStore) });
    })
```

:::

来源：[PHP 自定义驱动](https://laravel.com/php/docs/session#adding-custom-session-drivers) · [Go 自定义 Store](https://laravel.com/go/docs/session#session-stores-of-your-own) · [Rust 自定义 Store](https://laravel.com/rust/docs/session#session-stores-of-your-own)

## 8. 测试 {#session-testing}

Go 与 Rust 的测试默认用 `memory` 驱动。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 预置数据 | `withSession([...])` | `WithSession(map[string]any{...})` | `with_session(json!({...}))` |
| 断言键值 | `assertSessionHas` | `AssertSessionHas` | `assert_session_has` |
| 断言不存在 | 本页未展开 | `AssertSessionMissing` | `assert_session_missing` |
| 只断言存在 | 本页未展开 | `AssertSessionPresent` | `assert_session_present` |

::: code-group

```php [PHP]
<?php

public function test_session_after_order(): void
{
    $response = $this->withSession(['coupon' => 'WELCOME10'])
        ->post('/orders');

    $response->assertSessionHas('status', 'Order placed!');
}
```

```go [Go]
package feature_test

import (
    "net/url"
    "testing"

    "app/tests"
)

func TestPlacingAnOrderUsesTheCoupon(t *testing.T) {
    client := tests.New(t)

    client.WithSession(map[string]any{"coupon": "WELCOME10"}).
        Post("/orders", url.Values{"product": {"42"}}).
        AssertSessionHas("status", "Order placed!").
        AssertSessionMissing("coupon").
        AssertSessionPresent("status")
}
```

```rust [Rust]
use laravel::testing::prelude::*;

#[laravel::test]
async fn placing_an_order_uses_the_coupon(app: Application) {
    app.post("/orders")
        .with_session(json!({ "coupon": "WELCOME10" }))
        .await
        .assert_session_has("status", "Order placed!")
        .assert_session_missing("coupon")
        .assert_session_present("status");
}
```

:::

来源：[Go 测试](https://laravel.com/go/docs/session#testing) · [Rust 测试](https://laravel.com/rust/docs/session#testing)

## 9. 迁移要点速查 {#session-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 配置从数组移到结构体或 section | [§1](#session-config) |
| api 路由默认没有 session | [§1](#session-config) |
| `get('k', 默认)` 换成 `Value[T]` 或 `Option<T>` | [§2](#session-access) |
| 点语法三家都支持 | [§2.1](#session-nested) |
| Flash 方法只是大小写不同 | [§3](#session-flash) |
| 清空时保留 CSRF token 是 Go/Rust 的明确行为 | [§4](#session-id) |
| 换 ID 的 API 只有 Go/Rust 文档给出 | [§4](#session-id) |
| session cookie 仍由同一批环境变量控制 | [§5](#session-cookie-config) |
| 独立 Cookie 读写只有 PHP 文档展开 | [§6](#cookies) |
| 自定义存储从 `Session::extend` 换成 Store 接口 | [§7](#session-store) |
| 测试中预置与断言 session | [§8](#session-testing) |
