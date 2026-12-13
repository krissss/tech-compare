# 事件（Events）

## 0. 一句话结论

三家都用事件把「动作」和「副作用」解耦。
差别在四处：

- 事件和监听器长成什么
- 派发叫什么
- 怎么注册监听器
- 监听器怎么进队列

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 事件形态 | `class` + 三个 trait | 普通 `struct` | `#[derive(Event)]` struct |
| 监听器形态 | `handle(Event $e)` 方法 | `func(ctx, e) error` | `#[listener]` async 函数 |
| 派发 | `OrderShipped::dispatch($order)` | `event.Dispatch(ctx, evt)` | `evt.dispatch().await?` |
| 注册 | 扫描 `Listeners/` 目录或用 `Event::listen` | `listeners.All` 列表 + `laravel.Listen` | `#[listener]` 标记或 `events.listen` |
| 失败语义 | 监听器返回 `false` 停止传播 | 返回 `error` 停止后续 | 返回 `Err` 停止后续 |
| 进队列 | 监听器实现 `ShouldQueue` | `laravel.ListenQueued` + job 结构 | `#[listener(queued)]` + `Queueable` |
| 事务默认 | 事件立即派发 | 等最外层事务提交 | 等最外层事务提交 |
| 测试 | `Event::fake()` | `eventtest.New` | `event::fake()` |

心智锚点：事件是「装数据的盒子」，监听器是「签收函数」。
PHP 靠目录扫描和 trait，Go 靠显式列表和 `ctx`，Rust 靠 derive 和属性宏。
把 `event.Dispatch(ctx, evt)` 记成 `evt.dispatch().await` 就走对了一半。

