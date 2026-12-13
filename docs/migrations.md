# 迁移（Migrations）

## 0. 一句话结论

三家都把表结构变更写成代码，按文件名时间顺序执行，并在 `migrations` 表里记账。
差别在四个地方：

- 迁移是类还是函数
- 框架怎么发现迁移文件
- 能不能回退
- 事务怎么绑定

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 形态 | 继承 `Migration` 的类，含 `up()` 与 `down()` | `func(ctx context.Context) error` 函数 | `async fn migrate(tx: &mut Transaction)` 函数 |
| 生成命令 | `php artisan make:migration` | `laravel make:migration` | `laravel make:migration` |
| 发现方式 | 框架扫描 `database/migrations` 目录 | 手工列进 `All` 切片 | `migrations!` 宏编译期嵌入目录 |
| 写入方向 | `up()` 前进，`down()` 回退 | 只前进，无 `down` | 只前进，无 `down` |
| 回退命令 | `migrate:rollback` / `reset` / `refresh` | 无 | 无 |
| 运行命令 | `php artisan migrate` | `laravel migrate`，线上用 `./app migrate` | `laravel migrate`，线上用 `./app migrate` |
| 重建 | `migrate:fresh` | `migrate:fresh` | `migrate:fresh` |
| 事务 | 命令级，迁移里可用 `DB::transaction` | 函数参数 `ctx` 自动带上事务 | 函数参数 `tx` 自动带上事务 |
| 压缩 | `schema:dump --prune` | `schema:dump --prune` | `schema:dump --prune` |
| 生产确认 | `--force` | `--force` | `--force` |

心智锚点：PHP 的迁移是「一对方法」，Go 与 Rust 的迁移是「一个只前进的函数」。
PHP 靠目录扫描自动发现，Go 靠 `All` 列表，Rust 靠编译期宏。
回退在 PHP 是一条命令，在 Go 与 Rust 是一份新写的前向迁移。

