# Redis

## 0. 一句话结论

三家都把 Redis 当成一个独立的 key-value 服务接入，用来做缓存之外的计数器、排行榜和 Pub/Sub。

差别在客户端从哪来、连接怎么配、以及命令怎么调。

PHP 通过 `Redis` facade 调任意命令，Go 用 `redis.From(ctx)` 拿到 `go-redis` client，Rust 在 `laravel::redis` 模块上直接调 helper。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 客户端 | PhpRedis 扩展，或 `predis/predis` | `go-redis` client | `redis` crate，需开 `redis` feature |
| 配置位置 | `config/database.php` 的 `redis` | `cfg.Redis.Connections` | `config.redis`，可加 `src/config/redis.rs` |
| 默认连接 | `default` 与 `cache` | `default` 与 `cache` | `default` 与 `cache` |
| URL scheme | `tcp://` / `tls://` / Unix socket | `redis://` / `rediss://` / `unix://` | `redis://` / `rediss://` / `redis+unix://` |
| 取连接 | `Redis::connection('name')` | `redis.Connection(ctx, "name")` | `redis::connection("name")` |
| 基本命令 | `Redis::get('key')` 动态方法 | `redis.From(r).Get(r, "key").Result()` | `redis::get("key").await?` |
| 不存在的 key | `get` 返回 `null` | `Get` 返回 `redis.Nil` 错误 | 返回 `None` 或空集合 |
| 管道 | `Redis::pipeline(...)` | `.Pipelined(ctx, ...)` | `.pipeline(...)` |
| 事务 | `Redis::transaction(...)` | `.TxPipelined(ctx, ...)` | `.transaction(...)` |
| Pub/Sub | `Redis::publish` / `subscribe` | `.Publish` / `.Subscribe` | `redis::publish` / `subscribe` |

心智锚点：
三家都把 `default` 和 `cache` 分开，避免清缓存时删掉业务数据。

PHP 的错误多数靠返回值表达，Go 要显式判断 `redis.Nil`，Rust 用 `Option`。

Pub/Sub 不保证离线消息送达，可靠投递要交给[队列（Queues）](../digging-deeper/queues.md)。

