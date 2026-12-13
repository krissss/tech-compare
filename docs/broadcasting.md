# 广播（Broadcasting）

## 0. 一句话结论

三家都把服务端事件推到 WebSocket 频道，浏览器用 Echo 订阅。
差别在三个地方：

- 广播驱动怎么选
- 事件怎么声明频道
- 频道授权在哪写

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 安装命令 | `install:broadcasting` | 无，内置 client | 无，feature 开关 |
| 驱动 | Reverb / Pusher / Ably / Mercure / log / null | reverb / log / discard | reverb / log / discard |
| 事件声明 | `ShouldBroadcast` + `broadcastOn()` | `BroadcastOn()` 方法 | `#[event(broadcast(...))]` 属性 |
| 频道构造 | `Channel` / `PrivateChannel` / `PresenceChannel` | `broadcast.Public` / `Private` / `Presence` | `public` / `private` / `presence` |
| 载荷来源 | 事件 public 属性 | 事件 JSON tag | 事件 `pub` 字段 |
| 授权文件 | `routes/channels.php` | `routes/channels.go` | `src/routes/channels.rs` |
| 客户端 | `laravel-echo` + `useEcho` | `@laravel/echo-react` | `@laravel/echo-react` |
| 测试 | `Broadcast::fake()` | `broadcasttest.New` | `broadcast::fake()` |

心智锚点：三家的链路一致。
事件声明频道 → 服务端推给 Reverb → 浏览器按频道名订阅。
PHP 的「接口 + 方法」在 Go 变成同名方法，在 Rust 变成属性。

