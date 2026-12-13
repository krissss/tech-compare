# 外部插件开发（Packages）

## 0. 一句话结论

三家都把可复用功能打成包分发。
包通过各框架的登记入口，把自己的配置、服务、路由、视图接进应用。
差别在四个地方：

- 包长成什么形态
- 安装后要不要显式登记
- 视图与静态资源怎么进应用
- 应用怎么覆盖包默认值

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 包形态 | Composer 包 + ServiceProvider 类 | Go module + 实现 `laravel.Package` 的类型 | Rust library crate + `ServiceProvider` impl |
| 起步 | `laravel package my-package` | `go mod init` + `go get go.laravel.com` | `cargo new --lib` + `cargo add laravel-rust --no-default-features` |
| 登记入口 | `register()` / `boot()` | `Register(app *laravel.Registrar) error` | `config()` / `register()` / `boot()` |
| 安装 | `composer require` | `go get` + `laravel.Options.Packages` | `cargo add` + `with_providers` |
| 自动发现 | `composer.json` 的 `extra.laravel` | 无，显式列出 | 无，显式 `add` |
| 配置 | 发布文件 + `mergeConfigFrom` | `app.Env()` 在 `Register` 里读 | `#[derive(Section)]` + `config.discover` |
| 资源进应用 | `vendor:publish` 发布到磁盘 | `//go:embed` 编进二进制 | `laravel::embed!` 编进二进制 |
| 覆盖顺序 | 应用 provider 后注册 | 应用 options 总在包之后 | 应用 callbacks 总在 provider 之后 |

心智锚点：PHP 的包靠 Composer 自动发现，资源发布到磁盘。
Go 与 Rust 的包是普通 module 或 crate，靠显式登记，资源编进单个二进制。
把 PHP `boot()` 里的 `loadViewsFrom`、`publishes`、`commands` 调用，对到 Go 的 `app.Views`、`app.Assets`、`app.Commands` 与 Rust 的 `app.views()`、`app.routing().assets()`、`app.commands()`。

