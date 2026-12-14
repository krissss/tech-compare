# 模型（Models）

## 0. 一句话结论

三家都把一张表映射成一个模型对象，差别在模型怎么写、列名何时校验、写入走实例还是包级函数。

本篇只讲模型本身：定义、查询、创建、更新、删除、关联与路由绑定。

直接面向表的条件构造见[查询（Queries）](./queries.md)，模型查询见[查询模型](#model-query)；建表与改表见[迁移（Migrations）](./migrations.md)。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 定义形态 | `class Post extends Model` | `type Post struct` 加 `json` / `db` tag | `#[model]` struct 加 `#[default]` |
| 空值列 | 默认 `null` | 指针 `*string` | `Option<String>` |
| 查询入口 | `Post::all()` / `Post::where(...)` | `model.Query[models.Post]()` | `Post::all()` / `Post::query()` |
| 按主键查 | `find()` / `findOrFail()` | `model.Find[T](r, id)` | `find()` / `find_or_fail()` |
| 分块遍历 | `chunkById` / `lazyById` / `cursor` | `ChunkByID(ctx, n)` | `chunk_by_id(n)` |
| 插入 | `$post->save()` 或 `Post::create([...])` | `model.Create(r, &post)` 包级函数 | `create!(Post { ... })` 宏 |
| 更新 | `$post->update([...])` | `model.Update(r, &post, db.Values{...})` | `update!(post { ... })` 宏 |
| 删除 | `$post->delete()` 或 `Post::destroy([...])` | `model.Delete` 或 `model.Destroy` | `post.delete()` 或 `Post::destroy([...])` |
| 白名单 | `$fillable` 属性或 `#[Fillable]` | 单独的 form struct，手工挑字段 | `#[laravel::input(fills = Post)]` fill struct |
| 关联 | `hasMany()` / `belongsTo()` 方法 | `model:"belongs_to"` tag 加 `model.Related` | `#[belongs_to]` 加 `BelongsTo<T>` |
| 预加载 | `with('user')` 点语法字符串 | `.With("user")` 字符串 | `.with(Post::user)` 类型化列 |
| 查询作用域 | 局部 `#[Scope]` 方法、全局 Scope 类 | `Scope(func)` 传函数 | 关联函数返回 `Condition` / `Builder` |
| Hook 与事件 | 事件类与观察者 | 模型方法 `Creating` 等 + listener | `impl Hooks` + `#[listener]` |
| 软删除 | `SoftDeletes` trait 加 `withTrashed()` | 官方文档未提供对应能力 | 官方文档未提供对应能力 |

心智锚点：
三家都是「结构体字段 ↔ 数据库列」的映射。

PHP 靠约定和运行时反射，列名写字符串。

Go 靠 tag 和泛型，列名仍是字符串但构建期校验。

Rust 把列生成成类型化常量，错列名与错类型在编译期拦下。

来源：[PHP Eloquent](https://laravel.com/php/docs/eloquent) · [Go 模型](https://laravel.com/go/docs/models) · [Rust 模型](https://laravel.com/rust/docs/models)

## 1. 定义模型 {#define-model}

PHP 模型继承 `Model`，一张表一个类。[PHP 模型约定](https://laravel.com/php/docs/eloquent#eloquent-model-conventions)

Go 模型是普通 struct，不需要基类，也不需要代码生成。[Go 声明模型](https://laravel.com/go/docs/models#declaring-models)

Rust 模型加 `#[model]`，宏自动派生 `Clone`、`Debug`、`Serialize`。[Rust 声明模型](https://laravel.com/rust/docs/models#declaring-models)

::: code-group

```php [PHP]
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Table;
use Illuminate\Database\Eloquent\Model;

#[Table('posts')]
#[Fillable(['title', 'body'])]
class Post extends Model
{
}
```

```go [Go]
// models/post.go
package models

type Post struct {
    ID    int64   `json:"id"`
    Title string  `json:"title"`
    Body  *string `json:"body"`
}
```

```rust [Rust]
// src/models/post.rs
use laravel::model::model;

#[model]
pub struct Post {
    pub id: i64,
    pub title: String,
    pub body: Option<String>,
}
```

:::

空值列三家写法不同：

- PHP 默认允许 `null`
- Go 用指针 `*string`，读到 `NULL` 时是 `nil`
- Rust 用 `Option<String>`[Go 定义字段](https://laravel.com/go/docs/models#defining-fields) · [Rust 定义字段](https://laravel.com/rust/docs/models#defining-fields)

有数据库默认值的列，插入时可以省略：

- Go 加 tag `db:",default"`
- Rust 加属性 `#[default]`

来源：[Go 数据库默认值](https://laravel.com/go/docs/models#database-defaults) · [PHP 默认属性值](https://laravel.com/php/docs/eloquent#default-attribute-values)

### 1.1 表名、主键与列名 {#conventions}

三家的默认约定一致：复数蛇形表名、`id` 主键、`created_at` 与 `updated_at` 时间戳。[PHP 表与主键](https://laravel.com/php/docs/eloquent#table-names) · [Go 表名与列名](https://laravel.com/go/docs/models#table-and-column-names) · [Rust 表名与列名](https://laravel.com/rust/docs/models#table-and-column-names)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 改表名 | `#[Table('members')]` | `TableName() string` 方法 | `#[model(table = "people")]` |
| 改主键 | `#[Table(key: 'uuid')]` | 换 `ID` 字段类型或名字 | `#[key]` |
| 改列名 | 通过 cast 与访问器 | `db:"is_admin"` tag | `#[column("is_admin")]` |
| 忽略字段 | 不映射到列 | `db:"-"` | 不在 struct 里声明 |
| 改路由键 | `getRouteKeyName()` | 自定义 key 类型 | `#[model(route_key = "slug")]` |

::: code-group

```php [PHP]
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Table;
use Illuminate\Database\Eloquent\Model;

#[Table('members', key: 'uuid', keyType: 'string', incrementing: false)]
class Person extends Model
{
}
```

```go [Go]
package models

type Person struct {
    ID    int64 `json:"id"`
    Admin bool  `json:"admin" db:"is_admin"`
}

func (Person) TableName() string {
    return "members"
}
```

```rust [Rust]
use laravel::model::model;
use laravel::str::Uuid;

#[model(table = "people", connection = "directory")]
pub struct Person {
    #[key]
    pub uuid: Uuid,

    #[column("is_admin")]
    pub admin: bool,
}
```

:::

主键类型决定新键怎么来：

- 整数类型由数据库自增分配
- Go 的 `uuid.UUID` 生成 v7 UUID，Rust 的 `Uuid` 同理
- 普通字符串必须自己给值

来源：[PHP 主键](https://laravel.com/php/docs/eloquent#primary-keys) · [Go 主键](https://laravel.com/go/docs/models#primary-keys) · [Rust 主键](https://laravel.com/rust/docs/models#primary-keys)

## 2. 查询模型 {#model-query}

模型查询返回 hydrated 模型实例，能直接用关联、hook 与序列化。
[查询（Queries）](./queries.md) 直接面向表，返回行对象。

三家都先从模型拿到查询入口，链式加条件，执行时才访问数据库。

来源：[PHP 检索模型](https://laravel.com/php/docs/eloquent#retrieving-models) · [Go 检索模型](https://laravel.com/go/docs/models#retrieving-models) · [Rust 检索模型](https://laravel.com/rust/docs/models#retrieving-models)

### 2.1 入口与取全部 {#model-query-all}

PHP 在模型上静态调用，`get()` 返回 Eloquent Collection。[PHP 检索模型](https://laravel.com/php/docs/eloquent#retrieving-models)

Go 用 `model.Query[T]()` 构造泛型查询，`Get` 要传 request 或 context。[Go 检索模型](https://laravel.com/go/docs/models#retrieving-models)

Rust 用 `Post::all()` 或 `Post::query()`，列是模型生成的类型化常量。[Rust 检索模型](https://laravel.com/rust/docs/models#retrieving-models)

::: code-group

```php [PHP]
<?php

use App\Models\Flight;
use App\Models\Post;

foreach (Flight::all() as $flight) {
    echo $flight->name;
}

$posts = Post::where('active', 1)
    ->orderBy('name')
    ->limit(10)
    ->get();
```

```go [Go]
package posts

import (
    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

func Index(r *web.Request) *web.Response {
    all, err := model.Query[models.Post]().Get(r)
    if err != nil {
        return web.Fail(err)
    }

    posts, err := model.Query[models.Post]().
        WhereNotNull("published_at").
        Latest("published_at").
        Limit(10).
        Get(r)
    if err != nil {
        return web.Fail(err)
    }

    return web.JSON(append(all, posts...))
}
```

```rust [Rust]
use crate::models::Post;

let posts = Post::all().await?;

let posts = Post::query()
    .filter(Post::published_at.is_not_null())
    .order_by(Post::published_at.desc())
    .limit(10)
    .get()
    .await?;
```

:::

Go 的条件列名拼错会在构建期 panic，并列出合法列。[Go 过滤模型](https://laravel.com/go/docs/models#filtering-models)

Rust 的 `Post::published_at` 是类型化列，错列名与错类型在编译期就拦下。[Rust 类型化列过滤](https://laravel.com/rust/docs/models#filtering-with-typed-columns)

来源：[PHP 检索模型](https://laravel.com/php/docs/eloquent#retrieving-models) · [Go 检索模型](https://laravel.com/go/docs/models#retrieving-models) · [Rust 检索模型](https://laravel.com/rust/docs/models#retrieving-models)

### 2.2 按主键查与查不到时 {#model-query-find}

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 按主键 | `find(1)` / `findOrFail(1)` | `model.Find[T](r, id)` | `find(1)` / `find_or_fail(1)` |
| 首条 | `first()` / `firstOrFail()` | `First(r)` | `first()` |
| 多条主键 | `findMany([1, 2])` | `FindMany(r, ids)` | `filter(id.is_in(ids))` |
| 查不到 | `find` 返回 `null`，`findOrFail` 抛 404 | 返回 error，交 `web.Fail` 转 404 | `find` 返回 `None`，`find_or_fail` 自动 404 |

::: code-group

```php [PHP]
<?php

use App\Models\Flight;

$flight = Flight::find(1);

$flight = Flight::findOrFail(1);

$flight = Flight::where('active', 1)->first();

$flight = Flight::firstWhere('active', 1);

$flight = Flight::findOr(1, fn () => new Flight);
```

```go [Go]
package posts

import (
    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

func Show(r *web.Request) *web.Response {
    post, err := model.Find[models.Post](r, r.PathValue("post"))
    if err != nil {
        return web.Fail(err)
    }

    posts, err := model.Query[models.Post]().
        OrderBy("title").
        FindMany(r, []int64{1, 2, 3})
    if err != nil {
        return web.Fail(err)
    }

    return web.JSON(posts)
}
```

```rust [Rust]
use laravel::prelude::*;

use crate::models::Post;

let post: Option<Post> = Post::find(1).await?;

pub async fn show(Params(id): Params<i64>) -> laravel::Result<Json<Post>> {
    let post = Post::find_or_fail(id).await?;

    Ok(Json(post))
}
```

:::

PHP 的 `firstOrFail` 抛 `ModelNotFoundException`，未捕获时转 404。[PHP 检索单模型](https://laravel.com/php/docs/eloquent#retrieving-single-models)

Go 的 `Find` 查不到返回 error，由 `web.Fail` 决定响应。[Go 检索模型](https://laravel.com/go/docs/models#retrieving-models)

Rust 的 `find_or_fail` 直接返回 404 响应，不用手写 `None` 分支。[Rust 检索模型](https://laravel.com/rust/docs/models#retrieving-models)

来源：[PHP 检索单模型](https://laravel.com/php/docs/eloquent#retrieving-single-models) · [Go 检索模型](https://laravel.com/go/docs/models#retrieving-models) · [Rust 检索模型](https://laravel.com/rust/docs/models#retrieving-models)

### 2.3 集合与遍历 {#model-query-collection}

PHP 的 `get()` 返回 Eloquent Collection，可继续链式过滤；大表遍历有分块、lazy 与游标三种。[PHP 集合](https://laravel.com/php/docs/eloquent#collections)

Go 与 Rust 的模型文档只列出按键分块，逐行游标写法归在[查询（Queries）](./queries.md#aggregate)。[Go 分块与流式](https://laravel.com/go/docs/models#chunking-and-streaming) · [Rust 分块与流式](https://laravel.com/rust/docs/models#chunking-and-streaming)

::: code-group

```php [PHP]
<?php

use App\Models\Flight;
use Illuminate\Database\Eloquent\Collection;

$flights = Flight::where('destination', 'Paris')->get();
$flights = $flights->reject(fn (Flight $flight) => $flight->cancelled);

Flight::where('departed', true)
    ->chunkById(200, function (Collection $flights) {
        $flights->each->update(['departed' => false]);
    }, column: 'id');

foreach (Flight::lazy() as $flight) {
    // 处理一条
}

foreach (Flight::where('destination', 'Zurich')->cursor() as $flight) {
    // 处理一条
}
```

```go [Go]
func DeleteUnvotedPosts(ctx context.Context) error {
    unvoted := model.Query[models.Post]().WhereEq("votes", 0)

    for posts, err := range unvoted.ChunkByID(ctx, 100) {
        if err != nil {
            return err
        }
        for _, post := range posts {
            if err := model.Delete(ctx, &post); err != nil {
                return err
            }
        }
    }

    return nil
}
```

```rust [Rust]
use laravel::stream::TryStreamExt;

use crate::models::Post;

let mut pages = Post::query()
    .filter(Post::votes.eq(0))
    .chunk_by_id(100);

while let Some(posts) = pages.try_next().await? {
    for post in posts {
        post.delete().await?;
    }
}
```

:::

遍历中若会改动匹配列，三家都应按主键分块，避免 limit + offset 漏行。[Go 分块与流式](https://laravel.com/go/docs/models#chunking-and-streaming) · [Rust 分块与流式](https://laravel.com/rust/docs/models#chunking-and-streaming)

来源：[PHP 分块](https://laravel.com/php/docs/eloquent#chunking-results) · [PHP lazy 集合](https://laravel.com/php/docs/eloquent#chunking-using-lazy-collections) · [PHP 游标](https://laravel.com/php/docs/eloquent#cursors)

### 2.4 聚合、排序与子查询 {#model-query-aggregate}

模型查询的聚合返回标量，子查询仍以模型为入口。[PHP 聚合](https://laravel.com/php/docs/eloquent#retrieving-aggregates) · [Go 聚合](https://laravel.com/go/docs/models#aggregates) · [Rust 聚合](https://laravel.com/rust/docs/models#aggregates)

::: code-group

```php [PHP]
<?php

use App\Models\Destination;
use App\Models\Flight;
use App\Models\Post;

$count = Flight::where('active', 1)->count();
$max = Flight::where('active', 1)->max('price');

$posts = Post::orderByDesc('votes')->limit(10)->get();

return Destination::addSelect([
    'last_flight' => Flight::select('name')
        ->whereColumn('destination_id', 'destinations.id')
        ->orderByDesc('arrived_at')
        ->limit(1),
])->get();

return Destination::orderByDesc(
    Flight::select('arrived_at')
        ->whereColumn('destination_id', 'destinations.id')
        ->orderByDesc('arrived_at')
        ->limit(1)
)->get();
```

```go [Go]
published, err := model.Query[models.Post]().
    WhereNotNull("published_at").
    Count(r)

totalVotes, err := model.Query[models.Post]().Sum[int64](r, "votes")
averageVotes, err := model.Query[models.Post]().Avg[*float64](r, "votes")

posts, err := model.Query[models.Post]().
    OrderByDesc("votes").
    OrderBy("title").
    Get(r)

banned := model.Query[models.User]().WhereEq("banned", true).Select("id")
posts, err := model.Query[models.Post]().WhereIn("user_id", banned).Get(r)

average := db.Table("posts").SelectRaw("avg(votes)")
popular, err := model.Query[models.Post]().WhereGt("votes", average).Get(r)
```

```rust [Rust]
use crate::models::{Comment, Post};

let published = Post::query()
    .filter(Post::published_at.is_not_null())
    .count()
    .await?;

let total_votes: Option<i64> = Post::query().sum(Post::votes).await?;

let posts = Post::query()
    .order_by(Post::votes.desc())
    .order_by(Post::title)
    .get()
    .await?;

let commented = Comment::query()
    .join("posts", Post::id.eq(Comment::post_id))
    .filter(Post::featured.eq(true))
    .select_column(Comment::user_id);

let posts = Post::query()
    .filter(Post::user_id.is_in(commented))
    .get()
    .await?;

let average = Post::query().select_column(Post::votes.avg());
let popular = Post::query().filter(Post::votes.gt(average)).get().await?;
```

:::

Go 的 `Sum` / `Avg` / `Max` 要显式给结果类型，可能无匹配行时读指针类型，例如 `Avg[*float64]`。[Go 聚合](https://laravel.com/go/docs/models#aggregates)

Rust 的聚合返回 `Option`；子查询用 `select_column()` 产出，能直接喂给 `is_in()` 与 `gt()`。[Rust 聚合](https://laravel.com/rust/docs/models#aggregates) · [Rust 子查询](https://laravel.com/rust/docs/models#comparing-with-subqueries)

来源：[PHP 高级子查询](https://laravel.com/php/docs/eloquent#advanced-subqueries) · [Go 子查询](https://laravel.com/go/docs/models#comparing-with-subqueries) · [Rust 子查询](https://laravel.com/rust/docs/models#comparing-with-subqueries)

## 3. 创建模型 {#create}

PHP 可以先 new 再逐个赋值后 `save()`，也可以 `create()` 一次写入。[PHP 插入](https://laravel.com/php/docs/eloquent#inserts)

Go 用 `model.Create` 传指针，写入后结构体回填主键、时间戳与数据库默认值。[Go 创建模型](https://laravel.com/go/docs/models#creating-models)

Rust 用 `create!` 宏，插入后返回完整的模型。[Rust 创建模型](https://laravel.com/rust/docs/models#creating-models)

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use App\Models\Post;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class PostController extends Controller
{
    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'title' => 'required|max:255',
            'body'  => 'required',
        ]);

        $post = new Post;
        $post->title = $validated['title'];
        $post->body = $validated['body'];
        $post->save();

        return redirect('/posts');
    }
}
```

```go [Go]
package posts

import (
    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

func Store(r *web.Request) *web.Response {
    form, err := r.Validate[StorePost]()
    if err != nil {
        return web.Fail(err)
    }

    post := models.Post{Title: form.Title, Body: &form.Body}
    if err := model.Create(r, &post); err != nil {
        return web.Fail(err)
    }

    return web.RedirectRoute("posts.show", "post", &post)
}
```

```rust [Rust]
use laravel::model::create;
use laravel::prelude::*;

use crate::models::{Post, User};

pub async fn store(Authenticated(user): Authenticated<User>) -> laravel::Result<Redirect> {
    let post = create!(Post {
        title: "My first post",
        user: &user,
    })
    .await?;

    Ok(redirect!(posts::show, &post))
}
```

:::

批量插入三家都有对应入口：

- PHP 用模型查询的 `insert()` 或循环 `create()`
- Go 用 `model.CreateMany`，大批量导入用跳过钩子的 `model.InsertMany`
- Rust 用 `User::insert(row!([...]))`，一条语句写入全部行

来源：[PHP 插入](https://laravel.com/php/docs/eloquent#inserts) · [Go 创建多条模型](https://laravel.com/go/docs/models#creating-many-models) · [Rust 插入多行](https://laravel.com/rust/docs/models#inserting-many-rows)

"查不到就创建"三家同名同形：[PHP 检索或创建](https://laravel.com/php/docs/eloquent#retrieving-or-creating-models) · [Go 查找或创建](https://laravel.com/go/docs/models#finding-or-creating-models) · [Rust 查找或创建](https://laravel.com/rust/docs/models#finding-or-creating-models)

- PHP `Post::firstOrCreate(['slug' => $slug], ['name' => $name])`
- Go `model.FirstOrCreate[models.Tag](r, db.Values{"slug": slug}, db.Values{"name": name})`
- Rust `User::first_or_create(User::email.eq(email), create!(User { ... }))`

### 3.1 批量赋值防护 {#mass-assignment}

客户端传来的字段不能直接灌进模型，否则可能被塞进 `is_admin` 这类列。[PHP 批量赋值](https://laravel.com/php/docs/eloquent#mass-assignment) · [Go 从表单取值](https://laravel.com/go/docs/models#taking-values-from-a-form) · [Rust fill struct](https://laravel.com/rust/docs/models#fill-structs)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 白名单位置 | 模型的 `$fillable` 或 `#[Fillable]` | 单独的 form struct | `#[laravel::input(fills = Post)]` 的 fill struct |
| 校验 | 请求 `validate()` | `r.Validate[T]()` | `Valid<T>` 参数 |
| 写模型 | `Post::create($validated)` | 手工挑字段构造 model | `create!(Post { ..input })` |
| 类型检查 | 运行期 | 编译期 | 编译期 |
| 未列字段 | 默认静默丢弃 | form struct 里根本没有 | fill struct 里没有 |

::: code-group

```php [PHP]
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable(['title', 'body'])]
class Post extends Model
{
}
```

```go [Go]
package posts

type StorePost struct {
    Title string `json:"title"`
    Body  string `json:"body"`
}

// 只把 form 里声明的字段复制进模型
// 绝不把请求直接校验成 models.Post
```

```rust [Rust]
use laravel::model::create;
use laravel::prelude::*;

use crate::models::{Post, User};

#[laravel::input(fills = Post)]
#[validate(authenticated)]
pub struct NewPost {
    #[validate(required, max_length(255))]
    pub title: String,

    #[validate(required)]
    pub body: String,
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<NewPost>,
) -> laravel::Result<Redirect> {
    let post = create!(Post { user: &user, ..input }).await?;
    Ok(redirect!(posts::show, &post))
}
```

:::

PHP 默认静默丢弃白名单外的属性，可用 `Model::preventSilentlyDiscardingAttributes()` 让它在本地开发时抛异常。[PHP 批量赋值异常](https://laravel.com/php/docs/eloquent#mass-assignment)

来源：[PHP 批量赋值](https://laravel.com/php/docs/eloquent#mass-assignment) · [Go 从表单取值](https://laravel.com/go/docs/models#taking-values-from-a-form) · [Rust fill struct](https://laravel.com/rust/docs/models#fill-structs)

## 4. 更新模型 {#update}

三家都只写改动的列，并自动维护 `updated_at`。[PHP 更新](https://laravel.com/php/docs/eloquent#updates) · [Go 更新模型](https://laravel.com/go/docs/models#updating-models) · [Rust 更新模型](https://laravel.com/rust/docs/models#updating-models)

::: code-group

```php [PHP]
<?php

use App\Models\Post;

$post = Post::findOrFail(1);

$post->title = 'New title';
$post->save();

$post->update(['title' => 'Another title']);

Post::where('votes', '>', 100)->update(['featured' => true]);
```

```go [Go]
package posts

import (
    "go.laravel.com/db"
    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

func Update(r *web.Request) *web.Response {
    post, err := model.FromRoute[models.Post](r, "post")
    if err != nil {
        return web.Fail(err)
    }

    form, err := r.Validate[UpdatePost]()
    if err != nil {
        return web.Fail(err)
    }

    if err := model.Update(r, &post, db.Values{"title": form.Title}); err != nil {
        return web.Fail(err)
    }

    return web.RedirectRoute("posts.show", "post", &post)
}
```

```rust [Rust]
use laravel::model::update;
use laravel::prelude::*;

use crate::models::Post;

#[laravel::input(fills = Post)]
#[validate(anyone)]
pub struct EditPost {
    #[validate(required, max_length(255))]
    pub title: String,
}

pub async fn update(
    mut post: Post,
    Valid(input): Valid<EditPost>,
) -> laravel::Result<Redirect> {
    update!(post { published_at: laravel::now(), ..input }).await?;
    Ok(redirect!(posts::show, &post))
}
```

:::

没有字段真正变化时：

- Go 的 `model.Update` 跳过查询、hook 与事件
- Rust 的 `update!` 跳过查询、hook 与事件

来源：[Go 更新模型](https://laravel.com/go/docs/models#updating-models) · [Rust 更新模型](https://laravel.com/rust/docs/models#updating-models)

PATCH 只传部分字段时，三家都要区分「没传」和「传了 null」：[PHP 更新](https://laravel.com/php/docs/eloquent#updates) · [Go 部分字段更新](https://laravel.com/go/docs/models#updating-only-the-fields-a-request-sends) · [Rust 部分字段更新](https://laravel.com/rust/docs/models#updating-only-the-fields-a-request-sends)

- Go 用 `validation.Sometimes[T]`
- Rust 用 `Sometimes<T>`

自增列三家都有专用方法：[Go 自增列](https://laravel.com/go/docs/models#incrementing-a-column) · [Rust 自增列](https://laravel.com/rust/docs/models#incrementing-a-column)

- PHP `$post->increment('votes')`
- Go `model.Increment(ctx, &post, "votes", 1)`
- Rust `update!(post { votes += 1 })` 或 `post.increment(Post::votes, 1)`

## 5. 删除模型 {#delete}

::: code-group

```php [PHP]
<?php

use App\Models\Post;

$post = Post::findOrFail(1);
$post->delete();

Post::destroy([1, 2, 3]);

Post::where('votes', 0)->delete();
```

```go [Go]
package posts

import (
    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

func Destroy(r *web.Request) *web.Response {
    post, err := model.FromRoute[models.Post](r, "post")
    if err != nil {
        return web.Fail(err)
    }

    if err := model.Delete(r, &post); err != nil {
        return web.Fail(err)
    }

    deleted, err := model.Destroy[models.Post](r, 1, 2, 3)
    if err != nil {
        return web.Fail(err)
    }

    return web.JSON(deleted)
}
```

```rust [Rust]
use crate::models::Post;

post.delete().await?;

let deleted = Post::destroy([1, 2, 3]).await?;

let deleted = Post::query()
    .filter(Post::votes.eq(0))
    .delete()
    .await?;
```

:::

Rust 的 `delete` 按值消费模型，删过之后编译器不允许再用。[Rust 删除模型](https://laravel.com/rust/docs/models#deleting-models)

Go 与 Rust 的查询级 `delete` 跳过 hook 与事件，按主键的 `Destroy` 仍逐条加载后删除。[Go 删除模型](https://laravel.com/go/docs/models#deleting-models) · [Rust 删除模型](https://laravel.com/rust/docs/models#deleting-models)

软删除只有 PHP 文档提供 `SoftDeletes` trait，以及 `trashed()`、`withTrashed()`、`onlyTrashed()`。[PHP 软删除](https://laravel.com/php/docs/eloquent#soft-deleting)

Go 与 Rust 的模型文档未提供软删除能力。[Go 模型](https://laravel.com/go/docs/models) · [Rust 模型](https://laravel.com/rust/docs/models)

来源：[PHP 删除模型](https://laravel.com/php/docs/eloquent#deleting-models) · [Go 删除模型](https://laravel.com/go/docs/models#deleting-models) · [Rust 删除模型](https://laravel.com/rust/docs/models#deleting-models)

## 6. 关联与预加载 {#relations}

三家都用外键字段表示关联，用声明式标记告诉模型层怎么连接。[PHP 关联](https://laravel.com/php/docs/eloquent-relationships) · [Go 模型关联](https://laravel.com/go/docs/models) · [Rust 模型关联](https://laravel.com/rust/docs/models)

::: code-group

```php [PHP]
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Post extends Model
{
    public function comments(): HasMany
    {
        return $this->hasMany(Comment::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
```

```go [Go]
package models

type Post struct {
    ID     int64  `json:"id"`
    UserID int64  `json:"user_id"`
    Title  string `json:"title"`

    User *User `json:"user,omitzero" model:"belongs_to"`
}
```

```rust [Rust]
use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;

use crate::models::User;

#[model]
pub struct Post {
    pub id: i64,
    pub user_id: i64,
    pub title: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub user: BelongsTo<User>,
}
```

:::

预加载的写法三家不同：

- PHP `Post::with('user')->get()`，嵌套用点语法 `with('user.contacts')`
- Go `.With("user", "comments.user")`
- Rust `.with(Post::user)` 与 `.with(Post::comments.with(Comment::user))`

来源：[PHP 预加载](https://laravel.com/php/docs/eloquent-relationships#eager-loading) · [Go 比较模型](https://laravel.com/go/docs/models#comparing-models) · [Rust 比较模型](https://laravel.com/rust/docs/models#comparing-models)

关联查询能力三家都覆盖：

- PHP 的关系方法本身就是查询构造器，可继续链式调用
- Go 用 `model.Related` 从父模型进入关联，嵌套路由可用它限定作用域
- Rust 支持 `#[has_one]`、`#[has_many]`、`#[belongs_to_many]` 与嵌套预加载

来源：[PHP 查询关联](https://laravel.com/php/docs/eloquent-relationships#querying-relations) · [Go 嵌套模型](https://laravel.com/go/docs/models#nested-models) · [Rust 嵌套模型](https://laravel.com/rust/docs/models#nested-models)

## 7. 路由模型绑定 {#binding}

路径参数直接对应模型主键时，三家都能自动查库。
路由侧的完整写法见[路由 §6](../basics/routing.md#model-binding)，这里只列模型侧要点。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 解析入口 | 控制器参数类型提示 | `model.FromRoute[T](r, "post")` | handler 参数 `post: Post` |
| 换列查找 | `{post:slug}` | `{post:slug}` | `{post:slug}` |
| 查不到 | 自动 404 | 返回 error，交 `web.Fail` 转 404 | 自动 404 |
| 显式绑定 | `Route::model(...)` | 无对应 | 无对应 |

Go 的 `FromRoute` 把参数转成主键字段的类型，解析失败也返回 404。[Go 从路由查找模型](https://laravel.com/go/docs/models#finding-a-model-from-a-route)

Rust 按结构体名的蛇形形式匹配参数名，也能用 `#[model(route_key = "slug")]` 换列。[Rust 路由模型绑定](https://laravel.com/rust/docs/models#route-model-binding)

来源：[PHP 检索单模型](https://laravel.com/php/docs/eloquent#retrieving-single-models) · [Go 从路由查找模型](https://laravel.com/go/docs/models#finding-a-model-from-a-route) · [Rust 路由模型绑定](https://laravel.com/rust/docs/models#route-model-binding)

## 8. 时间戳与严格模式 {#timestamps-strict}

三家默认都维护 `created_at` 与 `updated_at`，在写入时自动填值。[PHP 时间戳](https://laravel.com/php/docs/eloquent#timestamps) · [Go 时间戳](https://laravel.com/go/docs/models#timestamps) · [Rust 时间戳](https://laravel.com/rust/docs/models#timestamps)

关闭时间戳的方式各家不同。

::: code-group

```php [PHP]
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Table;
use Illuminate\Database\Eloquent\Model;

#[Table(timestamps: false)]
class Flight extends Model
{
}
```

```go [Go]
// 去掉 CreatedAt / UpdatedAt 字段即可，模型层不再写时间戳。
// 保留字段但想跳过更新：
// model.WithoutTimestamps(r, &post)
```

```rust [Rust]
use laravel::model::model;

#[model(timestamps = false)]
pub struct Flight {
    pub id: i64,
    pub name: String,
}
```

:::

PHP 还能改时间格式与指定列：[PHP 时间戳](https://laravel.com/php/docs/eloquent#timestamps)

- `#[DateFormat('U')]` 用 Unix 时间戳保存
- `#[Table(createdAt: 'created_on', updatedAt: null)]` 改列名或只留一个

严格模式把常见误用变成异常，通常只在本地开发开启。[PHP 严格模式](https://laravel.com/php/docs/eloquent#configuring-eloquent-strictness)

- `Model::preventLazyLoading()` 禁止隐式 N+1 查询
- `Model::preventSilentlyDiscardingAttributes()` 禁止静默丢弃白名单外属性
- `Model::preventsAccessingMissingAttributes()` 禁止读不存在的属性

来源：[PHP 时间戳](https://laravel.com/php/docs/eloquent#timestamps) · [Go 时间戳](https://laravel.com/go/docs/models#timestamps) · [Rust 时间戳](https://laravel.com/rust/docs/models#timestamps)

## 9. 特殊列：Enum、JSON 与跨列值 {#column-types}

字段要映射成结构体时，三家都要声明类型，否则只能存成标量。

### 9.1 Enum 列 {#enum}

::: code-group

```php [PHP]
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

enum Plan: string
{
    case Free = 'free';
    case Pro = 'pro';
}

class Customer extends Model
{
    protected $casts = [
        'plan' => Plan::class,
    ];
}
```

```go [Go]
// models/customer.go
package models

type Plan string

const (
    Free Plan = "free"
    Pro  Plan = "pro"
)

type Customer struct {
    ID    int64 `json:"id"`
    Email string `json:"email"`
    Plan  Plan   `json:"plan"`
}
```

```rust [Rust]
use laravel::model::model;
use laravel::prelude::*;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum Plan {
    Free,
    Pro,
}

#[model]
pub struct Customer {
    pub id: i64,
    pub email: String,
    pub plan: Plan,
}
```

:::

来源：[PHP Enum cast](https://laravel.com/php/docs/eloquent-mutators#enum-casting) · [Go Enum 列](https://laravel.com/go/docs/models#enum-columns) · [Rust Enum 列](https://laravel.com/rust/docs/models#enum-columns)

### 9.2 JSON 列 {#json}

::: code-group

```php [PHP]
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class User extends Model
{
    protected $casts = [
        'preferences' => 'array',
    ];
}

$user = User::find(1);
$user->preferences = ['theme' => 'dark'];
$user->save();
```

```go [Go]
// models/user.go
type Preferences struct {
    Theme         string `json:"theme"`
    Notifications bool   `json:"notifications"`
}

type User struct {
    ID          int64                  `json:"id"`
    Preferences db.JSON[Preferences]   `json:"preferences"`
}

err := model.Update(r, &user, db.Values{"preferences->theme": "dark"})
```

```rust [Rust]
use laravel::db;
use laravel::model::{model, update};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, db::Json)]
pub struct Preferences {
    pub theme: String,
    pub notifications: bool,
}

#[model]
pub struct User {
    pub id: i64,
    pub preferences: Preferences,
}

let mut preferences = user.preferences.clone();
preferences.theme = "dark".into();
update!(user { preferences }).await?;
```

:::

JSON 路径三家都能用于筛选，写法见[查询 §5.3](./queries.md#conditions-json-date)。

来源：[PHP Array cast](https://laravel.com/php/docs/eloquent-mutators#array-and-json-casting) · [Go JSON 列](https://laravel.com/go/docs/models#json-columns) · [Rust JSON 列](https://laravel.com/rust/docs/models#json-columns)

### 9.3 一个值映射到多列 {#embed}

::: code-group

```php [PHP]
<?php

// PHP Eloquent 文档没有把单个属性映射到多列的专用标记。
// 通常用访问器与修改器读写多个列，或把字段拆成模型上的多个属性。
```

```go [Go]
// models/order.go
type Money struct {
    Amount   int64  `json:"amount"`
    Currency string `json:"currency"`
}

type Order struct {
    ID       int64 `json:"id"`
    Total    Money `json:"total" db:",embed"`
    Refunded Money `json:"refunded" db:"refund,embed"`
}

large, err := model.Query[models.Order]().WhereGt("total_amount", 1000).Get(r)
```

```rust [Rust]
use laravel::db;
use laravel::model::model;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, db::Embed)]
pub struct Money {
    pub amount: i64,
    pub currency: String,
}

#[model]
pub struct Order {
    pub id: i64,
    #[embed]
    pub total: Money,
    #[embed(prefix = "refunded")]
    pub refunded: Money,
}

let large = Order::query()
    .filter(Order::total.amount.gt(1000))
    .get()
    .await?;
```

:::

Go 用 `db:",embed"` 与 `db:"refund,embed"` 分别映射无前缀和有前缀的列组。

Rust 用 `#[embed]` 与 `#[embed(prefix = "refunded")]`，子字段还能组成类型化列，例如 `Order::total.amount`。

来源：[Go 跨列值](https://laravel.com/go/docs/models#values-over-several-columns) · [Rust 跨列值](https://laravel.com/rust/docs/models#values-over-several-columns)

## 10. 序列化 {#serialization}

三家都默认把模型字段序列化成 JSON，也都支持隐藏敏感字段与另建 DTO。

::: code-group

```php [PHP]
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class User extends Model
{
    protected $hidden = ['password', 'remember_token'];
}

// 或运行时
// $user->makeHidden(['email']);
```

```go [Go]
// models/user.go
type User struct {
    ID           int64   `json:"id"`
    Password     string  `json:"-"`
    RememberToken *string `json:"-"`
}

// 另建输出结构
type PublicProfile struct {
    ID   int64  `json:"id"`
    Name string `json:"name"`
}

return web.JSON(PublicProfile{ID: user.ID, Name: user.Name})
```

```rust [Rust]
use laravel::model::model;
use serde::Serialize;

#[model]
pub struct User {
    pub id: i64,
    #[serde(skip)]
    pub password: PasswordHash,
    #[serde(skip)]
    pub remember_token: Option<RememberToken>,
}

#[derive(Serialize)]
pub struct PublicProfile {
    pub id: i64,
    pub name: String,
}

impl From<User> for PublicProfile {
    fn from(user: User) -> Self {
        Self { id: user.id, name: user.name }
    }
}
```

:::

Go 用 `json:"-"` 隐藏字段，Rust 用 `#[serde(skip)]`，PHP 用 `$hidden` 或 `makeHidden()`。

暴露给外部的结构建议显式定义：Go 的 `PublicProfile`、Rust 的 `From<User>` 转换、PHP 的 API Resource。

来源：[PHP 序列化](https://laravel.com/php/docs/eloquent-serialization) · [Go 序列化模型](https://laravel.com/go/docs/models#serializing-models) · [Rust 序列化模型](https://laravel.com/rust/docs/models#serializing-models)

## 11. 复制模型 {#replicate}

复制现有行，改几列再存成新行。三家都支持，且都能排除指定字段。[PHP 复制](https://laravel.com/php/docs/eloquent#replicating-models) · [Go 复制](https://laravel.com/go/docs/models#replicating-models) · [Rust 复制](https://laravel.com/rust/docs/models#replicating-models)

::: code-group

```php [PHP]
<?php

use App\Models\Address;

$billing = Address::find(1)->replicate()->fill([
    'type' => 'billing',
]);
$billing->save();

// 排除字段
$flight = Flight::find(1)->replicate(['last_flown', 'last_pilot_id']);
$flight->save();
```

```go [Go]
billing := model.Replicate(shipping)
billing.Kind = "billing"
billing.Instructions = nil

if err := model.Create(r, &billing); err != nil {
    return web.Fail(err)
}
```

```rust [Rust]
use laravel::model::create;

let billing = create!(Address {
    kind: "billing",
    ..shipping.replicate()
})
.await?;

// 排除字段
let copy = create!(Flight {
    ..flight.replicate().except((Flight::last_flown_at, Flight::last_pilot_id))
})
.await?;
```

:::

来源：[PHP 复制](https://laravel.com/php/docs/eloquent#replicating-models) · [Go 复制](https://laravel.com/go/docs/models#replicating-models) · [Rust 复制](https://laravel.com/rust/docs/models#replicating-models)

## 12. 查询作用域 {#scopes}

把常用约束抽成可复用的单元。

PHP 分局部与全局；Go 传函数；Rust 用返回 `Condition` 或 `Builder` 的关联函数。[PHP Scope](https://laravel.com/php/docs/eloquent#query-scopes) · [Go Scope](https://laravel.com/go/docs/models#scopes) · [Rust Scope](https://laravel.com/rust/docs/models#scopes)

::: code-group

```php [PHP]
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

class User extends Model
{
    #[Scope]
    protected function popular(Builder $query): void
    {
        $query->where('votes', '>', 100);
    }
}

// 使用
$users = User::popular()->orderBy('created_at')->get();
```

```go [Go]
// models/post.go
func Popular(q *model.Builder[Post]) *model.Builder[Post] {
    return q.WhereGt("votes", 100)
}

func Published(q *model.Builder[Post]) *model.Builder[Post] {
    return q.WhereNotNull("published_at")
}

// 使用
posts, err := model.Query[models.Post]().
    Scope(models.Popular).
    Scope(models.Published).
    Get(r)
```

```rust [Rust]
use laravel::db::{self, Condition};

impl Post {
    pub fn popular() -> Condition {
        Post::votes.gt(100)
    }

    pub fn is_published() -> Condition {
        Post::published_at.is_not_null()
    }
}

let posts = Post::query()
    .filter(Post::popular() & Post::is_published())
    .get()
    .await?;
```

:::

全局作用域三家也能表达：PHP 实现 `Scope` 接口并用 `#[ScopedBy]` 挂到模型；Go/Rust 把同一 helper 应用到每条查询。

来源：[PHP 局部 Scope](https://laravel.com/php/docs/eloquent#local-scopes) · [PHP 全局 Scope](https://laravel.com/php/docs/eloquent#global-scopes) · [Go Scope](https://laravel.com/go/docs/models#scopes) · [Rust Scope](https://laravel.com/rust/docs/models#scopes)

## 13. 分页与重新加载 {#paginate-refresh}

::: code-group

```php [PHP]
<?php

use App\Models\Post;

$posts = Post::whereNotNull('published_at')->paginate(15);

$post = Post::find(1);
$post->refresh();            // 就地重载
$fresh = $post->fresh();     // 取一份新副本
```

```go [Go]
posts, err := model.Query[models.Post]().
    WhereNotNull("published_at").
    Latest("published_at").
    Paginate(r, r.Page(15))

err = model.Refresh(r, &post)      // 就地重载
stored, err := model.Fresh(r, &post) // 取一份新副本
```

```rust [Rust]
use laravel::model::update;

let posts = Post::query()
    .filter(Post::published_at.is_not_null())
    .order_by(Post::published_at.desc())
    .paginate(15)
    .await?;

post.refresh().await?;              // 就地重载
let latest: Option<Post> = post.fresh().await?; // 取一份新副本
```

:::

`refresh` 就地覆盖当前实例，`fresh` 返回一个新实例、不改原对象。三家语义一致。

来源：[PHP 分页](https://laravel.com/php/docs/pagination) · [Go 分页](https://laravel.com/go/docs/models#paginating-results) · [Go 重新加载](https://laravel.com/go/docs/models#reloading-from-the-database) · [Rust 分页](https://laravel.com/rust/docs/models#paginating-results) · [Rust 重新加载](https://laravel.com/rust/docs/models#reloading-from-the-database)

## 14. Hook 与事件 {#hooks-events}

模型写入前后要插入逻辑，三家都提供 hook 与事件两条路。

Hook 直接写在模型上，事件派发给独立监听器。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 模型内 hook | 事件方法 / 观察者 | `Creating` / `Updating` 等方法 | `impl Hooks` |
| 事件监听器 | 事件类 + `$dispatchesEvents` | `model.Created[T]` + `laravel.Listen` | `#[listener]` + `Event<Created<T>>` |
| 静默写入 | `withoutEvents()` | 无对应 | 无对应 |

::: code-group

```php [PHP]
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class User extends Model
{
    protected $dispatchesEvents = [
        'saved'   => UserSaved::class,
        'deleted' => UserDeleted::class,
    ];
}

// 临时关闭事件
// User::withoutEvents(fn () => $user->update([...]));
```

```go [Go]
// 模型内 hook
func (a *Article) Creating(ctx context.Context) error {
    a.Slug = slug(a.Title)
    return nil
}

// 监听器
func SendWelcomeEmail(ctx context.Context, e model.Created[models.User]) error {
    // 用 e.Model.Email 发信
    return nil
}

// listeners/listeners.go
var All = []laravel.Listener{
    laravel.Listen(SendWelcomeEmail),
}
```

```rust [Rust]
use laravel::model::{Changes, Draft, Hooks, model};
use laravel::str::Str;

#[model(hooks)]
pub struct Article {
    pub id: i64,
    pub title: String,
    pub slug: String,
}

impl Hooks for Article {
    async fn creating(article: &mut Draft<Self>) -> laravel::Result<()> {
        if let Some(slug) = article.get(Article::title).map(|t| t.slug()) {
            article.set(Article::slug, slug);
        }
        Ok(())
    }
}

// 监听器
#[listener]
async fn send_welcome_email(event: Event<Created<User>>) -> laravel::Result<()> {
    // 用 event.model.email 发信
    Ok(())
}
```

:::

三家都区分「 hook / 事件在写入时触发」与「查询级 update / delete 跳过它们」。

Go 与 Rust 的模型文档明确列出哪些写入会触发 hook 与事件。[Go 触发范围](https://laravel.com/go/docs/models#which-writes-run-hooks-and-events) · [Rust 触发范围](https://laravel.com/rust/docs/models#which-writes-run-hooks-and-events)

来源：[PHP 事件](https://laravel.com/php/docs/eloquent#events) · [Go Hook](https://laravel.com/go/docs/models#hooks) · [Go 事件](https://laravel.com/go/docs/models#events) · [Rust Hook](https://laravel.com/rust/docs/models#hooks) · [Rust 事件](https://laravel.com/rust/docs/models#events)

## 15. 事务与批量更新 {#advanced-write}

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\DB;

DB::transaction(function () {
    $post = Post::findOrFail(1);
    $post->increment('votes');
});

Post::where('published_at', '<=', now())
    ->update(['featured' => true]);

$post->refresh();
```

```go [Go]
err = db.Transaction(r, func(ctx context.Context) error {
    vote := models.Vote{PostID: post.ID}
    if err := model.Create(ctx, &vote); err != nil {
        return err
    }
    return model.Increment(ctx, &post, "votes", 1)
})

_, err = model.Query[models.Post]().
    WhereNull("published_at").
    Update(r, db.Values{"published_at": date.Now(r)})

err = model.Refresh(r, &post)
```

```rust [Rust]
use laravel::model::{update, update_values};
use laravel::db::{col, values};

db::transaction(async |_| {
    update!(post { votes += 1 }).await?;
    Ok(())
}).await?;

update!(Post::query().filter(Post::published_at.is_null()) {
    published_at: laravel::now(),
})
.await?;

Post::query()
    .filter(Post::votes.gt(100))
    .update_values(values! { score: col("votes") * 2 })
    .await?;

post.refresh().await?;
```

:::

PHP 另有模型清理：`Prunable` trait 配 `prunable()` 定义清理范围，`model:prune` 命令执行。[PHP 清理模型](https://laravel.com/php/docs/eloquent#pruning-models)

来源：[Go 事务中的模型](https://laravel.com/go/docs/models#models-in-transactions) · [Go 更新多行](https://laravel.com/go/docs/models#updating-many-rows) · [Rust 更新多行](https://laravel.com/rust/docs/models#updating-many-rows)

## 16. 测试 {#testing}

工厂造数据、断言模型是否落库，三家都支持。

::: code-group

```php [PHP]
<?php

use App\Models\Post;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('users can delete their posts', function () {
    $user = User::factory()->create();
    $post = Post::factory()->for($user)->create();

    $this->actingAs($user)
        ->delete("/posts/{$post->id}")
        ->assertRedirect('/posts');

    $this->assertModelMissing($post);
});
```

```go [Go]
func TestUsersCanDeleteTheirPosts(t *testing.T) {
    client := tests.New(t)
    user := client.Create(factories.User)
    post := client.Create(factories.Post.For("user", user))

    client.ActingAs(&user).
        Delete(fmt.Sprintf("/posts/%d", post.ID)).
        AssertRedirect("posts").
        AssertModelMissing(&post)
}
```

```rust [Rust]
use laravel::testing::prelude::*;

use app::models::{Post, User};

#[laravel::test]
async fn users_can_delete_their_posts(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let post = Post::factory().for_(Post::user, &user).create().await?;

    app.delete(&format!("/posts/{}", post.id))
        .acting_as(&user)
        .await
        .assert_redirect();

    app.assert_model_missing(&post).await;
    Ok(())
}
```

:::

来源：[Go 测试](https://laravel.com/go/docs/models#testing) · [Rust 测试](https://laravel.com/rust/docs/models#testing)
