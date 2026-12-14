# 查询（Queries）

## 0. 一句话结论

本篇只讲查询构造器：直接面向表，不经过模型。
三家都是链式构建、执行时才访问数据库，条件与写入的写法一一对应。

差别集中在列怎么表示、类型何时检查。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 入口 | `DB::table('users')` | `db.Table("users")` | `db::table("users")` |
| 查询对象 | 流式 Builder | `*db.Query`，每条 clause 返回新值 | `db::Builder`，普通值可 clone |
| 列 | 字符串 | 字符串，构建期校验 | `col("votes")` 表达式，编译期校验 |
| 条件 | `where('votes', '>', 100)` | `WhereGt("votes", 100)` | `filter(col("votes").gt(100))` |
| 条件组合 | 闭包分组 | `WhereGroup(func(q))` | `&` / `|` / `!` |
| 写入值 | 数组 | `db.Values{...}` | `values! {...}` |
| 原生 SQL | `DB::raw()` / `whereRaw()` | `db.Raw()` / `WhereRaw()` | `db::raw!()` / `AssertSqlSafe` |
| 拼错列名 | 运行期 SQL 报错 | 构建期 panic，列出合法列 | 编译不过 |

心智锚点：
`DB::table('users')` ≈ `db.Table("users")` ≈ `db::table("users")`。

PHP 的字符串列名最灵活，错误最晚暴露。

Go 在构建期校验列名，拼错立即 panic。

Rust 把列变成表达式，错列名与错类型在编译期拦下。