来源：[PHP Redis](https://laravel.com/php/docs/redis) · [Go Redis](https://laravel.com/go/docs/redis) · [Rust Redis](https://laravel.com/rust/docs/redis)

## 1. 连接配置 {#redis-config}

PHP 的连接写在 `config/database.php` 的 `redis` 数组里。

Go 的连接在启动时由配置构造成 `cfg.Redis.Connections`，默认两个连接。

Rust 的 Redis 支持是 Cargo feature，默认关闭，打开后 `config.redis` 才有 `default` 与 `cache`。

::: code-group

```php [PHP]
// config/database.php
'redis' => [
    'client' => env('REDIS_CLIENT', 'phpredis'),

    'options' => [
        'cluster' => env('REDIS_CLUSTER', 'redis'),
        'prefix' => env('REDIS_PREFIX', 'laravel-database-'),
    ],

    'default' => [
        'url' => env('REDIS_URL'),
        'host' => env('REDIS_HOST', '127.0.0.1'),
        'password' => env('REDIS_PASSWORD'),
        'port' => env('REDIS_PORT', '6379'),
        'database' => env('REDIS_DB', '0'),
    ],

    'cache' => [
        'database' => env('REDIS_CACHE_DB', '1'),
    ],
],
```

```go [Go]
REDIS_URL=rediss://user:pass@redis.example.com:6380

// 额外连接
func configure(cfg *config.Config, env *config.Env) {
    cfg.Redis.Connections["reports"] = config.RedisConnection{
        URL: env.String("REDIS_REPORTS_URL", "redis://reports.example.com:6379"),
        DB:  2,
    }
}
```

```rust [Rust]
# Cargo.toml
# laravel-rust = { version = "0.1", features = ["redis"] }

REDIS_URL=rediss://user:pass@redis.example.com:6380

// src/config/redis.rs
#[config::section]
fn redis(env: &Env) -> Redis {
    let mut redis = Redis::from_env(env);

    redis.add_connection(
        "reports",
        ConnectionConfig::new("redis://reports.example.com:6379").database(2),
    );

    redis
}
```

:::

三家都建议用不同数据库隔离环境。

PHP 用 `REDIS_PREFIX` 给 key 加应用前缀，Go 与 Rust 的队列 key 和用户 key 没有应用前缀，生产与预发共用 Redis 时必须分 DB。

改 PHP 的 prefix 会让旧前缀下的队列任务和缓存值失效。

来源：[PHP Redis 配置](https://laravel.com/php/docs/redis#configuration) · [Go Redis 配置](https://laravel.com/go/docs/redis#configuration) · [Rust Redis 配置](https://laravel.com/rust/docs/redis#configuration)

## 2. 基本命令 {#redis-commands}

PHP 的 `Redis` facade 支持动态方法，Redis 有什么命令就调什么方法。

Go 的每个命令方法都要传 context，返回 command object，再用 `Result()`、`Bytes()`、`Int64()` 读结果。

Rust 在 `laravel::redis` 上直接调 helper，返回值是具体 Rust 类型。

::: code-group

```php [PHP]
use Illuminate\Support\Facades\Redis;

Redis::set('name', 'Taylor');

$name = Redis::get('name');
$values = Redis::lrange('names', 5, 10);
$values = Redis::command('lrange', ['names', 5, 10]);

$redis = Redis::connection('reports');
$redis->hset('report:42', 'status', 'done');
```

```go [Go]
import (
    "errors"

    "go.laravel.com/redis"
    "go.laravel.com/web"
)

func Show(r *web.Request) *web.Response {
    name, err := redis.From(r).Get(r, "user:42:name").Result()
    if errors.Is(err, redis.Nil) {
        name = "Guest"
    } else if err != nil {
        return web.Fail(err)
    }

    views, err := redis.From(r).Incr(r, "post:42:views").Result()

    reports := redis.Connection(r, "reports")
    if err := reports.HSet(r, "report:42", "status", "done").Err(); err != nil {
        return web.Fail(err)
    }

    return web.Text(name + ": " + fmt.Sprint(views))
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::redis;

redis::set("name", "Taylor").await?;

let name: Option<String> = redis::get("name").await?;
let names: Vec<String> = redis::lrange("names", 5, 10).await?;

let mut reports = redis::connection("reports")?;
reports.hset("report:42", "status", "done").await?;
reports.expire("report:42", 3600).await?;
```

:::

结构化数据三家都要自己序列化。

Go 与 Rust 的 Redis 值都是字符串，存 JSON 时先编码再写，读出来再解码。

来源：[PHP 与 Redis 交互](https://laravel.com/php/docs/redis#interacting-with-redis) · [Go 运行命令](https://laravel.com/go/docs/redis#running-commands) · [Rust 运行命令](https://laravel.com/rust/docs/redis#running-commands)

## 3. 集群与命名连接 {#redis-cluster}

三家都支持 Redis Cluster。

PHP 在配置里加 `clusters`，默认用原生 clustering 处理 failover。

Go 用 `Cluster` 字段填 seed 节点，连接名不存在会 panic。

Rust 用 `ConnectionConfig::cluster([...])`，客户端自动发现拓扑。

Cluster 只支持 database `0`，多 key 命令和事务要求所有 key 在同一个 hash slot。

::: code-group

```php [PHP]
'redis' => [
    'client' => env('REDIS_CLIENT', 'phpredis'),

    'options' => [
        'cluster' => env('REDIS_CLUSTER', 'redis'),
    ],

    'clusters' => [
        'default' => [
            [
                'host' => env('REDIS_HOST', '127.0.0.1'),
                'password' => env('REDIS_PASSWORD'),
                'port' => env('REDIS_PORT', '6379'),
            ],
        ],
    ],
],
```

```go [Go]
cfg.Redis.Connections["sessions"] = config.RedisConnection{
    Cluster: []string{
        "redis://198.51.100.1:6379",
        "redis://198.51.100.2:6379",
    },
}
```

```rust [Rust]
redis.add_connection("sessions", ConnectionConfig::cluster([
    "redis://198.51.100.1:6379",
    "redis://198.51.100.2:6379",
]));
```

:::

Rust 的文档还明确写了 Cluster 连接不支持 Pub/Sub 与阻塞命令。

来源：[PHP 集群](https://laravel.com/php/docs/redis#clusters) · [Go 集群](https://laravel.com/go/docs/redis#clusters) · [Rust 集群](https://laravel.com/rust/docs/redis#clusters)

## 4. 管道、事务与 Lua {#redis-batch}

管道减少往返，事务保证原子，Lua 脚本能在服务端读值后分支。

三家都有这三档，命名不同。

事务里读不到前一个命令的结果，需要根据中间值判断时只能用 Lua。

::: code-group

```php [PHP]
use Redis;
use Illuminate\Support\Facades;

Facades\Redis::pipeline(function ($pipe) {
    for ($i = 0; $i < 1000; $i++) {
        $pipe->set("key:$i", $i);
    }
});

Facades\Redis::transaction(function (Redis $redis) {
    $redis->incr('user_visits', 1);
    $redis->incr('total_visits', 1);
});

$value = Facades\Redis::eval(<<<'LUA'
    local counter = redis.call("incr", KEYS[1])
    if counter > 5 then
        redis.call("incr", KEYS[2])
    end
    return counter
LUA, 2, 'first-counter', 'second-counter');
```

```go [Go]
_, err := redis.From(ctx).Pipelined(ctx, func(pipe redis.Pipeliner) error {
    for id := 1; id <= 1000; id++ {
        pipe.Set(ctx, fmt.Sprintf("post:%d:views", id), 0, 0)
    }
    return nil
})

var userVisits, totalVisits *redis.IntCmd
_, err = redis.From(r).TxPipelined(r, func(tx redis.Pipeliner) error {
    userVisits = tx.Incr(r, "user_visits")
    totalVisits = tx.Incr(r, "total_visits")
    return nil
})

var countVisit = redis.NewScript(`
local counter = redis.call("incr", KEYS[1])
if counter > 5 then
    redis.call("incr", KEYS[2])
end
return counter
`)
counter, err := countVisit.Run(r, redis.From(r), []string{"first-counter", "second-counter"}).Int64()
```

```rust [Rust]
use laravel::redis;

let () = redis::default_connection()?
    .pipeline(|pipe| {
        for id in 1..=1000 {
            pipe.set(format!("post:{id}:views"), 0).ignore();
        }
    })
    .await?;

let (user_visits, total_visits): (i64, i64) = redis::default_connection()?
    .transaction(|tx| {
        tx.incr("user_visits", 1).incr("total_visits", 1);
    })
    .await?;

let counter: i64 = redis::default_connection()?
    .eval(r#"
        local counter = redis.call("incr", KEYS[1])
        if counter > 5 then
            redis.call("incr", KEYS[2])
        end
        return counter
    "#)
    .key("first-counter")
    .key("second-counter")
    .await?;
```

:::

来源：[PHP 事务与管道](https://laravel.com/php/docs/redis#transactions) · [Go 管道与事务](https://laravel.com/go/docs/redis#pipelines-and-transactions) · [Rust 管道与事务](https://laravel.com/rust/docs/redis#pipelines-and-transactions)

## 5. 发布订阅 {#redis-pubsub}

三家都能跨进程广播消息。

订阅是长驻进程，官方文档都建议放到 console command 里跑。

断线期间发布的消息会丢，需要可靠投递时用队列。

::: code-group

```php [PHP]
use Illuminate\Support\Facades\Redis;

Route::get('/publish', function () {
    Redis::publish('test-channel', json_encode(['name' => 'Taylor']));
});

// 长驻命令里订阅
Redis::subscribe(['test-channel'], function (string $message) {
    echo $message;
});

Redis::psubscribe(['users.*'], function (string $message, string $channel) {
    echo $channel . ': ' . $message;
});
```

```go [Go]
message, err := json.Marshal(OrderShipped{ID: 42})
if err != nil {
    return web.Fail(err)
}

if err := redis.From(r).Publish(r, "orders", message).Err(); err != nil {
    return web.Fail(err)
}

func (*WatchOrders) Run(ctx context.Context, c *console.Console) error {
    subscription := redis.From(ctx).Subscribe(ctx, "orders")
    defer subscription.Close()

    for {
        select {
        case <-ctx.Done():
            return nil
        case message := <-subscription.Channel():
            // 处理 message.Payload
        }
    }
}
```

```rust [Rust]
use laravel::redis;
use laravel::stream::StreamExt;
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
pub struct OrderShipped {
    pub id: i64,
}

redis::default_connection()?.publish("orders", OrderShipped { id: 42 }).await?;

let mut messages = redis::default_connection()?.subscribe("orders").await?;
while let Some(message) = messages.next().await {
    let order: OrderShipped = message.json()?;
    // 处理 order
}
```

:::

来源：[PHP Pub/Sub](https://laravel.com/php/docs/redis#pubsub) · [Go Pub/Sub](https://laravel.com/go/docs/redis#pubsub) · [Rust Pub/Sub](https://laravel.com/rust/docs/redis#pub-sub)
