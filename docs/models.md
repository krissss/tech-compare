# 模型与查询（Models）

## 0. 一句话结论

三家都把一张表映射成一个模型对象。
差别在四个地方：

- 模型是类、结构体还是带宏的结构体
- 列名是字符串还是编译期符号
- 写操作走实例方法还是包级函数与宏
- 字段白名单放在哪里

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 定义形态 | `class Post extends Model` | `type Post struct` 加 `json` / `db` tag | `#[model]` struct 加 `#[default]` |
| 空值列 | 默认 `null` | 指针 `*string` | `Option<String>` |
| 查询入口 | `Post::query()` 静态方法 | `model.Query[models.Post]()` 泛型 | `Post::query()` 关联函数 |
| 过滤列名 | 字符串 `where('votes', '>', 100)` | 字符串 `WhereGt("votes", 100)`，构建期校验 | 类型化列 `Post::votes.gt(100)`，编译期校验 |
| 插入 | `$post->save()` 或 `Post::create([...])` | `model.Create(r, &post)` 包级函数 | `create!(Post { ... })` 宏 |
| 更新 | `$post->update([...])` | `model.Update(r, &post, db.Values{...})` | `update!(post { ... })` 宏 |
| 删除 | `$post->delete()` 或 `Post::destroy([...])` | `model.Delete` 或 `model.Destroy` | `post.delete()` 或 `Post::destroy([...])` |
| 白名单 | `$fillable` 属性或 `#[Fillable]` | 单独的 form struct，手工挑字段 | `#[laravel::input(fills = Post)]` fill struct 加 `..input` |
| 关联 | `hasMany()` / `belongsTo()` 方法 | `model:"belongs_to"` tag 加 `model.Related` | `#[belongs_to]` 加 `BelongsTo<T>` |
| 预加载 | `with('user')` 点语法字符串 | `.With("user")` 字符串 | `.with(Post::user)` 类型化列 |
| 查不到 | `find` 返回 `null`，`findOrFail` 抛异常转 404 | `Find` 返回 `*db.NotFoundError`，`web.Fail` 转 404 | `find` 返回 `Option`，`find_or_fail` 转 404 |
| 软删除 | `SoftDeletes` trait 加 `withTrashed()` | 官方文档未提供对应能力 | 官方文档未提供对应能力 |

心智锚点：三家都是「结构体字段 ↔ 数据库列」的映射。
PHP 靠约定加运行时反射，列名写字符串。
Go 靠 tag 加泛型，列名仍是字符串但构建期校验。
Rust 把列生成成类型化常量，错列名与错类型都在编译期拦下。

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

## 2. 查询记录 {#query}

