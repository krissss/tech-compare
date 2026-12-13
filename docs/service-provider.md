# 服务提供者（Service Provider）

## 0. 一句话结论

三家都在启动期把依赖和扩展点登记进框架。
差别在四个地方：

- 提供者是类、Options 回调还是 trait 实现
- 登记分几步
- 服务何时被构造
- 延迟加载由谁负责

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 提供者形态 | 继承 `Illuminate\Support\ServiceProvider` 的类 | `bootstrap/app.go` 的 `laravel.Options` 回调 | 实现 `ServiceProvider` trait 的 struct |
| 生命周期 | `register()` 然后 `boot()` | `Configure` → 包 `Register` → 应用 `Register` | `config()` → `register()` → `boot()` |
| 登记入口 | `bootstrap/providers.php` 数组 | `main.go` 调 `laravel.Run(bootstrap.Options())` | `src/app.rs` 的 `with_providers` |
| 绑定服务 | `$this->app->singleton()` / `bind()` | `services.New()` 构造，`laravel.BuildServices` 注册 | `app.singleton()` / `app.bind()` |
| 取服务 | `app(Connection::class)` | `services.From(ctx)` | `Inject<T>` / `app.resolve()` |
| 服务构造时机 | 解析时构造，可声明延迟 | 启动期构建一次，全局共享 | 首次解析时懒构造 |
| 延迟加载 | `DeferrableProvider` + `provides()` | 无此机制 | 靠单例懒解析 |
| 启动失败 | 解析服务时才暴露 | `Register` 返回 `error` 即停止 | `boot` 返回 `Err` 即停止 |

心智锚点：PHP 把登记做成一个个类。
Go 把同一件事拆成 `bootstrap/app.go` 里的几段回调。
Rust 用一个 trait 的三个阶段。
把 PHP 的 `register()` 对到 Go 的 `Options.Register` 与 Rust 的 `register()`。
Rust 仍有 `boot()`，Go 侧由 `services.New` 与包 `Register` 承担相应角色。

