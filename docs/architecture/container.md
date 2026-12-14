# 容器（Container）

## 0. 一句话结论

三家都有一个「只构建一次、到处复用」的依赖存放处。

PHP 是能自动解析任意类的服务容器，接口到实现需要显式绑定。

Go 是 `services/services.go` 里的一个 `Services` 结构体，启动时集中构造，用 context 取回。

Rust 是类型索引的容器，`singleton` 注册共享实例，`Inject<T>` 在 handler 里声明依赖。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 名字 | Service Container | `services` 包 | Service Container |
| 注册位置 | Service Provider 的 `$this->app` | `services/services.go` 的 `Services` 与 `New` | `src/app.rs` 或服务文件上的属性宏 |
| 自动解析 | 具体类零配置解析 | 无，依赖集中在 `New` 构造 | 具体类型注册后按类型解析 |
| 单例 | `singleton` / `#[Singleton]` | `Services` 本身在启动时构建一次 | `singleton` / `#[singleton]` / `instance` |
| 每次新建 | `bind` | 没有对应，手工在调用处构造 | `bind` / `#[bind]` |
| 单次请求内单例 | `scoped` / `#[Scoped]` | 无对应 | 无对应 |
| 接口绑定 | `bind(Interface::class, Impl::class)` / `#[Bind]` | `Services` 字段声明 interface 类型 | `singleton_as` 注册 `Arc<dyn Trait>` |
| 取服务 | 构造注入 / `app()` / `App::make()` | `services.From(ctx)` / `services.From(r)` | `Inject<T>` / `laravel::resolve::<T>()` |
| 测试替换 | 重新 `bind` 或使用测试容器 | 直接替换测试应用的 `Services` 字段 | `swap_as` / 重新注册同类型 |

心智锚点：
PHP 的容器按「类名或接口名」查，靠反射自动装配。

Go 的容器是一个具体结构体，依赖图在 `New` 里一眼看全，编译期就能发现缺参数。

Rust 的容器按类型查，没人请求的服务不会被构建。