来源：[PHP 广播](https://laravel.com/php/docs/broadcasting) · [Go 广播](https://laravel.com/go/docs/broadcasting) · [Rust 广播](https://laravel.com/rust/docs/broadcasting)

## 1. 驱动与配置 {#driver}

三家都用 `BROADCAST_CONNECTION` 选连接。
PHP 的可选面最宽，Go 与 Rust 只内置三种。[PHP 驱动](https://laravel.com/php/docs/broadcasting#supported-drivers) · [Go 配置](https://laravel.com/go/docs/broadcasting#configuration) · [Rust 配置](https://laravel.com/rust/docs/broadcasting#configuration)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 常用本地值 | `log` | `log` | `log` |
| 真实推送 | `reverb` / `pusher` / `ably` / `mercure` | `reverb` | `reverb` |
| 丢弃 | `null` | `discard` | `discard` |
| 未设置时 | 走默认连接 | `discard` | `discard` |
| 配置文件 | `config/broadcasting.php` | 无，读环境变量 | 无，读环境变量 |
| 本地 server | `reverb:install` | `laravel reverb:start` | `laravel reverb:start` |

私有频道和 presence 频道必须由 Reverb 签名。
用 `log` 或 `discard` 时，这类订阅一律 `403`。[Go 配置](https://laravel.com/go/docs/broadcasting#configuration)
Rust 要先把 `reverb` feature 加进 `Cargo.toml`。[Rust 配置](https://laravel.com/rust/docs/broadcasting#configuration)

::: code-group

```php [PHP]
// php artisan install:broadcasting --reverb
// config/broadcasting.php
'default' => env('BROADCAST_CONNECTION', 'reverb'),

// .env
// BROADCAST_CONNECTION=reverb
// REVERB_APP_ID=my-app
// REVERB_APP_KEY=my-key
// REVERB_APP_SECRET=my-secret
```

```go [Go]
// .env
// BROADCAST_CONNECTION=reverb
// REVERB_APP_ID=my-app
// REVERB_APP_KEY=my-key
// REVERB_APP_SECRET=my-secret
// REVERB_HOST=localhost
// REVERB_PORT=8080
// REVERB_SCHEME=http

// 另开终端
// laravel reverb:start
```

```rust [Rust]
// Cargo.toml
// laravel-rust = { version = "0.1", features = ["database-postgres", "reverb"] }

// .env
// BROADCAST_CONNECTION=reverb
// REVERB_APP_ID=my-app
// REVERB_APP_KEY=my-key
// REVERB_APP_SECRET=my-secret
// REVERB_HOST=localhost
// REVERB_PORT=8080
// REVERB_SCHEME=http
```

:::

`REVERB_APP_SECRET` 只留在服务端，浏览器只拿 app key。

来源：[PHP 快速开始](https://laravel.com/php/docs/broadcasting#quickstart) · [Go 配置](https://laravel.com/go/docs/broadcasting#configuration) · [Rust 配置](https://laravel.com/rust/docs/broadcasting#configuration)

## 2. 定义广播事件 {#event}

三家都先有普通事件，再让它可广播。[PHP 定义广播事件](https://laravel.com/php/docs/broadcasting#defining-broadcast-events) · [Go 广播事件](https://laravel.com/go/docs/broadcasting#broadcasting-events) · [Rust 广播事件](https://laravel.com/rust/docs/broadcasting#broadcasting-events)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 标记 | `implements ShouldBroadcast` | 实现 `BroadcastOn()` | `#[event(broadcast(...))]` |
| 频道方法 | `broadcastOn(): Channel` | `BroadcastOn() []broadcast.Channel` | 属性里写频道 |
| 派发 | `OrderShipped::dispatch(...)` | `event.Dispatch(r, ...)` | `.dispatch().await?` |
| 监听器 | 照常执行 | 照常执行 | 照常执行 |

广播失败不会挡住监听器。
Go 的 `event.Dispatch` 会把广播错误和监听器错误合并返回。[Go 广播事件](https://laravel.com/go/docs/broadcasting#broadcasting-events)

::: code-group

```php [PHP]
<?php

namespace App\Events;

use App\Models\Order;
use Illuminate\Broadcasting\Channel;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class OrderShipped implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(public Order $order) {}

    public function broadcastOn(): Channel
    {
        return new PrivateChannel('orders.'.$this->order->id);
    }
}
```

```go [Go]
package events

import (
    "fmt"

    "go.laravel.com/broadcast"
)

type OrderShipped struct {
    OrderID        int64  `json:"order_id"`
    TrackingNumber string `json:"tracking_number"`
    InternalNote   string `json:"-"`
}

func (e OrderShipped) BroadcastOn() []broadcast.Channel {
    return []broadcast.Channel{broadcast.Private(fmt.Sprintf("orders.%d", e.OrderID))}
}
```

```rust [Rust]
use laravel::event::Event;

#[derive(Event)]
#[event(broadcast(private = "orders.{order_id}"))]
pub struct OrderShipped {
    pub order_id: i64,
    pub tracking_number: String,
    pub(crate) internal_note: String,
}
```

:::

来源：[PHP 定义广播事件](https://laravel.com/php/docs/broadcasting#defining-broadcast-events) · [Go 广播事件](https://laravel.com/go/docs/broadcasting#broadcasting-events) · [Rust 广播事件](https://laravel.com/rust/docs/broadcasting#broadcasting-events)

## 3. 频道类型 {#channel}

三家都有 public、private、presence 三类。[PHP 概念概览](https://laravel.com/php/docs/broadcasting#concept-overview) · [Go 频道](https://laravel.com/go/docs/broadcasting#channels) · [Rust 频道](https://laravel.com/rust/docs/broadcasting#channels)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 公共 | `new Channel('name')` | `broadcast.Public("name")` | `public = "name"` |
| 私有 | `new PrivateChannel('name')` | `broadcast.Private("name")` | `private = "name"` |
| 出席 | `new PresenceChannel('name')` | `broadcast.Presence("name")` | `presence = "name"` |
| 多个频道 | 返回数组 | 返回 slice | 属性里重复写 |
| 占位符 | 无 | 无 | `{field}` |

Go 的频道名只收字母、数字和 `_ - = @ , . ;`，用点分隔片段。[Go 频道](https://laravel.com/go/docs/broadcasting#channels)
Rust 的 `{field}` 会替换成事件同名字段的值，私有字段也能用。[Rust 频道](https://laravel.com/rust/docs/broadcasting#channels)

::: code-group

```php [PHP]
use Illuminate\Broadcasting\Channel;
use Illuminate\Broadcasting\PrivateChannel;

public function broadcastOn(): array
{
    return [
        new PrivateChannel('orders.'.$this->order->id),
        new PrivateChannel('users.'.$this->order->user_id),
        new Channel('shipping'),
    ];
}
```

```go [Go]
func (e OrderShipped) BroadcastOn() []broadcast.Channel {
    return []broadcast.Channel{
        broadcast.Private(fmt.Sprintf("orders.%d", e.OrderID)),
        broadcast.Private(fmt.Sprintf("users.%d", e.UserID)),
        broadcast.Public("shipping"),
    }
}
```

```rust [Rust]
#[derive(Event)]
#[event(broadcast(
    name = "order.shipped",
    private = "orders.{order}",
    private = "users.{user_id}",
    public = "shipping",
))]
pub struct OrderShipped {
    pub order: Order,
    pub user_id: i64,
}
```

:::

来源：[PHP 频道](https://laravel.com/php/docs/broadcasting#defining-broadcast-events) · [Go 频道](https://laravel.com/go/docs/broadcasting#channels) · [Rust 频道](https://laravel.com/rust/docs/broadcasting#channels)

## 4. 载荷 {#payload}

载荷都来自事件的序列化结果。[PHP 载荷](https://laravel.com/php/docs/broadcasting#broadcast-name) · [Go 载荷](https://laravel.com/go/docs/broadcasting#the-payload) · [Rust 载荷](https://laravel.com/rust/docs/broadcasting#the-payload)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 来源 | public 属性 | JSON 编码 | `pub` 字段 |
| 改名 | `broadcastAs()` 是事件名 | `json:"trackingNumber"` | `#[event(rename = "...")]` |
| 排除 | 设 `protected` 或 `private` | `json:"-"` | `#[event(skip)]` 或非 `pub` |
| 必须实现 | 无 | JSON 可编码 | `Serialize` |

同一频道的所有订阅者收到同一份载荷。
只放每个授权订阅者都能看到的数据。

::: code-group

```php [PHP]
class OrderShipped implements ShouldBroadcast
{
    // public 属性会出现在载荷里
    public function __construct(
        public Order $order,
        public string $trackingNumber,
        protected string $internalNote,
    ) {}

    // 改事件名
    public function broadcastAs(): string
    {
        return 'order.shipped';
    }
}
```

```go [Go]
type OrderShipped struct {
    OrderID        int64  `json:"order_id"`
    TrackingNumber string `json:"trackingNumber"`
    Warehouse      string `json:"-"`
    internalNote   string
}
```

```rust [Rust]
#[derive(Event)]
#[event(broadcast(private = "orders.{order_id}"))]
pub struct OrderShipped {
    pub order_id: i64,
    #[event(rename = "trackingNumber")]
    pub tracking_number: String,
    #[event(skip)]
    pub warehouse: String,
    pub(crate) internal_note: String,
}
```

:::

来源：[Go 载荷](https://laravel.com/go/docs/broadcasting#the-payload) · [Rust 载荷](https://laravel.com/rust/docs/broadcasting#the-payload)

## 5. 自定义广播 {#custom}

属性不够灵活时，三家都能自定义载荷、事件名和是否广播。
Go 用可选方法，Rust 用 `Broadcast` trait，PHP 用事件方法。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 自定义载荷 | `broadcastWith()` | `BroadcastWith()` | `broadcast_with()` |
| 事件名 | `broadcastAs()` | `BroadcastAs()` | `broadcast_as()` |
| 条件跳过 | `broadcastWhen()` | `BroadcastWhen()` | `broadcast_when()` |
| 推 Inertia | `broadcastWith()` | `BroadcastProps()` | `broadcast_props()` |

`broadcastWhen` 返回 false 时跳过广播，监听器仍执行。[Go 自定义广播](https://laravel.com/go/docs/broadcasting#custom-broadcasts)
Rust 的 `broadcast_with` 必须返回 JSON object。[Rust 自定义广播](https://laravel.com/rust/docs/broadcasting#custom-broadcasts)

::: code-group

```php [PHP]
class OrderUpdated implements ShouldBroadcast
{
    public function __construct(
        public Order $order,
        public bool $notify,
    ) {}

    public function broadcastOn(): Channel
    {
        return new PrivateChannel('orders.'.$this->order->id);
    }

    public function broadcastWith(): array
    {
        return ['id' => $this->order->id, 'status' => $this->order->status];
    }

    public function broadcastAs(): string
    {
        return 'order.updated';
    }

    public function broadcastWhen(): bool
    {
        return $this->notify;
    }
}
```

```go [Go]
type OrderUpdated struct {
    OrderID int64
    Status  string
    Notify  bool
}

func (e OrderUpdated) BroadcastOn() []broadcast.Channel {
    return []broadcast.Channel{broadcast.Private(fmt.Sprintf("orders.%d", e.OrderID))}
}

func (e OrderUpdated) BroadcastWith() any {
    return map[string]any{"id": e.OrderID, "status": e.Status}
}

func (e OrderUpdated) BroadcastAs() string {
    return "order.updated"
}

func (e OrderUpdated) BroadcastWhen() bool {
    return e.Notify
}
```

```rust [Rust]
use laravel::broadcast::{Broadcast, Channel};
use laravel::event::Event;
use serde_json::{Value, json};

#[derive(Event)]
#[event(broadcast)]
pub struct OrderUpdated {
    pub order_id: i64,
    pub status: String,
    notify: bool,
}

impl Broadcast for OrderUpdated {
    fn broadcast_on(&self) -> laravel::Result<Vec<Channel>> {
        Ok(vec![Channel::private(format!("orders.{}", self.order_id))?])
    }

    fn broadcast_with(&self) -> laravel::Result<Value> {
        Ok(json!({ "id": self.order_id, "status": self.status }))
    }

    fn broadcast_when(&self) -> bool {
        self.notify
    }
}
```

:::

事件名含点号时，在 Echo 监听要加前导点，例如 `.order.updated`。

来源：[Go 自定义广播](https://laravel.com/go/docs/broadcasting#custom-broadcasts) · [Rust 自定义广播](https://laravel.com/rust/docs/broadcasting#custom-broadcasts)

## 6. 一次性广播 {#oneoff}

进度更新这类消息不值得定义事件类，可以直接推频道。
三家都有这条捷径。[Go 一次性广播](https://laravel.com/go/docs/broadcasting#one-off-broadcasts) · [Rust 一次性广播](https://laravel.com/rust/docs/broadcasting#one-off-broadcasts)
一次性广播不派发应用事件，监听器不会执行。

::: code-group

```php [PHP]
// PHP 侧用 Broadcast facade 推到频道
// 事件名含点号时，前端监听要加前导点
Broadcast::channel('exports.'.$exportId, fn ($user) => true);

// 一次性推送通常仍走事件：
// broadcast(new ExportProgress($exportId, 75))->toOthers();
```

```go [Go]
func (j ExportReport) Handle(ctx context.Context) error {
    return broadcast.Send(
        ctx,
        broadcast.Private(fmt.Sprintf("exports.%d", j.ExportID)),
        "export.progress",
        map[string]any{"percent": 75},
    )
}

// SendNow 立即发布，不走队列
// broadcast.OnQueue("exports").Send(...)
```

```rust [Rust]
use serde_json::json;

broadcast::private(format!("exports.{export_id}"))
    .send("export.progress", json!({ "percent": 75 }))
    .await?;

// send_now 立即发布，不走队列
```

:::

载荷都要编码成 JSON object。
事件名 `export.progress` 在 Echo 里写成 `.export.progress`。

来源：[Go 一次性广播](https://laravel.com/go/docs/broadcasting#one-off-broadcasts) · [Rust 一次性广播](https://laravel.com/rust/docs/broadcasting#one-off-broadcasts)

## 7. 频道授权 {#auth}

订阅私有和 presence 频道前，Echo 发授权请求。
三家都落在 `POST /broadcasting/auth`。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 文件 | `routes/channels.php` | `routes/channels.go` | `src/routes/channels.rs` |
| 注册私有 | `Broadcast::channel()` | `channel.Private()` | `channel.private()` |
| 注册出席 | `Broadcast::channel()` | `channel.Presence()` | `channel.presence()` |
| 回调参数 | `User $user, $orderId` | `r, user` | handler 式参数 |
| 私有返回 | `bool` | `(bool, error)` | `bool` |
| 出席返回 | `array` 或 `false` | `*broadcast.Member` | `Option<Member>` |

Rust 用 `Authenticated<User>` 参数自动拒绝游客，返回 `403`。[Rust 授权](https://laravel.com/rust/docs/broadcasting#authorizing-subscriptions)
Go 也会在运行回调前把未登录请求挡成 `403`。[Go 授权](https://laravel.com/go/docs/broadcasting#authorizing-subscriptions)

::: code-group

```php [PHP]
// routes/channels.php
use App\Models\Order;
use App\Models\User;

Broadcast::channel('orders.{orderId}', function (User $user, int $orderId) {
    return $user->id === Order::findOrNew($orderId)->user_id;
});

Broadcast::channel('teams.{teamId}', function (User $user, int $teamId) {
    return [
        'id' => $user->id,
        'name' => $user->name,
    ];
});
```

```go [Go]
// routes/channels.go
package routes

import (
    "strconv"

    "go.laravel.com/broadcast"
    "go.laravel.com/model"
    "go.laravel.com/routing"
    "go.laravel.com/web"

    "app/models"
)

func Channels(channel *routing.Channels) {
    channel.Private("orders.{order}", order)
    channel.Presence("teams.{team}", team)
}

func order(r *web.Request, user *models.User) (bool, error) {
    o, err := model.FromRoute[models.Order](r, "order")
    if err != nil {
        return false, err
    }
    return o.UserID == user.ID, nil
}

func team(r *web.Request, user *models.User) (*broadcast.Member, error) {
    if strconv.FormatInt(user.TeamID, 10) != r.PathValue("team") {
        return nil, nil
    }
    return &broadcast.Member{
        ID:   strconv.FormatInt(user.ID, 10),
        Info: map[string]any{"id": user.ID, "name": user.Name},
    }, nil
}
```

```rust [Rust]
// src/routes/channels.rs
use laravel::broadcast::{Channels, Member};
use laravel::prelude::*;
use serde_json::json;

use crate::models::{Order, User};

pub fn routes(channel: &mut Channels) {
    channel.private("orders.{order}", order);
    channel.presence("teams.{team}", team);
}

async fn order(order: Order, user: Authenticated<User>) -> bool {
    order.user_id == user.id
}

async fn team(
    Params(team): Params<i64>,
    user: Authenticated<User>,
) -> laravel::Result<Option<Member>> {
    if user.team_id != team {
        return Ok(None);
    }
    Ok(Some(Member::new(
        user.id.to_string(),
        json!({ "id": user.id, "name": user.name }),
    )?))
}
```

:::

模式里的每个占位符只匹配一个点分段。
浏览器不能订阅未注册的私有或出席频道。

来源：[PHP 授权频道](https://laravel.com/php/docs/broadcasting#authorizing-channels) · [Go 授权](https://laravel.com/go/docs/broadcasting#authorizing-subscriptions) · [Rust 授权](https://laravel.com/rust/docs/broadcasting#authorizing-subscriptions)

## 8. 客户端订阅 {#client}

三家前端都用 `@laravel/echo-react` 的 hook。
Go 与 Rust 的配置完全一致。
PHP 也能用 `laravel-echo` 的 `useEcho`。

```tsx
import { configureEcho } from '@laravel/echo-react';

configureEcho({
    broadcaster: 'reverb',
    namespace: false,
});
```

`namespace: false` 关掉默认的 `App.Events` 前缀。
Go 与 Rust 的事件不带这个前缀。[Go 安装 Echo](https://laravel.com/go/docs/broadcasting#installing-echo) · [Rust 安装 Echo](https://laravel.com/rust/docs/broadcasting#installing-echo)

| hook | 用途 |
| --- | --- |
| `useEcho` | 私有频道 |
| `useEchoPublic` | 公共频道 |
| `useEchoPresence` | 出席频道 |
| `useConnectionStatus` | 连接状态 |

```tsx
import { useEcho } from '@laravel/echo-react';

useEcho(`orders.${order.id}`, 'OrderShipped', (event) => {
    console.log(event.tracking_number);
});
```

Echo 默认把事件名里的点转成反斜杠。
自定义名字含点时要加前导点，例如 `'.order.shipped'`。

来源：[Go 监听事件](https://laravel.com/go/docs/broadcasting#listening-for-events) · [Rust 监听事件](https://laravel.com/rust/docs/broadcasting#listening-for-events)

## 9. 分发选项与事务 {#dispatch}

触发动作的那个浏览器常常已有最新状态，可以排除它。
三家都靠请求头 `X-Socket-ID` 排除当前标签页。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 排除当前页 | `->toOthers()` | `broadcast.ToOthers(r)` | `broadcast::event(...).to_others()` |
| 排除指定 socket | 无 | `broadcast.ExceptSocket` | `except_socket(id)` |
| 指定连接 | 无 | `BroadcastVia` | `via(name)` |
| 指定队列 | 无 | `BroadcastQueue` | `on_queue(name)` |
| 立即发布 | Mercure 默认同步 | `BroadcastNow` | 属性 `immediately` |

广播默认走队列，Reverb 临时不可达时 job 自动重试。[Go 队列与事务](https://laravel.com/go/docs/broadcasting#queues-and-transactions)
数据库事务里的广播会等最外层提交，回滚则丢弃。[Rust 队列与事务](https://laravel.com/rust/docs/broadcasting#queues-and-transactions)

::: code-group

```php [PHP]
// 用 toOthers 排除当前 socket
// broadcast(new OrderShipped($order))->toOthers();

// Mercure 默认同步，要改走队列：
// MERCURE_ASYNC=true
```

```go [Go]
err := event.Dispatch(broadcast.ToOthers(r), events.OrderShipped{
    OrderID:        42,
    TrackingNumber: "TRACK-123",
    InternalNote:   "Packed by warehouse B",
})

// 事件里指定队列
func (OrderShipped) BroadcastQueue() (connection, queue string) {
    return "", "broadcasts"
}
```

```rust [Rust]
use laravel::broadcast;

broadcast::event(OrderShipped {
    order_id: 42,
    tracking_number: "TRACK-123".into(),
    internal_note: "Packed by warehouse B".into(),
})
.to_others()
.await?;

// 立即发布
// #[event(broadcast(public = "orders", immediately))]
```

:::

多数应用应留在队列上，避免 Reverb 故障影响进来的请求。

来源：[Go Dispatch options](https://laravel.com/go/docs/broadcasting#dispatch-options) · [Rust Dispatch options](https://laravel.com/rust/docs/broadcasting#dispatch-options) · [Go 队列与事务](https://laravel.com/go/docs/broadcasting#queues-and-transactions)

## 10. 测试 {#test}

三家都能用 fake 记录广播，不真的推送。
监听器仍照常执行。[PHP 测试](https://laravel.com/php/docs/broadcasting#testing) · [Go 测试](https://laravel.com/go/docs/broadcasting#testing) · [Rust 测试](https://laravel.com/rust/docs/broadcasting#testing)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 安装 fake | `Broadcast::fake()` | `broadcasttest.New(client)` | `broadcast::fake()` |
| 断言 | `assertBroadcasted` | `AssertBroadcasted` | `assert_broadcasted` |
| 按名字查 | 无 | `Named` | `broadcast_named` |
| 解码载荷 | 事件属性 | `Payload()` / `JSON[T]()` | `payload` 字段 |

::: code-group

```php [PHP]
use Illuminate\Support\Facades\Broadcast;

Broadcast::fake();

Broadcast::assertBroadcasted(
    function (OrderShipped $event) {
        return $event->broadcastOn()[0]->name === 'orders.42';
    }
);

Broadcast::assertNothingBroadcasted();
```

```go [Go]
func TestShippingAnOrderBroadcastsIt(t *testing.T) {
    client := tests.New(t)
    broadcasts := broadcasttest.New(client)

    client.Post("/orders/42/ship", nil).AssertNoContent()

    broadcasts.AssertBroadcasted(func(_ events.OrderShipped, b broadcasttest.Broadcast) bool {
        return b.Channels[0] == broadcast.Private("orders.42") &&
            b.Payload()["tracking_number"] == "TRACK-123" &&
            b.Payload()["InternalNote"] == nil
    })
}
```

```rust [Rust]
#[laravel::test]
async fn shipping_an_order_broadcasts_it(_app: Application) -> laravel::Result<()> {
    let broadcasts = broadcast::fake();

    OrderShipped {
        order_id: 42,
        tracking_number: "TRACK-123".into(),
        internal_note: "Packed by warehouse B".into(),
    }
    .dispatch()
    .await?;

    broadcasts.assert_broadcasted_where::<OrderShipped>(|event| {
        event.channels == ["private-orders.42"]
            && event.payload["tracking_number"] == "TRACK-123"
            && event.payload.get("internal_note").is_none()
    });

    Ok(())
}
```

:::

如果测试也 fake 了队列，要同时装广播 fake。
否则 queue fake 会扣住广播 job 不执行。[Go 测试](https://laravel.com/go/docs/broadcasting#testing)

来源：[PHP 测试](https://laravel.com/php/docs/broadcasting#testing) · [Go 测试](https://laravel.com/go/docs/broadcasting#testing) · [Rust 测试](https://laravel.com/rust/docs/broadcasting#testing)

## 11. 迁移要点速查 {#broadcasting-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 驱动与本地 Reverb | [§1](#driver) |
| `ShouldBroadcast` 换成方法或属性 | [§2](#event) |
| 三类频道与多频道 | [§3](#channel) |
| JSON tag 或 `pub` 字段决定载荷 | [§4](#payload) |
| 自定义载荷与条件跳过 | [§5](#custom) |
| 一次性广播 | [§6](#oneoff) |
| `routes/channels.php` 换成对应语言文件 | [§7](#auth) |
| Echo 的 hook 与事件名前缀 | [§8](#client) |
| `toOthers` 与事务提交后发送 | [§9](#dispatch) |
| 广播 fake | [§10](#test) |
