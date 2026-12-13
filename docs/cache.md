# 缓存（Cache）

## 0. 一句话结论

三家都提供统一的缓存 API，把慢查询或昂贵计算的结果暂存起来。
差别在四个地方：

- 默认 store 是什么
- TTL 用什么类型表达
- 读改写是弱类型返回值还是泛型
- 标签与永久缓存是否提供

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 默认 store | `database`<br>`config/cache.php` 配 `stores` | `database`<br>未设 `CACHE_STORE` 时用 `memory` | `database`<br>未设 `CACHE_STORE` 时用 `memory` |
| 入口 | `Cache` facade<br>全局 `cache()` | `cache` 包函数<br>首参是 `context.Context` | `laravel::cache` 顶层函数<br>async 加 `?` |
| TTL 表达 | 秒数整数<br>或 `DateTime` | `time.Duration` | `Duration`<br>如 `10.minutes()` |
| 读一个值 | `Cache::get('key')`<br>不存在返回 `null` | `cache.Get[string](r, key)`<br>返回 `(T, bool, error)` | `cache::get(key).await?`<br>返回 `Option<T>` |
| 写入 | `Cache::put(key, value, seconds)` | `cache.Put(ctx, key, value, ttl)` | `cache::put(key, value, ttl).await?` |
| 永久缓存 | `Cache::forever()` | 该实现暂无对应能力 | 该实现暂无对应能力 |
| 标签 | `Cache::tags([...])` | 该实现暂无对应能力 | 该实现暂无对应能力 |
| 请求内记忆化 | `Cache::memo()` | `cache.Memo()` | `cache::memo()` |
| 原子锁 | `Cache::lock()` | `cache.Lock()` | `cache::lock()` |
| 命名 store | `Cache::store('redis')` | `cache.Use("redis")` | `cache::store("redis")?` |

心智锚点：PHP 是「字符串 key → facade 运行时查表」。
Go 与 Rust 把类型绑在调用处。
Go 用泛型方括号加 context，Rust 用类型注解加 await。
TTL 三家都要显式写，`forever` 只在 PHP 有。