来源：[PHP 事件](https://laravel.com/php/docs/events) · [Go 事件](https://laravel.com/go/docs/events) · [Rust 事件](https://laravel.com/rust/docs/events)

## 1. 定义事件与监听器 {#events-define}

### 1.1 事件就是数据容器 {#event-class}

::: code-group

```php [PHP]
<?php

namespace App\Events;

use App\Models\Order;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class OrderShipped
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public Order $order,
    ) {}
}
```

```go [Go]
// events/order_placed.go
package events

type OrderPlaced struct {
    OrderID int64
    Email   string
    Total   int64
}
```

```rust [Rust]
// src/events/order_placed.rs
use laravel::event::Event;

#[derive(Event)]
pub struct OrderPlaced {
    pub order_id: i64,
    pub email: String,
    pub total: i64,
}
```

:::

PHP 的事件类没有逻辑，只持有模型实例。
`SerializesModels` 让事件在序列化时优雅处理 Eloquent 模型。
Go 与 Rust 的事件不需要方法或 tag。
Go 约定把监听器需要的 ID 和值复制进事件，不放 `*web.Request`。
Rust 约定存 owned 值，用 `String` 而不是 `&str`。

来源：[PHP 定义事件](https://laravel.com/php/docs/events#defining-events) · [Go 定义事件](https://laravel.com/go/docs/events#defining-events) · [Rust 定义事件](https://laravel.com/rust/docs/events#defining-events)

### 1.2 监听器是处理函数 {#listener-class}

::: code-group

```php [PHP]
<?php

namespace App\Listeners;

use App\Events\OrderShipped;

class SendShipmentNotification
{
    public function handle(OrderShipped $event): void
    {
        // 通过 $event->order 访问订单
    }
}
```

```go [Go]
// listeners/send_receipt.go
package listeners

import (
    "context"

    "go.laravel.com/mail"

    "app/events"
    "app/mails"
)

func SendReceipt(ctx context.Context, e events.OrderPlaced) error {
    receipt := mails.OrderReceipt{OrderID: e.OrderID}
    return mail.To(mail.Addr(e.Email)).Send(ctx, receipt)
}
```

```rust [Rust]
// src/listeners/send_receipt.rs
use laravel::event::{Event, listener};
use laravel::mail;

use crate::events::OrderPlaced;
use crate::mail::OrderReceipt;

#[listener]
pub async fn send_receipt(event: Event<OrderPlaced>) -> laravel::Result<()> {
    mail::to(&event.email)
        .send(OrderReceipt { order_id: event.order_id })
        .await?;

    Ok(())
}
```

:::

PHP 的监听器构造函数可类型提示依赖，由容器自动注入。
Go 的监听器通过 `ctx` 访问数据库、配置与服务。
Rust 的监听器在事件参数之后可加 `Inject<T>`、`Section<T>` 等注入参数。
PHP 监听器的 `handle` 返回 `false` 可停止事件继续传播。

来源：[PHP 定义监听器](https://laravel.com/php/docs/events#defining-listeners) · [Go 定义监听器](https://laravel.com/go/docs/events#defining-listeners) · [Rust 定义监听器](https://laravel.com/rust/docs/events#defining-listeners)

## 2. 派发事件 {#events-dispatch}

### 2.1 同步派发 {#dispatch-basic}

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use App\Events\OrderShipped;
use App\Models\Order;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class OrderShipmentController extends Controller
{
    public function store(Request $request): RedirectResponse
    {
        $order = Order::findOrFail($request->order_id);

        OrderShipped::dispatch($order);
        OrderShipped::dispatchIf($condition, $order);
        OrderShipped::dispatchUnless($condition, $order);

        return redirect('/orders');
    }
}
```

```go [Go]
// store/orders.go
func PlaceOrder(ctx context.Context, customer models.User, total int64) (models.Order, error) {
    order := models.Order{UserID: customer.ID, Total: total}
    if err := model.Create(ctx, &order); err != nil {
        return models.Order{}, err
    }

    err := event.Dispatch(ctx, events.OrderPlaced{
        OrderID: order.ID,
        Email:   customer.Email,
        Total:   total,
    })

    return order, err
}
```

```rust [Rust]
use laravel::model::create;

use crate::events::OrderPlaced;
use crate::models::{Order, User};

pub async fn place_order(user: &User, total: i64) -> laravel::Result<Order> {
    let order = create!(Order { user_id: user.id, total }).await?;

    OrderPlaced {
        order_id: order.id,
        email: user.email.clone(),
        total,
    }
    .dispatch()
    .await?;

    Ok(order)
}
```

:::

三家都按顺序跑完所有监听器才返回。
某个监听器报错时，后面的监听器不跑，`Dispatch` / `dispatch` 返回该错误。
Go 用 `laravel.Report(ctx, err)` 上报错误但不让请求失败。
Rust 用 `laravel::report(error)` 达到同样效果。

来源：[PHP 派发事件](https://laravel.com/php/docs/events#dispatching-events) · [Go 派发事件](https://laravel.com/go/docs/events#dispatching-events) · [Rust 派发事件](https://laravel.com/rust/docs/events#dispatching-events)

### 2.2 事务中的派发 {#dispatch-transaction}

事务里派发的事件，三家默认时机不同。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 默认 | 立即派发 | 等事务提交 | 等事务提交 |
| 改时机 | 事件实现 `ShouldDispatchAfterCommit` | 监听器用 `ListenAtDispatch` | 监听器用 `#[listener(at_dispatch)]` |
| 回滚 | 事件已发出 | 丢弃 pending 事件 | 丢弃 pending 事件 |

Go 在 `db.Transaction` 里 `Dispatch` 立即返回 `nil`，把事件留到提交。
Rust 事务内 `dispatch` 延迟到提交，提交后失败由 `db::transaction` 返回 `AfterCommitError`。
需要在事务内立即运行的监听器，Go 用 `laravel.ListenAtDispatch`，Rust 用 `#[listener(at_dispatch)]`。

```go
var All = []laravel.Listener{
    laravel.ListenAtDispatch(ReserveStock),
    laravel.ListenQueued(QueueReceipt),
}
```

来源：[PHP 事务后派发](https://laravel.com/php/docs/events#dispatching-events-after-database-transactions) · [Go 事务中的事件](https://laravel.com/go/docs/events#database-transactions) · [Rust 事务中的事件](https://laravel.com/rust/docs/events#database-transactions)

### 2.3 后台派发 {#dispatch-background}

调用方不等监听器完成时，Go 与 Rust 提供后台派发。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| API | 用队列监听器 | `laravel.Background` | `dispatch_background` |
| 运行位置 | queue worker | 独立 goroutine | 当前进程后台 task |
| 崩溃后 | 可重试 | 丢失，不重试 | 丢失，不重试 |

后台工作只在内存里，崩溃或重启会丢。
必须可靠完成的工作要用队列监听器。

```go
placed := events.OrderPlaced{OrderID: order.ID, Email: customer.Email, Total: total}

laravel.Background(ctx, func(ctx context.Context) error {
    return event.Dispatch(ctx, placed)
})
```

来源：[Go 后台派发](https://laravel.com/go/docs/events#dispatching-in-the-background) · [Rust 后台派发](https://laravel.com/rust/docs/events#background-dispatch)

## 3. 注册与发现 {#events-register}

监听器要先注册才会运行。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 自动发现 | 扫描 `Listeners/` 目录 | 无，手写列表 | 扫描 `app` crate 的 `#[listener]` |
| 显式注册 | `Event::listen(...)` | `listeners.All` + `laravel.Listen` | `events.listen(...)` |
| 从签名推断 | 从 `handle` 的类型提示 | `laravel.Listen` 从第二参数 | 从 `Event<T>` 第一参数 |
| 包内注册 | 服务提供者的 `boot` | `app.Listeners(...)` | `app.events().listen(..)` |
| 生产缓存 | `event:cache` / `optimize` | 无 | 无 |

PHP 扫描目录写在 `bootstrap/app.php` 的 `withEvents(discover: [...])`。
Go 的 `All` 列表由 `bootstrap.Options` 传给应用，顺序即执行顺序。
Rust 的 `#[listener]` 函数要 `pub`，且所在 module 要在 `lib.rs` 声明。

::: code-group

```php [PHP]
<?php

use App\Events\PodcastProcessed;
use App\Listeners\SendPodcastNotification;
use Illuminate\Support\Facades\Event;

public function boot(): void
{
    Event::listen(
        PodcastProcessed::class,
        SendPodcastNotification::class,
    );

    Event::listen(function (PodcastProcessed $event) {
        // 闭包监听器
    });

    Event::listen('event.*', function (string $eventName, array $data) {
        // 通配符监听器
    });
}
```

```go [Go]
// listeners/listeners.go
package listeners

import laravel "go.laravel.com"

var All = []laravel.Listener{
    laravel.Listen(SendReceipt),
    laravel.Listen(RecordAuditEntry),
    laravel.ListenQueued(QueueReceipt),
    laravel.ListenAtDispatch(ReserveStock),
}
```

```rust [Rust]
use laravel::event::Event;

Application::configure()
    .with_events(|events, _config| {
        events.listen(async |event: Event<OrderPlaced>| {
            tracing::info!(order_id = event.order_id, "Order placed");
        });
    })
```

:::

PHP 用 union type 在一个监听器里监听多个事件。
Go 让监听器的事件参数是接口，即可接收所有实现该接口的事件。
Go 的 `func(ctx, e any)` 接收所有事件。
Rust 不要把 `#[listener]` 函数再传给 `events.listen`，否则会执行两次。

来源：[PHP 注册事件](https://laravel.com/php/docs/events#registering-events-and-listeners) · [Go 注册监听器](https://laravel.com/go/docs/events#registering-listeners) · [Rust 注册监听器](https://laravel.com/rust/docs/events#registering-listeners)

## 4. 队列监听器 {#events-queued}

慢监听器（发邮件、调外部服务）应丢进队列。
三家做法一致：让监听器变成可序列化的数据 + 一个 `Handle`。

### 4.1 定义入队监听器 {#queued-define}

::: code-group

```php [PHP]
<?php

namespace App\Listeners;

use App\Events\OrderShipped;
use Illuminate\Contracts\Queue\ShouldQueue;

class SendShipmentNotification implements ShouldQueue
{
    public function handle(OrderShipped $event): void
    {
        // 由 worker 执行
    }

    public function shouldQueue(OrderShipped $event): bool
    {
        return $event->order->subtotal >= 5000;
    }
}
```

```go [Go]
// listeners/send_receipt.go
type SendReceipt struct {
    OrderID int64
    Email   string
}

func QueueReceipt(e events.OrderPlaced) SendReceipt {
    return SendReceipt{OrderID: e.OrderID, Email: e.Email}
}

func (j SendReceipt) Handle(ctx context.Context) error {
    return mail.To(mail.Addr(j.Email)).Send(ctx, mails.OrderReceipt{OrderID: j.OrderID})
}
```

```rust [Rust]
use laravel::event::{Event, listener};
use laravel::queue::Queueable;

#[derive(Event, Queueable)]
pub struct OrderPlaced {
    pub order_id: i64,
    pub email: String,
    pub total: i64,
}

#[listener(queued)]
pub async fn send_receipt(event: Event<OrderPlaced>) -> laravel::Result<()> {
    // 由 worker 执行
    Ok(())
}
```

:::

PHP 靠 `ShouldQueue` 接口让监听器自动入队。
Go 把监听器拆成 job 结构和一个从事件构造 job 的函数，再用 `laravel.ListenQueued` 注册。
Rust 让事件同时派生 `Queueable`，再用 `#[listener(queued)]` 标记。
非入队的监听器仍在派发过程中同步运行。

来源：[PHP 队列监听器](https://laravel.com/php/docs/events#queued-event-listeners) · [Go 队列监听器](https://laravel.com/go/docs/events#queued-listeners) · [Rust 队列监听器](https://laravel.com/rust/docs/events#queued-listeners)

### 4.2 队列选项与失败清理 {#queued-options}

::: code-group

```php [PHP]
<?php

use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Queue\Attributes\Connection;
use Illuminate\Queue\Attributes\Delay;
use Illuminate\Queue\Attributes\Queue;

#[Connection('sqs')]
#[Queue('listeners')]
#[Delay(60)]
class SendShipmentNotification implements ShouldQueue
{
    // ...
}
```

```go [Go]
func (SendReceipt) JobOptions() queue.Options {
    return queue.Options{
        Queue:   "emails",
        Tries:   3,
        Backoff: []time.Duration{time.Minute},
    }
}
```

```rust [Rust]
#[listener(
    queued,
    connection = "redis",
    queue = "emails",
    delay = 10.minutes(),
    tries = 3,
    backoff = 1.minutes(),
)]
pub async fn send_receipt(event: Event<OrderPlaced>) -> laravel::Result<()> {
    todo!()
}
```

:::

PHP 用 attributes 或 `viaConnection` / `viaQueue` / `withDelay` 方法。
Go 用 `JobOptions` 方法，注册时还能接 `.Connection(...)` 和 `.Delay(...)`。
Rust 把选项写进 `#[listener(queued, ...)]`。
PHP 可用 `ShouldBeEncrypted` 加密队列数据，可用 `ShouldBeUnique` 做唯一监听器。
Go 的失败清理写在 job 的 `Failed(ctx, err)` 方法。
Rust 的失败清理写在 listener struct 的 `failed` hook。

来源：[PHP 队列选项](https://laravel.com/php/docs/events#customizing-the-queue-connection-queue-name) · [Go 队列选项](https://laravel.com/go/docs/events#queue-options) · [Rust 队列选项](https://laravel.com/rust/docs/events#queue-options)

## 5. 事件测试 {#events-test}

测试派发方时，用 fake 只记录事件、不跑监听器。

::: code-group

```php [PHP]
<?php

use App\Events\OrderFailedToShip;
use App\Events\OrderShipped;
use Illuminate\Support\Facades\Event;

Event::fake();

Event::assertDispatched(OrderShipped::class);
Event::assertDispatched(OrderShipped::class, 2);
Event::assertNotDispatched(OrderFailedToShip::class);
Event::assertNothingDispatched();
```

```go [Go]
func TestPlacingAnOrderDispatchesAnEvent(t *testing.T) {
    client := tests.New(t)
    dispatched := eventtest.New(client)

    client.PostJSON("/api/orders", map[string]any{"total": 2500}).AssertCreated()

    dispatched.AssertDispatched[events.OrderPlaced]()
    dispatched.AssertDispatchedTimes[events.OrderPlaced](1)
}
```

```rust [Rust]
use laravel::event;
use laravel::testing::prelude::*;

use app::events::OrderPlaced;

#[laravel::test]
async fn placing_an_order_dispatches_an_event(app: Application) -> laravel::Result<()> {
    let events = event::fake();

    events.assert_dispatched::<OrderPlaced>();
    events.assert_dispatched_times::<OrderPlaced>(1);

    Ok(())
}
```

:::

测队列监听器时要单独用 queue fake。
event fake 会挡住监听器，两个 fake 同时装则没有 job 入队。

来源：[PHP 事件测试](https://laravel.com/php/docs/events#testing) · [Go 事件测试](https://laravel.com/go/docs/events#testing-events) · [Rust 事件测试](https://laravel.com/rust/docs/events#testing-events)

## 6. 迁移要点速查 {#events-migration}

| 要点 | 详见 |
| --- | --- |
| 事件类改成 struct 加 derive | [§1.1](#event-class) |
| 监听器方法改成函数或 async 函数 | [§1.2](#listener-class) |
| 派发改成 `Dispatch` / `dispatch().await` | [§2.1](#dispatch-basic) |
| 事务默认时机不同 | [§2.2](#dispatch-transaction) |
| 后台派发只有 Go/Rust 有专门 API | [§2.3](#dispatch-background) |
| 目录扫描改成显式列表或标记 | [§3](#events-register) |
| 队列监听器拆成 job 加构造函数 | [§4.1](#queued-define) |
| 队列选项写成方法或属性参数 | [§4.2](#queued-options) |
| fake 断言的 API 名字 | [§5](#events-test) |
