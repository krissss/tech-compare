# 并发（Concurrency）

## 0. 一句话结论

三家都能把互不依赖的工作同时跑起来。
差别在三个地方：

- 并发的载体是什么
- 取消和超时怎么表达
- 后台工作怎么活过响应

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 并发载体 | 闭包序列化进子进程 | goroutine | Tokio task |
| 入口 | `Concurrency::run()` | `task.Run` | `task::try_join!` |
| 上下文 | 闭包自带，无显式 ctx | 每个函数收 `ctx` | future 可借局部变量 |
| 命名结果 | 关联数组 key | `task.Both` / `task.NewGroup` | 元组解构 |
| 竞速取首个 | 无专门 API | `task.First` | `task::select!` |
| 限量并发 | 无专门 API | `task.Map` / `task.Each` | `task::map` |
| 超时错误 | `timeout:` 秒数 | `*task.TimeoutError` | `task::TimedOut` |
| 超时响应 | 终止任务 | `504` | `504` |
| 后台执行 | `Concurrency::defer()` | `r.Background` | `task::background` |
| 可取消暂停 | 无 | `task.Sleep` | `task::sleep` |
| 阻塞工作 | 进程天然隔离 | 交队列或进程 | `task::spawn_blocking` |

心智锚点：PHP 的并发是「跨进程」，靠序列化搬运闭包。
Go 的并发是「goroutine + context」，官方建议优先用 `task` 而不是裸 `go`。
Rust 的并发是「Tokio future」，官方建议优先用 `laravel::task` 而不是 `tokio::spawn`。

