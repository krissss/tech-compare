# 社交登录（Social Login）

## 0. 一句话结论

三家的 OAuth 流程一致：跳转、回调、校验 state、取 profile、查或建用户、登录。
PHP 靠额外装的 Socialite 包。
Go 与 Rust 把社交登录做进框架自带模块。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 组件 | `composer require laravel/socialite` | 内置 `auth/social` | 内置 `laravel::auth::social` |
| 内置 provider | Facebook、X、LinkedIn、Google、GitHub、GitLab、Bitbucket、Slack | Google、GitHub、Microsoft | Google、GitHub、Microsoft |
| 凭据位置 | `config/services.php` | `.env` 的 `*_CLIENT_ID` / `*_CLIENT_SECRET` | `.env` 的同名变量 |
| 回调路径 | 自己定义，常用 `/auth/callback` | `/auth/{provider}/callback` | `/auth/{provider}/callback` |
| 跳转 | `Socialite::driver()->redirect()` | `social.Redirect()` | `social::redirect()` |
| 取资料 | `Socialite::driver()->user()` | `social.User()` | `social::user()` |
| 用户表字段 | 自行加 `github_id` 等 | `provider` + `provider_id`，密码可空 | `provider` + `provider_id`，密码可空 |
| 扩展 provider | 社区 Socialite Providers | `app.SocialProvider()` + `social.OAuth2` | 实现 `social::Driver` + `social().extend()` |
| 测试 | `Socialite::fake()` | `client.FakeSocial()` | `social::fake()` |

心智锚点：
三家都把 provider 的用户 ID 当稳定标识。
先按 provider 加 ID 找用户，找不到再用「已验证邮箱」关联或创建。
`Socialite::driver('github')->user()` 换成 `social.User(r, social.GitHub)` 或 `social::user(provider).await?`。
state 与 PKCE 校验由框架承担，不要自己在回调里拼。