来源：[PHP 服务提供者](https://laravel.com/php/docs/providers) · [Go 启动顺序](https://laravel.com/go/docs/lifecycle#creating-the-application) · [Go 服务](https://laravel.com/go/docs/services) · [Rust 服务提供者](https://laravel.com/rust/docs/packages#service-providers)

## 1. 提供者长什么样 {#define}

PHP 写一个类。
Go 在 `bootstrap/app.go` 里填 `laravel.Options` 的字段。
Rust 写一个实现 trait 的 struct。

::: code-group

```php [PHP]
<?php

namespace App\Providers;

use App\Services\Riak\Connection;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Support\Facades\View;
use Illuminate\Support\ServiceProvider;

class RiakServiceProvider extends ServiceProvider
{
    /** 只在这里绑定服务容器 */
    public function register(): void
    {
        $this->app->singleton(Connection::class, function (Application $app) {
            return new Connection(config('riak'));
        });
    }

    /** 所有 provider 注册完之后才跑 */
    public function boot(): void
    {
        View::composer('view', function () {
            // ...
        });
    }
}
```

```go [Go]
// bootstrap/app.go
package bootstrap

import (
    "context"

    laravel "go.laravel.com"
    "go.laravel.com/config"
)

func Options() laravel.Options {
    return laravel.Options{
        Configure: configure,
        Register:  register,
        Services:  laravel.BuildServices(services.New),
    }
}

// services/services.go
package services

type Services struct{}

func New(env *config.Env, app *laravel.App) Services {
    return Services{}
}

func From(ctx context.Context) *Services {
    return laravel.ServicesOf[*Services](ctx)
}
```

```rust [Rust]
use laravel::config::{Config, Env};
use laravel::container::{Container, Registrar};
use laravel::foundation::ServiceProvider;

pub struct RiakServiceProvider;

impl ServiceProvider for RiakServiceProvider {
    fn config(&self, config: &mut Config, env: &Env) {
        // 注册包自己的默认配置
    }

    fn register(&self, app: &mut Registrar) {
        // 绑定服务、路由、视图、命令
    }

    async fn boot(&self, app: &Container) -> laravel::Result<()> {
        // 启动检查
        Ok(())
    }
}
```

:::

PHP 的 `register()` 里只放容器绑定，不要注册监听器或路由。
Go 没有 provider 类，应用自己的启动代码放在 `Options` 的回调里。
Rust 的三个方法都可省略，框架按顺序调用存在的那些。

来源：[PHP 编写提供者](https://laravel.com/php/docs/providers#writing-service-providers) · [Go 启动代码放哪](https://laravel.com/go/docs/lifecycle#where-your-startup-code-goes) · [Rust 服务提供者](https://laravel.com/rust/docs/packages#service-providers)

## 2. 注册到应用 {#register}

PHP 用一个 PHP 数组列出 provider 类名。
Go 由 `main.go` 把 `bootstrap.Options()` 交给 `laravel.Run`。
Rust 在 `src/app.rs` 里逐个 `add`。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 注册位置 | `bootstrap/providers.php` | `bootstrap/app.go` 的 `Options` | `src/app.rs` 的 `with_providers` |
| 生成命令 | `make:provider` 自动追加 | 无，手写字段 | 无，手写 `add` |
| 顺序来源 | 数组顺序 | 字段回调固定顺序 | `add` 顺序 |
| 后写覆盖先写 | 后注册的 provider 可覆盖绑定 | 应用回调总在包之后 | 后添加的 provider 覆盖先添加的 |
| 测试 | `APP_ENV=testing` | `tests.New(t)` 用同一 `Options` | `for_testing` 用同一 builder |

::: code-group

```php [PHP]
<?php

// bootstrap/providers.php
return [
    App\Providers\AppServiceProvider::class,
    App\Providers\RiakServiceProvider::class,
    App\Providers\ComposerServiceProvider::class,
];
```

```go [Go]
// main.go
package main

import (
    laravel "go.laravel.com"

    "app/bootstrap"
)

func main() {
    laravel.Run(bootstrap.Options())
}

// 应用无需 providers 文件
// 顺序写在 bootstrap/app.go 的 Options 字段里
// 测试通过 tests/tests.go 的 tests.New 复用同一 Options
```

```rust [Rust]
// src/app.rs
use laravel::Application;

Application::configure()
    .with_providers(|providers| {
        providers.add(example_package::InspireServiceProvider);
    })

// 无论 with_providers 放在链的哪个位置
// 应用自己的 with_config / with_services / with_middleware 都在 provider 之后运行
```

:::

Rust 里两个 provider 绑定同一个 service 或 setting 时，后添加的获胜。
Go 里应用自己的 `Middleware`、`Commands`、`Errors` 总在所有包之后生效。

来源：[PHP 注册提供者](https://laravel.com/php/docs/providers#registering-providers) · [Go 创建应用](https://laravel.com/go/docs/lifecycle#creating-the-application) · [Rust 注册 provider](https://laravel.com/rust/docs/packages#registering-the-provider)

## 3. 绑定与解析服务 {#binding}

PHP 把绑定记在容器里，key 是类名或字符串。
Go 把依赖集中装配在 `services.New`，随应用走 context。
Rust 用 `Registrar` 注册工厂，首次解析时才执行。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 单次绑定 | `$this->app->bind()` | 在 `New` 里直接构造并赋值 | `app.bind()` |
| 单例绑定 | `$this->app->singleton()` | 整个应用只有一个 `*Services` | `app.singleton()` |
| 批量声明 | `$bindings` / `$singletons` 属性 | 无对应 | `#[bind]` / `#[singleton]` + `app.discover()` |
| 解析 | `app(Connection::class)` | `laravel.ServicesOf[*Services](ctx)` | `app.resolve::<T>()` / `Inject<T>` |
| 依赖来源 | 容器自动注入构造参数 | `New` 中显式传参 | 工厂参数由容器注入 |
| 重复注册 | 后绑定覆盖前绑定 | 同类型服务重复注册则拒绝启动 | 后添加 provider 覆盖 |

::: code-group

```php [PHP]
use App\Contracts\DowntimeNotifier;
use App\Contracts\ServerProvider;
use App\Services\Riak\Connection;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public $bindings = [
        ServerProvider::class => DigitalOceanServerProvider::class,
    ];

    public $singletons = [
        DowntimeNotifier::class => PingdomDowntimeNotifier::class,
    ];

    public function register(): void
    {
        $this->app->singleton(Connection::class, function (Application $app) {
            return new Connection(config('riak'));
        });
    }
}

$connection = app(Connection::class);
```

```go [Go]
// services/services.go
type Services struct {
    Billing  *billing.Client
    Geocoder geo.Geocoder
}

func New(env *config.Env, app *laravel.App) Services {
    taxCalculator := tax.NewCalculator(env.String("TAX_API_KEY", ""))

    billingClient := billing.NewClient(
        env.String("STRIPE_KEY", ""),
        env.String("BILLING_CURRENCY", "usd"),
        taxCalculator,
    )

    return Services{
        Billing:  billingClient,
        Geocoder: geo.NewMapbox(env.String("MAPBOX_TOKEN", "")),
    }
}

func From(ctx context.Context) *Services {
    return laravel.ServicesOf[*Services](ctx)
}

// handler 里：services.From(r).Billing
// job 里：services.From(ctx).Billing
```

```rust [Rust]
use laravel::container::{Inject, Registrar};

#[derive(Clone)]
pub struct Quotes {
    quotes: Vec<String>,
}

impl Quotes {
    pub fn new(quotes: Vec<String>) -> Self {
        Self { quotes }
    }

    pub fn all(&self) -> &[String] {
        &self.quotes
    }
}

fn register(&self, app: &mut Registrar) {
    app.singleton(async |app| {
        let config = app.config().section::<InspireConfig>();

        Ok(Quotes::new(config.quotes.clone()))
    });
}

pub async fn inspire(quotes: Inject<Quotes>) -> String {
    quotes.all().join("\n")
}
```

:::

Go 建议用具体指针类型作为 `Services` 字段，测试需要 fake 时再换成 interface。
密钥类配置在 `services.New` 里给空默认值，真正调用 client 时再报错。
这样新克隆仓库还没 `.env` 时 `key:generate` 也能跑。

服务相关能力见 PHP 容器文档与 [Go 服务文档](https://laravel.com/go/docs/services)、[Rust 服务章节](https://laravel.com/rust/docs/packages#services)。

来源：[PHP register 方法](https://laravel.com/php/docs/providers#the-register-method) · [Go 构建服务](https://laravel.com/go/docs/services#building-your-services) · [Rust services](https://laravel.com/rust/docs/packages#services)

## 4. 三个阶段的分工与顺序 {#lifecycle}

PHP 把「绑定」和「使用其它服务」拆成两个方法。
Go 用固定的启动顺序代替阶段方法。
Rust 把配置、绑定、启动检查拆成三个阶段。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 第一阶段 | `register()` 只绑定容器 | `Configure` 处理配置 | `config()` 注册默认配置 |
| 第二阶段 | `boot()` 用已注册的服务 | 包 `Register`，再应用 `Register` | `register()` 绑定一切 |
| 第三阶段 | 无 | 框架校验启动结果 | `boot()` 解析服务做检查 |
| 能否解析服务 | `boot()` 可以，`register()` 不应做 | `services.New` 在最后运行 | `register()` 不行，`boot()` 可以 |
| 依赖注入 | `boot()` 参数可类型提示 | 回调参数由框架给 | 工厂参数由容器注入 |

::: code-group

```php [PHP]
use Illuminate\Contracts\Routing\ResponseFactory;
use Illuminate\Support\Facades\View;
use Illuminate\Support\ServiceProvider;

class ComposerServiceProvider extends ServiceProvider
{
    public function boot(ResponseFactory $response): void
    {
        View::composer('view', function () {
            // 所有 provider 都已注册
        });

        $response->macro('serialized', function (mixed $value) {
            // ...
        });
    }
}
```

```go [Go]
// bootstrap/app.go
func Options() laravel.Options {
    return laravel.Options{
        Configure: configure,
        Register:  register,
        Services:  laravel.BuildServices(services.New),
    }
}

// 启动顺序
// 1 Configure 读配置
// 2 各包的 Register 看到最终配置
// 3 应用的 Register 修改或移除包加入的内容
// 4 Laravel 校验结果，一次列全问题
// 5 services.New 构建应用服务
```

```rust [Rust]
impl ServiceProvider for InspireServiceProvider {
    fn config(&self, config: &mut Config, env: &Env) {
        // 每个 provider 都跑
        // 应用的 with_config 在其后，可覆盖默认值
    }

    fn register(&self, app: &mut Registrar) {
        // 此时配置已定型，可按 app.config() 决定注册内容
        // 不能在此解析服务，服务是首次使用时懒构造的
    }

    async fn boot(&self, app: &Container) -> laravel::Result<()> {
        // 启动期执行一次，发生在处理请求或运行命令之前
        Ok(())
    }
}
```

:::

事件监听、队列任务、调度任务的注册入口分别见 [事件](./events.md)、[队列](./queues.md)、[任务调度](./scheduling.md)。

来源：[PHP boot 方法](https://laravel.com/php/docs/providers#the-boot-method) · [Go 启动顺序](https://laravel.com/go/docs/lifecycle#creating-the-application) · [Rust provider 顺序](https://laravel.com/rust/docs/packages#service-providers)

## 5. 延迟加载与启动检查 {#defer-check}

只有 PHP 提供声明式延迟加载。
Go 与 Rust 靠「返回错误即停止启动」把配置问题提前暴露。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 延迟声明 | 实现 `DeferrableProvider` | 无对应 | 无对应 |
| 声明方法 | `provides()` 返回绑定 key | 无 | 无 |
| 触发时机 | 首次解析 `provides()` 里的服务 | 应用启动时全部注册 | 首次解析单例时 |
| 启动校验位置 | 无专门入口 | `Register` 末尾返回 `error` | `boot` 返回 `Err` |
| 重复调用 | provider 只注册一次 | `Register` 可能被多次调用 | `boot` 启动期一次 |

::: code-group

```php [PHP]
<?php

namespace App\Providers;

use App\Services\Riak\Connection;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Contracts\Support\DeferrableProvider;
use Illuminate\Support\ServiceProvider;

class RiakServiceProvider extends ServiceProvider implements DeferrableProvider
{
    public function register(): void
    {
        $this->app->singleton(Connection::class, function (Application $app) {
            return new Connection($app['config']['riak']);
        });
    }

    public function provides(): array
    {
        return [Connection::class];
    }
}
```

```go [Go]
func (q *Quotes) Register(app *laravel.Registrar) error {
    // 读取配置，注册服务与路由

    if !cfg.Header {
        return nil
    }

    i := slices.IndexFunc(q.all, func(quote string) bool {
        return strings.ContainsFunc(quote, unicode.IsControl)
    })
    if i >= 0 {
        return fmt.Errorf(
            "the quote %q can't be sent in a header: turn off INSPIRE_HEADER, or remove the quote",
            q.all[i],
        )
    }

    return nil
}

// Register 可能对同一个值调用多次
// 每次都要重新赋值 settings 与 list，不要在旧内容上继续 append
```

```rust [Rust]
use laravel::container::Container;
use laravel::http::HeaderValue;

async fn boot(&self, app: &Container) -> laravel::Result<()> {
    if !app.config().section::<InspireConfig>().header {
        return Ok(());
    }

    let quotes = app.resolve::<Quotes>().await?;

    if let Some(quote) = quotes
        .all()
        .iter()
        .find(|quote| HeaderValue::from_str(quote).is_err())
    {
        return Err(laravel::abort_with(
            500,
            format!("The quote `{quote}` can't be sent in a header."),
        ));
    }

    Ok(())
}
```

:::

Go 的 `Register` 返回 error 会在部署阶段就拦住错误配置。
Rust 文档建议把注册放 `register()`，把解析服务与检查放 `boot()`。
两者都不提供 PHP 那种按服务名延迟加载整个 provider 的开关。

来源：[PHP 延迟提供者](https://laravel.com/php/docs/providers#deferred-providers) · [Go 启动检查](https://laravel.com/go/docs/packages#checks-at-startup) · [Rust 启动检查](https://laravel.com/rust/docs/packages#checks-at-boot)

## 6. 迁移要点速查 {#service-provider-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 类改成 Options 回调或 trait 实现 | [§1](#define) |
| provider 列表改成 Options / `with_providers` | [§2](#register) |
| 容器绑定改成集中装配或 `Registrar` | [§3](#binding) |
| `register()` 与 `boot()` 的边界 | [§4](#lifecycle) |
| 服务构造时机从解析时改为启动期或懒构造 | [§3](#binding) · [§4](#lifecycle) |
| 延迟加载改为启动校验 | [§5](#defer-check) |
| 覆盖顺序由注册先后决定 | [§2](#register) |