来源：[PHP 服务容器](https://laravel.com/php/docs/container) · [Go Services](https://laravel.com/go/docs/services) · [Rust Service Container](https://laravel.com/rust/docs/container)

## 1. 零配置与自动注入 {#container-auto}

PHP 的类如果没有接口依赖，容器能直接 new 出来，不需要写绑定。

控制器、事件监听器、中间件、队列任务都由容器解析，构造函数里类型提示即可。

Go 没有自动解析，依赖要在 `services.New` 里显式构造。

Rust 要先注册类型，之后 handler 才能通过 `Inject<T>` 拿到。

::: code-group

```php [PHP]
class Service
{
    // ...
}

Route::get('/', function (Service $service) {
    dd($service::class);
});

class PodcastController extends Controller
{
    public function __construct(
        protected AppleMusic $apple,
    ) {}
}
```

```go [Go]
// services/services.go
type Services struct{}

func New(env *config.Env, app *laravel.App) Services {
    return Services{}
}

func From(ctx context.Context) *Services {
    return laravel.ServicesOf[*Services](ctx)
}

// bootstrap/app.go
// Services: laravel.BuildServices(services.New)
```

```rust [Rust]
// src/services/stripe.rs
pub struct Stripe {
    key: String,
}

// src/app.rs
app.instance(Pricing::new(0.07));

// handler
pub async fn store(stripe: Inject<Stripe>) -> laravel::Result<Redirect> {
    // ...
}
```

:::

来源：[PHP 零配置解析](https://laravel.com/php/docs/container#zero-configuration-resolution) · [Go 服务简介](https://laravel.com/go/docs/services#introduction) · [Rust 注册服务](https://laravel.com/rust/docs/container#registering-services)

## 2. 注册与生命周期 {#container-lifecycle}

PHP 用 `bind` 每次新建，`singleton` 全应用一次，`scoped` 每次请求或任务一次。

Go 的 `Services` 在应用启动时构建一次，所有请求共享同一个 `*Services`。

Rust 用 `singleton` 注册异步工厂，首次需要时才构建；`bind` 每次请求都重新构建。

::: code-group

```php [PHP]
use Illuminate\Contracts\Foundation\Application;

$this->app->bind(Transistor::class, function (Application $app) {
    return new Transistor($app->make(PodcastParser::class));
});

$this->app->singleton(Transistor::class, function (Application $app) {
    return new Transistor($app->make(PodcastParser::class));
});

$this->app->scoped(Transistor::class, function (Application $app) {
    return new Transistor($app->make(PodcastParser::class));
});

$transistor = app(Transistor::class);
```

```go [Go]
type Services struct {
    Billing  *billing.Client
    Geocoder geo.Geocoder
}

func New(env *config.Env, app *laravel.App) Services {
    taxCalculator := tax.NewCalculator(env.String("TAX_API_KEY", ""))

    return Services{
        Billing: billing.NewClient(
            env.String("STRIPE_KEY", ""),
            env.String("BILLING_CURRENCY", "usd"),
            taxCalculator,
        ),
        Geocoder: geo.NewMapbox(env.String("MAPBOX_TOKEN", "")),
    }
}
```

```rust [Rust]
use laravel::Application;

pub fn configure() -> laravel::foundation::ApplicationBuilder {
    Application::configure().with_services(|app| {
        app.singleton(async |app| {
            let key = &app.config().section::<StripeConfig>().key;

            Ok(Stripe::new(key))
        });
    })
}

// 每次请求都构建
app.bind(async |_app| {
    let tenant: Option<String> = laravel::context::get("tenant");

    Ok(TenantReports::new(tenant))
});
```

:::

Go 的secret 建议给空 fallback。

`services.New` 在每个 console command 都会跑，启动时因缺 secret 失败会连 `laravel key:generate` 都挡住。

来源：[PHP 绑定](https://laravel.com/php/docs/container#binding) · [Go 构建服务](https://laravel.com/go/docs/services#building-your-services) · [Rust 注册与 bind](https://laravel.com/rust/docs/container#registering-services-in-app)

## 3. 接口与实现 {#container-contracts}

三种语言都有「依赖抽象而不是具体实现」的需求，写法不同。

PHP 把接口绑定到实现，也能用 `#[Bind]` 按环境选实现。

Go 在 `Services` 上直接把字段声明成 interface 类型，生产实现由 `New` 填进去。

Rust 用 `dyn Trait` 加 `Arc`，通过 `singleton_as` 注册 boxed service。

::: code-group

```php [PHP]
use App\Contracts\EventPusher;
use App\Services\RedisEventPusher;

$this->app->bind(EventPusher::class, RedisEventPusher::class);

// 或标在接口上
#[Bind(RedisEventPusher::class)]
#[Bind(FakeEventPusher::class, environments: ['local', 'testing'])]
interface EventPusher
{
}
```

```go [Go]
// geo/geocoder.go
type Geocoder interface {
    Locate(ctx context.Context, address string) (Coordinates, error)
}

// services/services.go
type Services struct {
    Geocoder geo.Geocoder
}

func New(env *config.Env, app *laravel.App) Services {
    return Services{
        Geocoder: geo.NewMapbox(env.String("MAPBOX_TOKEN", "")),
    }
}
```

```rust [Rust]
#[async_trait]
pub trait Geocoder: Send + Sync {
    async fn locate(&self, address: &str) -> laravel::Result<Coordinates>;
}

app.singleton_as(async |app| {
    let token = &app.config().section::<MapboxConfig>().token;

    Ok(Arc::new(Mapbox::new(token)) as Arc<dyn Geocoder>)
});

pub async fn show(geocoder: Inject<dyn Geocoder>) -> laravel::Result<String> {
    let place = geocoder.locate("1600 Pennsylvania Ave NW").await?;

    Ok(format!("{}, {}", place.latitude, place.longitude))
}
```

:::

Rust 注册具体类型时不要写 `Arc<Stripe>`，容器本身已共享实例，`Inject<Stripe>` 按 `Stripe` 查找。

`Arc` 只用于服务内部依赖其它服务的字段。

来源：[PHP 接口绑定](https://laravel.com/php/docs/container#binding-interfaces-to-implementations) · [Go 接口与具体类型](https://laravel.com/go/docs/services#interfaces-and-concrete-types) · [Rust Trait contracts](https://laravel.com/rust/docs/container#trait-contracts)

## 4. 在何处取服务 {#container-resolve}

::: code-group

```php [PHP]
// 构造注入
public function __construct(protected AppleMusic $apple) {}

// 方法注入
public function store(Request $request): RedirectResponse
{
    // ...
}

// 手动解析
$transistor = app(Transistor::class);
$transistor = App::make(Transistor::class);
```

```go [Go]
// handler 里
services.From(r).Billing.Charge(r, 2000)

// job / command / ctx 里
services.From(ctx).Billing.Charge(ctx, j.AmountCents)

// 包内部服务
inspire.From(r)
```

```rust [Rust]
// handler 里
pub async fn store(stripe: Inject<Stripe>) -> laravel::Result<Redirect> {
    stripe.charge(2_000).await?;

    Ok(Redirect::back())
}

// 任意位置
let stripe = laravel::resolve::<Stripe>().await?;

// 应用启动时
Application::configure().booted(async |app| {
    app.resolve::<Stripe>().await?;
    Ok(())
});
```

:::

Go 的 `r` 本身实现了 `context.Context`，可以直接传给 `services.From`。

Rust 的解析可能触发构建，所以要 `.await`。

来源：[PHP 解析](https://laravel.com/php/docs/container#resolving) · [Go 使用服务](https://laravel.com/go/docs/services#using-services) · [Rust 使用服务](https://laravel.com/rust/docs/container#using-services)

## 5. 替换与测试 {#container-testing}

三家都能在测试里换掉外部依赖。

PHP 重新绑定接口即可。

Go 的每个测试都有自己的 `*Services`，发请求前直接替换字段，结束不用还原。

Rust 用 `swap_as` 换掉 trait contract 对应的 fake，真实实现不需要写 test-only 代码。

::: code-group

```php [PHP]
$this->app->bind(EventPusher::class, FakeEventPusher::class);
```

```go [Go]
services.From(client.Context()).Geocoder = &fakeGeocoder{}

laraveltest.Env(map[string]string{"BILLING_CURRENCY": "eur"})
```

```rust [Rust]
// 测试里用 swap_as 把 trait contract 换成 fake
// 具体写法见 testing 指南的 swapping services 小节
```

:::

如果服务通过 Laravel 的 HTTP client 发请求，Go 还可以直接用 `httpclienttest.New(t, client)` fake 外部调用，不必替换 service。

来源：[Go 测试中使用 services](https://laravel.com/go/docs/services#testing-with-services) · [Rust Trait contracts](https://laravel.com/rust/docs/container#trait-contracts)

## 6. 共享状态的边界 {#container-shared}

单例服务跨请求共享，字段里只能放所有请求共有的东西。

当前用户、当前租户、当前 locale 属于单个请求，要作为参数传给方法或从 context 里读。

Go 的 `Services` 实例被所有请求、任务、命令共享，因此每个 service 必须支持并发调用。

Rust 的服务依赖其它服务时用 `Arc<T>` 字段，需要计数时用原子类型。

::: code-group

```php [PHP]
// scoped 在每次请求或任务结束时重建
$this->app->scoped(TenantRegistry::class, function (Application $app) {
    return new TenantRegistry($app->make(Config::class));
});
```

```go [Go]
// 正确的做法：当前用户作为参数传入
func Place(ctx context.Context, userID int64, totalCents int64) (models.Order, error) {
    if err := services.From(ctx).Billing.Charge(ctx, totalCents); err != nil {
        return models.Order{}, err
    }

    // ...
}
```

```rust [Rust]
pub struct Checkout {
    stripe: Arc<Stripe>,
    orders: AtomicU64,
}

impl Checkout {
    pub async fn pay(&self, user: &User, cents: u64) -> laravel::Result<()> {
        self.stripe.charge(cents).await?;
        self.orders.fetch_add(1, Ordering::Relaxed);

        Ok(())
    }
}
```

:::

Go 官方建议跑 `go test -race ./...` 检查共享状态。

来源：[Go 共享状态与并发](https://laravel.com/go/docs/services#shared-state-and-concurrency) · [Rust 服务是共享的](https://laravel.com/rust/docs/container#services-are-shared)
