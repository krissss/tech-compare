# 数据库入门（Getting Started）

## 0. 一句话结论

三家都能用原生 SQL、查询构造器与模型访问数据库。

差别在配置落在哪、连接怎么找、URL 环境变量叫什么。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 数据源 | MariaDB / MySQL / PostgreSQL / SQLite / SQL Server<br>MongoDB 靠官方扩展包 | PostgreSQL / MySQL / MariaDB / SQLite | PostgreSQL / MySQL / MariaDB / SQLite |
| 配置落点 | `config/database.php` + `.env` | `.env` + `bootstrap/app.go` 的 `configure` | `src/config/database.rs` 的 `#[config::section]` |
| 驱动启用 | PHP 扩展随环境装 | `Options.Drivers` 列表 | `Cargo.toml` 的 feature |
| URL 环境变量 | `DB_URL`（或配置里的 `url`） | `DATABASE_URL` | `DATABASE_URL` |
| 默认连接 | 配置里的 `default` | `DB_CONNECTION` | `DB_CONNECTION` |
| 连接入口 | `DB::connection()` | 靠 `context`（`r` / `ctx`）查找 | `db::connection()` / `db::query!` |
| 事务 | `DB::transaction()` | `db.Transaction(ctx, ...)` | `db::transaction(...)` |
| 读写分离 | `read` / `write` / `sticky` 配置键 | `DB_READ_HOSTS` / `DB_WRITE_URL` | `DB_READ_HOSTS` / `DB_WRITE_URL` |
| 查询监听 | `DB::listen()` | `Options.QueryListener` | `db::listen()` |

心智锚点：

PHP 是「全局 facade + 数组配置」。

Go 把连接放进 `context`，函数只认传入的 `ctx`，读写分离也靠换 context。

Rust 用可 clone 的 connection handle，驱动按编译期 feature 取舍。