来源：[PHP Socialite](https://laravel.com/php/docs/socialite) · [Go Social Login](https://laravel.com/go/docs/social-login) · [Rust Social Login](https://laravel.com/rust/docs/social-login)

## 1. 安装与凭据配置 {#config}

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 安装 | Composer 装包 | 无 | 无 |
| 凭据文件 | `config/services.php` | `.env` | `.env` |
| 自定义回调 | `redirect` 项，相对路径会补全 | `*_REDIRECT_URI` | `*_REDIRECT_URI` |
| 缺失凭据 | 由 provider 报错 | 路由返回 404 并记 warning | 路由返回 404 并记 warning |

```bash
composer require laravel/socialite
```

::: code-group

```php [PHP]
// config/services.php
return [
    'github' => [
        'client_id' => env('GITHUB_CLIENT_ID'),
        'client_secret' => env('GITHUB_CLIENT_SECRET'),
        'redirect' => 'http://example.com/callback-url',
    ],
];
```

```go [Go]
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=

MICROSOFT_CLIENT_ID=
MICROSOFT_CLIENT_SECRET=
```

```rust [Rust]
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=

MICROSOFT_CLIENT_ID=
MICROSOFT_CLIENT_SECRET=
```

:::

Go 与 Rust 的默认回调地址是 `/auth/{provider}/callback`。
本地开发也要在 provider 控制台注册 `http://localhost:8000/auth/google/callback`。
配置读取方式见[配置（Configuration）](./configuration.md#cfg-custom)。

来源：[PHP 安装与配置](https://laravel.com/php/docs/socialite#configuration) · [Go 配置](https://laravel.com/go/docs/social-login#configuration) · [Rust 配置](https://laravel.com/rust/docs/social-login#configuration)

## 2. 准备用户表 {#users-table}

通过 provider 注册的用户没有密码。
三家都需要把密码列改成可空，并加 provider 标识。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| provider 列 | 自行命名，如 `github_id` | `provider *social.Provider` | `provider Option<Provider>` |
| ID 列 | `github_id` | `provider_id *string` | `provider_id Option<String>` |
| 唯一约束 | 按自建字段加 | `Unique("provider", "provider_id")` | `unique(["provider", "provider_id"])` |
| 密码 | 按项目决定 | 改 nullable | 改 `Option<PasswordHash>` |

::: code-group

```php [PHP]
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('github_id')->nullable();
            $table->string('github_token')->nullable();
            $table->string('github_refresh_token')->nullable();
            $table->unique('github_id');
        });
    }
};
```

```go [Go]
func addSocialLoginToUsersTable(ctx context.Context) error {
    return schema.Alter(ctx, "users", func(table *schema.Blueprint) {
        table.String("password").Nullable().Change()
        table.String("provider").Nullable()
        table.String("provider_id").Nullable()

        table.Unique("provider", "provider_id")
    })
}
```

```rust [Rust]
use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("users", |table| {
            table.string("password").nullable().change();
            table.string("provider").nullable();
            table.string("provider_id").nullable();

            table.unique(["provider", "provider_id"]);
        })
        .await
}
```

:::

模型侧要把密码改成可空。
Go 的 `AuthPassword()` 要在空密码时返回空串。
见[数据库迁移](./migrations.md)与[模型](./models.md)。

来源：[Go 准备用户表](https://laravel.com/go/docs/social-login#preparing-your-users-table) · [Rust 准备用户表](https://laravel.com/rust/docs/social-login#preparing-your-users-table)

## 3. 路由与跳转 {#redirect}

需要两条路由：一条跳到 provider，一条接收回调。
Go 与 Rust 用 `{provider}` 参数让同一组路由服务所有 provider。
OAuth state 存在 session 里，所以路由必须在 `web` 组。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 跳转路由 | `Route::get('/auth/redirect', ...)` | `GET /auth/{provider}/redirect` | `GET /auth/{provider}/redirect` |
| 回调路由 | `Route::get('/auth/callback', ...)` | `GET /auth/{provider}/callback` | `GET /auth/{provider}/callback` |
| guest 限制 | 自行挂 `guest` middleware | 放进 `RedirectIfAuthenticated` 组 | 放进 `RedirectIfAuthenticated` 组 |

::: code-group

```php [PHP]
<?php

use Laravel\Socialite\Socialite;

Route::get('/auth/redirect', function () {
    return Socialite::driver('github')->redirect();
});

Route::get('/auth/callback', function () {
    $user = Socialite::driver('github')->user();
});
```

```go [Go]
// routes/web.go
func Web(route *routing.Router, cfg *config.Config) {
    route.Middleware(auth.RedirectIfAuthenticated{}).Group(func(route *routing.Router) {
        route.Get("/auth/{provider}/redirect", sociallogin.Redirect)
        route.Get("/auth/{provider}/callback", sociallogin.Callback)
    })
}

// handlers/sociallogin/sociallogin.go
func Redirect(r *web.Request) *web.Response {
    return social.Redirect(r, social.Provider(r.PathValue("provider")))
}
```

```rust [Rust]
// src/routes/web.rs
use laravel::auth::RedirectIfAuthenticated;
use laravel::prelude::*;

use crate::http::handlers::social;

pub fn routes(route: &mut Router) {
    route.middleware(RedirectIfAuthenticated).group(|route| {
        route.get("/auth/{provider}/redirect", social::redirect);
        route.get("/auth/{provider}/callback", social::callback);
    });
}

// src/http/handlers/social.rs
pub async fn redirect(Params(provider): Params<Provider>) -> laravel::Result<Redirect> {
    social::redirect(provider)
}
```

:::

未知 provider 在 Go 与 Rust 都返回 `404`。
Inertia 的 `<Link>` 会以整页加载离开应用，后台请求无法跟随跳转。
中间件分组见[中间件](./middleware.md)。

来源：[PHP 路由](https://laravel.com/php/docs/socialite#routing) · [Go 路由](https://laravel.com/go/docs/social-login#routing) · [Rust 路由](https://laravel.com/rust/docs/social-login#routing)

## 4. 回调与查建用户 {#callback}

回调拿到 profile 后，三家都走同一套判断顺序。
顺序错了会导致账号被冒领。

| 步骤 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 取资料 | `->user()` | `social.User()` | `social::user().await?` |
| 先查 | provider ID | `provider` + `provider_id` | `provider` + `provider_id` |
| 再查 | 自行按 email | `profile.VerifiedEmail()` | `profile.verified_email()` |
| 创建 | `User::updateOrCreate()` | `model.Create()` | `create!` |
| 登录 | `Auth::login()` | `auth.Login()` | `auth.login()` |
| 跳转 | `redirect('/dashboard')` | `auth.RedirectIntended()` | `Redirect::intended()` |

::: code-group

```php [PHP]
<?php

use App\Models\User;
use Illuminate\Support\Facades\Auth;
use Laravel\Socialite\Socialite;

Route::get('/auth/callback', function () {
    $githubUser = Socialite::driver('github')->user();

    $user = User::updateOrCreate([
        'github_id' => $githubUser->id,
    ], [
        'name' => $githubUser->name,
        'email' => $githubUser->email,
        'github_token' => $githubUser->token,
        'github_refresh_token' => $githubUser->refreshToken,
    ]);

    Auth::login($user);

    return redirect('/dashboard');
});
```

```go [Go]
func Callback(r *web.Request) *web.Response {
    profile, err := social.User(r, social.Provider(r.PathValue("provider")))
    if err != nil {
        return web.Fail(err)
    }

    user, err := findOrCreateUser(r, profile)
    if err != nil {
        return web.Fail(err)
    }
    if user == nil {
        inertia.Flash(r, "status", "We couldn't confirm your email address.")
        return web.Redirect("/login")
    }

    if err := auth.Login(r, user, true); err != nil {
        return web.Fail(err)
    }

    return auth.RedirectIntended("/dashboard")
}

func findOrCreateUser(ctx context.Context, profile *social.Profile) (*models.User, error) {
    linked, err := model.Query[models.User]().
        Where("provider", "=", profile.Provider).
        Where("provider_id", "=", profile.ID).
        First(ctx)
    if err == nil {
        return &linked, nil
    }
    if !errors.Is(err, sql.ErrNoRows) {
        return nil, err
    }

    email := profile.VerifiedEmail()
    if email == "" {
        return nil, nil
    }

    user, err := model.Query[models.User]().Where("email", "=", email).First(ctx)
    if errors.Is(err, sql.ErrNoRows) {
        now := date.Now(ctx)
        user = models.User{
            Name:            cmp.Or(profile.Name, email),
            Email:           email,
            EmailVerifiedAt: &now,
            Provider:        &profile.Provider,
            ProviderID:      &profile.ID,
        }
        return &user, model.Create(ctx, &user)
    }
    if err != nil {
        return nil, err
    }

    if user.EmailVerifiedAt == nil {
        values := db.Values{"password": nil, "email_verified_at": date.Now(ctx)}
        if err := model.Update(ctx, &user, values); err != nil {
            return nil, err
        }
    }
    if user.Provider == nil {
        values := db.Values{"provider": profile.Provider, "provider_id": profile.ID}
        if err := model.Update(ctx, &user, values); err != nil {
            return nil, err
        }
    }

    return &user, nil
}
```

```rust [Rust]
use laravel::auth::Auth;
use laravel::auth::social::{self, Provider};
use laravel::model::{create, update};
use laravel::prelude::*;

use crate::models::User;

pub async fn callback(
    Params(provider): Params<Provider>,
    auth: Auth<User>,
) -> laravel::Result<Redirect> {
    let profile = social::user(provider).await?;

    let Some(user) = find_or_create_user(&profile).await? else {
        return Ok(redirect!(login::show)
            .with("status", "We couldn't confirm your email address."));
    };

    auth.login(&user).remember(true).await?;

    Ok(Redirect::intended(dashboard::show, ()))
}

async fn find_or_create_user(profile: &social::User) -> laravel::Result<Option<User>> {
    let linked = User::first_where(
        User::provider.eq(&profile.provider) & User::provider_id.eq(&profile.id),
    )
    .await?;

    if linked.is_some() {
        return Ok(linked);
    }

    let Some(email) = profile.verified_email() else {
        return Ok(None);
    };

    if let Some(mut user) = User::first_where(User::email.eq(email)).await? {
        if user.email_verified_at.is_none() {
            update!(user { password: None, email_verified_at: laravel::now() }).await?;
        }

        if user.provider.is_none() {
            update!(user { provider: &profile.provider, provider_id: &profile.id }).await?;
        }

        return Ok(Some(user));
    }

    let user = create!(User {
        name: profile.name.as_deref().unwrap_or(email),
        email,
        email_verified_at: laravel::now(),
        provider: &profile.provider,
        provider_id: &profile.id,
    })
    .await?;

    Ok(Some(user))
}
```

:::

Go 与 Rust 的官方示例比 PHP 详细。
它们明确区分「未验证邮箱」与「已验证邮箱」。
PHP 文档只给 `updateOrCreate` 简例，生产代码应补上同样的校验。

来源：[PHP 认证与存储](https://laravel.com/php/docs/socialite#authentication-and-storage) · [Go 用户登录](https://laravel.com/go/docs/social-login#logging-the-user-in) · [Rust 用户登录](https://laravel.com/rust/docs/social-login#logging-the-user-in)

### 4.1 账号关联的安全规则 {#link}

三家都强调不要只按邮箱登录。
provider 端换邮箱后，provider ID 不变。

- 先按 provider 加 provider_id 找
- 只用 `VerifiedEmail()` 返回的邮箱做关联
- Provider 确认过邮箱，创建时直接标记已验证
- 关联未验证过的旧账号前，先清空密码
- 清空密码会一并登出该账号的其他 session 与 remember cookie

`profile.Email` 与 `profile.VerifiedEmail()` 不同。
前者无论是否验证都返回，后者只在 provider 确认时返回。

来源：[Go 关联已有账号](https://laravel.com/go/docs/social-login#linking-existing-accounts) · [Rust 关联已有账号](https://laravel.com/rust/docs/social-login#linking-existing-accounts)

### 4.2 用户取消与回调错误 {#cancel}

用户在 provider 页面拒绝授权时，回调会拿到特定错误。
三家都建议重定向回登录页，而不是显示 403。

| 场景 | Go | Rust |
| --- | --- | --- |
| 用户取消 | `social.ErrDenied`，默认 403 | `social::Error::Denied`，默认 403 |
| state 不匹配 | `social.ErrInvalidState`，403 | `Error::InvalidState`，403 |
| provider 出错 | `*social.ProviderError`，502 | `Error::Provider`，502 |

::: code-group

```php [PHP]
// Socialite 文档未展开取消授权的错误分类
// 捕获 provider 抛出的异常后重定向回登录页
Route::get('/auth/callback', function () {
    try {
        $user = Socialite::driver('github')->user();
    } catch (\Throwable $e) {
        return redirect('/login')->withErrors(['oauth' => 'Login was cancelled.']);
    }
});
```

```go [Go]
profile, err := social.User(r, social.Provider(r.PathValue("provider")))
if errors.Is(err, social.ErrDenied) {
    return web.Redirect("/login")
}
if err != nil {
    return web.Fail(err)
}
```

```rust [Rust]
let profile = match social::user(provider).await {
    Ok(profile) => profile,
    Err(social::Error::Denied) => return Ok(redirect!(login::show)),
    Err(error) => return Err(error.into()),
};
```

:::

来源：[Go 用户取消](https://laravel.com/go/docs/social-login#when-the-user-cancels) · [Rust 用户取消](https://laravel.com/rust/docs/social-login#when-the-user-cancels)

## 5. scopes 与额外参数 {#scopes}

默认只请求 profile 与 email。
要更多权限时追加 scopes。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 追加 | `scopes([...])` | `social.RedirectWith(..., Options{Scopes: ...})` | `social::provider(...).scopes([...])` |
| 覆盖 | `setScopes([...])` | 文档未给专门 API | 文档未给专门 API |
| 额外参数 | `with(['hd' => 'example.com'])` | `Options{Params: url.Values{...}}` | `.with([("prompt", "select_account")])` |
| 保留参数 | `state` 等不能传 | `state` / `scope` / `redirect_uri` 会 panic | 同名参数会 panic |

::: code-group

```php [PHP]
use Laravel\Socialite\Socialite;

return Socialite::driver('github')
    ->scopes(['read:user', 'public_repo'])
    ->redirect();

// 覆盖全部 scopes
return Socialite::driver('github')
    ->setScopes(['read:user', 'public_repo'])
    ->redirect();

return Socialite::driver('google')
    ->with(['hd' => 'example.com'])
    ->redirect();
```

```go [Go]
func ConnectGitHub(r *web.Request) *web.Response {
    return social.RedirectWith(r, social.GitHub, social.Options{
        Scopes: []string{"repo"},
    })
}

return social.RedirectWith(r, social.Google, social.Options{
    Params: url.Values{"prompt": {"select_account"}},
})
```

```rust [Rust]
use laravel::auth::social::{self, Provider};
use laravel::prelude::*;

pub async fn connect_github() -> laravel::Result<Redirect> {
    social::provider(Provider::GITHUB).scopes(["repo"]).redirect()
}

social::provider(Provider::GOOGLE)
    .with([("prompt", "select_account")])
    .redirect()
```

:::

`state`、`scope`、`redirect_uri` 由框架自己设置，不要手动传。

来源：[PHP Access Scopes](https://laravel.com/php/docs/socialite#access-scopes) · [Go scopes 与参数](https://laravel.com/go/docs/social-login#access-scopes-and-optional-parameters) · [Rust scopes 与参数](https://laravel.com/rust/docs/social-login#access-scopes-and-optional-parameters)

## 6. 用户资料字段 {#profile}

profile 对象承载 provider 返回的资料。
字段名三家不同，含义对应。

| 资料 | PHP | Go | Rust |
| --- | --- | --- | --- |
| provider ID | `getId()` | `profile.ID` | `profile.id` |
| 昵称 | `getNickname()` | `Nickname` | `nickname` |
| 姓名 | `getName()` | `Name` | `name` |
| 邮箱 | `getEmail()` | `Email` | `email.address` |
| 邮箱已验证 | 文档未给专门方法 | `EmailVerified` | `email.verified` |
| 头像 | `getAvatar()` | `Avatar` | `avatar` |
| access token | `token` | `Token.Access` | `token.access` |
| refresh token | `refreshToken` | `Token.Refresh` | `token.refresh` |
| 原始数据 | 文档未展开 | `Raw map[string]any` | `raw: serde_json::Value` |

::: code-group

```php [PHP]
<?php

use Laravel\Socialite\Socialite;

Route::get('/auth/callback', function () {
    $user = Socialite::driver('github')->user();

    // OAuth 2.0 providers
    $token = $user->token;
    $refreshToken = $user->refreshToken;
    $expiresIn = $user->expiresIn;

    // 所有 providers
    $user->getId();
    $user->getNickname();
    $user->getName();
    $user->getEmail();
    $user->getAvatar();
});
```

```go [Go]
type Profile struct {
    Provider      social.Provider
    ID            string
    Name          string
    Nickname      string
    Email         string
    EmailVerified bool
    Avatar        string
    Token         social.Token
    Raw           map[string]any
}

email := profile.VerifiedEmail()
company, _ := profile.Raw["company"].(string)
```

```rust [Rust]
// social::User 的字段
// provider / id / name / nickname / email / avatar / token / raw

let company = profile.raw["company"].as_str();

if let Some(email) = &profile.email {
    let address = &email.address;
    let verified = email.verified;
}
```

:::

token 若需保存，三家都应存加密列。
Go 用 `crypt.Encrypted[social.Token]`。
Rust 用 `Encrypted<Token>`，字段加 `#[serde(skip)]`。
PHP 的简例直接存明文 token，生产环境应改为加密存储。

来源：[PHP 获取用户详情](https://laravel.com/php/docs/socialite#retrieving-user-details) · [Go 获取用户详情](https://laravel.com/go/docs/social-login#retrieving-user-details) · [Rust 获取用户详情](https://laravel.com/rust/docs/social-login#retrieving-user-details)

## 7. 限制组织登录 {#org}

Google Workspace 的域名在 `hd` claim 里。
个人账号没有这个 claim。
参数可以被手动删掉，所以必须校验 profile。

| | Go | Rust |
| --- | --- | --- |
| 限制方式 | 检查 `profile.Raw["hd"]` | 检查 `profile.raw["hd"]` |
| Microsoft | `MICROSOFT_TENANT` 设为 tenant ID | `MICROSOFT_TENANT` 设为 tenant ID |
| 账号选择器 | `Params` 传 `hd` | `.with` 传 `hd` |

::: code-group

```php [PHP]
// Socialite 可用 with(['hd' => 'example.com']) 缩小账号选择范围
// PHP 文档未给回调里校验 hd 的示例
// 生产代码应在 user() 之后检查返回的 claim
return Socialite::driver('google')
    ->with(['hd' => 'example.com'])
    ->redirect();
```

```go [Go]
if profile.Provider == social.Google && profile.Raw["hd"] != "example.com" {
    return web.Abort(http.StatusForbidden)
}
```

```rust [Rust]
laravel::abort_if(
    profile.provider == Provider::GOOGLE && profile.raw["hd"] != "example.com",
    403,
)?;
```

:::

来源：[Go 限制组织登录](https://laravel.com/go/docs/social-login#restricting-logins-to-your-organization) · [Rust 限制组织登录](https://laravel.com/rust/docs/social-login#restricting-logins-to-your-organization)

## 8. 扩展 provider {#custom-provider}

内置之外还能注册任意 OAuth 2.0 provider。
Go 用配置对象，Rust 用 trait 实现。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 现成扩展 | 社区 Socialite Providers 网站 | 无 | 无 |
| 扩展点 | 自定义 Provider class | `social.OAuth2` + `app.SocialProvider()` | `impl social::Driver` + `social().extend()` |
| 读标准 OIDC | 由扩展包决定 | `social.UserInfo(url)` | `tokens.user_info(url)` |
| 读私有 API | 由扩展包决定 | 自定义 `User` 函数 | 自定义 `Driver::user` |
| 环境变量 | 由扩展包决定 | `GITLAB_CLIENT_ID` 等 | provider 名转大写加下划线 |

::: code-group

```php [PHP]
// Socialite 的第三方 provider 由社区包提供
// 安装后照常用 Socialite::driver('provider-name')
return Socialite::driver('gitlab')->redirect();
```

```go [Go]
// bootstrap/app.go
func Options() laravel.Options {
    return laravel.Options{
        Register: func(app *laravel.Registrar) error {
            gitlab := app.Env().String("GITLAB_URL", "https://gitlab.com")

            app.SocialProvider("gitlab", social.OAuth2{
                AuthorizeURL: gitlab + "/oauth/authorize",
                TokenURL:     gitlab + "/oauth/token",
                Scopes:       []string{"openid", "profile", "email"},
                ClientID:     app.Env().String("GITLAB_CLIENT_ID", ""),
                ClientSecret: app.Env().String("GITLAB_CLIENT_SECRET", ""),
                User:         social.UserInfo(gitlab + "/oauth/userinfo"),
            })

            return nil
        },
    }
}
```

```rust [Rust]
// src/social.rs
use laravel::auth::social::{self, Driver, Profile, Tokens};

pub struct GitLab {
    pub url: String,
}

impl Driver for GitLab {
    fn authorize_url(&self) -> String {
        format!("{}/oauth/authorize", self.url)
    }

    fn token_url(&self) -> String {
        format!("{}/oauth/token", self.url)
    }

    fn scopes(&self) -> &[&str] {
        &["openid", "profile", "email"]
    }

    async fn user(&self, tokens: &Tokens<'_>) -> Result<Profile, social::Error> {
        tokens.user_info(format!("{}/oauth/userinfo", self.url)).await
    }
}

// src/app.rs
.with_services(|app| {
    app.social().extend("gitlab", |config| GitLab {
        url: config.section::<GitLabConfig>().url.clone(),
    });
})
```

:::

OIDC 映射规则一致：`sub` 到 ID，`email_verified` 到验证状态。
`scopes` 必须包含 `openid`，否则拿不到标准 claims。
由第三方管理员控制的 provider，其 `email_verified` 要谨慎信任。

来源：[Go 添加 provider](https://laravel.com/go/docs/social-login#adding-providers) · [Rust 添加 provider](https://laravel.com/rust/docs/social-login#adding-providers)

## 9. 测试 {#test}

三家都能 fake provider，不发真实请求。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| fake 入口 | `Socialite::fake('github')` | `client.FakeSocial()` | `social::fake()` |
| 构造用户 | `User::fake([...])` | `&social.Profile{...}` | `social::User::fake("id")` |
| 取消授权 | 文档未给 | `FakeSocialDenied()` | `.denied(provider)` |
| raw claims | 文档未给 | 手动填 `Raw` | `.raw(json!({...}))` |

::: code-group

```php [PHP]
<?php

use Laravel\Socialite\Socialite;
use Laravel\Socialite\Two\User;

test('user can login with github', function () {
    Socialite::fake('github', User::fake([
        'id' => 'github-123',
        'name' => 'Jason Beggs',
        'email' => 'jason@example.com',
    ]));

    $response = $this->get('/auth/github/callback');

    $response->assertRedirect('/dashboard');

    $this->assertDatabaseHas('users', [
        'name' => 'Jason Beggs',
        'github_id' => 'github-123',
    ]);
});
```

```go [Go]
func TestPeopleCanSignUpWithGoogle(t *testing.T) {
    client := tests.New(t)
    google := client.FakeSocial(social.Google, &social.Profile{
        ID:            "google-123",
        Name:          "Taylor Otwell",
        Email:         "taylor@laravel.com",
        EmailVerified: true,
    })

    google.Get("/auth/google/redirect").AssertRedirect("https://social.fake/google/authorize")
    google.Get("/auth/google/callback").AssertRedirect("/dashboard")

    client.Get("/dashboard").AssertOK()
    client.AssertDatabaseHas("users", db.Values{
        "email":       "taylor@laravel.com",
        "provider_id": "google-123",
    })
}
```

```rust [Rust]
use laravel::auth::social::{self, Provider};
use laravel::testing::prelude::*;

#[laravel::test]
async fn people_can_sign_up_with_google(app: Application) {
    let social = social::fake().with(
        Provider::GOOGLE,
        social::User::fake("google-123")
            .name("Taylor Otwell")
            .verified_email("taylor@laravel.com"),
    );

    app.get("/auth/google/redirect").await.assert_redirect();
    social.assert_redirected(Provider::GOOGLE);

    let response = app.get("/auth/google/callback").await;

    response.assert_redirect_to("/dashboard");

    app.get("/dashboard").with_cookies_from(&response).await.assert_ok();
}
```

:::

来源：[PHP 测试](https://laravel.com/php/docs/socialite#testing) · [Go 测试](https://laravel.com/go/docs/social-login#testing) · [Rust 测试](https://laravel.com/rust/docs/social-login#testing)

## 10. 迁移要点速查 {#social-login-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| Socialite 换成框架内置模块 | [§1](#config) |
| 用户表加 provider 与 provider_id | [§2](#users-table) |
| 路由必须在 web 组 | [§3](#redirect) |
| 先查 provider ID，再查已验证邮箱 | [§4](#callback) |
| 关联旧账号前清空未验证密码 | [§4.1](#link) |
| 取消授权重定向回登录页 | [§4.2](#cancel) |
| scopes 追加，保留参数不可手动传 | [§5](#scopes) |
| token 存加密列 | [§6](#profile) |
| 组织限制要靠校验 profile | [§7](#org) |
| 自定义 provider 的扩展点不同 | [§8](#custom-provider) |
| 测试用 fake，不发真实请求 | [§9](#test) |
