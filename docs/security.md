# 安全（Security）

## 0. 一句话结论

加密、哈希、CSRF 是三件不同的事。
三家在这三件事上的思路一致，API 名字不同。

- 加密为了取回明文
- 哈希为了只校验不取回
- CSRF 为了挡住跨站伪造请求

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 加密入口 | `Crypt::encryptString()` / `decryptString()` | `crypt.EncryptString()` / `DecryptString()` | `crypt::encrypt_string()` / `decrypt_string()` |
| 模型加密字段 | 无内置字段类型 | `crypt.Encrypted[T]` | `Encrypted<T>` |
| 哈希入口 | `Hash::make()` / `check()` | `hash.Make()` / `Check()` | `hash::make()` / `check()` |
| 哈希存储类型 | `string`，配 `$hidden` | `string`，配 `json:"-"` | `PasswordHash`，配 `#[serde(skip)]` |
| CSRF middleware | `PreventRequestForgery` | `ValidateCSRFToken` | `PreventRequestForgery` |
| CSRF 表单字段 | `@csrf` 生成 `_token` | `csrfField` 生成 `_token` | `csrf_field()` 生成 `_token` |
| 排除 CSRF | `preventRequestForgery(except:)` | `ValidateCSRFToken{Except:}` | `.except([...])` |
| 允许同站 | `allowSameSite: true` | `AllowSameSite: true` | `.allow_same_site()` |
| 令牌不匹配 | 419 | 403 加 `X-CSRF-Error` | 403 加 `X-CSRF-Error` |

心智锚点：
需要读回原值就用加密，只需要比对就用哈希。
`Crypt::encryptString()` 对应 `crypt.EncryptString(r, ...)` 与 `crypt::encrypt_string()`。
`Hash::make()` 对应 `hash.Make(ctx, ...)` 与 `hash::make()`。
CSRF 在三家都是 web 中间件组里的一环，见[中间件](./middleware.md)。