来源：[PHP 数据库入门](https://laravel.com/php/docs/database) · [Go 数据库](https://laravel.com/go/docs/database) · [Rust 数据库](https://laravel.com/rust/docs/database)

## 1. 支持的数据源 {#drivers}

PHP 一方支持五种，并可通过 `mongodb/laravel-mongodb` 扩展到 MongoDB。[PHP 简介](https://laravel.com/php/docs/database#introduction)

- MariaDB 10.3+
- MySQL 5.7+
- PostgreSQL 10.0+
- SQLite 3.26.0+
- SQL Server 2017+

Go 基于 `database/sql`，一方支持四种。[Go 简介](https://laravel.com/go/docs/database#introduction)

Rust 同样一方支持四种。[Rust 简介](https://laravel.com/rust/docs/database#introduction)

三家共有的四种是 PostgreSQL、MySQL、MariaDB、SQLite。

SQL Server 只在 PHP 一方支持列表里。

::: code-group

```php [PHP]
// SQL Server 需要装两个扩展及依赖
// sqlsrv
// pdo_sqlsrv
// 以及 Microsoft SQL ODBC driver

// MongoDB 走官方扩展包：mongodb/laravel-mongodb
```

```go [Go]
// bootstrap/app.go —— 驱动是独立包，只编译用到的
import (
    "go.laravel.com/db"
    "go.laravel.com/db/postgres"
)

func Options() laravel.Options {
    return laravel.Options{
        Drivers: []db.Driver{postgres.Driver},
    }
}

// 三个驱动包：db/postgres、db/mysql、db/sqlite
// postgres.Driver / mysql.Driver / sqlite.Driver
// mysql.Driver 同时覆盖 MySQL 与 MariaDB
```

```rust [Rust]
# Cargo.toml
# laravel-rust = { version = "0.1", features = [
#     "database-postgres",
#     "database-sqlite",
# ] }

// 三个 feature：database-postgres / database-mysql / database-sqlite
// database-mysql 同时覆盖 MySQL 与 MariaDB
// 没有数据库 feature 时，laravel::db 模块不存在
```

:::

MySQL 与 MariaDB 共享线协议，但 SQL 有差异。

连 MariaDB 要用 `mariadb://` scheme，让查询构造器生成兼容 SQL。[Go 驱动](https://laravel.com/go/docs/database#drivers) · [Rust 驱动](https://laravel.com/rust/docs/database#drivers)

原生 SQL 不会被跨引擎翻译。[Go 多数据库](https://laravel.com/go/docs/database#using-more-than-one-database) · [Rust 多连接](https://laravel.com/rust/docs/database#driver-neutral-connections)

来源：[PHP 简介](https://laravel.com/php/docs/database#introduction) · [Go 驱动](https://laravel.com/go/docs/database#drivers) · [Rust 驱动](https://laravel.com/rust/docs/database#drivers)

## 2. 配置落点 {#config}

PHP 把全部连接和默认连接写在 `config/database.php`，多数值来自环境变量。[PHP 配置](https://laravel.com/php/docs/database#configuration)

Go 从 `.env` 读 `DATABASE_URL`，驱动注册在 `bootstrap/app.go`，多连接在同文件的 `configure` 里补。[Go 配置](https://laravel.com/go/docs/database#configuration)

Rust 在 `src/config/database.rs` 用 `#[config::section]` 函数返回 `Database`。[Rust 配置](https://laravel.com/rust/docs/database#configuration)

::: code-group

```php [PHP]
<?php

// config/database.php
return [
    'default' => env('DB_CONNECTION', 'mysql'),

    'connections' => [
        'mysql' => [
            'driver'   => 'mysql',
            'url'      => env('DB_URL'),
            'host'     => env('DB_HOST', '127.0.0.1'),
            'port'     => env('DB_PORT', '3306'),
            'database' => env('DB_DATABASE', 'laravel'),
            'username' => env('DB_USERNAME', 'root'),
            'password' => env('DB_PASSWORD', ''),
            'charset'  => 'utf8mb4',
            'prefix'   => '',
        ],
    ],
];
```

```go [Go]
// bootstrap/app.go
package bootstrap

import (
    laravel "go.laravel.com"
    "go.laravel.com/config"
)

// 默认连接来自 .env 的 DATABASE_URL
// DATABASE_URL=postgres://postgres@127.0.0.1/laravel

func configure(cfg *config.Config, env *config.Env) {
    // 在此补命名连接
    _ = cfg
    _ = env
}
```

```rust [Rust]
// src/config/database.rs
use laravel::config::database::Database;
use laravel::config::{self, Env};

// 默认连接来自 DB_CONNECTION 与 DATABASE_URL
// DB_CONNECTION=postgres
// DATABASE_URL=postgres://postgres@127.0.0.1/laravel

#[config::section]
fn database(env: &Env) -> Database {
    Database::from_env(env)
}
```

:::

PHP 的 `config/database.php` 自带多数数据库的示例段。

默认样例环境配置面向 Laravel Sail。[PHP 配置](https://laravel.com/php/docs/database#configuration)

新 Go 应用默认注册 PostgreSQL 驱动，新 Rust 应用默认启用 `database-postgres`。[Go 驱动](https://laravel.com/go/docs/database#drivers) · [Rust 驱动](https://laravel.com/rust/docs/database#drivers)

来源：[PHP 配置](https://laravel.com/php/docs/database#configuration) · [Go 配置](https://laravel.com/go/docs/database#configuration) · [Rust 配置](https://laravel.com/rust/docs/database#configuration)

## 3. 环境变量与 URL 约定 {#env-url}

三家都接受「一个 URL 串起整个连接」的写法。

但变量名不完全一样，这是最容易踩的坑。

| 变量 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 连接串 | `DB_URL`（或配置键 `url`） | `DATABASE_URL` | `DATABASE_URL` |
| 默认连接 | `DB_CONNECTION` | `DB_CONNECTION` | `DB_CONNECTION` |
| 连接池上限 | 无对应 | `DB_MAX_CONNECTIONS` | `DB_MAX_CONNECTIONS` |
| 时间精度 | 无对应 | `DB_TIME_PRECISION` | `DB_TIME_PRECISION` |
| 读副本 | 写在 `read` 配置键 | `DB_READ_HOSTS` | `DB_READ_HOSTS` |
| 写端点 | 写在 `write` 配置键 | `DB_WRITE_URL` | `DB_WRITE_URL` |
| sticky | `sticky` 配置键 | `DB_STICKY` | `DB_STICKY` |

URL 的标准形态是 `driver://username:password@host:port/database?options`。[PHP URL 配置](https://laravel.com/php/docs/database#configuration-using-urls)

Go 与 Rust 都按 scheme 选驱动，并支持 `postgres://`、`mysql://`、`mariadb://`、`sqlite:`。[Go 驱动](https://laravel.com/go/docs/database#drivers) · [Rust 驱动](https://laravel.com/rust/docs/database#drivers)

密码含 `@`、`/`、`:` 时要做 percent-encode，例如 `p@ss` 写成 `p%40ss`。[Go 驱动选项](https://laravel.com/go/docs/database#driver-options)

SQLite 的落点：

- PHP 用 `DB_CONNECTION=sqlite` 加 `DB_DATABASE` 指向文件绝对路径。[PHP SQLite](https://laravel.com/php/docs/database#sqlite-configuration)
- Go 用 `DATABASE_URL=sqlite:storage/database.sqlite`，相对路径相对应用根目录。[Go SQLite](https://laravel.com/go/docs/database#sqlite)
- Rust 用 `DATABASE_URL=sqlite://storage/app/database.sqlite?mode=rwc`，`mode=rwc` 首次使用时建文件。[Rust SQLite](https://laravel.com/rust/docs/database#sqlite)

PHP 默认给 SQLite 连接开外键约束，可用 `DB_FOREIGN_KEYS=false` 关闭。[PHP SQLite](https://laravel.com/php/docs/database#sqlite-configuration)

来源：[PHP URL 配置](https://laravel.com/php/docs/database#configuration-using-urls) · [Go 配置](https://laravel.com/go/docs/database#configuration) · [Rust 配置](https://laravel.com/rust/docs/database#configuration)

## 4. 多连接与连接入口 {#connections}

PHP 用 `DB::connection('name')` 按名取连接，还能拿到底层 PDO。[PHP 多连接](https://laravel.com/php/docs/database#using-multiple-database-connections)

Go 没有取连接的全局入口。

`db.Select`、`db.Exec` 默认跑在默认库上。

要换库就把 `db.Connection(r, "name")` 返回的 context 传下去，原生 SQL、查询构造器、模型、事务都跟着走。[Go 多数据库](https://laravel.com/go/docs/database#using-more-than-one-database)

Rust 的 `db::query!` 默认跑在默认连接上。

按名取用 `db::connection("name")`，再作为第一参数传给宏。[Rust 多连接](https://laravel.com/rust/docs/database#driver-neutral-connections)

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\DB;

$users = DB::connection('sqlite')->select('select * from users');

$pdo = DB::connection()->getPdo();

// 连接名须在 config/database.php 里定义
// 或用 config() 在运行时注册
```

```go [Go]
func Totals(r *web.Request) *web.Response {
    // db.Connection 返回 context 的副本
    reporting := db.Connection(r, "reporting")

    totals, err := db.Select[regionTotal](
        reporting,
        "select region, sum(total) from sales group by region",
    )
    if err != nil {
        return web.Fail(err)
    }

    return web.JSON(totals)
}

// 名字不在 cfg.Database.Connections 里会 panic
// 并列出合法名字
```

```rust [Rust]
use laravel::db;

let reporting = db::connection("reporting")?;
let month = "2026-10";

let totals = db::query!(
    reporting,
    "SELECT region, SUM(total) FROM sales WHERE month = {month} GROUP BY region"
)
.select()
.await?;

// db::default_connection() 返回默认连接
// handle 可廉价 clone，首次查询前不开池
```

:::

Go 的名字拼错被视为代码错误会 panic。[Go 多数据库](https://laravel.com/go/docs/database#using-more-than-one-database)

Rust 可按 `connection.driver()` 分支写特定数据库的 SQL。[Rust 多连接](https://laravel.com/rust/docs/database#driver-neutral-connections)

三者都能在运行时注册新连接：

- Go 在 `configure` 里填 `cfg.Database.Connections`。[Go 配置](https://laravel.com/go/docs/database#configuration)
- Rust 注入 `DatabaseManager`，调 `add_connection` / `remove_connection` / `connect`。[Rust 运行时连接](https://laravel.com/rust/docs/database#laziness-and-dynamic-connections)
- PHP 用 `config()` 运行时注册，命名须出现在 `config/database.php` 允许列表里。[PHP 多连接](https://laravel.com/php/docs/database#using-multiple-database-connections)

查询构造器与模型的写法见 [查询（Queries）](./queries.md)，表结构变更见 [迁移（Migrations）](./migrations.md)。

来源：[PHP 多连接](https://laravel.com/php/docs/database#using-multiple-database-connections) · [Go 多数据库](https://laravel.com/go/docs/database#using-more-than-one-database) · [Rust 多连接](https://laravel.com/rust/docs/database#driver-neutral-connections)

## 5. 事务 {#transactions}

三家都有「闭包式自动事务」和「手动控制」两层。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 自动 | `DB::transaction(fn)` | `db.Transaction(ctx, fn)` | `db::transaction(...)` |
| 带返回值 | 闭包直接 `return` | `db.TransactionValue` | 闭包返回值即结果 |
| 死锁重试 | `attempts:` 命名参数 | `db.TransactionWithAttempts` | `db::transaction_with_attempts` |
| 提交后工作 | 无对应 | `db.AfterCommit` | `db::after_commit` |
| 手动 | `beginTransaction` / `rollBack` / `commit` | 目录有「手动管理」节 | `db::begin` + `commit` / `rollback` |
| 嵌套 | 由连接驱动 savepoint | 嵌套即 savepoint | `transaction.begin()` 建 savepoint |

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\DB;

DB::transaction(function () {
    DB::update('update users set votes = 1');
    DB::delete('delete from posts');
});

// 死锁重试次数
DB::transaction(function () {
    DB::update('update users set votes = 1');
}, attempts: 5);

// 手动控制
DB::beginTransaction();
DB::rollBack();
DB::commit();
```

```go [Go]
func Transfer(ctx context.Context, from, to, amount int64) error {
    return db.Transaction(ctx, func(ctx context.Context) error {
        _, err := db.Exec(ctx,
            "update accounts set balance = balance - ? where id = ?", amount, from)
        if err != nil {
            return err
        }
        _, err = db.Exec(ctx,
            "update accounts set balance = balance + ? where id = ?", amount, to)
        return err
    })
}

// 死锁重试
err := db.TransactionWithAttempts(ctx, 3, func(ctx context.Context) error {
    _, err := db.Exec(ctx, "update accounts set balance = balance + 1 where id = ?", 42)
    return err
})
```

```rust [Rust]
use laravel::db;

let (from, to, amount) = (1_i64, 2_i64, 25_i64);

db::transaction(async |tx| {
    db::query!(tx, "UPDATE accounts SET balance = balance - {amount} WHERE id = {from}")
        .update().await?;
    db::query!(tx, "UPDATE accounts SET balance = balance + {amount} WHERE id = {to}")
        .update().await?;
    Ok(())
})
.await?;

// 死锁重试
db::transaction_with_attempts(3, async |tx| {
    db::query!(tx, "UPDATE accounts SET balance = balance + 1 WHERE id = {id}")
        .update().await?;
    Ok(())
})
.await?;
```

:::

三家的事务都覆盖原生 SQL、查询构造器与模型写入。[PHP 事务](https://laravel.com/php/docs/database#database-transactions) · [Go 事务](https://laravel.com/go/docs/database#transactions) · [Rust 事务](https://laravel.com/rust/docs/database#transactions)

Go 里要留事务外的写入，用 `db.Outside(ctx)`。事务结束后再查的 goroutine 会得到 `db.ErrTransactionEnded`。[Go 事务](https://laravel.com/go/docs/database#transactions)

Rust 里用 `db::default_connection()?.outside_transaction()`；未提交的 `Transaction` 被 drop 会回滚。[Rust 手动管理事务](https://laravel.com/rust/docs/database#managing-a-transaction-yourself)

MySQL 与 MariaDB 执行改表语句会隐式提交事务，所以别把 schema 变更放进事务。[Go 事务](https://laravel.com/go/docs/database#transactions) · [Rust 事务](https://laravel.com/rust/docs/database#transactions)

来源：[PHP 事务](https://laravel.com/php/docs/database#database-transactions) · [Go 事务](https://laravel.com/go/docs/database#transactions) · [Rust 事务](https://laravel.com/rust/docs/database#transactions)

## 6. 读写分离 {#read-write}

三家都把 `SELECT` 发往副本、把写入发往主库，并按方法自动路由。

PHP 靠连接配置里的 `read`、`write`、`sticky` 三个键。[PHP 读写连接](https://laravel.com/php/docs/database#read-and-write-connections)

Go 与 Rust 靠 `DB_READ_HOSTS` 与 `DB_WRITE_URL`，写法几乎一致。[Go 读写连接](https://laravel.com/go/docs/database#read-and-write-connections) · [Rust 读写连接](https://laravel.com/rust/docs/database#read-and-write-connections)

::: code-group

```php [PHP]
<?php

// config/database.php —— 只列出与读写相关的键
'mysql' => [
    'read' => [
        'host' => ['192.0.2.1', '192.0.2.2'],
    ],
    'write' => [
        'host' => ['192.0.2.3'],
    ],
    'sticky' => true,
],

// 写入后不触发后续读取的 stickiness
DB::withoutAffectingStickiness(function () {
    DB::table('jobs')->where('id', $jobId)->update(['started_at' => now()]);
});

// 强制本次读取走写库
$users = DB::connection()->usingWritePdo(
    fn ($connection) => $connection->table('users')->get()
);
```

```go [Go]
// .env
// DATABASE_URL=postgres://user:pass@primary/app
// DB_READ_HOSTS=replica-1.example.com,replica-2.example.com:5433
// DB_WRITE_URL=postgres://user:pass@writer.example.com/app

// 同一个 URL 只能配同一种驱动，Postgres 写库不能配 MySQL 副本
// 命名连接改用 config.Connection 的 ReadHosts / WriteURL / Sticky 字段

// 强制单条查询走主库
post, err := db.Table("posts").Find[models.Post](db.Writer(r), id)

// 本次请求后续读取全走主库
db.ReadFromWriter(r)
```

```rust [Rust]
// .env
// DATABASE_URL=postgres://user:pass@primary/app
// DB_READ_HOSTS=replica-1.example.com,replica-2.example.com:5433
// DB_WRITE_URL=postgres://user:pass@writer.example.com/app

// 命名连接用 Endpoint 配置
use laravel::config::database::{ConnectionConfig, Endpoint};

database.add_connection(
    "reporting",
    ConnectionConfig::new("postgres://app:password@reporting/app")
        .read(Endpoint::hosts(["reporting-replica-1", "reporting-replica-2"])),
);

// 强制单条查询走写库
let order = db::query!("SELECT * FROM orders WHERE id = {id}")
    .use_write_connection()
    .select_one()
    .await?;
```

:::

`DB_READ_HOSTS` 里的副本默认继承 `DATABASE_URL` 的凭据与库名，只换 host。

也可给某个副本写完整 URL 来单独指定凭据，两种写法能混用。[Go 读写连接](https://laravel.com/go/docs/database#read-and-write-connections) · [Rust 读写连接](https://laravel.com/rust/docs/database#read-and-write-connections)

副本随机选择。

PHP 在 `host` 数组有多值时每个请求随机挑一台。[PHP 读写连接](https://laravel.com/php/docs/database#read-and-write-connections)

Go 每次 `select` 随机挑副本。[Go 读写连接](https://laravel.com/go/docs/database#read-and-write-connections)

Rust 每个新连接随机挑副本。[Rust 读写连接](https://laravel.com/rust/docs/database#read-and-write-connections)

sticky 默认开启：本次请求或任务写过后，后续读取走主库，保证读到自己的写入。

要关掉就把 `DB_STICKY` 设为 `false`，Go 的命名连接设 `config.NeverSticky`，Rust 的代码配置调 `.sticky(false)`。[Go 读写连接](https://laravel.com/go/docs/database#read-and-write-connections) · [Rust 读写连接](https://laravel.com/rust/docs/database#read-and-write-connections)

跨请求防陈旧读取，三家都提供 web 中间件：

- PHP 用 `PreventStaleDatabaseReads`，默认窗口 2 秒。[PHP 陈旧读取](https://laravel.com/php/docs/database#preventing-stale-database-reads)
- Go 用 `middleware.PreventStaleDatabaseReads{}`，`Window` 字段可调。[Go 陈旧读取](https://laravel.com/go/docs/database#preventing-stale-reads-across-requests)
- Rust 用 `PreventStaleDatabaseReads::default()`，可传 duration。[Rust 陈旧读取](https://laravel.com/rust/docs/database#preventing-stale-database-reads)

三者都依赖 session，必须排在 `StartSession` 之后。

来源：[PHP 读写连接](https://laravel.com/php/docs/database#read-and-write-connections) · [Go 读写连接](https://laravel.com/go/docs/database#read-and-write-connections) · [Rust 读写连接](https://laravel.com/rust/docs/database#read-and-write-connections)

## 7. 连接池与连接管理 {#pooling}

Go 与 Rust 都有连接池，默认每个连接最多 10 个打开连接，可用 `DB_MAX_CONNECTIONS` 调整。[Go 配置](https://laravel.com/go/docs/database#defining-more-connections) · [Rust 配置](https://laravel.com/rust/docs/database#defining-more-connections)

PHP 的 database 页没有连接池配置项。[PHP 配置](https://laravel.com/php/docs/database#configuration)

三家的连接都是惰性打开：首次查询时才建，库不可达不会阻止应用启动。[Go 配置](https://laravel.com/go/docs/database#defining-more-connections) · [Rust 配置](https://laravel.com/rust/docs/database#defining-more-connections)

::: code-group

```php [PHP]
<?php

// 连接池：该实现暂无对应能力
// 连接管理通过 config/database.php 的连接定义
// 与 DB::connection('name') 完成

use Illuminate\Support\Facades\DB;

$connection = DB::connection('reporting');
```

```go [Go]
// bootstrap/app.go
func configure(cfg *config.Config, env *config.Env) {
    // 每个新物理连接都执行的 session 设置
    cfg.Database.Init = []string{"set search_path to app, public"}

    cfg.Database.Connections = map[string]config.Connection{
        "reporting": {
            URL:            env.String("REPORTING_DATABASE_URL", ""),
            MaxConnections: 20,
        },
    }
}

// DB_MAX_CONNECTIONS=25 调整默认连接池大小
// URL 为空的连接，其上每次查询都会失败
```

```rust [Rust]
// src/config/database.rs
#[config::section]
fn database(env: &Env) -> Database {
    let mut database = Database::from_env(env);

    database.add_connection(
        "reporting",
        ConnectionConfig::new(env.get("REPORTING_DATABASE_URL").unwrap_or_default())
            .max_connections(20)
            .acquire_timeout(5.seconds())
            .initialize("SET search_path TO app, public"),
    );

    database
}

// 获取连接默认等待 30 秒后返回错误
// 还有 idle_timeout / max_lifetime
```

:::

Go 的 TLS 与超时写进 URL query string，例如 `sslmode=require` 或 `tls=true`。[Go 驱动选项](https://laravel.com/go/docs/database#driver-options)

Rust 除了 URL 参数，还能用 `.initialize(...)` 在每次开新连接时跑 SQL。[Rust 连接选项](https://laravel.com/rust/docs/database#typed-options-and-session-policy)

PostgreSQL 的 pooled 连接（如 PgBouncer）在三家都有对应处理：

- PHP 有 `pooled` / `direct` 配置，迁移与 `db:show` 自动走直连。[PHP 连接池](https://laravel.com/php/docs/database#pooled-postgresql-connections)
- Rust 用 `statement_cache_capacity=0` 走 unnamed statements。[Rust 连接选项](https://laravel.com/rust/docs/database#typed-options-and-session-policy)
- Go 该页未提供对应小节。

来源：[Go 配置](https://laravel.com/go/docs/database#defining-more-connections) · [Rust 连接选项](https://laravel.com/rust/docs/database#typed-options-and-session-policy) · [PHP 连接池](https://laravel.com/php/docs/database#pooled-postgresql-connections)

## 8. 查询事件与监听 {#events}

三家都能对每条成功执行的查询拿到回调，用来记录慢查询。

PHP 用 `DB::listen()`，另有累计耗时监控 `DB::whenQueryingForLongerThan()`。[PHP 查询监听](https://laravel.com/php/docs/database#listening-for-query-events)

Go 在 `Options` 上挂 `QueryListener`。[Go 查询监听](https://laravel.com/go/docs/database#listening-for-queries)

Rust 用 `db::listen()`。[Rust 查询监听](https://laravel.com/rust/docs/database#query-diagnostics)

::: code-group

```php [PHP]
<?php

namespace App\Providers;

use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        DB::listen(function (QueryExecuted $query) {
            // $query->sql
            // $query->bindings
            // $query->time
            // $query->toRawSql()
        });

        DB::whenQueryingForLongerThan(500, function ($connection, $event) {
            // 单次请求累计查询超时
        });
    }
}
```

```go [Go]
// bootstrap/app.go
func Options() laravel.Options {
    return laravel.Options{
        QueryListener: func(ctx context.Context, q db.ExecutedQuery) {
            if q.Duration > 500*time.Millisecond {
                slog.WarnContext(
                    ctx, "slow query",
                    "connection", q.Connection,
                    "sql", q.SQL,
                    "duration", q.Duration,
                )
            }
        },
    }
}

// LOG_LEVEL=debug 可把每条查询写进日志
```

```rust [Rust]
// src/app.rs
.booted(async |_| {
    db::listen(|query| {
        if query.elapsed > 500.milliseconds() {
            tracing::warn!(
                connection = %query.connection,
                sql = %query.sql,
                elapsed = %query.elapsed,
                location = %query.location,
                "slow query",
            );
        }
    });
})

// QueryInfo 还带 bindings，绑定值默认不记录
```

:::

三家的回调都跨越所有连接，并包含事务的 begin、commit、rollback 与 savepoint。[Go 查询监听](https://laravel.com/go/docs/database#listening-for-queries) · [Rust 查询监听](https://laravel.com/rust/docs/database#query-diagnostics)

绑定值默认不进日志，避免密码与 token 泄漏。[Go 查询监听](https://laravel.com/go/docs/database#listening-for-queries) · [Rust 查询监听](https://laravel.com/rust/docs/database#query-diagnostics)

数据库繁忙监控只有 PHP 提供：`db:monitor` 超过阈值时派发 `DatabaseBusy` 事件。[PHP 监控数据库](https://laravel.com/php/docs/database#monitoring-your-databases)

来源：[PHP 查询监听](https://laravel.com/php/docs/database#listening-for-query-events) · [Go 查询监听](https://laravel.com/go/docs/database#listening-for-queries) · [Rust 查询监听](https://laravel.com/rust/docs/database#query-diagnostics)