模型级查询（返回模型实例）见[查询模型](./models.md#model-query)，本篇不重复。

来源：[PHP 查询构造器](https://laravel.com/php/docs/queries) · [Go 查询构造器](https://laravel.com/go/docs/queries) · [Rust 查询构造器](https://laravel.com/rust/docs/queries)

## 1. 入口与执行时机 {#entry}

三家都先构建查询，再执行。

PHP 在 `get()` 等方法调用时生成 SQL。

Go 的 clause 返回新 query，原始 query 不变，直到传 context 的方法才连库。

Rust 在 `await` 前不访问数据库，运行方法只 borrow builder，同一个查询可先用 `count()` 再继续构造。

::: code-group

```php [PHP]
use Illuminate\Support\Facades\DB;

$query = DB::table('users')->where('active', 1);

$users = $query->orderBy('id')->get();
$total = $query->count();
```

```go [Go]
import "go.laravel.com/db"

active := db.Table("users").WhereEq("active", true)

users, err := active.OrderBy("id").Get[User](ctx)
total, err := active.Count(ctx)
```

```rust [Rust]
use laravel::db::{self, col};

let active = db::table("users").filter(col("active").eq(true));

let users: Vec<User> = active.clone().order_by("id").get().await?;
let total: u64 = active.count().await?;
```

:::

来源：[PHP 运行查询](https://laravel.com/php/docs/queries#running-database-queries) · [Go 运行查询](https://laravel.com/go/docs/queries#running-queries) · [Rust 运行查询](https://laravel.com/rust/docs/queries#running-queries)

## 2. 取行 {#retrieve}

三家都能一次取整批、取首行、按主键取、取单列值。

查不到时各家行为不同，见本节末尾。

::: code-group

```php [PHP]
use Illuminate\Support\Facades\DB;

$users = DB::table('users')->get();

$user = DB::table('users')->where('name', 'John')->first();

$user = DB::table('users')->where('name', 'John')->firstOrFail();

$email = DB::table('users')->where('name', 'John')->value('email');

$email = DB::table('users')->where('name', 'John')->soleValue('email');

$user = DB::table('users')->find(3);

$titles = DB::table('users')->pluck('name', 'id');

$exists = DB::table('orders')->where('finalized', 1)->exists();
```

```go [Go]
import "go.laravel.com/db"

users, err := db.Table("users").Get[User](ctx)

user, err := db.Table("users").WhereEq("name", "John").First[User](ctx)

user, err := db.Table("users").Find[User](ctx, 3)

email, err := db.Table("users").WhereEq("name", "Taylor").Value[string](ctx, "email")

titles, err := db.Table("users").Pluck[string](ctx, "name")

exists, err := db.Table("orders").WhereEq("finalized", 1).Exists(ctx)
```

```rust [Rust]
use laravel::db::{self, col};

let users: Vec<User> = db::table("users").get().await?;

let user: Option<User> = db::table("users")
    .filter(col("name").eq("John"))
    .first()
    .await?;

let user: Option<User> = db::table("users").find(3).await?;

let email: Option<String> = db::table("users")
    .filter(col("name").eq("Taylor"))
    .value("email")
    .await?;

let titles: Vec<String> = db::table("users").pluck("name").await?;

let exists: bool = db::table("orders")
    .filter(col("finalized").eq(true))
    .exists()
    .await?;
```

:::

查不到时的行为：

- PHP 的 `first()` 返回 `null`，`firstOrFail()` 抛 `RecordNotFoundException`，未捕获时转 404。[PHP 取单行](https://laravel.com/php/docs/queries#retrieving-a-single-row-column-from-a-table)
- Go 的 `First` / `Find` / `Value` 返回 `*db.NotFoundError`，`Sole` 多行时返回 `*db.MultipleRowsError`。[Go 取行](https://laravel.com/go/docs/queries#retrieving-rows)
- Rust 的 `find` / `first` / `value` 返回 `Option`，可用 prelude 的 `or_abort(404)` 直接转 404；`sole` 无匹配返回 404、多行返回 500。[Rust 取行](https://laravel.com/rust/docs/queries#retrieving-rows)

## 3. 聚合与分块 {#aggregate}

三家都提供 count / sum / avg / min / max 与存在性判断。

大表遍历用按键分块，避免 offset 随页码增大而变慢。

::: code-group

```php [PHP]
use Illuminate\Support\Facades\DB;

$users = DB::table('users')->count();

$price = DB::table('orders')->max('price');

$price = DB::table('orders')->where('finalized', 1)->avg('price');

$buyers = DB::table('orders')->distinct('user_id')->count('user_id');

DB::table('users')->where('active', false)
    ->chunkById(100, function ($users) {
        foreach ($users as $user) {
            DB::table('users')->where('id', $user->id)->update(['active' => true]);
        }
    });
```

```go [Go]
import "go.laravel.com/db"

users, err := db.Table("users").Count(ctx)

votes, err := db.Table("posts").WhereEq("user_id", 42).Sum[int64](ctx, "votes")

rating, err := db.Table("reviews").Avg[*float64](ctx, "stars")

buyers, err := db.Table("orders").CountDistinct(ctx, "user_id")

inactive := db.Table("users").WhereEq("active", false)
for users, err := range inactive.ChunkByID[User](ctx, 100, "id") {
    if err != nil {
        return err
    }
    // 处理本页
}
```

```rust [Rust]
use laravel::db::{self, col};
use laravel::stream::TryStreamExt;

let users: u64 = db::table("users").count().await?;

let votes: Option<i64> = db::table("posts")
    .filter(col("user_id").eq(42))
    .sum("votes")
    .await?;

let rating: Option<f64> = db::table("reviews").avg("stars").await?;

let mut pages = db::table("users")
    .filter(col("active").eq(false))
    .chunk_by_id::<User>(100, "id");
while let Some(users) = pages.try_next().await? {
    // 处理本页
}
```

:::

Go 的 `Sum` / `Avg` / `Min` / `Max` 要显式给结果类型。

可能无匹配行时读指针类型，例如 `Avg[*float64]` / `Max[*int64]`，`NULL` 对应 `nil`。

Rust 的聚合返回 `Option`，列表达式也能做聚合，例如 `col("user_id").count_distinct()`。

分块遍历中若要写库，三家都应按主键分块（PHP `chunkById` / `chunkByIdDesc`，Go `ChunkByID` / `ChunkByIDDesc`，Rust `chunk_by_id` / `lazy_by_id`），普通 `chunk` 用 limit + offset，只适合循环不改变匹配行的场景。

来源：[PHP 聚合](https://laravel.com/php/docs/queries#aggregates) · [PHP 分块](https://laravel.com/php/docs/queries#chunking-results) · [Go 聚合](https://laravel.com/go/docs/queries#aggregates) · [Go 分块](https://laravel.com/go/docs/queries#chunking-and-streaming) · [Rust 聚合](https://laravel.com/rust/docs/queries#aggregates) · [Rust 分块](https://laravel.com/rust/docs/queries#chunking-and-streaming)

## 4. 选择与列 {#select}

::: code-group

```php [PHP]
use Illuminate\Support\Facades\DB;

$users = DB::table('users')
    ->select('name', 'email as user_email')
    ->get();

$users = DB::table('users')->distinct()->get();

$query = DB::table('users')->select('name');
$users = $query->addSelect('age')->get();

$users = DB::table('users')
    ->select(DB::raw('count(*) as user_count, status'))
    ->where('status', '<>', 1)
    ->groupBy('status')
    ->get();
```

```go [Go]
import "go.laravel.com/db"

authors, err := db.Table("users").Select("id", "users.name as author").Get[author](ctx)

roles, err := db.Table("users").Distinct().Pluck[string](ctx, "role")

totals, err := db.Table("orders").
    Select("user_id").
    SelectRaw("sum(total) as lifetime_total").
    GroupBy("user_id").
    Get[userTotal](ctx)
```

```rust [Rust]
use laravel::db::{self, col};

let users = db::table("users")
    .select(["id", "users.name as author"])
    .add_select(["email"])
    .distinct();

let totals = db::table("orders")
    .select(("user_id", col("total").sum().alias("lifetime_total")))
    .group_by(["user_id"]);
```

:::

Go 的 `Select` 会 quote 普通列名，所以 `Select("count(*)")` 会被当成列名为 `count(*)` 的列，表达式要用 `SelectRaw`。

Rust 混用列名与表达式时传 tuple，表达式用 `.alias()` 命名。

来源：[PHP Select](https://laravel.com/php/docs/queries#select-statements) · [PHP 原始表达式](https://laravel.com/php/docs/queries#raw-expressions) · [Go Select](https://laravel.com/go/docs/queries#select-statements) · [Go 原始表达式](https://laravel.com/go/docs/queries#raw-expressions) · [Rust Select](https://laravel.com/rust/docs/queries#select-statements) · [Rust 原始表达式](https://laravel.com/rust/docs/queries#raw-expressions)

## 5. 条件 {#conditions}

三家都覆盖比较、逻辑组合、列表、子查询、JSON 与日期。

列名写法与组合方式是主要差异。

### 5.1 比较与组合 {#conditions-compare}

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 等于 | `where('id', 1)` | `WhereEq("id", 1)` | `col("id").eq(1)` |
| 大于 | `where('votes', '>', 10)` | `WhereGt("votes", 10)` | `col("votes").gt(10)` |
| 空值 | `whereNull('body')` | `WhereNull("body")` | `col("body").is_null()` |
| 模糊 | `where('name', 'like', 'T%')` | `WhereLike("name", "T%", false)` | `col("name").like("T%")` |
| 前缀 | 用 `like` | 用 `WhereLike` | `col("name").starts_with("A")` |
| 列比列 | `whereColumn('a', 'b')` | `WhereColumn("a", "=", "b")` | `col("a").eq(col("b"))` |
| OR | `orWhere(...)` | `OrWhereEq(...)` | `\|` |
| 分组 | 闭包 | `WhereGroup(func(q))` | `&` / `\|` 加括号 |

::: code-group

```php [PHP]
use Illuminate\Support\Facades\DB;
use Illuminate\Database\Query\Builder;

$posts = DB::table('posts')
    ->where('user_id', $userId)
    ->where('votes', '>', 100)
    ->whereNotNull('published_at')
    ->orderBy('votes', 'desc')
    ->get();

$posts = DB::table('posts')
    ->where('votes', '>', 100)
    ->orWhere(function (Builder $query) {
        $query->where('name', 'Abigail')->where('votes', '>', 50);
    })
    ->get();

$posts = DB::table('posts')
    ->whereColumn('updated_at', '>', 'created_at')
    ->get();
```

```go [Go]
import "go.laravel.com/db"

posts, err := db.Table("posts").
    WhereEq("user_id", userID).
    WhereGt("votes", 100).
    WhereNotNull("published_at").
    OrderByDesc("votes").
    Get[Post](ctx)

posts := db.Table("posts").
    WhereGroup(func(q *db.Query) *db.Query {
        return q.WhereEq("featured", true).OrWhereGe("votes", 50)
    })

posts := db.Table("posts").WhereColumn("updated_at", ">", "created_at")
```

```rust [Rust]
use laravel::db::{self, col};

let posts: Vec<Post> = db::table("posts")
    .filter(col("user_id").eq(user_id))
    .filter(col("votes").gt(100) & col("published_at").is_not_null())
    .order_by(col("votes").desc())
    .get()
    .await?;

let posts = db::table("posts").filter(
    col("status").eq("featured")
        | (col("votes").ge(50) & col("created_at").gt(since)),
);

let posts = db::table("posts")
    .filter(col("updated_at").gt(col("created_at")));
```

:::

Rust 的 `&` / `|` / `!` 对应 SQL 的 `AND` / `OR` / `NOT`，优先级与 SQL 一致。

多个 `filter` 调用以 `and` 组合，每个调用各自加括号，内部的 `or` 不会绕过其它约束。[Rust 条件组合](https://laravel.com/rust/docs/queries#combining-conditions)

来源：[PHP 基础条件](https://laravel.com/php/docs/queries#basic-where-clauses) · [Go 条件](https://laravel.com/go/docs/queries#conditions) · [Rust 条件](https://laravel.com/rust/docs/queries#conditions)

### 5.2 列表与子查询 {#conditions-subquery}

::: code-group

```php [PHP]
use Illuminate\Support\Facades\DB;

$users = DB::table('users')->whereIn('id', [3, 7, 42])->get();

$users = DB::table('users')->whereBetween('votes', [1, 100])->get();

$following = DB::table('follows')->select('followed_id')->where('follower_id', 42);
$feed = DB::table('posts')->whereIn('user_id', $following)->get();

$customers = DB::table('users')
    ->whereExists(function ($query) {
        $query->select(DB::raw(1))
            ->from('orders')
            ->whereColumn('orders.user_id', 'users.id');
    })
    ->get();
```

```go [Go]
import "go.laravel.com/db"

db.Table("users").WhereIn("id", []int64{3, 7, 42})

db.Table("users").WhereBetween("votes", 1, 100)

following := db.Table("follows").Select("followed_id").WhereEq("follower_id", 42)
feed := db.Table("posts").WhereIn("user_id", following)

orders := db.Table("orders").WhereColumn("orders.user_id", "=", "users.id")
customers := db.Table("users").WhereExists(orders)
```

```rust [Rust]
use laravel::db::{self, col};

let ids = vec![3, 7, 42];
db::table("users").filter(col("id").is_in(&ids));

db::table("users").filter(col("votes").between(1, 100));

let following = db::table("follows")
    .select(["followed_id"])
    .filter(col("follower_id").eq(42));
let feed = db::table("posts").filter(col("user_id").is_in(following));

let customers = db::table("users").filter(db::exists(
    db::table("orders").filter(col("orders.user_id").eq(col("users.id"))),
));
```

:::

空列表行为三家一致：`whereIn` / `WhereIn` / `is_in` 传空列表不匹配任何行；`whereNotIn` / `WhereNotIn` / `is_not_in` 传空列表匹配所有行。

来源：[PHP 高级条件](https://laravel.com/php/docs/queries#advanced-where-clauses) · [Go 子查询](https://laravel.com/go/docs/queries#subqueries-and-exists) · [Rust 子查询](https://laravel.com/rust/docs/queries#subqueries-and-exists)

### 5.3 JSON 与日期 {#conditions-json-date}

::: code-group

```php [PHP]
use Illuminate\Support\Facades\DB;

$users = DB::table('users')
    ->where('preferences->dining->meal', 'salad')
    ->get();

$users = DB::table('users')
    ->whereJsonContains('options->languages', 'en')
    ->get();

$users = DB::table('users')
    ->whereJsonLength('options->languages', '>', 1)
    ->get();

$users = DB::table('orders')->whereDate('created_at', '2026-10-31')->get();
```

```go [Go]
import "go.laravel.com/db"

db.Table("users").WhereEq("options->language", "en")
db.Table("users").WhereEq("options->languages[0]", "en")

db.Table("users").WhereJSONContains("options->languages", "en")
db.Table("users").WhereJSONLength("options->languages", ">", 1)

db.Table("orders").WhereDate("created_at", "=", "2026-10-31")
db.Table("orders").WhereMonth("created_at", "=", 11)
```

```rust [Rust]
use laravel::db::{self, col};

db::table("users").filter(col("options->language").eq("en"));
db::table("users").filter(col("options->languages[0]").eq("en"));

db::table("users").filter(col("options->languages").json_contains("en"));
db::table("users").filter(col("options->languages").json_length().gt(1));

db::table("orders").filter(col("created_at").date().eq(halloween));
db::table("orders").filter(col("created_at").year().eq(2026));
```

:::

JSON path 三家都用 `->`，数组下标用 `[n]`。

Go 的日期 helper 是列方法（如 `WhereMonth`），Rust 是先取日期部分再比较（如 `col("created_at").year().eq(2026)`）。

来源：[PHP JSON 条件](https://laravel.com/php/docs/queries#json-where-clauses) · [Go JSON](https://laravel.com/go/docs/queries#json-columns) · [Go 日期](https://laravel.com/go/docs/queries#dates) · [Rust JSON](https://laravel.com/rust/docs/queries#json-columns) · [Rust 日期](https://laravel.com/rust/docs/queries#dates)

## 6. 排序、分组与分页 {#ordering}

::: code-group

```php [PHP]
use Illuminate\Support\Facades\DB;

$posts = DB::table('posts')
    ->orderBy('votes', 'desc')
    ->orderBy('id')
    ->get();

$posts = DB::table('posts')->latest('published_at')->limit(10)->get();

$users = DB::table('users')->orderBy('id')->forPage(3, 15)->get();

$posts = DB::table('posts')
    ->select('user_id')
    ->selectRaw('count(*) as posts')
    ->groupBy('user_id')
    ->having('count(*)', '>', 10)
    ->get();
```

```go [Go]
import "go.laravel.com/db"

db.Table("posts").OrderByDesc("votes").OrderBy("id")

db.Table("logins").Latest("created_at").Limit(10)

db.Table("users").OrderBy("id").ForPage(3, 15)

authors, err := db.Table("posts").
    Select("user_id").
    SelectRaw("count(*) as posts").
    GroupBy("user_id").
    Having("count(*)", ">", 10).
    Get[authorCount](ctx)
```

```rust [Rust]
use laravel::db::{self, col};

db::table("posts").order_by(col("votes").desc()).order_by("id");

db::table("logins").latest("created_at").limit(10);

db::table("users").order_by("id").for_page(3, 15);

let busy = db::table("orders")
    .select((col("created_at").date().alias("day"), col("*").count().alias("orders")))
    .group_by([col("created_at").date()])
    .having(col("*").count().gt(100));
```

:::

`having` 三家都要求重复聚合表达式，而不是引用 select 的别名，因为 PostgreSQL 不允许在 `HAVING` 里用列别名。

来源：[PHP 排序分组](https://laravel.com/php/docs/queries#ordering-grouping-limit-and-offset) · [Go 排序分组](https://laravel.com/go/docs/queries#ordering-grouping-limit-and-offset) · [Rust 排序分组](https://laravel.com/rust/docs/queries#ordering-grouping-limit-and-offset)

## 7. 条件分支 {#conditional}

查询条件来自请求参数时，三家都有「条件成立才加子句」的写法，避免堆 if。

::: code-group

```php [PHP]
use Illuminate\Support\Facades\DB;

$posts = DB::table('posts')
    ->when($title !== '', function ($query) use ($title) {
        $query->where('title', 'like', "%{$title}%");
    })
    ->when($author !== 0, fn ($query) => $query->where('user_id', $author))
    ->latest('published_at')
    ->get();
```

```go [Go]
import "go.laravel.com/db"

posts, err := db.Table("posts").
    When(filters.Title != "", func(q *db.Query) *db.Query {
        return q.WhereLike("title", "%"+filters.Title+"%", false)
    }).
    When(filters.Author != 0, func(q *db.Query) *db.Query {
        return q.WhereEq("user_id", filters.Author)
    }).
    Latest("created_at").
    Get[Post](r)
```

```rust [Rust]
use laravel::db::{self, col};

let users = db::table("users")
    .when(only_verified, |query| query.filter(!col("email_verified_at").is_null()));

let users = db::table("users")
    .when_some(per_page, |query, per_page| query.limit(per_page));
```

:::

来源：[PHP 条件子句](https://laravel.com/php/docs/queries#conditional-clauses) · [Go 条件子句](https://laravel.com/go/docs/queries#conditional-clauses) · [Rust 条件子句](https://laravel.com/rust/docs/queries#conditional-clauses)

## 8. Join 与 Union {#join-union}

::: code-group

```php [PHP]
use Illuminate\Support\Facades\DB;

$users = DB::table('users')
    ->join('contacts', 'users.id', '=', 'contacts.user_id')
    ->leftJoin('posts', 'users.id', '=', 'posts.user_id')
    ->select('users.*', 'contacts.phone')
    ->get();

$users = DB::table('users')
    ->join('contacts', function ($join) {
        $join->on('users.id', '=', 'contacts.user_id')
             ->where('contacts.user_id', '>', 5);
    })
    ->get();

$first = DB::table('users')->whereNull('first_name');
$users = DB::table('users')->whereNull('last_name')->union($first)->get();
```

```go [Go]
import "go.laravel.com/db"

lines, err := db.Table("orders as o").
    Join("users as u", "u.id", "=", "o.user_id").
    LeftJoin("refunds as r", "r.order_id", "=", "o.id").
    Select("o.id", "u.email", "r.amount as refunded").
    Get[orderLine](ctx)

refunds := db.Table("orders as o").LeftJoinOn("refunds as r", func(q *db.Query) *db.Query {
    return q.WhereColumn("r.order_id", "=", "o.id").WhereEq("r.status", "approved")
})

noFirstName := db.Table("users").Select("id", "email").WhereNull("first_name")
users, err := db.Table("users").
    Select("id", "email").
    WhereNull("last_name").
    Union(noFirstName).
    OrderBy("id").
    Get[userEmail](ctx)
```

```rust [Rust]
use laravel::db::{self, col};

let lines = db::table("orders as o")
    .join("users as u", col("u.id").eq(col("o.user_id")))
    .left_join(
        "refunds as r",
        col("r.order_id").eq(col("o.id")) & col("r.status").eq("approved"),
    )
    .select(["o.id", "u.email"]);

let latest = db::table("posts")
    .select(("user_id", col("created_at").max().alias("last_posted_at")))
    .group_by(["user_id"]);
let authors = db::table("users")
    .join(db::sub(latest, "latest"), col("latest.user_id").eq(col("users.id")));

let no_first_name = db::table("users").filter(col("first_name").is_null());
let no_last_name = db::table("users").filter(col("last_name").is_null());
let users = db::union([no_first_name, no_last_name]).order_by("id");
```

:::

Go 的 join 条件用列比较方法拼；Rust 的 join 条件和 `filter` 用同一套 condition API。

Union 三家都要求各查询选相同数量的列，去重版是 `union` / `Union` / `db::union`，保留全部行的是 `unionAll` / `UnionAll` / `db::union_all`。

来源：[PHP Join](https://laravel.com/php/docs/queries#joins) · [PHP Union](https://laravel.com/php/docs/queries#unions) · [Go Join](https://laravel.com/go/docs/queries#joins) · [Go Union](https://laravel.com/go/docs/queries#unions) · [Rust Join](https://laravel.com/rust/docs/queries#joins) · [Rust Union](https://laravel.com/rust/docs/queries#unions)

## 9. 写入 {#write}

::: code-group

```php [PHP]
use Illuminate\Support\Facades\DB;

DB::table('users')->insert([
    'name' => 'Taylor',
    'email' => 'taylor@example.com',
]);

$id = DB::table('users')->insertGetId(['name' => 'Taylor']);

DB::table('users')->upsert(
    [['name' => 'Taylor', 'votes' => 1]],
    ['name'],
    ['votes']
);

DB::table('users')->where('id', 1)->update(['votes' => 1]);

DB::table('users')->where('id', 1)->increment('votes', 5);

DB::table('users')->where('votes', '<', 10)->delete();

DB::table('sessions')->truncate();
```

```go [Go]
import "go.laravel.com/db"

err := db.Table("users").Insert(ctx, db.Values{
    "name": "Taylor",
    "email": "taylor@example.com",
})

id, err := db.Table("users").InsertGetID(r, db.Values{"name": form.Title})

_, err = db.Table("flights").Upsert(ctx, []db.Values{
    {"departure": "Oakland", "price": 99},
}, []string{"departure"}, []string{"price"})

_, err = db.Table("users").WhereEq("id", 1).Update(ctx, db.Values{"votes": 1})

_, err = db.Table("users").WhereEq("id", 1).Increment(ctx, "votes", 5)

_, err = db.Table("users").WhereLt("votes", 10).Delete(ctx)

err = db.Table("sessions").Truncate(ctx)
```

```rust [Rust]
use laravel::db::{self, col, values};

db::table("users")
    .insert(values! { name: "Taylor", email: "taylor@example.com" })
    .await?;

let id = db::table("users")
    .insert_get_id(values! { name: "Taylor" }, "id")
    .await?;

db::table("flights")
    .upsert(
        [values! { departure: "Oakland", price: 99 }],
        ["departure"],
        ["price"],
    )
    .await?;

db::table("users")
    .filter(col("id").eq(1))
    .update(values! { votes: col("votes") + 1, name: "Taylor" })
    .await?;

db::table("users").filter(col("id").eq(1)).increment("votes", 5).await?;

db::table("users").filter(col("votes").lt(10)).delete().await?;

db::table("sessions").truncate().await?;
```

:::

写入值三家都用绑定参数：PHP 数组、Go `db.Values`、Rust `values!`。

Rust 更新时若要在值里引用列，用 `col("votes") + 1` 这样的表达式，而不是裸数值。

来源：[PHP 插入](https://laravel.com/php/docs/queries#insert-statements) · [PHP 更新](https://laravel.com/php/docs/queries#update-statements) · [PHP 删除](https://laravel.com/php/docs/queries#delete-statements) · [Go 插入](https://laravel.com/go/docs/queries#inserts) · [Go 更新](https://laravel.com/go/docs/queries#updates) · [Go 删除](https://laravel.com/go/docs/queries#deletes) · [Rust 插入](https://laravel.com/rust/docs/queries#inserts) · [Rust 更新](https://laravel.com/rust/docs/queries#updates) · [Rust 删除](https://laravel.com/rust/docs/queries#deletes)

## 10. 悲观锁与调试 {#lock-debug}

事务里读后写（如扣款）用 `LockForUpdate` / `lockForUpdate` 锁住选中行。

`SkipLocked` / `skip_locked` 让取任务时跳过已被别人锁住的行。

::: code-group

```php [PHP]
use Illuminate\Support\Facades\DB;

DB::transaction(function () use ($id, $amount) {
    $balance = DB::table('accounts')
        ->where('id', $id)
        ->lockForUpdate()
        ->value('balance');

    if ($balance < $amount) {
        throw new \RuntimeException('insufficient funds');
    }

    DB::table('accounts')->where('id', $id)->decrement('balance', $amount);
});

DB::enableQueryLog();
DB::table('users')->where('votes', '>', 100)->get();
$queries = DB::getQueryLog();
```

```go [Go]
import "go.laravel.com/db"

err := db.Transaction(ctx, func(ctx context.Context) error {
    balance, err := db.Table("accounts").
        WhereEq("id", id).
        LockForUpdate().
        Value[int64](ctx, "balance")
    if err != nil {
        return err
    }
    if balance < amount {
        return ErrInsufficientFunds
    }
    return nil
})

nextID, err := db.Table("exports").
    WhereNull("started_at").
    OrderBy("id").
    SkipLocked().
    Value[int64](ctx, "id")

sql, args, err := db.Table("users").WhereGt("votes", 100).ToSQL(ctx)
```

```rust [Rust]
use laravel::db::{self, col, values};

db::transaction(async |_| {
    let balance: Decimal = db::table("accounts")
        .filter(col("id").eq(id))
        .lock_for_update()
        .value("balance")
        .await?
        .or_abort(404)?;

    if balance < amount {
        return Err(ErrInsufficientFunds);
    }
    Ok(())
}).await?;

let next: Option<i64> = db::table("exports")
    .filter(col("started_at").is_null())
    .order_by("id")
    .skip_locked()
    .value("id")
    .await?;

let sql = db::table("users").filter(col("votes").gt(100)).to_sql()?;
```

:::

来源：[PHP 悲观锁](https://laravel.com/php/docs/queries#pessimistic-locking) · [PHP 调试](https://laravel.com/php/docs/queries#debugging) · [Go 悲观锁](https://laravel.com/go/docs/queries#pessimistic-locking) · [Go 调试](https://laravel.com/go/docs/queries#debugging) · [Rust 悲观锁](https://laravel.com/rust/docs/queries#pessimistic-locking) · [Rust 调试](https://laravel.com/rust/docs/queries#debugging)