来源：[PHP 加密](https://laravel.com/php/docs/encryption) · [PHP 哈希](https://laravel.com/php/docs/hashing) · [PHP CSRF](https://laravel.com/php/docs/csrf) · [Go 加密](https://laravel.com/go/docs/encryption) · [Go 哈希](https://laravel.com/go/docs/hashing) · [Go CSRF](https://laravel.com/go/docs/csrf) · [Rust 加密](https://laravel.com/rust/docs/encryption) · [Rust 哈希](https://laravel.com/rust/docs/hashing) · [Rust CSRF](https://laravel.com/rust/docs/csrf)

## 1. 加密与哈希的分工 {#overview}

| | 加密 | 哈希 |
| --- | --- | --- |
| 可逆 | 是 | 否 |
| 典型用途 | 第三方 API token | 用户密码 |
| 同一明文两次结果 | 不同，含随机性 | bcrypt 每次不同 salt |
| 能否按值查询 | 否 | 存单独 hash 列可以 |
| 关键风险 | 密钥泄露 | 算法被下调或弱化 |

哈希做不到「存进去再读出来」。
加密做不到「只验证不暴露」。
API token 若以后要用来调 provider API，就加密。
用户密码不需要读回，就哈希。

来源：[Go 加密介绍](https://laravel.com/go/docs/encryption#introduction) · [Rust 加密介绍](https://laravel.com/rust/docs/encryption#introduction) · [PHP 哈希介绍](https://laravel.com/php/docs/hashing#introduction)

## 2. 密钥与配置 {#key}

三家都用 `.env` 里的 `APP_KEY`。
加密器还被用来保护 cookie，包括 session cookie。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 生成命令 | `php artisan key:generate` | `laravel key:generate` | `laravel key:generate` |
| 默认 cipher | AES-256-CBC | AES-256-CBC | AES-256-CBC |
| 可选 cipher | 文档未展开 | AES-128-CBC、AES-128-GCM、AES-256-GCM | 同 Go |
| 设 cipher 的变量 | 文档未展开 | `APP_CIPHER` | `APP_CIPHER` |
| 密钥泄露后果 | 可解密并伪造 cookie | 可解密并伪造 cookie 与签名 URL | 可解密并伪造 cookie 与签名 URL |

cipher 要在生成 `APP_KEY` 之前定好。
之后改 cipher，旧密文读不出来。
`APP_PREVIOUS_KEYS` 也救不回换了 cipher 的数据。

```dotenv
APP_KEY="base64:J63qRTDLub5NuZvP+kb8YIorGS6qFYHKVo6u7179stY="
APP_PREVIOUS_KEYS="base64:2nLsGFGzyoae2ax3EF2Lyq/hH6QghBGLIq5uL+Gp8/w="
```

来源：[PHP 加密配置](https://laravel.com/php/docs/encryption#configuration) · [Go 加密配置](https://laravel.com/go/docs/encryption#configuration) · [Rust 加密配置](https://laravel.com/rust/docs/encryption#configuration)

### 2.1 密钥轮换 {#key-rotation}

换 key 会登出所有用户，因为 session cookie 也加密。
`APP_PREVIOUS_KEYS` 让旧数据在过渡期仍可读。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 旧 key 变量 | `APP_PREVIOUS_KEYS` | `APP_PREVIOUS_KEYS` | `APP_PREVIOUS_KEYS` |
| 多个旧 key | 逗号分隔 | 逗号分隔 | 逗号分隔 |
| 生成新 key | `php artisan key:generate` | `laravel key:generate --force` | `laravel key:generate --force` |
| 强制参数原因 | 文档未展开 | key 已存在时命令拒绝覆盖 | key 已存在时命令拒绝覆盖 |

解密顺序三家一致：

1. 先用当前 key
2. 再逐个试 `APP_PREVIOUS_KEYS`
3. 都不行就报错

加密永远只用当前 key。
数据库里的旧密文要重写才会升级。
移除旧 key 前必须先把这些行重新加密，见 §3.3。

来源：[PHP 密钥轮换](https://laravel.com/php/docs/encryption#gracefully-rotating-encryption-keys) · [Go 密钥轮换](https://laravel.com/go/docs/encryption#rotating-your-encryption-key) · [Rust 密钥轮换](https://laravel.com/rust/docs/encryption#gracefully-rotating-encryption-keys)

## 3. 加解密 {#encrypt}

密文带 MAC 签名。
被改过的密文解密会失败。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 加密字符串 | `Crypt::encryptString($v)` | `crypt.EncryptString(r, v)` | `crypt::encrypt_string(&v)?` |
| 解密字符串 | `Crypt::decryptString($v)` | `crypt.DecryptString(r, v)` | `crypt::decrypt_string(&v)?` |
| 加密其他类型 | 文档未展开 | `crypt.Encrypt(r, v)` | `crypt::encrypt(v)?` |
| 解密其他类型 | 文档未展开 | `crypt.Decrypt[T](r, v)` | `crypt::decrypt::<T>()` |
| 失败 | 抛 `DecryptException` | 返回 error | 返回 `Err` |

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;

class DigitalOceanTokenController extends Controller
{
    public function store(Request $request): RedirectResponse
    {
        $request->user()->fill([
            'token' => Crypt::encryptString($request->token),
        ])->save();

        return redirect('/secrets');
    }

    public function show(string $encryptedValue): string
    {
        try {
            return Crypt::decryptString($encryptedValue);
        } catch (DecryptException $e) {
            return '';
        }
    }
}
```

```go [Go]
import (
    "go.laravel.com/crypt"
    "go.laravel.com/db"
    "go.laravel.com/model"
    "go.laravel.com/web"
)

func StoreGitHubToken(r *web.Request) *web.Response {
    githubToken, err := crypt.EncryptString(r, form.Token)
    if err != nil {
        return web.Fail(err)
    }

    user := r.User[models.User]()
    if err := model.Update(r, user, db.Values{"github_token": githubToken}); err != nil {
        return web.Fail(err)
    }

    return web.Redirect("/settings")
}

func SyncRepositories(r *web.Request) *web.Response {
    token, err := crypt.DecryptString(r, *user.GitHubToken)
    if err != nil {
        return web.Redirect("/settings")
    }

    return web.Redirect("/repositories")
}
```

```rust [Rust]
use laravel::crypt;
use laravel::model::update;
use laravel::prelude::*;

pub async fn store(
    Authenticated(mut user): Authenticated<User>,
    Valid(form): Valid<GitHubToken>,
) -> laravel::Result<Redirect> {
    let github_token = crypt::encrypt_string(&form.token)?;

    update!(user { github_token: Some(github_token) }).await?;

    Ok(Redirect::to("/settings"))
}

pub async fn sync(user: Authenticated<User>) -> laravel::Result<Redirect> {
    let Some(encrypted) = &user.github_token else {
        return Ok(Redirect::to("/settings"));
    };

    let Ok(token) = crypt::decrypt_string(encrypted) else {
        return Ok(Redirect::to("/settings").with("status", "Please reconnect."));
    };

    Ok(Redirect::to("/repositories"))
}
```

:::

Go 与 Rust 的函数从 context 或全局配置取 key。
handler 传 request，job 与 command 传 ctx。

来源：[PHP 使用加密器](https://laravel.com/php/docs/encryption#using-the-encrypter) · [Go 使用加密器](https://laravel.com/go/docs/encryption#using-the-encrypter) · [Rust 使用加密器](https://laravel.com/rust/docs/encryption#using-the-encrypter)

### 3.1 模型加密字段 {#encrypted-column}

Go 与 Rust 提供字段类型，自动在写入时加密、读取时解密。
PHP 没有对应类型，要手动调 `Crypt`。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 字段类型 | `string` | `crypt.Encrypted[string]` | `Encrypted<String>` |
| 空值 | nullable | 指针 `*crypt.Encrypted[T]` | `Option<Encrypted<T>>` |
| 业务代码看到 | 密文，需手动解密 | 明文在 `.Value` | 明文，deref 到 `String` |
| 数据库列 | 文档未展开 | `table.Text()` | `table.text()` |
| 防序列化 | `$hidden` | `json:"-"` | `#[serde(skip)]` |

::: code-group

```php [PHP]
<?php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;

class User extends Authenticatable
{
    protected $hidden = [
        'password',
        'remember_token',
        'github_token',
    ];
}
```

```go [Go]
// models/user.go
package models

import "go.laravel.com/crypt"

type User struct {
    ID          int64                    `json:"id"`
    Name        string                   `json:"name"`
    GitHubToken *crypt.Encrypted[string] `json:"-" db:"github_token"`
}
```

```rust [Rust]
// src/models/user.rs
use laravel::crypt::Encrypted;
use laravel::model::model;

#[model]
pub struct User {
    pub id: i64,
    pub name: String,
    #[serde(skip)]
    pub github_token: Option<Encrypted<String>>,
}
```

:::

密文比明文长且长度变化，列类型要用 `text`。
Go 的 `db` tag 不能省，否则 snake case 会变成 `git_hub_token`。
Rust 的 `#[serde(skip)]` 不能省，否则类型不实现 `Serialize`。

列表、map、自定义 struct 也能加密。
Go 用 `crypt.Encrypted[[]string]`，Rust 用 `Encrypted<Vec<String>>`。
自定义 struct 在 Go 要加 `json` tag，在 Rust 要 derive `db::Json`。

来源：[Go 加密模型列](https://laravel.com/go/docs/encryption#encrypting-model-columns) · [Rust 加密模型列](https://laravel.com/rust/docs/encryption#encrypting-model-columns)

### 3.2 加密列不能按值查询 {#query}

同一明文加密两次得到不同密文。
数据库无法按密文做等值匹配。

- Go 的 `Where("github_token", "=", token)` 匹配不到行
- Rust 的 `User::github_token.eq(token)` 编译不过
- `WhereNull` / `WhereNotNull` 或 `is_null()` 仍可用
- 要按秘密查找，就另存一份单向 hash 到带索引的列

API key 查询走 hash 列，不走加密列。
加密列本身只负责「取回来」。

来源：[Go 查询加密列](https://laravel.com/go/docs/encryption#querying-encrypted-columns) · [Rust 查询加密列](https://laravel.com/rust/docs/encryption#querying-encrypted-columns)

### 3.3 重加密旧列 {#reencrypt}

普通 update 会跳过未变化的字段。
但由旧 key 解密的字段即使值相同也强制写入。
利用这个行为就能把旧密文换成当前 key。

| | Go | Rust |
| --- | --- | --- |
| 判断旧 key | `UsesPreviousKey()` | `uses_previous_key()` |
| 触发重写 | `model.Update` 传回 `.Value` | `update!` 传 `into_inner()` |
| 命令注册 | 加入 `commands/commands.go` 的 `All` | `#[command("...")]` |

::: code-group

```php [PHP]
// PHP 文档未给批量重加密命令
// 需要自己遍历记录，用 Crypt::decryptString 后重新 Crypt::encryptString 并写回
// 注意先用 APP_PREVIOUS_KEYS 保证仍能解密
```

```go [Go]
func (*ReencryptTokens) Run(ctx context.Context, c *console.Console) error {
    users := model.Query[models.User]().WhereNotNull("github_token")

    for user, err := range users.LazyByID(ctx, 100) {
        if err != nil {
            return err
        }
        if !user.GitHubToken.UsesPreviousKey() {
            continue
        }

        if err := model.Update(ctx, &user, db.Values{
            "github_token": user.GitHubToken.Value,
        }); err != nil {
            return err
        }
    }

    c.Success("Tokens re-encrypted.")

    return nil
}
```

```rust [Rust]
use laravel::console::{Console, command};
use laravel::model::update;
use laravel::stream::TryStreamExt;

use crate::models::User;

#[command("users:reencrypt-tokens")]
pub async fn reencrypt_tokens(console: &mut Console) -> laravel::Result<()> {
    let mut users = User::query().filter(!User::github_token.is_null()).lazy_by_id(100);

    while let Some(mut user) = users.try_next().await? {
        let Some(token) = user.github_token.clone() else {
            continue;
        };

        if token.uses_previous_key() {
            update!(user { github_token: token.into_inner() }).await?;
        }
    }

    console.success("Tokens re-encrypted.");

    Ok(())
}
```

:::

来源：[Go 重加密列](https://laravel.com/go/docs/encryption#re-encrypting-columns) · [Rust 重加密列](https://laravel.com/rust/docs/encryption#re-encrypting-columns)

## 4. 哈希 {#hash}

三家默认都用 bcrypt。
PHP 还能换 Argon2 驱动，Go 与 Rust 文档只写 bcrypt。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 默认 work factor | 由驱动管理 | 12 rounds | cost 12 |
| 调节变量 | `HASH_DRIVER`、发布 hashing 配置 | `BCRYPT_ROUNDS` | `BCRYPT_ROUNDS` |
| 测试环境 | 由 phpunit 配置 | 自动 4 rounds | 自动降低 |
| 生成 | `Hash::make()` | `hash.Make(ctx, v)` | `hash::make()` |
| 校验 | `Hash::check()` | `hash.Check(p, hash)` | `hash::check()` |
| 需要重哈希 | `Hash::needsRehash()` | `hash.NeedsRehash(ctx, hash)` | `hash::needs_rehash()` |
| 超过 72 字节 | 文档未展开 | `hash.ErrTooLong` | 返回 422 |

bcrypt 只用密码前 72 字节。
Go 与 Rust 用专门的 `Password` 类型防明文进日志。
`rule.Max(72)` 按字符数算，挡不住多字节字符。

来源：[PHP 哈希配置](https://laravel.com/php/docs/hashing#configuration) · [Go 哈希配置](https://laravel.com/go/docs/hashing#configuration) · [Rust 哈希配置](https://laravel.com/rust/docs/hashing#configuration)

### 4.1 密码字段与存储 {#password-field}

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class PasswordController extends Controller
{
    public function update(Request $request): RedirectResponse
    {
        $request->user()->fill([
            'password' => Hash::make($request->newPassword),
        ])->save();

        return redirect('/profile');
    }
}
```

```go [Go]
type SignUp struct {
    Password string `json:"password"`
}

func (f *SignUp) Rules() validation.Rules {
    return validation.For(f,
        rule.Field(&f.Password, rule.Required, rule.Min(8), hash.Password, rule.Confirmed),
    )
}

hashed, err := hash.Make(r, form.Password)
if err != nil {
    return web.Fail(err)
}

user := models.User{Password: hashed}
```

```rust [Rust]
use laravel::hash::{self, Password};
use laravel::model::create;
use laravel::prelude::*;

#[laravel::input]
#[validate(anyone)]
pub struct SignUp {
    #[validate(required, password, confirmed)]
    password: Password,
}

pub async fn sign_up(Valid(form): Valid<SignUp>) -> laravel::Result<Redirect> {
    let password = hash::make(&form.password).await?;

    create!(User { password }).await?;

    Ok(Redirect::to("/login"))
}
```

:::

Go 存哈希的字段要标 `json:"-"`。
Rust 存哈希用 `PasswordHash`，并标 `#[serde(skip)]`。
两个类型都不实现序列化，忘写标记就编译不过或泄露哈希。

来源：[Go 存储哈希](https://laravel.com/go/docs/hashing#storing-hashes) · [Rust 存储哈希](https://laravel.com/rust/docs/hashing#storing-hashes) · [PHP 哈希密码](https://laravel.com/php/docs/hashing#hashing-passwords)

### 4.2 校验与自动重哈希 {#verify}

提高 rounds 后，库里的旧哈希不会自动升级。
校验成功时还有明文，正好趁此时重哈希。

::: code-group

```php [PHP]
use Illuminate\Support\Facades\Hash;

if (Hash::check('plain-text', $hashedPassword)) {
    // 密码匹配
}

if (Hash::needsRehash($hashed)) {
    $hashed = Hash::make('plain-text');
}
```

```go [Go]
if hash.Check(form.Password, user.Password) {
    if hash.NeedsRehash(r, user.Password) {
        hashed, err := hash.Make(r, form.Password)
        if err != nil {
            return web.Fail(err)
        }

        if err := model.Update(r, &user, db.Values{"password": hashed}); err != nil {
            return web.Fail(err)
        }
    }
}
```

```rust [Rust]
use laravel::hash;

if hash::check(&form.password, &user.password).await {
    if hash::needs_rehash(&user.password) {
        let password = hash::make(&form.password).await?;
        // 存新哈希
    }
}
```

:::

`Auth::attempt` 与 `auth.Attempt` 会替你做重哈希。
提高 rounds 后，每个用户下次登录时自动升级。
新哈希会让其他设备登出一次，三家的机制一致。

PHP 的 `Hash::check` 会先校验哈希算法。
算法不一致会抛 `RuntimeException`，可用 `HASH_VERIFY=false` 关闭。

来源：[PHP 重哈希](https://laravel.com/php/docs/hashing#determining-if-a-password-needs-to-be-rehashed) · [Go 重哈希](https://laravel.com/go/docs/hashing#determining-if-a-password-needs-to-be-rehashed) · [Rust 重哈希](https://laravel.com/rust/docs/hashing#determining-if-a-password-needs-to-be-rehashed)

## 5. CSRF {#csrf}

CSRF 防护默认在 `web` 中间件组里。
只检查非 `GET`、`HEAD`、`OPTIONS` 的请求。
所以这三个方法的路由不能改数据。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 中间件 | `PreventRequestForgery` | `ValidateCSRFToken` | `PreventRequestForgery` |
| 第一层 | `Sec-Fetch-Site` 同源直接放行 | 同左 | 同左 |
| 第二层 | CSRF token 校验 | CSRF token 校验 | CSRF token 校验 |
| 失败 | 419，或 originOnly 模式 403 | 403 加 `X-CSRF-Error: token-mismatch` | 403 加 `X-CSRF-Error: token-mismatch` |
| 测试 | 自动禁用 | 文档未展开 | 文档未展开 |

`Sec-Fetch-Site` 只在 HTTPS 下发送。
纯 HTTP 没有这个头，只能靠 token。
token 存在用户 session 里，登录登出都会换。
SPA 场景见各站的 Sanctum 文档。

来源：[PHP CSRF 介绍](https://laravel.com/php/docs/csrf#csrf-introduction) · [Go CSRF 介绍](https://laravel.com/go/docs/csrf#introduction) · [Rust CSRF 介绍](https://laravel.com/rust/docs/csrf#introduction)

### 5.1 发送 token {#csrf-token}

表单放隐藏的 `_token` 字段。
JS 客户端用 `X-XSRF-TOKEN` 或 `X-CSRF-TOKEN` 头。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 表单 | `@csrf` | `csrfField` | `csrf_field()` |
| 读 token | `csrf_token()` | `csrfToken` | `csrf_token()` |
| cookie | `XSRF-TOKEN` | `XSRF-TOKEN` | `XSRF-TOKEN` |
| 自动带头 | Axios、Inertia | Axios、Inertia | Axios、Inertia |
| fetch | 需手动读 meta | 需手动读 meta | 需手动读 meta |

::: code-group

```php [PHP]
{{--
<form method="POST" action="/profile">
    @csrf
</form>
--}}

<?php
// 等价于隐藏字段
// <input type="hidden" name="_token" value="...">
$token = csrf_token();

// 放到 meta 供 JS 读取
// <meta name="csrf-token" content="...">
```

```go [Go]
<form method="POST" action="/profile">
    {{csrfField}}
</form>

<meta name="csrf-token" content="{{csrfToken}}">

fetch("/messages", {
    method: "POST",
    headers: {
        "Content-Type": "application/json",
        "X-CSRF-TOKEN": document.querySelector('meta[name="csrf-token"]').content,
    },
    body: JSON.stringify({ body: "Hello!" }),
});
```

```rust [Rust]
<form method="POST" action="/profile">
    {{ csrf_field() }}
</form>

<meta name="csrf-token" content="{{ csrf_token() }}">

fetch("/messages", {
    method: "POST",
    headers: {
        "Content-Type": "application/json",
        "X-CSRF-TOKEN": document.querySelector('meta[name="csrf-token"]').content,
    },
    body: JSON.stringify({ body: "Hello!" }),
});
```

:::

每次请求都重新读 meta 标签。
不要在页面加载时缓存 token，登录后 token 会变。
模板与视图见各自文档，本文只在代码块里展示写法。

来源：[PHP 防止 CSRF 请求](https://laravel.com/php/docs/csrf#preventing-csrf-requests) · [Go 发送 token](https://laravel.com/go/docs/csrf#sending-the-token) · [Rust 发送 token](https://laravel.com/rust/docs/csrf#sending-the-token)

### 5.2 排除路由与子域名 {#csrf-exclude}

Webhook 收不到 CSRF token，要单独排除。
更简单的做法是把 webhook 放到 `api` 路由组。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 批量排除 | `preventRequestForgery(except:)` | `ValidateCSRFToken{Except:}` | `.except([...])` |
| 单路由排除 | 放在 web 组外 | `.Without(ValidateCSRFToken{})` | `.without_middleware::<PreventRequestForgery>()` |
| 允许同站 | `allowSameSite: true` | `AllowSameSite: true` | `.allow_same_site()` |
| 只靠 origin | `originOnly: true` | 文档未给 | 文档未给 |

::: code-group

```php [PHP]
use Illuminate\Http\Request;

->withMiddleware(function (Middleware $middleware): void {
    $middleware->preventRequestForgery(except: [
        'stripe/*',
        'http://example.com/foo/bar',
    ]);

    $middleware->preventRequestForgery(allowSameSite: true);

    $middleware->preventRequestForgery(originOnly: true);
})
```

```go [Go]
import "go.laravel.com/middleware"

Middleware: func(m *laravel.Middleware, cfg *config.Config) {
    m.Replace(middleware.ValidateCSRFToken{Except: []string{"stripe/*", "webhooks/*"}})
    m.Replace(middleware.ValidateCSRFToken{AllowSameSite: true})
},

// 单路由
route.Post("/stripe/webhook", webhooks.Stripe).Without(middleware.ValidateCSRFToken{})
```

```rust [Rust]
use laravel::http::middleware::PreventRequestForgery;

.with_middleware(|middleware, _| {
    middleware.replace(
        PreventRequestForgery::new().except(["stripe/*", "webhooks/*"]),
    );
    middleware.replace(PreventRequestForgery::new().allow_same_site());
})

// 单路由
route
    .post("/stripe/webhook", webhooks::stripe)
    .without_middleware::<PreventRequestForgery>();
```

:::

`*` 匹配 URI 的任意一段。
`stripe/*` 同时覆盖 `/stripe/webhook` 与 `/stripe/refunds`。
跨子域名提交属于 same-site 而非 same-origin，需要单独放开。

来源：[PHP 排除 URI](https://laravel.com/php/docs/csrf#csrf-excluding-uris) · [Go 排除 URI](https://laravel.com/go/docs/csrf#excluding-uris-from-protection) · [Rust 排除 URI](https://laravel.com/rust/docs/csrf#excluding-uris-from-protection)

## 6. 迁移要点速查 {#security-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 加密与哈希不能互换 | [§1](#overview) |
| `APP_KEY` 与 cipher 是加密根配置 | [§2](#key) |
| 换 key 要用 `APP_PREVIOUS_KEYS` | [§2.1](#key-rotation) |
| 加解密入口改名 | [§3](#encrypt) |
| 模型加密字段是 Go/Rust 专属 | [§3.1](#encrypted-column) |
| 加密列不能按值查 | [§3.2](#query) |
| 轮换后要重加密旧列 | [§3.3](#reencrypt) |
| 默认 bcrypt，Go/Rust 只写 bcrypt | [§4](#hash) |
| 密码字段类型防泄露 | [§4.1](#password-field) |
| 登录自动重哈希 | [§4.2](#verify) |
| CSRF 是 web 中间件组的一环 | [§5](#csrf) |
| 表单与 JS 的 token 传法 | [§5.1](#csrf-token) |
| Webhook 排除与跨子域名 | [§5.2](#csrf-exclude) |
