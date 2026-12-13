# 配置（Configuration）

## 0. 一句话结论

三家都围绕 `.env` 环境变量工作。
差别在三个地方：

- 配置在哪里落地
- 何时被类型检查
- 怎么读

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 落地形态 | `config/*.php` 返回数组 | 类型化的 `config.Config` 结构体<br>框架按环境填充 | `src/config/*.rs`<br>`#[config::section]` 函数返回 section |
| 拼错 key | 运行时拿到 `null`，静默出错 | 字段拼错编译不过 | 字段拼错编译不过 |
| 读取入口 | `config('app.timezone')`<br>`Config::get()` | `config.From(ctx).App.Timezone`<br>要传 context | `laravel::config().app.timezone`<br>全局函数 |
| 自定义配置 | `config/services.php` 加数组项 | `services/services.go` 定义 struct<br>`New()` 里读 env | `#[derive(Section)]` struct<br>字段带 `#[env(...)]` |
| 配置缓存 | `config:cache` 合并成单文件 | 无，启动即定型 | 无，编译期定型 |
| 运行时改 | `Config::set()` 可改 | 视为只读 | 每处配置独立<br>测试中可定制 |

心智锚点：PHP 是「字符串 key → 数组」的运行时查表。
Go 与 Rust 是「结构体字段 → 编译期类型」。
把 `config('a.b')` 记成 `cfg.A.B` 就走对了一半。

