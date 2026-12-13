# 认证（Authentication）

## 0. 一句话结论

三家都用 session cookie 识别浏览器用户。
差别在四个地方：

- guard 与 provider 配在哪里
- 登录入口叫什么
- 当前用户怎么取
- API 认证走哪条路

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 配置形态 | `config/auth.php` 的 `guards` / `providers` 数组 | `bootstrap/app.go` 追加 `auth.Session[User]{}` | `src/app.rs` 调 `auth.session::<model::Users<User>>()` |
| 用户类型 | `App\Models\User` 实现 `Authenticatable` 接口 | model 实现 `AuthIdentifier` 等方法 | `#[derive(Authenticatable)]` |
| 登录 | `Auth::attempt($credentials)` | `auth.Attempt(r, email, pass, remember)` | `auth.attempt(email, pass)` |
| 取当前用户 | `Auth::user()` 或 `$request->user()` | `r.User[models.User]()` | `Authenticated<User>` 或 `auth.user().await?` |
| 保护路由 | `->middleware('auth')` | `.Middleware(auth.Authenticate{})` | `.middleware(Authenticate)` |
| 记住我 | `attempt` 第二参数，依赖 `remember_token` | `remember_web` cookie，400 天 | encrypted cookie，400 天 |
| API 认证 | Sanctum / Passport 独立包 | 自写 request guard，文档未给代码 | 实现 `RequestGuard` trait |
| 密码确认 | `password.confirm` middleware | `auth.CurrentPassword` 验证规则 | `#[validate(current_password)]` |
| 登出其他设备 | `Auth::logoutOtherDevices()` | `auth.UpdatePassword()` | `auth.update_password()` |

心智锚点：
三家都把认证拆成「识别用户」和「加载用户」两步。
PHP 把两步叫 guard 与 provider，落在配置数组。
Go 把 guard 做成一个 middleware，provider 做成可替换的类型参数。
Rust 把 guard 注册进 `with_auth`，provider 是 `model::Users<User>`。
把 `Auth::user()` 记成 `r.User[User]()` 或 `Authenticated<User>`，主线就通了。