来源：[PHP 缓存](https://laravel.com/php/docs/cache) · [Go 缓存](https://laravel.com/go/docs/cache) · [Rust 缓存](https://laravel.com/rust/docs/cache)

## 1. 配置与默认 store {#cache-config}

三家都用 `CACHE_STORE` 选默认 store。
PHP 在 `config/cache.php` 里定义 `stores` 数组。
Go 与 Rust 的 store 集合由框架和配置文件决定。

内置 store 对照：

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 内存 | `array` | `memory` | `memory` |
| 数据库 | `database` | `database` | `database` |
| Redis | `redis` | `redis` | `redis` |
| 故障转移 | `failover` | `failover` | `failover` |
| 丢弃写入 | `null` | `discard` | `discard` |
| 其它 | `file` `memcached` `dynamodb` `mongodb` `storage` | 自定义 `cache.Store` | 自定义 `Store` |

`CACHE_PREFIX` 加在每个 key 前，避免共享存储时互相读取。
Go 的默认值来自应用名，例如 `laravel_cache_`。
Rust 的默认值也来自应用名，例如 `my_app_cache_`。

::: code-group

```php [PHP]
// config/cache.php
return [
    'default' => env('CACHE_STORE', 'database'),

    'stores' => [
        'memcached' => [
            'driver' => 'memcached',
            'servers' => [
                [
                    'host' => env('MEMCACHED_HOST', '127.0.0.1'),
                    'port' => env('MEMCACHED_PORT', 11211),
                    'weight' => 100,
                ],
            ],
        ],
        'storage' => [
            'driver' => 'storage',
            'disk' => env('CACHE_STORAGE_DISK'),
            'path' => env('CACHE_STORAGE_PATH', 'framework/cache/data'),
        ],
        'dynamodb' => [
            'driver' => 'dynamodb',
            'key' => env('AWS_ACCESS_KEY_ID'),
            'secret' => env('AWS_SECRET_ACCESS_KEY'),
            'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
            'table' => env('DYNAMODB_CACHE_TABLE', 'cache'),
            'endpoint' => env('DYNAMODB_ENDPOINT'),
        ],
        'failover' => [
            'driver' => 'failover',
            'stores' => ['database', 'array'],
        ],
    ],
];
```

```go [Go]
// 默认 store 由 CACHE_STORE 选择
// CACHE_STORE=database
// CACHE_PREFIX=laravel_cache_

// 注册内置之外的 store：bootstrap/app.go
func Options() laravel.Options {
    return laravel.Options{
        Register: func(app *laravel.Registrar) error {
            app.CacheStore("memcached", stores.NewMemcachedStore(
                app.Env().String("MEMCACHED_ADDR", "127.0.0.1:11211"),
            ))
            return nil
        },
    }
}
```

```rust [Rust]
// src/config/cache.rs
use laravel::config::cache::{Cache, DatabaseStore};
use laravel::config::{self, Env};

#[config::section]
fn cache(env: &Env) -> Cache {
    let mut cache = Cache::from_env(env);

    cache.add_store(
        "reports",
        DatabaseStore::new()
            .connection("reporting")
            .table("report_cache"),
    );

    cache
}

// src/config/mod.rs
mod cache;
```

:::

Go 与 Rust 的自定义 store 同名注册会替换内置 store。
例如把 `redis` 换成自己的实现。

来源：[PHP 缓存配置](https://laravel.com/php/docs/cache#configuration) · [Go 缓存配置](https://laravel.com/go/docs/cache#configuration) · [Rust 缓存配置](https://laravel.com/rust/docs/cache#configuration)

## 2. 基本读写 {#cache-basics}

PHP 的方法名与 Go、Rust 一一对应，但返回形态不同。
Go 的 `Get` 返回三个值，Rust 的 `get` 返回 `Option`。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 取值 | `Cache::get('key')` | `cache.Get[string](r, key)` | `cache::get(key).await?` |
| 带默认值 | `Cache::get('key', 'Guest')` | 先判 `ok` 再赋值 | `unwrap_or` |
| 延迟默认值 | `Cache::get('key', fn)` | 用 `Remember` | 用 `remember` |
| 存在 | `Cache::has('key')` | `cache.Has(r, key)` | `cache::has(key).await?` |
| 写入 | `Cache::put('key', 'value', 600)` | `cache.Put(r, key, value, ttl)` | `cache::put(key, value, ttl).await?` |
| 删除 | `Cache::forget('key')` | `cache.Forget(r, key)` | `cache::forget(key).await?` |
| 清空 | `Cache::flush()` | `cache.Flush(r)` | `cache::flush().await?` |

PHP 的 `has()` 在值为 `null` 时也返回 `false`。
Go 与 Rust 写入值走 JSON 编解码。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Cache;

$value = Cache::get('user:42:name');
$value = Cache::get('user:42:name', 'Guest');
$value = Cache::get('user:42:name', function () {
    return 'Guest';
});

if (Cache::has('user:42:name')) {
    // 键存在
}

Cache::put('user:42:name', 'Taylor', 600);
Cache::forget('user:42:name');
Cache::flush();
```

```go [Go]
package profiles

import (
    "time"

    "go.laravel.com/cache"
    "go.laravel.com/web"
)

func Show(r *web.Request) *web.Response {
    name, ok, err := cache.Get[string](r, "user:42:name")
    if err != nil {
        return web.Fail(err)
    }
    if !ok {
        name = "Guest"
    }

    cached, err := cache.Has(r, "user:42:name")
    if err != nil {
        return web.Fail(err)
    }
    _ = cached

    if err := cache.Put(r, "user:42:name", "Taylor", 10*time.Minute); err != nil {
        return web.Fail(err)
    }
    if err := cache.Forget(r, "user:42:name"); err != nil {
        return web.Fail(err)
    }

    return web.Text(name)
}
```

```rust [Rust]
use laravel::cache;
use laravel::prelude::*;

pub async fn show() -> laravel::Result<String> {
    let name: Option<String> = cache::get("user:42:name").await?;
    let name = name.unwrap_or_else(|| "Guest".to_string());

    if cache::has("user:42:name").await? {
        // 键存在
    }

    cache::put("user:42:name", "Taylor", 10.minutes()).await?;
    cache::forget("user:42:name").await?;

    Ok(name)
}
```

:::

来源：[PHP 取缓存](https://laravel.com/php/docs/cache#retrieving-items-from-the-cache) · [Go 取缓存](https://laravel.com/go/docs/cache#retrieving-items) · [Rust 取缓存](https://laravel.com/rust/docs/cache#retrieving-items)

## 3. 过期时长与永久缓存 {#cache-ttl}

PHP 可以传整数秒，也可以传 `DateTime`。
Go 只接受 `time.Duration`。
Rust 只接受 `Duration`，常用 `10.minutes()` 这类写法。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 固定秒数 | `Cache::put('k', 'v', 600)` | `cache.Put(r, k, v, 10*time.Minute)` | `cache::put(k, v, 10.minutes()).await?` |
| 日期对象 | `now()->plus(minutes: 10)` | 无此形态 | 无此形态 |
| 不写时长 | 无限期存储 | 无此形态 | 无此形态 |
| 永久写入 | `Cache::forever('k', 'v')` | 该实现暂无对应能力 | 该实现暂无对应能力 |
| 延长 TTL | `Cache::touch('k', 3600)` | `cache.Touch(r, k, ttl)` | `cache::touch(k, ttl).await?` |

Go 与 Rust 的每个缓存项都需要过期时长。
`forever` 在两家都没有对应 API。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Cache;

$report = 'total=42';

Cache::put('report:monthly', $report, 600);
Cache::put('report:monthly', $report, now()->plus(minutes: 10));
Cache::put('report:monthly', $report);

Cache::forever('site:title', 'Laravel');

Cache::touch('report:monthly', 3600);
Cache::touch('report:monthly', now()->addHours(2));
```

```go [Go]
err := cache.Put(r, "report:monthly", "total=42", 10*time.Minute)
if err != nil {
    return web.Fail(err)
}

err = cache.Put(r, "settings", map[string]string{"theme": "dark"}, 24*time.Hour)
if err != nil {
    return web.Fail(err)
}

touched, err := cache.Touch(r, "report:monthly", 30*time.Minute)
if err != nil {
    return web.Fail(err)
}
_ = touched
```

```rust [Rust]
use laravel::cache;
use laravel::prelude::*;
use serde_json::json;

cache::put("report:monthly", "total=42", 10.minutes()).await?;
cache::put("settings", json!({ "theme": "dark" }), 1.day()).await?;

cache::touch("report:monthly", 30.minutes()).await?;
```

:::

来源：[PHP 永久存储](https://laravel.com/php/docs/cache#storing-items-forever) · [PHP 延长生命周期](https://laravel.com/php/docs/cache#extending-item-lifetime) · [Go 写入缓存](https://laravel.com/go/docs/cache#storing-items) · [Rust 写入缓存](https://laravel.com/rust/docs/cache#storing-items)

## 4. 未命中时计算与陈旧值 {#cache-remember}

`remember` 命中就直接返回，未命中才执行闭包。
`flexible` 实现 stale-while-revalidate。
闭包返回错误时，三家都不缓存结果。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 计算并写入 | `Cache::remember(key, seconds, fn)` | `cache.Remember[T](ctx, key, ttl, fn)` | `cache::remember(key, ttl, 异步闭包)` |
| 永久计算 | `Cache::rememberForever(key, fn)` | 该实现暂无对应能力 | 该实现暂无对应能力 |
| 是否命中 | `Cache::rememberWithWarmth()` | 无对应 API | 无对应 API |
| 陈旧值刷新 | `Cache::flexible(key, [5, 10], fn)` | `cache.Flexible[T](ctx, key, fresh, total, fn)` | `cache::flexible(key, fresh, total, fn)` |

并发未命中时，每个请求都会执行闭包。
只想跑一次时要用原子锁，见[§7](#cache-locks)。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

$users = Cache::remember('users', 3600, function () {
    return DB::table('users')->get();
});

$users = Cache::rememberForever('users', function () {
    return DB::table('users')->get();
});

[$users, $warm] = Cache::rememberWithWarmth('users', 3600, function () {
    return DB::table('users')->get();
});

$users = Cache::flexible('users', [5, 10], function () {
    return DB::table('users')->get();
});
```

```go [Go]
users, err := cache.Remember(r, "users:count", time.Hour,
    func(ctx context.Context) (int, error) {
        return db.Table("users").Count(ctx)
    },
)
if err != nil {
    return web.Fail(err)
}
_ = users

posts, err := cache.Flexible(r, "posts:count", 5*time.Minute, 10*time.Minute,
    func(ctx context.Context) (int, error) {
        return db.Table("posts").Count(ctx)
    },
)
if err != nil {
    return web.Fail(err)
}
_ = posts
```

```rust [Rust]
use laravel::cache;
use laravel::prelude::*;

use crate::models::Post;
use crate::models::User;

let users: u64 = cache::remember("users:count", 10.minutes(), async || {
    User::query().count().await
}).await?;

let posts: u64 = cache::flexible("posts:count", 5.minutes(), 10.minutes(), async || {
    Post::query().count().await
}).await?;
```

:::

`flexible` 的前 5 分钟直接返回缓存值。
5 到 10 分钟返回旧值，并在后台刷新。
超过 10 分钟则同步重算。

来源：[PHP 取或存](https://laravel.com/php/docs/cache#retrieve-store) · [PHP 陈旧值刷新](https://laravel.com/php/docs/cache#swr) · [Go 取或存](https://laravel.com/go/docs/cache#retrieve-and-store) · [Go 陈旧值刷新](https://laravel.com/go/docs/cache#stale-while-revalidate) · [Rust 取或存](https://laravel.com/rust/docs/cache#retrieve-and-store) · [Rust 陈旧值刷新](https://laravel.com/rust/docs/cache#stale-while-revalidate)

## 5. 计数器、批量与取后即删 {#cache-collections}

`increment` 在 PHP 与 Rust 是正负两个方法。
Go 靠传入负数实现递减。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 不存在才写 | `Cache::add(k, v, seconds)` | `cache.Add(r, k, v, ttl)` | `cache::add(k, v, ttl).await?` |
| 计数并初始化 | `Cache::add` 后 `increment` | `cache.IncrementOrAdd(r, k, by, ttl)` | `cache::increment_or_add(k, by, ttl).await?` |
| 递增 | `Cache::increment(k, amount)` | `cache.Increment(r, k, by)` | `cache::increment(k, by).await?` |
| 递减 | `Cache::decrement(k, amount)` | `cache.Increment(r, k, -by)` | `cache::decrement(k, by).await?` |
| 取后删除 | `Cache::pull(k)` | `cache.Pull[T](r, k)` | `cache::pull(k).await?` |
| 批量取 | 该页未列出 | `cache.Many[T](r, keys...)` | `cache::many(keys).await?` |
| 批量写 | 该页未列出 | `cache.PutMany(r, values, ttl)` | `cache::put_many(pairs, ttl).await?` |

`add` 是原子操作，返回是否真的写入。
Go 的 `Increment` 在键不存在时返回 `ok == false`。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Cache;

Cache::add('key', 0, now()->plus(hours: 4));

Cache::increment('key');
Cache::increment('key', 5);
Cache::decrement('key');
Cache::decrement('key', 3);

$value = Cache::pull('invitation:42:code');
$value = Cache::pull('invitation:42:code', 'none');
```

```go [Go]
started, err := cache.Add(r, "report:monthly:started", true, 10*time.Minute)
if err != nil {
    return web.Fail(err)
}
_ = started

hits, err := cache.IncrementOrAdd(r, "hits:"+r.IP(), 1, time.Minute)
if err != nil {
    return web.Fail(err)
}
_ = hits

visits, ok, err := cache.Increment(r, "visits", 1)
remaining, ok, err := cache.Increment(r, "credits", -1)
code, ok, err := cache.Pull[string](r, "invitation:42:code")
names, err := cache.Many[string](r, "user:1:name", "user:2:name")
err = cache.PutMany(r, map[string]any{"user:1:name": "Taylor"}, 10*time.Minute)
_ = visits
_ = remaining
_ = code
_ = names
```

```rust [Rust]
use laravel::cache;
use laravel::prelude::*;

if cache::add("report:monthly:started", true, 10.minutes()).await? {
    // 本次请求生成报表
}

let hits = cache::increment_or_add("hits:203.0.113.7", 1, 1.minute()).await?;
let visits: Option<i64> = cache::increment("visits", 1).await?;
let remaining: Option<i64> = cache::decrement("credits", 1).await?;

let token: Option<String> = cache::pull("invite:42").await?;
let names: Vec<Option<String>> = cache::many(["user:1:name", "user:2:name"]).await?;
cache::put_many([("user:1:name", "Taylor")], 10.minutes()).await?;
```

:::

来源：[PHP 增减数值](https://laravel.com/php/docs/cache#incrementing-decrementing-values) · [PHP 取后删除](https://laravel.com/php/docs/cache#retrieve-delete) · [Go 计数器](https://laravel.com/go/docs/cache#counters) · [Go 取缓存](https://laravel.com/go/docs/cache#retrieving-items) · [Rust 计数器](https://laravel.com/rust/docs/cache#counters)

## 6. 记忆化与命名 store {#cache-memo-stores}

memo 把同一请求内的重复读取留在内存里。
命名 store 用于访问非默认 store。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 请求内记忆化 | `Cache::memo()` | `cache.Memo()` | `cache::memo()?` |
| 装饰指定 store | `Cache::memo('redis')` | `cache.Use("redis").Memo()` | `cache::store("redis")?.memo()` |
| 取命名 store | `Cache::store('redis')` | `cache.Use("redis")` | `cache::store("redis")?` |
| store 不存在 | 运行时报错 | 调用方法时 panic | 返回 `Err` |

一次请求中的多个 `Memo()` 共享同一份记忆数据。
写入或删除某个 key 会清掉该 key 的记忆值。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Cache;

$value = Cache::memo()->get('key');
$value = Cache::memo()->get('key');

$value = Cache::memo('redis')->get('key');

Cache::memo()->put('name', 'Taylor');
Cache::memo()->put('name', 'Tim');

$value = Cache::store('redis')->get('foo');
Cache::store('redis')->put('bar', 'baz', 600);
```

```go [Go]
settings := cache.Memo()

theme, ok, err := settings.Get[string](r, "settings:theme")
theme, ok, err = settings.Get[string](r, "settings:theme")
_ = theme
_ = ok
if err != nil {
    return web.Fail(err)
}

reports := cache.Use("database")
total, err := reports.Remember(r, "reports:total", time.Hour,
    func(ctx context.Context) (int, error) {
        return db.Table("orders").Count(ctx)
    },
)
if err != nil {
    return web.Fail(err)
}
_ = total
```

```rust [Rust]
use laravel::cache;

let memo = cache::memo()?;

let theme: Option<String> = memo.get("settings:theme").await?;
let theme: Option<String> = memo.get("settings:theme").await?;

let report: Option<String> = cache::store("reports")?.get("monthly").await?;
```

:::

来源：[PHP 记忆化](https://laravel.com/php/docs/cache#cache-memoization) · [PHP 多个 store](https://laravel.com/php/docs/cache#accessing-multiple-cache-stores) · [Go 记忆化](https://laravel.com/go/docs/cache#memoizing-reads) · [Go 多个 store](https://laravel.com/go/docs/cache#using-several-stores) · [Rust 记忆化](https://laravel.com/rust/docs/cache#memoizing-reads)

## 7. 原子锁 {#cache-locks}

三家都有原子锁，用来保证同一时间只有一个进程执行临界区。
`database` 与 `redis` store 跨进程共享锁。
`memory` store 只在单个进程内有效。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 建锁 | `Cache::lock('foo', 10)` | `cache.Lock("foo", 10*time.Second)` | `cache::lock("foo", 10.seconds())?` |
| 自动释放 | `Cache::lock(...)->get(fn)` | `lock.Run(ctx, fn)` | `lock.get(异步闭包).await?` |
| 等待获取 | `Cache::lock(...)->block(5, fn)` | `lock.BlockRun(ctx, wait, fn)` | `lock.block(wait).get(fn).await?` |
| 手动获取 | `$lock->get()` | `lock.Acquire(ctx)` | `lock.acquire().await?` |
| 手动释放 | `$lock->release()` | `lock.Release(ctx)` | `lock.release().await?` |
| owner token | `$lock->owner()` | `lock.Owner()` | `lock.owner()` |
| 跨进程恢复 | `Cache::restoreLock(name, owner)` | `cache.RestoreLock(name, owner)` | `cache::restore_lock(name, owner)?` |
| 强制释放 | `Cache::lock(name)->forceRelease()` | `cache.ForceReleaseLock(ctx, name)` | `lock.force_release().await?` |
| 刷新 | `$lock->refresh()` | `lock.Refresh(ctx)` | `lock.refresh().await?` |

手动获取的锁必须显式释放。
Go 与 Rust 丢弃锁对象不会释放锁。

::: code-group

```php [PHP]
<?php

use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Facades\Cache;

$lock = Cache::lock('foo', 10);

if ($lock->get()) {
    try {
        // 持有锁
    } finally {
        $lock->release();
    }
}

Cache::lock('foo', 10)->get(function () {
    // 闭包结束自动释放
});

try {
    Cache::lock('foo', 10)->block(5);
} catch (LockTimeoutException $e) {
    // 获取失败
}

Cache::lock('foo', 10)->block(5, function () {
    // 等待后自动释放
});

$lock = Cache::lock('generate-reports', 60);
if ($lock->get()) {
    $lock->refresh();
    $lock->release();
}
```

```go [Go]
lock := cache.Lock("reports", 10*time.Second)

acquired, err := lock.Run(r, func(ctx context.Context) error {
    return nil
})
if err != nil {
    return web.Fail(err)
}
if !acquired {
    return web.Text("The report is already being generated.")
}

err = lock.BlockRun(r, 5*time.Second, func(ctx context.Context) error {
    return nil
})
if err != nil {
    return web.Fail(err)
}

err = cache.ForceReleaseLock(r, "reports")
if err != nil {
    return web.Fail(err)
}
```

```rust [Rust]
use laravel::cache;
use laravel::prelude::*;

let lock = cache::lock("reports", 10.seconds())?;

if lock.acquire().await? {
    lock.release().await?;
}

let sent: Option<()> = cache::lock("invoices", 2.minutes())?
    .get(async || Ok(()))
    .await?;

let report: String = cache::lock("reports", 10.seconds())?
    .block(5.seconds())
    .get(async || Ok(String::from("done")))
    .await?;

let yearly = cache::lock("yearly-reports", 1.minute())?;
if yearly.acquire().await? {
    yearly.refresh().await?;
    yearly.release().await?;
}
```

:::

来源：[PHP 原子锁](https://laravel.com/php/docs/cache#atomic-locks) · [PHP 刷新锁](https://laravel.com/php/docs/cache#refreshing-locks) · [Go 管理锁](https://laravel.com/go/docs/cache#managing-locks) · [Go 刷新锁](https://laravel.com/go/docs/cache#refreshing-locks) · [Rust 管理锁](https://laravel.com/rust/docs/cache#managing-locks) · [Rust 刷新锁](https://laravel.com/rust/docs/cache#refreshing-locks)

## 8. 标签与并发限制 {#cache-gaps}

PHP 独有缓存标签，可给相关项打标后批量清除。
`file`、`dynamodb`、`database`、`storage` 驱动不支持标签。
PHP 还提供 `withoutOverlapping` 与 `funnel` 做并发限制。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 标签写入 | `Cache::tags(['a'])->put(k, v, seconds)` | 该实现暂无对应能力 | 该实现暂无对应能力 |
| 标签清除 | `Cache::tags('a')->flush()` | 该实现暂无对应能力 | 该实现暂无对应能力 |
| 全局只跑一个 | `Cache::withoutOverlapping(k, fn)` | 该实现暂无对应能力 | 该实现暂无对应能力 |
| 限制并发数 | `Cache::funnel(k)->limit(3)` | 该实现暂无对应能力 | 该实现暂无对应能力 |

Go 与 Rust 可用原子锁实现互斥，但文档没有提供标签或并发限制器。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Cache;

$john = ['name' => 'John'];

Cache::tags(['people', 'artists'])->put('John', $john, 3600);
$john = Cache::tags(['people', 'artists'])->get('John');

Cache::tags(['people', 'authors'])->flush();
Cache::tags('authors')->flush();

Cache::withoutOverlapping('foo', function () {
    // 全基础设施只跑一个
}, lockFor: 120, waitFor: 5);

Cache::funnel('foo')
    ->limit(3)
    ->releaseAfter(60)
    ->block(10)
    ->then(function () {
        // 拿到并发槽位
    });
```

```go [Go]
// 缓存标签：该实现暂无对应能力
// 并发限制器：该实现暂无对应能力
// 互斥可用 cache.Lock，见 §7
```

```rust [Rust]
// 缓存标签：该实现暂无对应能力
// 并发限制器：该实现暂无对应能力
// 互斥可用 cache::lock，见 §7
```

:::

来源：[PHP 缓存标签](https://laravel.com/php/docs/cache#cache-tags) · [PHP 并发限制](https://laravel.com/php/docs/cache#concurrency-limiting)

## 9. 测试 {#cache-testing}

三家在测试里都用内存类 store，并且每个测试从空缓存开始。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 测试 store | `CACHE_STORE=array` | `memory` | `memory` |
| 携带应用上下文 | 测试类自带 | `client.Context()` | `app` 参数 |
| 时间旅行 | 无标准 API | `client.Travel(2 * time.Hour)` | 遵循 application clock |

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Cache;

// phpunit.xml
// <env name="CACHE_STORE" value="array"/>

public function test_report_is_cached(): void
{
    Cache::put('report:monthly', 'total=42', 60);

    $this->assertSame('total=42', Cache::get('report:monthly'));
}
```

```go [Go]
func TestReportsAreCached(t *testing.T) {
    client := tests.New(t)

    client.Get("/reports/monthly").AssertOK()

    cached, err := cache.Has(client.Context(), "report:monthly")
    if err != nil || !cached {
        t.Errorf("the monthly report isn't cached (%v)", err)
    }
}
```

```rust [Rust]
use laravel::cache;
use laravel::testing::prelude::*;

#[laravel::test]
async fn reports_are_cached(app: Application) -> laravel::Result<()> {
    app.get("/reports/monthly").await.assert_ok();

    assert!(cache::has("report:monthly").await?);

    Ok(())
}
```

:::

来源：[Go 缓存测试](https://laravel.com/go/docs/cache#testing) · [Rust 缓存测试](https://laravel.com/rust/docs/cache#testing)

## 10. 迁移要点速查 {#cache-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| facade 换成包函数或模块函数 | [§2](#cache-basics) |
| context 与 await 是必填的 | [§2](#cache-basics) |
| TTL 改成 `time.Duration` 或 `Duration` | [§3](#cache-ttl) |
| `forever` 在 Go/Rust 没有 | [§3](#cache-ttl) |
| `remember` 与 `flexible` 的签名 | [§4](#cache-remember) |
| 计数器与 `pull` 的返回形态 | [§5](#cache-collections) |
| `memo` 与命名 store | [§6](#cache-memo-stores) |
| 锁要显式释放或交给闭包 | [§7](#cache-locks) |
| 标签与并发限制只在 PHP | [§8](#cache-gaps) |
| 测试默认用内存 store | [§9](#cache-testing) |