来源：[PHP 配置](https://laravel.com/php/docs/configuration) · [Go 配置](https://laravel.com/go/docs/configuration) · [Rust 配置](https://laravel.com/rust/docs/configuration)

## 1. 配置文件放在哪

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 位置 | `config/` 目录<br>每个文件一个 PHP 数组 | 无 `config/` 目录<br>框架默认值在 `config.Config`<br>要改就在 `bootstrap/app.go` 的 `Configure` 里改 | `src/config/` 目录<br>每个文件一个 `#[config::section]` 函数 |
| 默认自带 | `config/app.php`<br>`config/database.php` 等几十个 | 无需写文件<br>字段来自环境变量 | `database.rs`、`cors.rs`<br>新建文件要在 `src/config/mod.rs` 加 `mod xxx;` |

::: code-group

```php [PHP]
// config/app.php
return [
    'name'     => env('APP_NAME', 'Laravel'),
    'env'      => env('APP_ENV', 'production'),
    'debug'    => (bool) env('APP_DEBUG', false),
    'timezone' => 'UTC',
];
```

```go [Go]
// bootstrap/app.go
package bootstrap

import (
    laravel "go.laravel.com"
    "go.laravel.com/config"
)

func Options() laravel.Options {
    return laravel.Options{
        Configure: configure,
    }
}

func configure(cfg *config.Config, env *config.Env) {
    // cfg 已按 .env / 系统环境变量填好默认值
    // 这里只覆盖需要的字段
    cfg.Database.Connections = map[string]config.Connection{
        "reporting": {URL: env.String("REPORTING_DATABASE_URL", "")},
    }
}
```

```rust [Rust]
// src/config/database.rs
use laravel::config::database::{ConnectionConfig, Database};
use laravel::config::{self, Env};

#[config::section]
fn database(env: &Env) -> Database {
    let mut database = Database::from_env(env);
    database.add_connection(
        "reporting",
        ConnectionConfig::new(env.get("REPORTING_DATABASE_URL").unwrap_or_default()),
    );
    database
}

// src/config/mod.rs
mod database;
```

:::

来源：[PHP 配置](https://laravel.com/php/docs/configuration) · [Go 改配置](https://laravel.com/go/docs/configuration#changing-laravel-s-configuration) · [Rust 配置文件](https://laravel.com/rust/docs/configuration#configuration-files)

## 2. `.env` 环境变量 {#env}

三家的约定一致：

- `.env.example` 提交到仓库，放占位值
- `.env` 不提交，含密钥
- 服务器或进程的环境变量优先于 `.env`
- 含空格的值加双引号
- 值里可用 `${NAME}` 引用其它变量
- 值含 `$`（如密码）时用单引号包裹

```dotenv
APP_NAME="My Application"
MAIL_FROM_NAME="${APP_NAME} Support"
DATABASE_URL='postgres://app:s3cr$t@127.0.0.1/app'
```

### 2.1 怎么读、怎么转类型 {#env-read}

这是三家的真实差异。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| API | `env('KEY', 默认值)` | `env.String/Int/Bool` | `env.get::<T>()` |
| 缺值 | 返回默认值 | 返回默认值 | 返回 `Option`，配 `unwrap_or` |
| 必填 | 无专门 API | `env.Require` | `env.require::<T>()` |
| 列表 | 无专门 API，自己 `explode` | `env.List` 逗号切分 | `#[env(..., separator = ",")]` |
| 自定义解析 | 读到字符串后自己转 | `env.Value(k, default, fn)` | 由 `#[env]` 的单位选项处理 |
| 类型错误 | 悄悄返回字符串 | 拒绝启动，列出全部问题 | 拒绝启动，列出全部问题 |

::: code-group

```php [PHP]
// env() 读字符串，靠强转
// config/app.php
'debug' => (bool) env('APP_DEBUG', false),

// config/session.php
'lifetime' => (int) env('SESSION_LIFETIME', 120),
```

```go [Go]
// configure 与 services.New 通过 env 参数读
lifetime := env.Int("SESSION_LIFETIME", 120)
domain := env.String("SESSION_DOMAIN", "")
key := env.Require("STRIPE_KEY")
roles := env.List("ADMIN_ROLES")
// ADMIN_ROLES=admin,editor 得到 ["admin", "editor"]

timeout := env.Value("REPORTING_TIMEOUT", 10*time.Second, time.ParseDuration)
```

```rust [Rust]
// 配置文件通过 Env 参数读
let lifetime: u64 = env.get("SESSION_LIFETIME").unwrap_or(120);
let domain: Option<String> = env.get("SESSION_DOMAIN");
let stripe_key: String = env.require("STRIPE_KEY");
```

:::

PHP 的 `.env` 有几个保留字，会被转成对应类型，而不是字符串。

| `.env` 写法 | `env()` 结果 |
| --- | --- |
| `true` / `(true)` | `true` |
| `false` / `(false)` | `false` |
| `empty` / `''` | 空字符串 |
| `null` / `(null)` | `null` |

类型写错时 Go 与 Rust 都拒绝启动，并一次性列全问题。
Go 的输出长这样，Rust 类似：

```
config: APP_DEBUG is set to "maybe", which isn't true or false
config: SERVER_PORT is set to "http", which isn't a port from 1 to 65535
```

来源：[PHP 环境变量](https://laravel.com/php/docs/configuration#environment-configuration) · [Go 环境变量](https://laravel.com/go/docs/configuration#environment-configuration) · [Rust 环境变量](https://laravel.com/rust/docs/configuration#environment-configuration)

## 3. 读取配置值 {#cfg-read}

| 场景 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 取值 | `config('app.timezone')` | `config.From(r).App.Timezone` | `laravel::config().app.timezone` |
| 带默认值 | `config('app.timezone', 'Asia/Seoul')` | 默认值在定义处给<br>读取时无需再给 | `#[env(..., default = 10)]` |
| 类型安全取值 | `Config::string('key')`<br>13.x 新增，类型不符抛异常 | 字段本身就是类型 | 字段本身就是类型 |
| 运行时设置 | `Config::set(...)` | 不提供，视为只读 | 仅测试中定制，见 §6 |
| 判断环境 | `App::environment('local')` | `config.From(r).App.Env == config.Local` | `config().app.env.is_local()` |

### 3.1 在 handler 里读

::: code-group

```php [PHP]
use Illuminate\Support\Facades\App;
use Illuminate\Support\Facades\Config;

$value = Config::get('app.timezone');
$value = config('app.timezone');
$value = config('app.timezone', 'Asia/Seoul');

Config::set('app.timezone', 'America/Chicago');

if (App::environment('local')) {
    // 本地环境
}

if (App::environment(['local', 'staging'])) {
    // 本地或预发布
}
```

```go [Go]
// config.From 必须传 context：handler 传 request，job 传 ctx
package welcome

import (
    "go.laravel.com/config"
    "go.laravel.com/web"
)

func Show(r *web.Request) *web.Response {
    env := config.From(r).App.Env
    if env == config.Local || env == config.Staging {
        // ...
    }
    return web.Text("Welcome to " + config.From(r).App.Name)
}
```

```rust [Rust]
// laravel::config() 是全局函数，任何地方直接调
use laravel::prelude::*;

pub async fn show() -> String {
    let config = laravel::config();

    if config.app.env.is_local() {
        // ...
    }

    format!("Welcome to {}", config.app.name)
}
```

:::

### 3.2 在构建期读

注册路由与服务提供者发生在应用构建期，此时没有请求 context。

::: code-group

```go [Go]
// 改用函数第二参数 cfg
// routes/web.go
func Web(route *routing.Router, cfg *config.Config) {
    route.Get("/", welcome.Show)

    if cfg.App.Env == config.Local {
        route.Get("/mail-preview", mailpreview.Show)
    }
}
```

```rust [Rust]
// 服务提供者从收到的 app 取，此时 config() 还不可用
use laravel::container::Registrar;
use laravel::foundation::ServiceProvider;

pub struct MailPreviewServiceProvider;

impl ServiceProvider for MailPreviewServiceProvider {
    fn register(&self, app: &mut Registrar) {
        if app.config().app.env.is_local() {
            app.routing().web(|route| {
                route.get("/mail-preview", mail_preview::show);
            });
        }
    }
}
```

:::

来源：[PHP 取值](https://laravel.com/php/docs/configuration#accessing-configuration-values) · [Go 取值](https://laravel.com/go/docs/configuration#accessing-configuration-values) · [Rust 取值](https://laravel.com/rust/docs/configuration#accessing-configuration-values)

## 4. 自定义配置 {#cfg-custom}

以调用 Stripe 为例。
这是三家风格差异最明显的地方。

### 4.1 定义配置

::: code-group

```php [PHP]
// config/services.php
return [
    'stripe' => [
        'key'     => env('STRIPE_KEY'),
        'timeout' => (int) env('STRIPE_TIMEOUT', 10),
    ],
];
```

```go [Go]
// services/services.go
type Services struct {
    Stripe Stripe
}

type Stripe struct {
    Key     string
    Timeout time.Duration
}

func New(env *config.Env, app *laravel.App) Services {
    return Services{
        Stripe: Stripe{
            Key:     env.String("STRIPE_KEY", ""),
            Timeout: time.Duration(env.Int("STRIPE_TIMEOUT", 10)) * time.Second,
        },
    }
}
```

```rust [Rust]
// src/config/services.rs
use laravel::config::Section;
use laravel::time::ExactDuration;

#[derive(Clone, Section)]
pub struct Stripe {
    /// Stripe's secret key.
    #[env("STRIPE_KEY", required)]
    pub key: String,

    /// The account to send payouts to, if any.
    #[env("STRIPE_ACCOUNT")]
    pub account: Option<String>,

    /// How long to wait for Stripe before giving up.
    #[env("STRIPE_TIMEOUT", seconds, default = 10)]
    pub timeout: ExactDuration,
}
```

:::

Rust 的字段用 `#[env(...)]` 声明变量名、必填、默认值与单位。
选项如下：

| 选项 | 含义 | 示例 |
| --- | --- | --- |
| `required` | 缺失则拒绝启动 | `#[env("STRIPE_KEY", required)]` |
| `default = ..` | 未设置时的默认值 | `#[env("STRIPE_REGION", default = "us")]` |
| `seconds` / `minutes` | 变量是整数字面量 | `#[env("STRIPE_TIMEOUT", seconds)]` 把 `30` 读成 30 秒 |
| `separator = ","` | 切成 `Vec<String>` | 把 `admin,editor` 读成两个元素 |

Go 有个约定要留意：密钥给空默认值。
让真正使用它的人在调用处返回带变量名的错误。
不要让 `services.New` 因为缺密钥而启动失败。
新克隆仓库还没 `.env` 时，`key:generate` 也需要能跑起来。

### 4.2 使用配置

::: code-group

```php [PHP]
$key = config('services.stripe.key');
$key = config('services.stripe.key', 'fallback');
```

```go [Go]
// 新应用自带 From 函数，从 context 取出 services
stripe := services.From(r).Stripe
_, err := httpclient.Token(stripe.Key).
    Timeout(stripe.Timeout).
    Post(r, "https://api.stripe.com/v1/payment_intents")
```

```rust [Rust]
// handler 里作为 Section<T> 参数注入，无需自己读
pub async fn store(stripe: Section<Stripe>) -> laravel::Result<Redirect> {
    client::post("https://api.stripe.com/v1/payment_intents")
        .token(&stripe.key)
        .timeout(stripe.timeout)
        .await?;

    Ok(Redirect::back())
}

// 其它地方按类型取
let key = &laravel::config().section::<Stripe>().key;
```

:::

来源：[PHP 配置](https://laravel.com/php/docs/configuration) · [Go 自定义设置](https://laravel.com/go/docs/configuration#your-own-settings) · [Rust 自定义 section](https://laravel.com/rust/docs/configuration#your-own-configuration-sections)

## 5. 配置缓存 {#cfg-cache}

只有 PHP 有这一步。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 缓存命令 | `config:cache` | 无 | 无 |
| 清除命令 | `config:clear` | 无 | 无 |
| 自查 | `about`<br>`config:show database` | 无对应 | 无对应 |

```bash
php artisan config:cache
php artisan config:clear
php artisan about
php artisan config:show database
```

缓存之后 `.env` 不再被加载。
`env()` 只能返回外部系统环境变量。
所以 `env()` 只允许写在 `config/` 里，业务代码必须用 `config()`。

Go 与 Rust 没有对应命令。
配置在构建期或启动期定型，随二进制或进程固定下来。

来源：[PHP 配置缓存](https://laravel.com/php/docs/configuration#configuration-caching)

## 6. 测试中的配置 {#cfg-test}

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 测试环境 | `APP_ENV=testing`<br>可用 `.env.testing` | 总在 `testing` 环境<br>`configure` 也在测试配置上跑 | 每个测试独立配置<br>读 `.env` 或 `.env.testing` |
| 覆盖来源 | `phpunit.xml` 的 `<env>` | 测试配置 | `src/testing.rs` |
| 单测改一个变量 | `Config::set()` | configure 里决定 | `with_env("KEY", "value")` |

::: code-group

```php [PHP]
// phpunit.xml
// <env name="APP_ENV" value="testing"/>
// <env name="CACHE_DRIVER" value="array"/>

public function test_session_lifetime(): void
{
    config(['session.lifetime' => 5]);

    $this->assertSame(5, config('session.lifetime'));
}
```

```go [Go]
// configure 会在测试配置上运行
// 测试与应用拿到同样的连接和磁盘
// 改单个变量的 API 官方文档未展开
// 需要时从 configure 的入参入手
```

```rust [Rust]
// 每个测试配置互不干扰
// 写一个函数构建应用，再用属性绑到测试上
fn short_sessions() -> Application {
    app::testing::configure()
        .with_env("SESSION_LIFETIME", "5")
        .create()
}

#[laravel::test(app = short_sessions)]
async fn sessions_expire_after_five_minutes(app: Application) {
    assert_eq!(app.config().session.lifetime, 5.minutes());
}
```

:::

来源：[Rust 测试配置](https://laravel.com/rust/docs/configuration#configuration-in-tests)

## 7. 迁移要点速查

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 点语法字符串换成结构体字段 | [§3](#cfg-read) |
| `env()` 只在构建配置处读取 | [§2](#env) · [§4](#cfg-custom) |
| 默认值写在读取处 | [§2.1](#env-read) |
| 必填与类型错误变成启动期失败 | [§2.1](#env-read) |
| `config:cache` 是 PHP 专属 | [§5](#cfg-cache) |
| 构建期与请求期的取法不同 | [§3](#cfg-read) |
| 测试中改配置的三种方式 | [§6](#cfg-test) |