来源：[PHP 并发](https://laravel.com/php/docs/concurrency) · [Go 任务](https://laravel.com/go/docs/tasks) · [Rust 任务](https://laravel.com/rust/docs/tasks)

## 1. 并发的载体 {#carrier}

三家的载体不同。
PHP 把闭包序列化，派发给隐藏的 Artisan 命令。
子进程反序列化并调用闭包，再把结果序列化回父进程。[PHP 工作原理](https://laravel.com/php/docs/concurrency#how-it-works)
Go 给每个函数一个 goroutine。
函数收到一个 `ctx`，携带 application、登录用户和 trace 信息。[Go 任务](https://laravel.com/go/docs/tasks)
Rust 在当前 Tokio runtime 上跑 future。
这些宏和函数会传播 application 的 context 与 tracing span。[Rust 任务](https://laravel.com/rust/docs/tasks)

::: code-group

```php [PHP]
use Illuminate\Support\Facades\Concurrency;
use Illuminate\Support\Facades\DB;

[$userCount, $orderCount] = Concurrency::run([
    fn () => DB::table('users')->count(),
    fn () => DB::table('orders')->count(),
]);
```

```go [Go]
package dashboard

import (
    "context"

    "go.laravel.com/db"
    "go.laravel.com/task"
    "go.laravel.com/web"
)

func Show(r *web.Request) *web.Response {
    var users, orders int

    err := task.Run(r,
        func(ctx context.Context) (err error) {
            users, err = db.Table("users").Count(ctx)
            return err
        },
        func(ctx context.Context) (err error) {
            orders, err = db.Table("orders").Count(ctx)
            return err
        },
    )
    if err != nil {
        return web.Fail(err)
    }

    return web.JSON(map[string]int{"users": users, "orders": orders})
}
```

```rust [Rust]
use laravel::db;
use laravel::prelude::*;
use laravel::task;
use serde_json::json;

pub async fn show() -> laravel::Result<Json<serde_json::Value>> {
    let (users, orders) = task::try_join!(
        db::table("users").count(),
        db::table("orders").count(),
    )?;

    Ok(Json(json!({ "users": users, "orders": orders })))
}
```

:::

Go 的函数要把参数 `ctx` 传给内部工作，不要继续用 `r`。[Go 任务](https://laravel.com/go/docs/tasks)
Rust 给宏传 future 时不要 `.await`，宏会代为 await。[Rust 任务](https://laravel.com/rust/docs/tasks)
Go 的函数 panic 会变成错误返回，对应 `500` 响应。
Rust 的 panic 在 await handle 时变成错误。

来源：[PHP 运行并发任务](https://laravel.com/php/docs/concurrency#running-concurrent-tasks) · [Go 并发运行](https://laravel.com/go/docs/tasks) · [Rust 并发运行](https://laravel.com/rust/docs/tasks)

## 2. 收集结果 {#collect}

### 2.1 全部完成与命名结果 {#collect-all}

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 全部完成 | `Concurrency::run()` | `task.Run` | `task::try_join!` |
| 两个返回值 | 位置解构 | `task.Both` | 元组解构 |
| 动态集合 | 数组遍历 | `task.NewGroup` + `g.Go` + `g.Wait` | 循环里建 future |
| 命名 | 关联数组 key | 外层变量 | 外层变量 |

PHP 传关联数组，结果用同名 key 取回。[PHP 命名结果](https://laravel.com/php/docs/concurrency#named-results)
Go 的 `task.Both` 省掉外层声明变量。[Go 任务](https://laravel.com/go/docs/tasks)
Rust 不带 `Result` 的 future 改用 `task::join!`。[Rust 任务](https://laravel.com/rust/docs/tasks)

::: code-group

```php [PHP]
$results = Concurrency::run([
    'users' => fn () => DB::table('users')->count(),
    'orders' => fn () => DB::table('orders')->count(),
]);

$userCount = $results['users'];
$orderCount = $results['orders'];
```

```go [Go]
users, orders, err := task.Both(r,
    func(ctx context.Context) (int, error) {
        return db.Table("users").Count(ctx)
    },
    func(ctx context.Context) (int, error) {
        return db.Table("orders").Count(ctx)
    },
)
if err != nil {
    return web.Fail(err)
}
```

```rust [Rust]
let (users, orders) = task::try_join!(
    db::table("users").count(),
    db::table("orders").count(),
)?;

// 不带 Result 的 future 改用 task::join!
let (a, b) = task::join!(first(), second());
```

:::

来源：[PHP 命名结果](https://laravel.com/php/docs/concurrency#named-results) · [Go 任务](https://laravel.com/go/docs/tasks) · [Rust 任务](https://laravel.com/rust/docs/tasks)

### 2.2 竞速取首个 {#collect-first}

Go 用 `task.First`。
第一个返回的函数获胜，即使它返回错误。
获胜后其它函数的 context 被结束，结果被丢弃。[Go 任务](https://laravel.com/go/docs/tasks)
Rust 用 `task::select!`。
胜出分支执行，其余 future 被 drop 取消。[Rust 任务](https://laravel.com/rust/docs/tasks)
PHP 没有竞速 API。
PHP 的 `process` 驱动会等所有任务返回。

::: code-group

```php [PHP]
// 该实现暂无对应能力：Concurrency 只有 run / defer
// 想要竞速只能用队列或进程自己实现
[$rate] = Concurrency::run([
    fn () => Http::get('https://rates.example.com/latest')->json(),
]);
```

```go [Go]
res, err := task.First(r,
    func(ctx context.Context) (*httpclient.Response, error) {
        return httpclient.Get(ctx, "https://rates.example.com/latest")
    },
    func(ctx context.Context) (*httpclient.Response, error) {
        return httpclient.Get(ctx, "https://backup-rates.example.com/latest")
    },
)
```

```rust [Rust]
let response = task::select! {
    response = client::get("https://rates.example.com/latest") => response?,
    response = client::get("https://backup-rates.example.com/latest") => response?,
};
```

:::

来源：[Go 任务](https://laravel.com/go/docs/tasks) · [Rust 任务](https://laravel.com/rust/docs/tasks)

## 3. 限制并发数 {#limit}

处理一批 item，又不能同时打满上游 API 时，用限量并发。
PHP 没有这个 API，并发度由驱动和进程数决定。
Go 用 `task.Map` 或 `task.Each`。
Rust 用 `task::map`。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 带返回值 | 无 | `task.Map` | `task::map` |
| 不带返回值 | 无 | `task.Each` | 循环 + `try_join!` |
| 结果顺序 | 无 | 按输入顺序 | 按输入顺序 |
| 出错行为 | 无 | 停止启动新调用 | drop 其余 future |

`task.Map` 的 `responses[0]` 永远对应第一个输入。[Go 任务](https://laravel.com/go/docs/tasks)
`task::map` 同样按输入顺序返回。[Rust 任务](https://laravel.com/rust/docs/tasks)

::: code-group

```php [PHP]
// 该实现暂无对应能力：Concurrency 不提供限流并发
// 只能把 item 分批，逐批调用 Concurrency::run
foreach (array_chunk($orgs, 5) as $chunk) {
    Concurrency::run(array_map(
        fn (string $org) => fn () => fetchProfile($org),
        $chunk,
    ));
}
```

```go [Go]
responses, err := task.Map(
    r,
    orgs,
    5,
    func(ctx context.Context, org string) (*httpclient.Response, error) {
        return httpclient.URLParameters("org", org).
            Get(ctx, "https://api.github.com/orgs/{org}")
    },
)
```

```rust [Rust]
let profiles = task::map(orgs, 5, async |org| {
    client::get("https://api.github.com/orgs/{org}")
        .url_parameters([("org", org)])
        .await?
        .json::<Value>()
})
.await?;
```

:::

来源：[Go 任务](https://laravel.com/go/docs/tasks) · [Rust 任务](https://laravel.com/rust/docs/tasks)

## 4. 取消、超时与暂停 {#timeout}

Go 用 `task.Timeout`，超时返回 `*task.TimeoutError`。
handler 因它失败时响应 `504 Gateway Timeout`。[Go 任务](https://laravel.com/go/docs/tasks)
Rust 用 `task::timeout`，超时返回 `task::TimedOut`。
它同样渲染成 `504 Gateway Timeout`。[Rust 任务](https://laravel.com/rust/docs/tasks)
PHP 在 `run` 上传 `timeout:`，单位秒，或传 `seconds(30)`。[PHP 任务超时](https://laravel.com/php/docs/concurrency#task-timeouts)
PHP 的超时只对 `process` 驱动有效。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 超时 API | `timeout:` | `task.Timeout` | `task::timeout` |
| 超时类型 | 无专门类型 | `*task.TimeoutError` | `task::TimedOut` |
| 解包层数 | 无 | 单层 | 双层 `??` |
| 暂停 API | 无 | `task.Sleep` | `task::sleep` |
| 暂停可取消 | 无 | context 结束即返回 | 仍让其它请求运行 |

::: code-group

```php [PHP]
use function Illuminate\Support\seconds;

[$userCount, $orderCount] = Concurrency::run([
    fn () => DB::table('users')->count(),
    fn () => DB::table('orders')->count(),
], timeout: seconds(30));

// 指定驱动
$results = Concurrency::driver('fork')->run([
    fn () => DB::table('users')->count(),
]);
```

```go [Go]
res, err := task.Timeout(r, 3*time.Second,
    func(ctx context.Context) (*httpclient.Response, error) {
        return httpclient.Get(ctx, "https://rates.example.com/latest")
    },
)
if _, ok := errors.AsType[*task.TimeoutError](err); ok {
    // 超时，改从缓存读
}
if err != nil {
    return web.Fail(err)
}

if err := task.Sleep(ctx, 500*time.Millisecond); err != nil {
    return err
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::task;

let response = task::timeout(
    3.seconds(),
    client::get("https://rates.example.com/latest"),
)
.await??;

task::sleep(500.milliseconds()).await;
```

:::

来源：[PHP 任务超时](https://laravel.com/php/docs/concurrency#task-timeouts) · [Go 任务](https://laravel.com/go/docs/tasks) · [Rust 任务](https://laravel.com/rust/docs/tasks)

## 5. 后台工作 {#background}

用户不需要等结果时，把工作丢到后台。
PHP 用 `Concurrency::defer()`，闭包在响应发出后并发执行。[PHP 延迟并发任务](https://laravel.com/php/docs/concurrency#deferring-concurrent-tasks)
Go 用 `r.Background`。
它的 context 带 application，但不带请求的取消和事务。[Go 任务](https://laravel.com/go/docs/tasks)
Rust 用 `task::background`。
它返回 `laravel::Result<()>`，错误按 handler 的规则上报。[Rust 任务](https://laravel.com/rust/docs/tasks)

三家都强调后台工作不是队列替代品。
失败不重试，进程崩溃会丢未完工作。

::: code-group

```php [PHP]
use App\Services\Metrics;
use Illuminate\Support\Facades\Concurrency;

Concurrency::defer([
    fn () => Metrics::report('users'),
    fn () => Metrics::report('orders'),
]);
```

```go [Go]
func Ship(r *web.Request) *web.Response {
    id, err := r.PathInt("order")
    if err != nil {
        return web.Abort(http.StatusNotFound)
    }

    // 标记订单已发货

    r.Background(func(ctx context.Context) error {
        _, err := httpclient.JSON(map[string]int64{"order_id": id}).
            EnsureSuccessful().
            Post(ctx, "https://example.com/webhooks/shipped")

        return err
    })

    return web.Back()
}
```

```rust [Rust]
use laravel::http::client;
use laravel::prelude::*;
use laravel::task;
use serde_json::json;

pub async fn ship(Params(id): Params<u64>) -> laravel::Result<Redirect> {
    task::background(async move {
        client::post("https://example.com/webhooks/shipped")
            .json(json!({ "order_id": id }))
            .ensure_successful()
            .await?;

        Ok(())
    })?;

    Ok(Redirect::back())
}
```

:::

启动后台工作前先读请求里要用的数据。
handler 返回后，request body 和 uploads 就没了。

来源：[PHP 延迟并发任务](https://laravel.com/php/docs/concurrency#deferring-concurrent-tasks) · [Go 任务](https://laravel.com/go/docs/tasks) · [Rust 任务](https://laravel.com/rust/docs/tasks)

## 6. 先启动后收集 {#spawn}

有时要先启动一项工作，做别的事，再回头收结果。
Go 用 `task.Go`，返回 `*task.Task`，之后 `.Wait()`。
Rust 用 `task::spawn`，返回 handle，之后 await。
PHP 没有惰性句柄，`run` 会阻塞到全部完成。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 启动 | 无 | `task.Go` | `task::spawn` |
| 收集 | 无 | `.Wait()` | `.await??` |
| 阻塞工作 | 无 | 交进程 | `task::spawn_blocking` |
| 错误自动上报 | 无 | 否 | 否 |

`task::spawn_blocking` 把 CPU 密集或同步库丢到专用线程池。[Rust 任务](https://laravel.com/rust/docs/tasks)
数据库查询和 HTTP 客户端本身是异步的，不需要它。

::: code-group

```php [PHP]
// 该实现暂无对应能力：没有先启动后收集的句柄
// 用 defer 只能等到响应后执行，不能在响应内收集
[$orders] = Concurrency::run([
    fn () => DB::table('orders')->count(),
]);
$users = DB::table('users')->count();
```

```go [Go]
func Show(r *web.Request) *web.Response {
    orders := task.Go(r, db.Table("orders").Count)

    users, err := db.Table("users").Count(r)
    if err != nil {
        return web.Fail(err)
    }

    orderCount, err := orders.Wait()
    if err != nil {
        return web.Fail(err)
    }

    return web.JSON(map[string]int{"users": users, "orders": orderCount})
}
```

```rust [Rust]
let orders = task::spawn(async { db::table("orders").count().await });

let users = db::table("users").count().await?;
let orders = orders.await??;

let csv = task::spawn_blocking(move || String::from("id,total\n1,100\n")).await?;
```

:::

来源：[Go 任务](https://laravel.com/go/docs/tasks) · [Rust 任务](https://laravel.com/rust/docs/tasks)

## 7. 迁移要点速查 {#concurrency-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 从子进程换成 goroutine 或 Tokio task | [§1](#carrier) |
| 每个工作函数要收 `ctx` | [§1](#carrier) |
| 命名结果改成位置或元组解构 | [§2.1](#collect-all) |
| 竞速用 `task.First` 或 `task::select!` | [§2.2](#collect-first) |
| 限量并发用 `task.Map` 或 `task::map` | [§3](#limit) |
| `timeout:` 换成专门的超时 API | [§4](#timeout) |
| `defer` 换成 `Background` 或 `background` | [§5](#background) |
| 惰性句柄用 `task.Go` 或 `task::spawn` | [§6](#spawn) |