三家都能一条语句取全表，也能先拼条件再取结果。[PHP 检索模型](https://laravel.com/php/docs/eloquent#retrieving-models) · [Go 检索模型](https://laravel.com/go/docs/models#retrieving-models) · [Rust 检索模型](https://laravel.com/rust/docs/models#retrieving-models)

::: code-group

```php [PHP]
<?php

use App\Models\Post;

$posts = Post::all();

$posts = Post::where('votes', '>', 100)
    ->orderBy('published_at', 'desc')
    ->limit(10)
    ->get();

$post = Post::find(1);

$post = Post::firstWhere('slug', $slug);

$post = Post::findOrFail(1);

$titles = Post::orderBy('title')->pluck('title');

$title = Post::where('id', 1)->value('title');
```

```go [Go]
package posts

import (
    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

func Index(r *web.Request) *web.Response {
    posts, err := model.Query[models.Post]().
        WhereGt("votes", 100).
        Latest("published_at").
        Limit(10).
        Get(r)
    if err != nil {
        return web.Fail(err)
    }

    post, err := model.Find[models.Post](r, 1)
    if err != nil {
        return web.Fail(err)
    }

    titles, err := model.Query[models.Post]().Pluck[string](r, "title")
    if err != nil {
        return web.Fail(err)
    }

    return web.JSON(map[string]any{"posts": posts, "post": post, "titles": titles})
}
```

```rust [Rust]
use crate::models::Post;

let posts = Post::all().await?;

let posts = Post::query()
    .filter(Post::votes.gt(100))
    .order_by(Post::published_at.desc())
    .limit(10)
    .get()
    .await?;

let post = Post::find(1).await?;

let post = Post::find_or_fail(id).await?;

let post = Post::first_where(Post::slug.eq(slug)).await?;

let titles = Post::query().pluck(Post::title).await?;
```

:::

查不到记录时三家行为不同：

- PHP 的 `find` 返回 `null`，`findOrFail` 抛 `ModelNotFoundException`，未捕获时自动转 404。[PHP 未找到异常](https://laravel.com/php/docs/eloquent#retrieving-single-models)
- Go 的 `Find` 返回 `*db.NotFoundError`，交给 `web.Fail` 转 404。[Go 检索模型](https://laravel.com/go/docs/models#retrieving-models)
- Rust 的 `find` 返回 `Option`，`find_or_fail` 返回 `ModelNotFound` 并自动转 404。[Rust 检索模型](https://laravel.com/rust/docs/models#retrieving-models)

Go 的查询是不可变值，每条 clause 返回新 builder，可以把基础查询存起来复用。[Go 过滤模型](https://laravel.com/go/docs/models#filtering-models)

### 2.1 过滤与排序 {#filter}

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 列名写法 | 字符串 | 字符串 | 类型化常量 |
| 等于 | `where('id', 1)` | `WhereEq("id", 1)` | `Post::id.eq(1)` |
| 大于 | `where('votes', '>', 10)` | `WhereGt("votes", 10)` | `Post::votes.gt(10)` |
| IN | `whereIn('id', $ids)` | `WhereIn("id", ids)` | `Post::id.is_in(ids)` |
| 空值 | `whereNull('body')` | `WhereNull("body")` | `Post::body.is_null()` |
| 前缀匹配 | `where('title', 'like', 'A%')` | `WhereLike("title", "A%", true)` | `Post::title.starts_with("A")` |
| OR | `orWhere(...)` | `OrWhereEq(...)` | `\|` 连接条件 |
| 括号分组 | 闭包 | `WhereGroup(func(...))` | `&` 与 `\|` 组合 |
| 原生 SQL | `whereRaw(...)` | `WhereRaw(...)` | `db::raw!(...)` |
| 拼错列名 | 运行期 SQL 报错 | 构建期 panic，并列出合法列 | 编译不过 |

::: code-group

```php [PHP]
<?php

use App\Models\Post;

$posts = Post::where('user_id', $user->id)
    ->where('votes', '>', 100)
    ->whereNotNull('published_at')
    ->orderBy('votes', 'desc')
    ->get();

$posts = Post::where(function ($query) {
    $query->where('votes', '>', 100)
        ->orWhere('user_id', 1);
})->get();
```

```go [Go]
posts, err := model.Query[models.Post]().
    WhereEq("user_id", user.ID).
    WhereGt("votes", 100).
    WhereNotNull("published_at").
    WhereGroup(func(q *model.Builder[models.Post]) *model.Builder[models.Post] {
        return q.WhereGt("votes", 100).OrWhereEq("user_id", user.ID)
    }).
    OrderByDesc("votes").
    Get(r)
```

```rust [Rust]
let posts = Post::query()
    .filter(Post::user_id.eq(user.id))
    .filter(Post::votes.gt(100) & Post::published_at.is_not_null())
    .filter(Post::votes.gt(100) | Post::user_id.eq(1))
    .order_by(Post::votes.desc())
    .get()
    .await?;
```

:::

Rust 的条件用 `&`、`|`、`!` 组合，传给 `filter`。[Rust 类型化列过滤](https://laravel.com/rust/docs/models#filtering-with-typed-columns)

Go 在构建查询时就校验列名，拼错立即 panic。[Go 过滤模型](https://laravel.com/go/docs/models#filtering-models)

来源：[PHP 检索模型](https://laravel.com/php/docs/eloquent#retrieving-models) · [Go 过滤模型](https://laravel.com/go/docs/models#filtering-models) · [Rust 类型化列过滤](https://laravel.com/rust/docs/models#filtering-with-typed-columns)

### 2.2 聚合与子查询 {#aggregate}

::: code-group

```php [PHP]
<?php

use App\Models\Post;

$published = Post::whereNotNull('published_at')->count();

$hasDrafts = Post::whereNull('published_at')->exists();

$totalVotes = Post::sum('votes');

$averageVotes = Post::avg('votes');

$topVotes = Post::max('votes');
```

```go [Go]
published, err := model.Query[models.Post]().
    WhereNotNull("published_at").
    Count(r)

hasDrafts, err := model.Query[models.Post]().
    WhereNull("published_at").
    Exists(r)

totalVotes, err := model.Query[models.Post]().Sum[int64](r, "votes")

averageVotes, err := model.Query[models.Post]().Avg[*float64](r, "votes")

topVotes, err := model.Query[models.Post]().Max[*int64](r, "votes")
```

```rust [Rust]
let published = Post::query()
    .filter(Post::published_at.is_not_null())
    .count()
    .await?;

let has_drafts = Post::query()
    .filter(Post::published_at.is_null())
    .exists()
    .await?;

let total_votes: Option<i64> = Post::query().sum(Post::votes).await?;

let average_votes: Option<f64> = Post::query().avg(Post::votes).await?;

let top_votes: Option<i64> = Post::query().max(Post::votes).await?;
```

:::

Go 的 `Sum`、`Avg`、`Min`、`Max` 要显式给结果类型。[Go 聚合](https://laravel.com/go/docs/models#aggregates)

Rust 的聚合接收类型化列，返回值是 `Option`。[Rust 聚合](https://laravel.com/rust/docs/models#aggregates)

子查询三家都靠把一个查询传给比较条件，让数据库在一条语句里求值。[PHP 高级子查询](https://laravel.com/php/docs/eloquent#advanced-subqueries) · [Go 子查询比较](https://laravel.com/go/docs/models#comparing-with-subqueries) · [Rust 子查询比较](https://laravel.com/rust/docs/models#comparing-with-subqueries)

来源：[PHP 检索聚合](https://laravel.com/php/docs/eloquent#retrieving-aggregates) · [Go 聚合](https://laravel.com/go/docs/models#aggregates) · [Rust 聚合](https://laravel.com/rust/docs/models#aggregates)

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

三家都用外键字段表示关联，用声明式标记告诉 ORM 怎么连接。[PHP 关联](https://laravel.com/php/docs/eloquent-relationships) · [Go 模型关联](https://laravel.com/go/docs/models) · [Rust 模型关联](https://laravel.com/rust/docs/models)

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
路由侧的完整写法见[路由 §6](./routing.md#model-binding)，这里只列模型侧要点。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 解析入口 | 控制器参数类型提示 | `model.FromRoute[T](r, "post")` | handler 参数 `post: Post` |
| 换列查找 | `{post:slug}` | `{post:slug}` | `{post:slug}` |
| 查不到 | 自动 404 | 返回 error，交 `web.Fail` 转 404 | 自动 404 |
| 显式绑定 | `Route::model(...)` | 无对应 | 无对应 |

Go 的 `FromRoute` 把参数转成主键字段的类型，解析失败也返回 404。[Go 从路由查找模型](https://laravel.com/go/docs/models#finding-a-model-from-a-route)

Rust 按结构体名的蛇形形式匹配参数名，也能用 `#[model(route_key = "slug")]` 换列。[Rust 路由模型绑定](https://laravel.com/rust/docs/models#route-model-binding)

来源：[PHP 检索单模型](https://laravel.com/php/docs/eloquent#retrieving-single-models) · [Go 从路由查找模型](https://laravel.com/go/docs/models#finding-a-model-from-a-route) · [Rust 路由模型绑定](https://laravel.com/rust/docs/models#route-model-binding)

## 8. 迁移要点速查 {#models-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 类写成 struct 或带属性宏的 struct | [§1](#define-model) |
| 表名与主键从属性改成 tag 或宏参数 | [§1.1](#conventions) |
| `all` / `find` / `first` 的对应入口 | [§2](#query) |
| 字符串列名换成 Go 校验或 Rust 类型化列 | [§2.1](#filter) |
| 聚合结果要显式给类型 | [§2.2](#aggregate) |
| 白名单从模型属性改成 form 或 fill struct | [§3.1](#mass-assignment) |
| `save()` / `create()` 换成 `Create` 或 `create!` | [§3](#create) |
| 无变化跳过写入是 Go 与 Rust 的默认行为 | [§4](#update) |
| 软删除目前只有 PHP 文档提供 | [§5](#delete) |
| 预加载从点语法字符串换成类型化列 | [§6](#relations) |
| 路由绑定在路由侧详述 | [§7](#binding) |