来源：[PHP 包开发](https://laravel.com/php/docs/packages) · [Go 包开发](https://laravel.com/go/docs/packages) · [Rust 包开发](https://laravel.com/rust/docs/packages)

## 1. 创建与起步 {#create}

PHP 有官方脚手架命令。
Go 与 Rust 从普通模块或 crate 起步，再加框架依赖。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 命令 | `laravel package my-package` | `go mod init` | `cargo new --lib` |
| 加框架依赖 | 脚手架已含 `illuminate/support` | `go get go.laravel.com` | `cargo add laravel-rust --no-default-features` |
| 脚手架内容 | provider、Pest、Larastan、Pint、workbench | 无脚手架 | 无脚手架 |
| 依赖裁剪 | 按需改 `composer.json` | 天然按需 import | 按需开 feature，避免把 Inertia 和 MiniJinja 强加给应用 |

::: code-group

```php [PHP]
// Laravel installer CLI
// laravel package my-package

// composer.json 中按需声明依赖
// {
//     "require": {
//         "illuminate/support": "^13.0"
//     },
//     "extra": {
//         "laravel": {
//             "providers": ["Vendor\\Package\\PackageServiceProvider"]
//         }
//     }
// }
```

```go [Go]
// 从包目录
// go mod init github.com/example/inspire
// go get go.laravel.com

// go.mod
module github.com/example/inspire

go 1.27

require go.laravel.com v0.1.0

// 包就是一个普通类型
package inspire

import laravel "go.laravel.com"

type Quotes struct {
    all []string
}

func New() *Quotes {
    return &Quotes{}
}
```

```rust [Rust]
// cargo new --lib example-package
// cargo add laravel-rust --no-default-features

# Cargo.toml
[dependencies]
laravel-rust = { version = "0.1", default-features = false, features = ["database"] }

// src/lib.rs
use laravel::config::{Config, Env};
use laravel::container::{Container, Registrar};
use laravel::foundation::ServiceProvider;

pub struct InspireServiceProvider;

impl ServiceProvider for InspireServiceProvider {
    fn config(&self, config: &mut Config, env: &Env) {}

    fn register(&self, app: &mut Registrar) {}

    async fn boot(&self, app: &Container) -> laravel::Result<()> {
        Ok(())
    }
}
```

:::

Rust 只在确实用到时才开 `inertia`、`minijinja`、`database` feature。
Cargo 会合并依赖图里的 feature，包若保留默认 feature 会强制所有应用引入额外能力。
Go 没有脚手架，包的入口就是一个带 `Register` 方法的类型。

来源：[PHP 创建包](https://laravel.com/php/docs/packages#creating-a-package) · [Go 创建包](https://laravel.com/go/docs/packages#creating-a-package) · [Rust 创建包](https://laravel.com/rust/docs/packages#creating-a-package)

## 2. 登记入口 {#entry}

三家都在应用启动期调用包的登记代码。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 入口方法 | `register()` + `boot()` | `Register(app *laravel.Registrar) error` | `config()` + `register()` + `boot()` |
| 基类或 trait | `Illuminate\Support\ServiceProvider` | `laravel.Package` 接口 | `laravel::foundation::ServiceProvider` |
| 返回错误 | 无 | 返回 `error` 即停止启动 | `boot` 返回 `Err` 即停止 |
| 可注册内容 | 容器、路由、视图、迁移、命令 | 配置、服务、路由、中间件、视图、资源、迁移、命令 | 配置、服务、路由、中间件、视图、资源、迁移、命令 |
| 不支持 | 无对应项 | 无对应项 | 不能注册认证 guard |

::: code-group

```php [PHP]
<?php

namespace Vendor\Package;

use Illuminate\Support\ServiceProvider;

class PackageServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__.'/../config/package.php', 'package');
    }

    public function boot(): void
    {
        $this->loadRoutesFrom(__DIR__.'/../routes/web.php');
        $this->loadViewsFrom(__DIR__.'/../resources/views', 'courier');
    }
}
```

```go [Go]
func (q *Quotes) Register(app *laravel.Registrar) error {
    env := app.Env()

    q.all = slices.Concat(builtIn, strings.FieldsFunc(
        env.String("INSPIRE_QUOTES", ""),
        func(c rune) bool { return c == '|' },
    ))

    app.Services(q)

    app.Web(func(route *routing.Router, cfg *config.Config) {
        route.Get("/inspire", q.Show).Name("inspire")
    })

    return nil
}
```

```rust [Rust]
impl ServiceProvider for InspireServiceProvider {
    fn config(&self, config: &mut Config, env: &Env) {
        config.discover(env!("CARGO_CRATE_NAME"), env);
    }

    fn register(&self, app: &mut Registrar) {
        app.routing().web(|route| {
            route.get("/inspire", inspire);
        });

        app.views().namespace("inspire", laravel::embed!("resources/views"));
    }

    async fn boot(&self, app: &Container) -> laravel::Result<()> {
        Ok(())
    }
}
```

:::

Go 的 `Registrar` 方法对应应用 `bootstrap/app.go` 里的 `laravel.Options` 字段。
Rust 的 builder 对应应用 `src/app.rs` 里的 `with_*` 回调。
两边都以「应用配置最后生效」为原则。

来源：[PHP Service Providers](https://laravel.com/php/docs/packages#service-providers) · [Go Register 方法](https://laravel.com/go/docs/packages#the-register-method) · [Rust provider 能加什么](https://laravel.com/rust/docs/packages#what-a-provider-can-add)

## 3. 安装与激活 {#install}

PHP 靠 Composer 自动发现。
Go 与 Rust 都需要两步，且第二步是显式登记。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 第一步 | `composer require` | `go get` | `cargo add` |
| 第二步 | 无需 | `laravel.Options.Packages` 列出包 | `with_providers` 里 `add` |
| 本地联调 | path repository | `go work init . ../inspire` | `cargo add --path ../example-package` |
| 关闭发现 | `dont-discover` 或 `*` | 不列出即关闭 | 不 add 即关闭 |
| 顺序 | `bootstrap/providers.php` 顺序 | `Packages` 切片顺序 | `add` 顺序 |

::: code-group

```php [PHP]
// 包自己的 composer.json
"extra": {
    "laravel": {
        "providers": ["Barryvdh\\Debugbar\\ServiceProvider"],
        "aliases": {"Debugbar": "Barryvdh\\Debugbar\\Facade"}
    }
}

// 应用的 composer.json 关闭某个包的发现
"extra": {
    "laravel": {
        "dont-discover": ["barryvdh/laravel-debugbar"]
    }
}

// 关闭全部
"dont-discover": ["*"]
```

```go [Go]
// bootstrap/app.go
package bootstrap

import (
    "github.com/example/inspire"
    laravel "go.laravel.com"
)

func Options() laravel.Options {
    return laravel.Options{
        Packages: []laravel.Package{inspire.New()},
    }
}

// 仅 go get 不会激活包
// 列出顺序决定中间件等内容的追加顺序
// 应用自己的 options 在所有包之后应用
```

```rust [Rust]
// src/app.rs
use laravel::Application;

Application::configure()
    .with_providers(|providers| {
        providers.add(example_package::InspireServiceProvider);
    })

// cargo add 只让类型可导入
// 后 add 的 provider 覆盖先 add 的同名绑定
// 应用自身回调总在所有 provider 之后运行
```

:::

Go 里两个包注册同类型的服务会让应用拒绝启动。
Rust 里无需手动开启包依赖的 `laravel-rust` feature，Cargo 会自动合并。
包的测试也走同一份登记，因此测试同样装着这个包。

来源：[PHP 包发现](https://laravel.com/php/docs/packages#package-discovery) · [Go 安装包](https://laravel.com/go/docs/packages#installing-a-package) · [Rust 安装包](https://laravel.com/rust/docs/packages#installing-a-package)

## 4. 配置与服务 {#config-services}

三家都让应用能改包的默认值。
差别在默认值是在发布后的文件里改，还是在代码里覆盖。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 声明配置 | `config/package.php` 返回数组 | `Config` struct | `#[derive(Section)]` struct |
| 读取来源 | `env()` | `app.Env()` | `#[env(..)]` 注解 |
| 合并默认 | `mergeConfigFrom()` | `slices.Concat` 等手工合并 | `config.discover()` |
| 应用覆盖 | 发布文件后改值 | `New(configure ...func(cfg *Config))` | `config.section_mut::<T>()` |
| 合并深度 | 只合并第一层 | 由包自己决定 | 由 struct 字段决定 |
| 取服务 | 容器解析 | `laravel.ServicesOf` + 自定义 `From` | `Inject<T>` / `app.resolve` |

::: code-group

```php [PHP]
// config/courier.php
return [
    'timeout' => (int) env('COURIER_TIMEOUT', 10),
    'retry'   => (int) env('COURIER_RETRY', 3),
];

// 包的 ServiceProvider
public function register(): void
{
    $this->mergeConfigFrom(__DIR__.'/../config/courier.php', 'courier');
}

public function boot(): void
{
    $this->publishes([
        __DIR__.'/../config/courier.php' => config_path('courier.php'),
    ]);
}

$value = config('courier.timeout');
```

```go [Go]
type Config struct {
    Header bool
    Quotes []string
}

func New(configure ...func(cfg *Config)) *Quotes {
    return &Quotes{configure: configure}
}

func (q *Quotes) Register(app *laravel.Registrar) error {
    env := app.Env()
    cfg := Config{
        Header: env.Bool("INSPIRE_HEADER", true),
        Quotes: strings.FieldsFunc(
            env.String("INSPIRE_QUOTES", ""),
            func(c rune) bool { return c == '|' },
        ),
    }

    for _, change := range q.configure {
        change(&cfg)
    }

    q.all = slices.Concat(builtIn, cfg.Quotes)
    app.Services(q)

    return nil
}

// From 从 context 取包自己的服务
func From(ctx context.Context) *Quotes {
    return laravel.ServicesOf[*Quotes](ctx)
}
```

```rust [Rust]
use laravel::config::Section;

#[derive(Debug, Clone, Section)]
pub struct InspireConfig {
    #[env("INSPIRE_HEADER", default = true)]
    pub header: bool,
    #[env("INSPIRE_QUOTES", separator = "|")]
    pub quotes: Vec<String>,
}

// src/app.rs（消费应用）
Application::configure()
    .with_config(|config, _| {
        config.section_mut::<InspireConfig>().header = false;
    })

// 包的 register
fn register(&self, app: &mut Registrar) {
    app.singleton(async |app| {
        let config = app.config().section::<InspireConfig>();

        Ok(Quotes::new(config.quotes.clone()))
    });
}
```

:::

PHP 不要在配置文件里写闭包，`config:cache` 无法正确序列化。
Go 的 `configure` 函数在环境变量读取之后执行，只改指定字段。
Rust 的配置 struct 要派生 `Clone`，消费应用才能用 `section_mut` 改单个字段。

来源：[PHP 配置](https://laravel.com/php/docs/packages#configuration) · [Go 配置](https://laravel.com/go/docs/packages#configuration) · [Rust 配置](https://laravel.com/rust/docs/packages#configuration)

## 5. 路由、视图与静态资源 {#views-assets}

Go 与 Rust 部署后通常是单个二进制。
因此视图和资源要编进二进制，而不是发布到磁盘。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 路由 | `loadRoutesFrom()` | `app.Web` / `app.API` / `app.Bare` | `app.routing().web()` / `api()` |
| 视图注册 | `loadViewsFrom()` | `//go:embed` + `app.Views()` | `laravel::embed!` + `app.views().namespace()` |
| 视图引用 | `view('courier::dashboard')` | `web.View("inspire::quote", data)` | `view("inspire::quote", data! { quote })` |
| 静态资源 | `publishes()` 到 `public/vendor` | `//go:embed` + `app.Assets()` | `laravel::embed!` + `app.routing().assets()` |
| 资源 URL | 发布后由应用提供 | `/vendor/<namespace>/<path>` | `/vendor/<namespace>/<path>` |
| 应用覆盖视图 | `resources/views/vendor/courier` | `resources/views/vendor/inspire` | `resources/views/vendor/inspire` |

::: code-group

```php [PHP]
public function boot(): void
{
    $this->loadRoutesFrom(__DIR__.'/../routes/web.php');

    $this->loadViewsFrom(__DIR__.'/../resources/views', 'courier');

    $this->publishes([
        __DIR__.'/../public' => public_path('vendor/courier'),
    ], 'public');
}

// 使用
Route::get('/dashboard', function () {
    return view('courier::dashboard');
});
```

```go [Go]
//go:embed views
var views embed.FS

//go:embed public
var public embed.FS

func (q *Quotes) Register(app *laravel.Registrar) error {
    viewFiles, err := fs.Sub(views, "views")
    if err != nil {
        return err
    }
    app.Views("inspire", viewFiles)

    assetFiles, err := fs.Sub(public, "public")
    if err != nil {
        return err
    }
    app.Assets("inspire", assetFiles)

    return nil
}

func (q *Quotes) Page(r *web.Request) *web.Response {
    return web.View("inspire::quote", q.Random())
}
```

```rust [Rust]
fn register(&self, app: &mut Registrar) {
    app.routing().web(|route| {
        route.get("/inspire", inspire);
    });

    app.views().namespace("inspire", laravel::embed!("resources/views"));

    app.routing().assets("inspire", laravel::embed!("public"));
}

/// `GET /inspire`: 每行一条语录
pub async fn inspire(quotes: Inject<Quotes>) -> String {
    quotes.all().join("\n")
}
```

:::

模板里引用包资源的写法如下。
Go 用 `vendorAsset`，Rust 用 `vendor_asset`，Laravel 都会追加内容哈希做 cache busting。

```html
<!-- Go 包视图 -->
<link rel="stylesheet" href="{{vendorAsset "inspire" "inspire.css"}}">

<!-- Rust 包视图 -->
<link rel="stylesheet" href="{{ vendor_asset("inspire", "inspire.css") }}">
```

Go 的路由 handler 建议用 `q.Show` 这类方法值，包内可直接用 `q` 上的服务。
Rust 的路由 handler 必须写 `pub`，应用通过 handler 路径链接到包路由。
视图相关通用能力见 [视图](./views.md)。

来源：[PHP 资源](https://laravel.com/php/docs/packages#resources) · [Go 视图](https://laravel.com/go/docs/packages#views) · [Rust assets](https://laravel.com/rust/docs/packages#assets)

## 6. 迁移、命令与启动检查 {#resources}

三家都允许包带数据库迁移和命令行命令。
命名要加包前缀，避免和应用自己的项冲突。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 迁移 | `publishesMigrations()` | `app.Migrations(migrations.All...)` | `laravel::db::migrations!` + `app.migrations().add()` |
| 迁移发布 | 发布时自动改文件名时间戳 | 运行 `migrate` 时一起执行 | 运行 `migrate` 时一起执行 |
| 填充 | 无包级入口 | `app.Seeders(laravel.Seeder{...})` | 随迁移提供 |
| 命令 | `commands()` + `runningInConsole()` | `app.Commands(&ListQuotes{})` | `#[command]` + `app.discover` |
| 命令示例名 | `package:install` | `inspire:list` | `inspire:list` |
| 同名冲突 | 应用命令优先 | 应用命令替换包命令 | 应用命令覆盖包命令 |
| 启动检查 | 无专门入口 | `Register` 返回 `error` | `boot` 返回 `Err` |

::: code-group

```php [PHP]
public function boot(): void
{
    $this->publishesMigrations([
        __DIR__.'/../database/migrations' => database_path('migrations'),
    ]);

    if ($this->app->runningInConsole()) {
        $this->commands([
            InstallCommand::class,
            NetworkCommand::class,
        ]);

        $this->optimizes(
            optimize: 'package:optimize',
            clear: 'package:clear-optimizations',
        );

        $this->reloads('package:reload');
    }
}
```

```go [Go]
func (b *Billing) Register(app *laravel.Registrar) error {
    app.Migrations(migrations.All...)

    app.Seeders(laravel.Seeder{
        Name: "billing:plans",
        Run:  seedPlans,
    })

    app.Commands(&ListQuotes{quotes: q})

    app.Jobs(SendDailyQuote{})

    app.Schedule(func(ctx context.Context, s *schedule.Schedule) {
        s.Job(SendDailyQuote{}).DailyAt("08:00")
    })

    return nil
}

// 命令名与任务名都以包名开头
// db:seed 先跑包 seeder，再跑应用 seeder
```

```rust [Rust]
use laravel::console::{command, Console};
use laravel::container::Inject;

laravel::db::migrations!(fn migrations = "database/migrations");

#[command("inspire:list")]
pub async fn list_quotes(console: &mut Console, quotes: Inject<Quotes>) {
    for quote in quotes.all() {
        console.line(quote);
    }
}

impl ServiceProvider for InspireServiceProvider {
    fn register(&self, app: &mut Registrar) {
        app.discover(env!("CARGO_CRATE_NAME"));
        app.migrations().add(migrations());

        app.schedule()
            .command("billing:sync-invoices")
            .daily_at("08:00");
    }
}

// Cargo 不感知新增 migration 文件
// 在 crate 根目录写 build.rs 打印 rerun-if-changed=database/migrations
```

:::

迁移相关约定见 [数据库迁移](./migrations.md)。
队列任务见 [队列](./queues.md)，调度见 [任务调度](./scheduling.md)。

来源：[PHP 迁移](https://laravel.com/php/docs/packages#migrations) · [Go 命令与调度](https://laravel.com/go/docs/packages#commands-and-scheduled-tasks) · [Rust 命令与调度](https://laravel.com/rust/docs/packages#commands)

## 7. 测试包 {#testing}

包的测试要通过公开 API 使用包，就像真实应用那样。
三家都强调不要共享一个启动后的应用实例。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 测试位置 | 包自带测试目录 | 源码旁 `_test.go` | 包根目录 `tests/` |
| 外部测试包 | 无 | `package inspire_test` | Cargo 自动按独立 crate 编译 |
| 辅助库 | Orchestral Testbench | `laraveltest.New` | `for_testing` + `ApplicationBuilder` |
| 构建入口 | Testbench 应用 | `newApp(t, with...)` | `configure()` / `create()` |
| 隔离 | 每个测试独立 | 每个测试独立 `*Services` | 每个测试独立 `Application` |
| 单测覆盖环境变量 | Testbench 配置 | `laraveltest.Env` | `.with_envs(..)` |

::: code-group

```php [PHP]
// 包测试借助 Orchestral Testbench
// 像在典型 Laravel 应用里一样使用测试辅助函数
use function Orchestra\Testbench\package_path;

it('serves the package route', function () {
    $this->get('/inspire')->assertOk();
});
```

```go [Go]
// inspire_test.go
package inspire_test

func newApp(t testing.TB, with ...laraveltest.Option) *laraveltest.Client {
    t.Helper()

    return laraveltest.New(t, laravel.Options{
        Packages: []laravel.Package{inspire.New()},
    }, with...)
}

func TestTheRouteAnswersWithAQuote(t *testing.T) {
    client := newApp(t)

    client.Get("/inspire").AssertOK().AssertHeaderPresent("X-Inspiration")
}

func TestTurningOffTheHeader(t *testing.T) {
    client := newApp(t, laraveltest.Env(
        map[string]string{"INSPIRE_HEADER": "off"},
    ))

    client.Get("/inspire").AssertOK().AssertHeaderMissing("X-Inspiration")
}
```

```rust [Rust]
// tests/package.rs
use example_package::{InspireConfig, InspireServiceProvider};
use laravel::foundation::ApplicationBuilder;
use laravel::testing::prelude::*;

fn configure() -> ApplicationBuilder {
    Application::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_providers(|providers| {
            providers.add(InspireServiceProvider);
        })
}

fn create() -> Application {
    configure().create()
}

#[laravel::test(app = create)]
async fn the_package_route_and_assets_work(app: Application) {
    app.get("/inspire").await.assert_ok();
    app.get("/vendor/inspire/inspire.css").await.assert_ok();
}
```

:::

Go 的 `t.Helper()` 让失败报告指向调用测试的行。
Rust 的 `#[laravel::test(app = create)]` 为每个测试重新调用 `create()`。
多个测试文件可把 helper 放到 `tests/common/mod.rs`。

来源：[PHP Facades 说明](https://laravel.com/php/docs/packages#a-note-on-facades) · [Go 测试包](https://laravel.com/go/docs/packages#testing-packages) · [Rust 测试包](https://laravel.com/rust/docs/packages#testing-packages)

## 8. 迁移要点速查 {#packages-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| Composer 包改成 module 或 crate | [§1](#create) |
| provider 类改成 `Register` 方法或 trait impl | [§2](#entry) |
| 自动发现改成显式登记 | [§3](#install) |
| 发布配置改成环境变量或 `Section` | [§4](#config-services) |
| 服务注入改成 `From` 或 `Inject` | [§4](#config-services) |
| 发布资源改成 `embed` 编进二进制 | [§5](#views-assets) |
| 命令与迁移加包前缀 | [§6](#resources) |
| 覆盖顺序由登记先后决定 | [§2](#entry) · [§3](#install) |
| 测试构建入口换成 helper 或 `for_testing` | [§7](#testing) |