来源：[PHP 认证](https://laravel.com/php/docs/authentication) · [Go 认证](https://laravel.com/go/docs/authentication) · [Rust 认证](https://laravel.com/rust/docs/authentication)

## 1. 用户模型与数据表 {#user-model}

三家都从用户模型拿三样东西：ID、密码哈希、remember token。
敏感字段都不允许进入 JSON 响应。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 契约 | 实现 `Authenticatable` 接口 | 实现三个 `Auth*` 方法 | `#[derive(Authenticatable)]` |
| 隐藏字段 | `$hidden` 数组 | `json:"-"` tag | `#[serde(skip)]` |
| 密码列 | 至少 60 字符 | `string` | `string` |
| remember 列 | nullable string，100 字符 | nullable `remember_token` | nullable `remember_token` |

::: code-group

```php [PHP]
<?php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    use Notifiable;

    protected $hidden = [
        'password',
        'remember_token',
    ];
}
```

```go [Go]
package models

import (
    "strconv"
    "time"
)

type User struct {
    ID              int64      `json:"id"`
    Name            string     `json:"name"`
    Email           string     `json:"email"`
    EmailVerifiedAt *time.Time `json:"email_verified_at"`
    Password        string     `json:"-"`
    RememberToken   *string    `json:"-"`
    CreatedAt       time.Time  `json:"created_at"`
    UpdatedAt       time.Time  `json:"updated_at"`
}

func (u User) AuthIdentifier() string {
    return strconv.FormatInt(u.ID, 10)
}

func (u User) AuthPassword() string {
    return u.Password
}

func (u User) AuthRememberToken() string {
    if u.RememberToken == nil {
        return ""
    }
    return *u.RememberToken
}
```

```rust [Rust]
use laravel::auth::{Authenticatable, RememberToken};
use laravel::hash::PasswordHash;
use laravel::model::model;
use laravel::time::Timestamp;

#[model]
#[derive(Authenticatable)]
pub struct User {
    pub id: i64,
    pub name: String,
    pub email: String,
    pub email_verified_at: Option<Timestamp>,
    #[serde(skip)]
    pub password: PasswordHash,
    #[serde(skip)]
    pub remember_token: Option<RememberToken>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}
```

:::

PHP 的 `App\Models\User` 已实现 `Authenticatable`，无需自己写接口方法。
Go 与 Rust 的密码哈希和 remember token 类型本身不实现序列化。
忘写 `json:"-"` 或 `#[serde(skip)]` 会编译不过，或让密文进入响应。

来源：[PHP 数据库注意事项](https://laravel.com/php/docs/authentication#introduction-database-considerations) · [Go 用户类型](https://laravel.com/go/docs/authentication#your-user-type) · [Rust 用户类型](https://laravel.com/rust/docs/authentication#your-user-type)

## 2. 注册 guard 与 provider {#guard}

guard 负责从请求识别用户。
provider 负责从存储加载用户。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 配置文件 | `config/auth.php` | `bootstrap/app.go` 的 `Options()` | `src/app.rs` 的 `Application::configure()` |
| 默认 guard | `defaults.guard = web` | `auth.Session[T]` middleware | `auth.session::<T>()` |
| 默认 provider | `providers.users`，driver 为 `eloquent` | 类型参数里的 model | `model::Users<User>` |
| 自定义 provider | `Auth::provider()` | 嵌入 `auth.ModelUsers[T]` 后替换方法 | 中间件或登录时自己判断 |

::: code-group

```php [PHP]
// config/auth.php
return [
    'guards' => [
        'web' => [
            'driver' => 'session',
            'provider' => 'users',
        ],
    ],

    'providers' => [
        'users' => [
            'driver' => 'eloquent',
            'model' => App\Models\User::class,
        ],
    ],
];
```

```go [Go]
// bootstrap/app.go
import (
    laravel "go.laravel.com"
    "go.laravel.com/auth"
    "go.laravel.com/config"

    "app/models"
)

Middleware: func(m *laravel.Middleware, cfg *config.Config) {
    m.Web.Append(auth.Session[models.User]{})
},
```

```rust [Rust]
// src/app.rs
use laravel::model;

use crate::models::User;

Application::configure()
    .with_auth(|auth, _| {
        auth.session::<model::Users<User>>();
    })
```

:::

Go 与 Rust 的应用只能有一个 session guard，对应一个用户类型。
管理员这类角色存到用户模型上，再用授权层判断，不另开 guard。
自定义用户查询见[模型](./models.md)与[数据库迁移](./migrations.md)。

### 2.1 登录字段 {#guard-username}

三家默认都按 email 登录。
换字段的落点不同。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 改法 | 传给 `Auth::attempt()` 的凭据数组 | `auth.Session[User]{Username: "username"}` | 字段上加 `#[auth(username)]` |
| 位置 | 每次登录调用处 | 中间件注册处 | 用户模型定义处 |

::: code-group

```php [PHP]
// email 只是示例，换成数据库里真正的 username 列
if (Auth::attempt(['username' => $username, 'password' => $password])) {
    // 认证成功
}
```

```go [Go]
Middleware: func(m *laravel.Middleware, cfg *config.Config) {
    m.Web.Append(auth.Session[models.User]{Username: "username"})
},
```

```rust [Rust]
#[model]
#[derive(Authenticatable)]
pub struct User {
    #[auth(username)]
    pub username: String,
    // ...
}
```

:::

来源：[PHP 指定额外条件](https://laravel.com/php/docs/authentication#specifying-additional-conditions) · [Go session 中间件](https://laravel.com/go/docs/authentication#the-session-middleware) · [Rust 注册 session guard](https://laravel.com/rust/docs/authentication#your-user-type)

## 3. 标记认证页面 {#pages}

框架需要知道去哪里找登录页与首页。
三家靠页面名或注解，不靠硬编码路径。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 登录页 | 名为 `login` 的 route | `route.Get(...).Name("login")` | `#[auth::page(login)]` |
| 首页 | `dashboard` 或 `home` | `dashboard` 或 `home` | `#[auth::page(home)]` |
| 改重定向 | `redirectGuestsTo()` | 框架按 route name 找 | 框架按注解找 |
| 密码重置页 | 由 starter kit 提供 | `password.reset`，带 `{token}` | `#[auth::page(reset_password)]` |
| 邮箱验证页 | 由 Fortify 提供 | `verification.notice` / `verification.verify` | `#[auth::page(verification_notice)]` |

::: code-group

```php [PHP]
use Illuminate\Http\Request;

->withMiddleware(function (Middleware $middleware): void {
    $middleware->redirectGuestsTo('/login');
    $middleware->redirectGuestsTo(fn (Request $request) => route('login'));

    $middleware->redirectUsersTo('/panel');
})
```

```go [Go]
// routes/web.go
func Web(route *routing.Router, cfg *config.Config) {
    route.Get("/login", sessions.Create).Name("login")
}
```

```rust [Rust]
use laravel::inertia::{self, Page, props};

#[laravel::auth::page(login)]
pub async fn show_login() -> Page {
    inertia::render("auth/Login", props! {})
}
```

:::

Go 的 `password.reset` 路由需要 `{token}` 参数。
Go 的 `verification.verify` 路由需要 `{id}` 和 `{hash}` 参数。
不用的页面可以不命名或不标注。
路由命名与分组见[路由](./routing.md)。

来源：[PHP 重定向未认证用户](https://laravel.com/php/docs/authentication#redirecting-unauthenticated-users) · [Go 页面命名](https://laravel.com/go/docs/authentication#naming-pages) · [Rust 标记页面](https://laravel.com/rust/docs/authentication#marking-pages)

## 4. 登录 {#login}

### 4.1 校验凭据并登录 {#attempt}

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 入口 | `Auth::attempt()` | `auth.Attempt()` | `Auth::attempt()` |
| 参数 | 凭据数组 | request、email、password、remember | email、password，链式 `.remember()` |
| 失败 | 返回 `false` | 返回 validation error | 返回 validation error |
| 成功 | 写入 session | 换 session ID 并写入用户 | 换 session ID 并写入用户 |
| 跳转 | `redirect()->intended()` | `auth.RedirectIntendedRoute()` | `Redirect::intended()` |

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class LoginController extends Controller
{
    public function authenticate(Request $request): RedirectResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required'],
        ]);

        if (Auth::attempt($credentials)) {
            $request->session()->regenerate();

            return redirect()->intended('dashboard');
        }

        return back()->withErrors([
            'email' => 'The provided credentials do not match our records.',
        ])->onlyInput('email');
    }
}
```

```go [Go]
package sessions

import (
    "go.laravel.com/auth"
    "go.laravel.com/validation"
    "go.laravel.com/validation/rule"
    "go.laravel.com/web"
)

type Login struct {
    Email    string `json:"email" transform:"lowercase"`
    Password string `json:"password"`
    Remember bool   `json:"remember"`
}

func (f *Login) Rules() validation.Rules {
    return validation.For(f,
        rule.Field(&f.Email, rule.Required, rule.Email),
        rule.Field(&f.Password, rule.Required),
    )
}

func Store(r *web.Request) *web.Response {
    form, err := r.Validate[Login]()
    if err != nil {
        return web.Fail(err)
    }

    if err := auth.Attempt(r, form.Email, form.Password, form.Remember); err != nil {
        return web.Fail(err)
    }

    return auth.RedirectIntendedRoute("dashboard")
}
```

```rust [Rust]
use laravel::auth::Auth;
use laravel::hash::Password;
use laravel::prelude::*;

#[laravel::input]
#[validate(anyone)]
pub struct Login {
    #[transform(lowercase)]
    #[validate(required, email)]
    email: String,
    #[validate(required)]
    password: Password,
    #[serde(default)]
    remember: bool,
}

pub async fn login(auth: Auth<User>, form: Valid<Login>) -> laravel::Result<Redirect> {
    auth.attempt(&form.email, &form.password)
        .remember(form.remember)
        .await?;

    Ok(Redirect::intended(dashboard::show, ()))
}
```

:::

不要手动哈希请求里的密码。
框架自己比较哈希，失败耗时与账号是否存在一致。
表单校验见[表单验证](./validation.md)。

来源：[PHP 手动认证](https://laravel.com/php/docs/authentication#authenticating-users) · [Go 尝试登录](https://laravel.com/go/docs/authentication#attempting-a-login) · [Rust 尝试登录](https://laravel.com/rust/docs/authentication#attempting-a-login)

### 4.2 直接登录已有用户 {#login-existing}

注册成功后通常跳过密码校验，直接登录。

::: code-group

```php [PHP]
use Illuminate\Support\Facades\Auth;

// 用户实例必须实现 Authenticatable
Auth::login($user);
Auth::login($user, $remember = true);

// 也可按 ID 登录
Auth::loginUsingId(1, remember: true);
```

```go [Go]
user := models.User{Name: form.Name, Email: form.Email, Password: hashed}
if err := model.Create(r, &user); err != nil {
    return web.Fail(err)
}

if err := auth.Login(r, &user, false); err != nil {
    return web.Fail(err)
}
```

```rust [Rust]
use laravel::auth::Auth;
use laravel::model::create;
use laravel::prelude::*;

let user = create!(User {
    name: &form.name,
    email: &form.email,
    password: &form.password,
})
.await?;

auth.login(&user).await?;
```

:::

Rust 的 `create!` 会自动哈希明文字段，明文不进数据库。
Go 需要自己调用 `hash.Make` 后再 `model.Create`。

来源：[PHP 认证用户实例](https://laravel.com/php/docs/authentication#authenticate-a-user-instance) · [Go 登录已有用户](https://laravel.com/go/docs/authentication#logging-in-a-user-you-already-have) · [Rust 登录已有用户](https://laravel.com/rust/docs/authentication#logging-in-a-user-you-already-have)

### 4.3 自定义失败处理 {#login-failed}

需要按账号状态分流时，把「校验」与「登录」拆开。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 只校验不登录 | `Auth::attemptWhen()` 闭包 | `auth.Validate[T]()` | `auth.validate()` |
| 返回 | 闭包返回 bool 决定是否认证 | 用户指针或 `nil` | `Option<User>` |
| 再登录 | 由 `attemptWhen` 内部完成 | `auth.Login()` | `auth.login()` |

::: code-group

```php [PHP]
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Auth;

if (Auth::attemptWhen([
    'email' => $email,
    'password' => $password,
], function (User $user) {
    return $user->isNotBanned();
})) {
    // 认证成功
}

// 也可以把闭包混进凭据数组
if (Auth::attempt([
    'email' => $email,
    'password' => $password,
    fn (Builder $query) => $query->has('activeSubscription'),
])) {
    // 认证成功
}
```

```go [Go]
user, err := auth.Validate[models.User](r, form.Email, form.Password)
if err != nil {
    return web.Fail(err)
}
if user == nil {
    return web.Invalid("email", "These credentials do not match our records.")
}
if user.SuspendedAt != nil {
    return web.Invalid("email", "This account has been suspended.")
}

if err := auth.Login(r, user, form.Remember); err != nil {
    return web.Fail(err)
}
```

```rust [Rust]
use laravel::auth::Auth;
use laravel::prelude::*;
use laravel::validation::invalid;

let Some(user) = auth.validate(&form.email, &form.password).await? else {
    invalid!(email => "These credentials do not match our records.");
};

if user.suspended_at.is_some() {
    invalid!(email => "This account has been suspended.");
}

auth.login(&user).remember(form.remember).await?;
```

:::

来源：[PHP attemptWhen](https://laravel.com/php/docs/authentication#other-authentication-methods) · [Go 自定义失败登录](https://laravel.com/go/docs/authentication#handling-a-failed-login-yourself) · [Rust 自定义失败登录](https://laravel.com/rust/docs/authentication#handling-a-failed-login-yourself)

### 4.4 记住我 {#remember}

三家都靠一个长期 cookie 在 session 过期后自动重新登录。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 开关 | `attempt()` 第二参数 | `Attempt()` 第四参数 | 链式 `.remember()` |
| cookie | remember cookie | `remember_web` | encrypted cookie |
| 有效期 | 文档未给具体天数 | 400 天 | 400 天 |
| 数据表 | `remember_token` 列 | nullable `remember_token` | nullable `remember_token` |
| 判断是否记住 | `Auth::viaRemember()` | 文档未给专门 API | 文档未给专门 API |

```php
use Illuminate\Support\Facades\Auth;

if (Auth::attempt(['email' => $email, 'password' => $password], $remember)) {
    // 用户被记住
}

if (Auth::viaRemember()) {
    // 本次请求靠 remember cookie 认证
}
```

来源：[PHP Remembering Users](https://laravel.com/php/docs/authentication#remembering-users) · [Go Remembering users](https://laravel.com/go/docs/authentication#remembering-users) · [Rust Remembering users](https://laravel.com/rust/docs/authentication#remembering-users)

### 4.5 登录限流 {#login-throttle}

限流要只统计失败尝试，登录成功后清零。
key 通常用邮箱加 IP。

::: code-group

```php [PHP]
// starter kit 已内置登录限流
// 失败数次后一分钟内不能再次登录
// 自定义限流见 rate limiting 文档
Route::post('/login', [LoginController::class, 'authenticate'])
    ->middleware('throttle:6,1');
```

```go [Go]
limit := rate.PerMinute(5)
key := "login:" + strings.ToLower(form.Email) + "|" + r.IP()

if _, err := rate.Check(r, key, limit); err != nil {
    if tooMany, ok := errors.AsType[*rate.TooManyAttemptsError](err); ok {
        return web.Fail(tooMany.On("email", "Too many login attempts. Please try again later."))
    }
    return web.Fail(err)
}

if err := auth.Attempt(r, form.Email, form.Password, form.Remember); err != nil {
    _, _ = rate.Hit(r, key, limit)
    return web.Fail(err)
}

_ = rate.Clear(r, key)
```

```rust [Rust]
use laravel::auth::Auth;
use laravel::prelude::*;
use laravel::rate_limit::{self, Limit};
use laravel::validation::ValidRequest;

let limit = Limit::per_minute(5);
let key = format!("login:{}|{}", login.email.to_lowercase(), login.request().ip());

rate_limit::check(&key, limit).await??;

if let Err(error) = auth.attempt(&login.email, &login.password).await {
    rate_limit::hit(&key, limit).await?;
    return Err(error);
}

rate_limit::clear(&key).await?;
```

:::

限流策略见[限流](./rate-limiting.md)。

来源：[PHP 登录限流](https://laravel.com/php/docs/authentication#login-throttling) · [Go 登录限流](https://laravel.com/go/docs/authentication#throttling-login-attempts) · [Rust 登录限流](https://laravel.com/rust/docs/authentication#throttling-login-attempts)

## 5. 读取当前用户 {#current-user}

session 中间件在 handler 前加载一次用户。
同一请求里的多次读取共享这次查找。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 必须登录 | `Auth::user()` | `r.User[T]()` | `Authenticated<User>` |
| 可为 guest | `Auth::check()` | `auth.Check(r)` | `Auth<User>` + `auth.user().await?` |
| 只要 ID | `Auth::id()` | `auth.ID(r)` | `auth.id().await?` |
| 无 extractor 场景 | `$request->user()` | `auth.User[T](ctx)` | `request.user().await?` |
| 只判断登录 | `Auth::check()` | `auth.Check(r)` | `request.authenticated().await?` |

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class FlightController extends Controller
{
    public function update(Request $request): RedirectResponse
    {
        $user = Auth::user();
        $same = $request->user();
        $id = Auth::id();

        if (Auth::check()) {
            // 已登录
        }

        return redirect('/flights');
    }
}
```

```go [Go]
package dashboard

import (
    "context"

    "go.laravel.com/auth"
    "go.laravel.com/inertia"
    "go.laravel.com/web"

    "app/models"
)

func Show(r *web.Request) *web.Response {
    user := r.User[models.User]()

    return inertia.Render("Dashboard", inertia.Props{"name": user.Name})
}

func greeting(ctx context.Context) string {
    if user := auth.User[models.User](ctx); user != nil {
        return "Welcome back, " + user.Name
    }
    return "Welcome"
}
```

```rust [Rust]
use laravel::auth::{Auth, Authenticated};
use laravel::inertia::{self, Page, props};
use laravel::prelude::*;

pub async fn show(user: Authenticated<User>) -> Page {
    inertia::render("Dashboard", props! { "name" => &user.name })
}

pub async fn home(auth: Auth<User>) -> laravel::Result<Page> {
    let name = auth.user().await?.map(|user| user.name);

    Ok(inertia::render("Home", props! { "name" => name }))
}
```

:::

Go 的队列任务、命令、计划任务没有登录用户。
在这些地方调 `auth.User` 会 panic，改用 `auth.WithUser` 注入。
Rust 的 `Auth`、`Authenticated`、`request.user()` 共享同一次解析。

来源：[PHP 获取认证用户](https://laravel.com/php/docs/authentication#retrieving-the-authenticated-user) · [Go 获取登录用户](https://laravel.com/go/docs/authentication#retrieving-the-logged-in-user) · [Rust 获取登录用户](https://laravel.com/rust/docs/authentication#retrieving-the-logged-in-user)

## 6. 保护路由 {#protect}

三家都用 middleware 拦住 guest，并把原 URL 存进 session。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 只许登录 | `->middleware('auth')` | `.Middleware(auth.Authenticate{})` | `.middleware(Authenticate)` |
| 只许 guest | `guest` middleware | `auth.RedirectIfAuthenticated{}` | `RedirectIfAuthenticated` |
| 指定 guard | `->middleware('auth:admin')` | 用 request guard 区分 | `Authenticate::via::<T>()` |
| JSON 未认证 | 由异常处理器转 401 | 无 `login` route 时 401 | 无 login page 时 401 |

::: code-group

```php [PHP]
Route::get('/flights', function () {
    // 仅认证用户可访问
})->middleware('auth');

Route::get('/flights', function () {
    // 用 admin guard
})->middleware('auth:admin');
```

```go [Go]
package routes

import (
    "go.laravel.com/auth"
    "go.laravel.com/config"
    "go.laravel.com/routing"

    "app/handlers/dashboard"
)

func Web(route *routing.Router, cfg *config.Config) {
    route.Middleware(auth.Authenticate{}).Group(func(route *routing.Router) {
        route.Get("/dashboard", dashboard.Show).Name("dashboard")
    })

    route.Middleware(auth.RedirectIfAuthenticated{}).Group(func(route *routing.Router) {
        route.Get("/login", sessions.Create).Name("login")
    })
}
```

```rust [Rust]
use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::prelude::*;

pub fn routes(route: &mut Router) {
    route.middleware(Authenticate).group(|route| {
        route.get("/dashboard", dashboard::show);
    });

    route.middleware(RedirectIfAuthenticated).group(|route| {
        route.get("/login", auth::show_login);
    });
}
```

:::

中间件注册与顺序见[中间件](./middleware.md)。
密码确认在三家都是独立一环，见 §7.1。

来源：[PHP 保护路由](https://laravel.com/php/docs/authentication#protecting-routes) · [Go 保护路由](https://laravel.com/go/docs/authentication#protecting-routes) · [Rust 保护路由](https://laravel.com/rust/docs/authentication#protecting-routes)

## 7. 登出 {#logout}

登出要清 session、换 session ID、换 CSRF token、作废 remember cookie。

::: code-group

```php [PHP]
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

public function logout(Request $request): RedirectResponse
{
    Auth::logout();

    $request->session()->invalidate();
    $request->session()->regenerateToken();

    return redirect('/');
}
```

```go [Go]
import (
    "go.laravel.com/auth"
    "go.laravel.com/inertia"
    "go.laravel.com/web"
)

func Destroy(r *web.Request) *web.Response {
    if err := auth.Logout(r); err != nil {
        return web.Fail(err)
    }

    inertia.ClearHistory(r)

    return web.Redirect("/")
}
```

```rust [Rust]
use laravel::auth::Auth;
use laravel::inertia::Inertia;
use laravel::prelude::*;

pub async fn logout(auth: Auth<User>, inertia: Inertia) -> laravel::Result<Redirect> {
    auth.logout().await?;

    inertia.clear_history();

    Ok(Redirect::to("/"))
}
```

:::

Go 与 Rust 需要额外清 Inertia 历史。
否则浏览器后退键仍能看到登录期间的页面。
CSRF token 机制在安全（Security）篇的 CSRF 一节展开。

来源：[PHP 登出](https://laravel.com/php/docs/authentication#logging-out) · [Go 登出](https://laravel.com/go/docs/authentication#logging-out) · [Rust 登出](https://laravel.com/rust/docs/authentication#logging-out)

### 7.1 其他设备登出与密码确认 {#other-devices}

底层做法三家一致：在 session 与 remember cookie 里存密码哈希的签名指纹。
哈希一变，旧设备的指纹校验失败。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 改密码并登出其他设备 | `Auth::logoutOtherDevices()` | `auth.UpdatePassword()` | `auth.update_password()` |
| 确认当前密码 | `Hash::check()` + `passwordConfirmed()` | `auth.CurrentPassword` 规则 | `#[validate(current_password)]` |
| 保护敏感路由 | `password.confirm` middleware | 表单 `Authorize` 方法 | `#[validate(authenticated)]` |
| 确认有效期 | 默认 3 小时，`password_timeout` | 文档未给 | 文档未给 |

::: code-group

```php [PHP]
use Illuminate\Http\Request;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;

// 敏感操作前确认密码
Route::post('/confirm-password', function (Request $request) {
    if (! Hash::check($request->password, $request->user()->password)) {
        return back()->withErrors([
            'password' => ['The provided password does not match our records.'],
        ]);
    }

    $request->session()->passwordConfirmed();

    return redirect()->intended();
})->middleware(['auth', 'throttle:6,1']);

Route::get('/settings', function () {
    // 需要近期确认过密码
})->middleware('password.confirm');

// 改密码后登出其他设备
Auth::logoutOtherDevices($currentPassword);
```

```go [Go]
type LogoutOtherDevices struct {
    Password string `json:"password"`
}

func (f *LogoutOtherDevices) Rules() validation.Rules {
    return validation.For(f, rule.Field(&f.Password, rule.Required, auth.CurrentPassword))
}

func LogoutOthers(r *web.Request) *web.Response {
    form, err := r.Validate[LogoutOtherDevices]()
    if err != nil {
        return web.Fail(err)
    }

    if err := auth.UpdatePassword(r, form.Password); err != nil {
        return web.Fail(err)
    }

    return web.Back()
}
```

```rust [Rust]
use laravel::auth::Auth;
use laravel::hash::Password;
use laravel::prelude::*;

#[laravel::input]
#[validate(authenticated)]
pub struct UpdatePassword {
    #[validate(required, current_password)]
    current_password: Password,
    #[validate(required, password, confirmed)]
    password: Password,
}

pub async fn update(
    auth: Auth<User>,
    Valid(form): Valid<UpdatePassword>,
) -> laravel::Result<Redirect> {
    auth.update_password(&form.password).await?;

    Ok(Redirect::back().with("status", "Password updated."))
}
```

:::

来源：[PHP 密码确认](https://laravel.com/php/docs/authentication#password-confirmation) · [Go 登出其他设备](https://laravel.com/go/docs/authentication#logging-out-other-devices) · [Rust 修改密码](https://laravel.com/rust/docs/authentication#changing-a-password)

## 8. API 与无状态认证 {#stateless}

API 客户端不带 session cookie，改用 token。
PHP 用独立包，Go 与 Rust 自己写 guard。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 首选方案 | Sanctum | request guard | `RequestGuard` trait |
| OAuth2 方案 | Passport | 自写 | 自写 |
| 令牌校验 | Sanctum 查 token 表 | 自写查询 | `user()` 方法返回用户或 `None` |
| 文档代码 | 有 `viaRequest` 示例 | 只说明可自写，未给代码 | 有完整示例 |

::: code-group

```php [PHP]
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

public function boot(): void
{
    Auth::viaRequest('custom-token', function (Request $request) {
        return User::where('token', (string) $request->token)->first();
    });
}
```

```go [Go]
// 官方文档说明 API 客户端可写 request guard
// 但当前页面未给出 request guard 的示例代码
// 因此这里不虚构代码
```

```rust [Rust]
use laravel::auth::RequestGuard;
use laravel::container::singleton;
use laravel::prelude::*;
use sha2::{Digest, Sha256};

use crate::models::User;

#[singleton]
pub struct ApiTokens;

impl RequestGuard for ApiTokens {
    type User = User;

    async fn user(&self, request: &Request) -> laravel::Result<Option<User>> {
        let Some(token) = request.bearer_token() else {
            return Ok(None);
        };

        let hash = hex::encode(Sha256::digest(token));

        User::first_where(User::api_token.eq(hash)).await
    }
}

// 使用
route.middleware(Authenticate::via::<ApiTokens>()).group(|route| {
    route.get("/me", users::me);
});
```

:::

Rust 的 request guard 不需要 session，可挂在 `api` 路由组。
没有 session 时，`login`、`attempt`、`logout`、`update_password` 都会报错。
token 要存哈希，不要存明文。

来源：[PHP Closure Request Guards](https://laravel.com/php/docs/authentication#closure-request-guards) · [Go 认证介绍](https://laravel.com/go/docs/authentication#introduction) · [Rust 无状态认证](https://laravel.com/rust/docs/authentication#request-guards)

## 9. 认证测试 {#auth-test}

Rust 文档给出完整的认证测试 API。
Go 的授权文档给出 `ActingAs`，认证页面未单独展开。
PHP 的认证页面把测试交给 starter kit 与测试章节。

```rust
use app::models::User;
use laravel::testing::prelude::*;

#[laravel::test]
async fn users_can_log_in(app: Application) -> laravel::Result<()> {
    let response = app
        .post("/login")
        .form([("email", "taylor@laravel.com"), ("password", "password")])
        .await;

    response
        .assert_redirect_to("/dashboard")
        .assert_authenticated_as(&user);

    Ok(())
}
```

常用断言：

- `assert_authenticated`：session 中有用户
- `assert_authenticated_as(&user)`：登录的是指定用户
- `assert_guest`：没有用户登录
- `with_cookies_from(&response)`：把 session cookie 带到下一请求
- `acting_as(&user)`：以指定用户发请求，不跑 guard

来源：[Rust 测试](https://laravel.com/rust/docs/authentication#testing) · [Go 测试授权](https://laravel.com/go/docs/authorization#testing)

## 10. 迁移要点速查 {#authentication-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 用户模型改成三个方法或 `Authenticatable` derive | [§1](#user-model) |
| guard 与 provider 从数组改成注册调用 | [§2](#guard) |
| 一个应用一个用户类型 | [§2.1](#guard-username) |
| 登录页靠 route name 或注解标记 | [§3](#pages) |
| `Auth::attempt()` 换成各家的登录入口 | [§4.1](#attempt) |
| 注册后直接登录要自己哈希 | [§4.2](#login-existing) |
| 账号状态判断改在 `validate` 阶段 | [§4.3](#login-failed) |
| remember me 参数位置不同 | [§4.4](#remember) |
| 限流只统计失败并成功后清零 | [§4.5](#login-throttle) |
| 当前用户改成类型化提取 | [§5](#current-user) |
| guest 拦截与 JSON 401 | [§6](#protect) |
| 登出要清 Inertia 历史 | [§7](#logout) |
| 指纹机制统一了改密码与登出其他设备 | [§7.1](#other-devices) |
| API 认证改用 request guard | [§8](#stateless) |
| 测试用 `acting_as` 与认证断言 | [§9](#auth-test) |