来源：[PHP 迁移](https://laravel.com/php/docs/migrations) · [Go 迁移](https://laravel.com/go/docs/migrations) · [Rust 迁移](https://laravel.com/rust/docs/migrations)

## 1. 生成迁移文件 {#gen}

三家的生成命令同名，产物都放进 `database/migrations`，文件名以 UTC 时间开头。[PHP 生成迁移](https://laravel.com/php/docs/migrations#generating-migrations) · [Go 生成迁移](https://laravel.com/go/docs/migrations#generating-migrations) · [Rust 生成迁移](https://laravel.com/rust/docs/migrations#generating-migrations)

::: code-group

```php [PHP]
php artisan make:migration create_posts_table

php artisan make:migration create_posts_table --path=database/migrations
```

```go [Go]
laravel make:migration create_posts_table

laravel make:migration add_featured_flag --table=posts
```

```rust [Rust]
laravel make:migration create_posts_table

laravel make:migration add_slug_to_posts_table
```

:::

三家都从名字猜表名与操作：

- `create_posts_table` 生成建表骨架
- `add_slug_to_posts_table` 生成改表骨架，取最后一个 `_to_`、`_from_` 或 `_in_` 后面的名字作表名
- 猜不出表名时生成空骨架

Go 与 Rust 还能用 `--create=posts` 或 `--table=posts` 显式指定。[Go 生成迁移](https://laravel.com/go/docs/migrations#generating-migrations) · [Rust 生成迁移](https://laravel.com/rust/docs/migrations#generating-migrations)

Go 的 `make:migration` 还会把新迁移追加到 `All` 列表，Rust 则靠编译期宏扫描目录，无需登记。[Go 注册迁移](https://laravel.com/go/docs/migrations#registering-migrations) · [Rust 注册迁移](https://laravel.com/rust/docs/migrations#registering-migrations)

## 2. 迁移结构 {#structure}

PHP 一个迁移类有 `up()` 与 `down()` 两个方法，后者反转前者的操作。[PHP 迁移结构](https://laravel.com/php/docs/migrations#migration-structure)

Go 一个迁移是一个函数，接收 `context.Context` 并返回 `error`。[Go 迁移结构](https://laravel.com/go/docs/migrations#migration-structure)

Rust 一个迁移是一个 `pub async fn migrate`，接收 `&mut Transaction<'_>`。[Rust 迁移结构](https://laravel.com/rust/docs/migrations#migration-structure)

::: code-group

```php [PHP]
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('posts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('title');
            $table->timestamp('published_at')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'published_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('posts');
    }
};
```

```go [Go]
// database/migrations/2026_11_10_120000_create_posts_table.go
package migrations

import (
    "context"

    "go.laravel.com/schema"
)

func createPostsTable(ctx context.Context) error {
    return schema.Create(ctx, "posts", func(table *schema.Blueprint) {
        table.ID()
        table.ForeignID("user_id").Constrained().CascadeOnDelete()
        table.String("title")
        table.Timestamp("published_at").Nullable()
        table.Timestamps()

        table.Index("user_id", "published_at")
    })
}
```

```rust [Rust]
// database/migrations/2026_10_27_143000_create_posts_table.rs
use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("posts", |table| {
            table.id();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.string("title");
            table.timestamp("published_at").nullable();
            table.timestamps();

            table.index(["user_id", "published_at"]);
        })
        .await
}
```

:::

三家的 schema builder 生成同一种跨库 SQL，支持 PostgreSQL、MySQL、MariaDB 与 SQLite。[Go 迁移结构](https://laravel.com/go/docs/migrations#migration-structure) · [Rust 迁移结构](https://laravel.com/rust/docs/migrations#migration-structure)

Go 与 Rust 的迁移里也能跑查询，用来回填新列：

- Go 用 `db.Exec`、查询构造器或模型
- Rust 用 `db::query!`，迁移运行在应用上下文里，`config()` 与容器服务都可用

来源：[Go 迁移结构](https://laravel.com/go/docs/migrations#migration-structure) · [Rust 迁移结构](https://laravel.com/rust/docs/migrations#migration-structure)

### 2.1 改表与撤销 {#alter}

Go 与 Rust 的迁移只前进，没有 `down` 函数，也没有 rollback 命令。[Go 改已运行的迁移](https://laravel.com/go/docs/migrations#changing-a-migration-that-has-run) · [Rust 改已运行的迁移](https://laravel.com/rust/docs/migrations#changing-a-migration-that-has-run)

要撤销一个已发布的变更，就再写一条前向迁移。

::: code-group

```php [PHP]
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('posts', function (Blueprint $table) {
            $table->dropColumn('published_at');
        });
    }

    public function down(): void
    {
        Schema::table('posts', function (Blueprint $table) {
            $table->timestamp('published_at')->nullable();
        });
    }
};
```

```go [Go]
// database/migrations/2026_11_12_090000_drop_posts_published_at.go
package migrations

import (
    "context"

    "go.laravel.com/schema"
)

func dropPostsPublishedAt(ctx context.Context) error {
    return schema.Alter(ctx, "posts", func(table *schema.Blueprint) {
        table.DropColumn("published_at")
    })
}
```

```rust [Rust]
// database/migrations/2026_11_02_090000_drop_posts_published_at.rs
use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("posts", |table| {
            table.drop_column("published_at");
        })
        .await
}
```

:::

已运行过的迁移不要改内容或改名：[Go 改已运行的迁移](https://laravel.com/go/docs/migrations#changing-a-migration-that-has-run) · [Rust 改已运行的迁移](https://laravel.com/rust/docs/migrations#changing-a-migration-that-has-run)

- 改了内容不会重跑
- 改了名字会再跑一次

本地还没发布时可以直接改原文件，再用 `migrate:fresh` 重建。[Go 重建数据库](https://laravel.com/go/docs/migrations#rebuilding-the-database) · [Rust 重建数据库](https://laravel.com/rust/docs/migrations#rebuilding-the-database)

Go 按 `All` 里的 `Name` 记账，Rust 按文件名记账，都不含扩展名。[Go 注册迁移](https://laravel.com/go/docs/migrations#registering-migrations) · [Rust 迁移结构](https://laravel.com/rust/docs/migrations#migration-structure)

## 3. 注册迁移 {#register}

PHP 由框架扫描 `database/migrations` 目录，不需要手工登记。[PHP 生成迁移](https://laravel.com/php/docs/migrations#generating-migrations)

Go 不能运行时发现函数，要在 `migrations.go` 的 `All` 里列出，再交给 `bootstrap/app.go`。[Go 注册迁移](https://laravel.com/go/docs/migrations#registering-migrations)

Rust 用 `migrations!` 宏在编译期读目录并嵌入每个 `.rs` 文件，再交给 `Application::configure()`。[Rust 注册迁移](https://laravel.com/rust/docs/migrations#registering-migrations)

::: code-group

```php [PHP]
<?php
// PHP 无需注册文件
// 框架自动加载 database/migrations 下的全部迁移类
```

```go [Go]
// database/migrations/migrations.go
package migrations

import "go.laravel.com/db"

var All = []db.Migration{
    {Name: "2026_11_10_120000_create_posts_table", Run: createPostsTable},
    {Name: "2026_11_10_160000_index_posts_slug", Run: indexPostsSlug, NoTransaction: true},
}

// bootstrap/app.go
return laravel.Options{
    Migrations: migrations.All,
}
```

```rust [Rust]
// src/app.rs
use laravel::Application;
use laravel::foundation::ApplicationBuilder;

laravel::db::migrations!(fn migrations = "database/migrations");

pub fn configure() -> ApplicationBuilder {
    Application::configure()
        .with_migrations(migrations())
}
```

:::

Go 的 `migrate` 按 `Name` 排序执行，与 `All` 里的顺序无关。[Go 注册迁移](https://laravel.com/go/docs/migrations#registering-migrations)

Rust 的宏不扫描子目录，迁移文件要直接放在 `database/migrations` 下。[Rust 注册迁移](https://laravel.com/rust/docs/migrations#registering-migrations)

新增或删除 Rust 迁移文件时，Cargo 不会自动察觉，需要 `build.rs` 监听目录。

```rust
// build.rs
fn main() {
    println!("cargo::rerun-if-changed=database/migrations");
}
```

来源：[Go 注册迁移](https://laravel.com/go/docs/migrations#registering-migrations) · [Rust 重新构建](https://laravel.com/rust/docs/migrations#rebuilding-after-adding-a-migration)

## 4. 运行迁移 {#run}

::: code-group

```php [PHP]
php artisan migrate

php artisan migrate:status

php artisan migrate --pretend

php artisan migrate --isolated

php artisan migrate --force
```

```go [Go]
laravel migrate

laravel migrate:status

laravel migrate:fresh

laravel migrate:fresh --seed

laravel migrate --database reporting

./app migrate --force
```

```rust [Rust]
laravel migrate

laravel migrate:status

laravel migrate:fresh

laravel migrate:fresh --seed

laravel migrate --database reporting

./app migrate --force
```

:::

`migrate` 只跑未执行的迁移，首次运行时建 `migrations` 表。[PHP 运行迁移](https://laravel.com/php/docs/migrations#running-migrations) · [Go 运行迁移](https://laravel.com/go/docs/migrations#running-migrations) · [Rust 运行迁移](https://laravel.com/rust/docs/migrations#running-migrations)

`migrate:status` 的额外状态三家一致：

- `pending, out of order`：有更早的未跑迁移，通常是从别的分支合进来的
- `ran, not registered`：库里跑过，但代码里已找不到

来源：[Go 检查迁移状态](https://laravel.com/go/docs/migrations#checking-which-migrations-have-run) · [Rust 检查迁移状态](https://laravel.com/rust/docs/migrations#checking-which-migrations-have-run)

生产环境三家都会在执行前要确认，传 `--force` 跳过提示。[PHP 强制运行](https://laravel.com/php/docs/migrations#running-migrations) · [Go 生产环境运行](https://laravel.com/go/docs/migrations#running-migrations-in-production) · [Rust 生产环境运行](https://laravel.com/rust/docs/migrations#running-migrations-in-production)

`migrate:fresh` 三家都会丢掉所有表再从头跑，不要对共享库执行。[Go 重建数据库](https://laravel.com/go/docs/migrations#rebuilding-the-database) · [Rust 重建数据库](https://laravel.com/rust/docs/migrations#rebuilding-the-database)

换连接三家都用 `--database`，每个连接各有一张 `migrations` 表。[PHP 迁移连接](https://laravel.com/php/docs/migrations#migration-structure) · [Go 选择连接](https://laravel.com/go/docs/migrations#choosing-a-connection) · [Rust 选择连接](https://laravel.com/rust/docs/migrations#choosing-a-connection)

## 5. 回滚与重建 {#rollback}

只有 PHP 提供整组回滚命令。[PHP 回滚迁移](https://laravel.com/php/docs/migrations#rolling-back-migrations)

::: code-group

```php [PHP]
php artisan migrate:rollback

php artisan migrate:rollback --step=5

php artisan migrate:rollback --batch=3

php artisan migrate:reset

php artisan migrate:refresh

php artisan migrate:refresh --seed
```

```go [Go]
// 无 rollback 命令
// 撤销已发布的变更请写一条新的前向迁移
laravel migrate:fresh
```

```rust [Rust]
// 无 rollback 命令
// 撤销已发布的变更请写一条新的前向迁移
laravel migrate:fresh
```

:::

PHP 按「批次」回滚，一次 `migrate` 里的多个文件共享一个批次号。[PHP 回滚迁移](https://laravel.com/php/docs/migrations#rolling-back-migrations)

`--step` 让每个迁移单独成批，便于逐条回滚。[PHP 运行迁移](https://laravel.com/php/docs/migrations#running-migrations)

Go 与 Rust 用 `migrate:fresh` 从头重建本地库，线上靠前向迁移推进。[Go 重建数据库](https://laravel.com/go/docs/migrations#rebuilding-the-database) · [Rust 重建数据库](https://laravel.com/rust/docs/migrations#rebuilding-the-database)

来源：[PHP 回滚迁移](https://laravel.com/php/docs/migrations#rolling-back-migrations) · [Go 改已运行的迁移](https://laravel.com/go/docs/migrations#changing-a-migration-that-has-run) · [Rust 改已运行的迁移](https://laravel.com/rust/docs/migrations#changing-a-migration-that-has-run)

## 6. 事务与无事务 {#tx}

Go 与 Rust 把事务绑在迁移函数签名上：

- Go 的 `ctx` 携带事务，里面的 schema 调用、查询、模型写入都加入同一事务
- Rust 接收 `&mut Transaction<'_>` 时，迁移与 `migrations` 表记录包在一个事务里

PostgreSQL 与 SQLite 上失败会干净回滚。[Go 迁移结构](https://laravel.com/go/docs/migrations#migration-structure) · [Rust 迁移结构](https://laravel.com/rust/docs/migrations#migration-structure)

MySQL 与 MariaDB 执行 DDL 时隐式提交，所以失败可能留下已生效的语句。[Go 迁移结构](https://laravel.com/go/docs/migrations#migration-structure) · [Rust 迁移结构](https://laravel.com/rust/docs/migrations#migration-structure)

避开半应用状态的做法是每个表变更单独一个迁移。[Go 迁移结构](https://laravel.com/go/docs/migrations#migration-structure) · [Rust 迁移结构](https://laravel.com/rust/docs/migrations#migration-structure)

无事务场景三家写法不同：

- PHP 在迁移里显式用 `DB::transaction()`
- Go 在 `All` 里给条目设 `NoTransaction: true`，`ctx` 改带连接池
- Rust 把参数从 `&mut Transaction` 换成 `&Connection`

::: code-group

```php [PHP]
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::statement('CREATE INDEX CONCURRENTLY posts_slug_index ON posts (slug)');
    }

    public function down(): void
    {
        DB::statement('DROP INDEX CONCURRENTLY posts_slug_index');
    }
};
```

```go [Go]
// database/migrations/migrations.go
var All = []db.Migration{
    {Name: "2026_11_10_160000_index_posts_slug", Run: indexPostsSlug, NoTransaction: true},
}

// database/migrations/2026_11_10_160000_index_posts_slug.go
func indexPostsSlug(ctx context.Context) error {
    if _, err := db.Exec(ctx, "drop index concurrently if exists posts_slug_index"); err != nil {
        return err
    }

    return schema.Alter(ctx, "posts", func(table *schema.Blueprint) {
        table.Index("slug").Online()
    })
}
```

```rust [Rust]
// database/migrations/2026_10_27_160000_index_posts_slug.rs
use laravel::db::Connection;

pub async fn migrate(db: &Connection) -> laravel::Result<()> {
    db.query("DROP INDEX CONCURRENTLY IF EXISTS posts_slug_index")
        .statement()
        .await?;

    db.schema()
        .alter("posts", |table| {
            table.index("slug").online();
        })
        .await?;

    Ok(())
}
```

:::

无事务迁移失败后，已执行的语句不会撤销，下次从第一条重跑。[Go 无事务迁移](https://laravel.com/go/docs/migrations#running-a-migration-without-a-transaction) · [Rust 无事务迁移](https://laravel.com/rust/docs/migrations#running-a-migration-without-a-transaction)

所以这类迁移要写成幂等的，例如先 `IF EXISTS` 再建索引。[Go 无事务迁移](https://laravel.com/go/docs/migrations#running-a-migration-without-a-transaction) · [Rust 无事务迁移](https://laravel.com/rust/docs/migrations#running-a-migration-without-a-transaction)

来源：[Go 无事务迁移](https://laravel.com/go/docs/migrations#running-a-migration-without-a-transaction) · [Rust 无事务迁移](https://laravel.com/rust/docs/migrations#running-a-migration-without-a-transaction)

## 7. 压缩迁移 {#squash}

迁移文件积累过多时，三家都提供 `schema:dump` 把当前结构导成一个 SQL 文件。[PHP 压缩迁移](https://laravel.com/php/docs/migrations#squashing-migrations) · [Go 压缩迁移](https://laravel.com/go/docs/migrations#squashing-migrations) · [Rust 压缩迁移](https://laravel.com/rust/docs/migrations#squashing-migrations)

::: code-group

```php [PHP]
php artisan schema:dump

php artisan schema:dump --prune

php artisan schema:dump --database=testing --prune
```

```go [Go]
laravel schema:dump

laravel schema:dump --prune

laravel schema:dump --without-migration-data
```

```rust [Rust]
laravel schema:dump

laravel schema:dump --prune

laravel migrate:fresh --schema-path=database/schema/archive-schema.sql
```

:::

`--prune` 会删掉迁移文件，只留结构文件。[PHP 压缩迁移](https://laravel.com/php/docs/migrations#squashing-migrations) · [Go 压缩迁移](https://laravel.com/go/docs/migrations#squashing-migrations) · [Rust 压缩迁移](https://laravel.com/rust/docs/migrations#squashing-migrations)

新库迁移时先灌结构文件，再跑 dump 之后新增的迁移。[PHP 压缩迁移](https://laravel.com/php/docs/migrations#squashing-migrations) · [Go 压缩迁移](https://laravel.com/go/docs/migrations#squashing-migrations) · [Rust 压缩迁移](https://laravel.com/rust/docs/migrations#squashing-migrations)

Go 与 Rust 把结构文件也嵌进二进制，线上只带编译产物也能建库。[Go 压缩迁移](https://laravel.com/go/docs/migrations#squashing-migrations) · [Rust 压缩迁移](https://laravel.com/rust/docs/migrations#squashing-migrations)

结构文件要提交到仓库，并且每个测试连接各导一份。[PHP 压缩迁移](https://laravel.com/php/docs/migrations#squashing-migrations) · [Go 压缩迁移](https://laravel.com/go/docs/migrations#squashing-migrations) · [Rust 压缩迁移](https://laravel.com/rust/docs/migrations#squashing-migrations)

## 8. 迁移要点速查 {#migrations-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 类改成单函数，去掉 `down()` | [§2](#structure) |
| 撤销改为写一条前向迁移 | [§2.1](#alter) |
| 目录扫描改成 `All` 列表或编译期宏 | [§3](#register) |
| `make:migration` 三家同名 | [§1](#gen) |
| `migrate` 与 `migrate:status` 三家同名 | [§4](#run) |
| 回滚命令是 PHP 专属 | [§5](#rollback) |
| 事务绑在 Go 的 `ctx` 与 Rust 的 `tx` 上 | [§6](#tx) |
| 无事务迁移要写成幂等 | [§6](#tx) |
| 压缩用 `schema:dump --prune` | [§7](#squash) |
