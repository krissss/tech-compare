# 请求（Requests）

## 0. 一句话结论

PHP 把请求当成一个可以随时读取的对象，取值之后再决定怎么验证。

Go 与 Rust 在 handler 被调用前，就把 body 解析成类型化输入。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 请求对象 | `Illuminate\Http\Request`<br>容器自动注入 | `*web.Request`<br>handler 第一个参数 | `Request`<br>必须放最后一个参数 |
| 底层对象 | 封装 Symfony Request | 内嵌 `*http.Request` | 封装 Axum 请求 |
| 读 body | `$request->input()` 动态取值 | `r.Bind[T]` / `r.BindInto()` 类型化 | `Valid<T>` 提取器 / `request.parse()` |
| 读 query | `$request->query()` | `r.Query[T]` / `r.QueryInto()` | `Query<T>` 提取器 |
| 读 header | `$request->header('X')` | `r.Header.Get("X")` | `request.header("x")` 返回 `Option` |
| 读文件 | `$request->file()` 返回 UploadedFile | `*web.Upload` 字段 | `UploadedFile` 字段 |
| 解析失败 | 不会失败，拿到原始值 | `web.Fail(err)` 转错误响应 | `Valid<T>` 把错误重定向回表单 |
| 中断请求 | `abort(503)` | `web.Abort(503)` | `laravel::abort(503)` |

心智锚点：
PHP 是万能 Request 对象，随时按需取值。

Go 把请求当参数传，用泛型方法把 body 直接绑成结构体。

Rust 在参数列表里声明「我要什么」，请求本体放最后兜底。

来源：[PHP 请求](https://laravel.com/php/docs/requests) · [Go 请求](https://laravel.com/go/docs/requests) · [Rust 请求](https://laravel.com/rust/docs/requests)

## 1. 拿到请求对象 {#request-entry}

::: code-group

```php [PHP]
use Illuminate\Http\Request;

Route::get('/users/{id}', function (Request $request, string $id) {
    return $request->ip();
});

// 路由参数放在注入依赖之后
```

```go [Go]
func Show(r *web.Request) *web.Response {
    id := r.PathValue("user")
    agent := r.Header.Get("User-Agent")

    return web.Text(id + " (" + agent + ")")
}
```

```rust [Rust]
use laravel::prelude::*;

// Request 必须是最后一个参数
pub async fn show(user: User, request: Request) -> String {
    let agent = request.header("user-agent").unwrap_or("unknown");
    format!("{} ({})", user.name, agent)
}
```

:::

Go 的 `*web.Request` 内嵌 `*http.Request`，所以 `r.Method`、`r.URL`、`r.Header`、`r.PathValue` 都能直接用。
Rust 的 `Request` 提供 `header()`、`headers()`、`json()`、`parse()` 等方法。

::: code-group

```php [PHP]
$path = $request->path();
$url = $request->fullUrl();
$host = $request->host();
$secure = $request->isSecure();
$ip = $request->ip();
```

```go [Go]
method := r.Method
url := r.FullURL()
host := r.Host
secure := r.IsSecure()
ip := r.IP()
```

```rust [Rust]
let method = request.method();
let url = request.url();
let host = request.host();
let secure = request.is_secure();
let ip = request.ip();
```

:::

来源：[PHP 请求](https://laravel.com/php/docs/requests) · [Go 请求](https://laravel.com/go/docs/requests) · [Rust 请求](https://laravel.com/rust/docs/requests)

## 2. 读取 body 输入 {#input}

这是三家的分水岭。
PHP 取值后再决定怎么用，Go 与 Rust 先把 body 绑成结构体。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 取单个值 | `$request->input('name')` | 先 `Bind` 成结构体再读字段 | 先解析成结构体再读字段 |
| 取全部 | `$request->all()` | `r.Bind[T]()` | `request.parse::<T>()` |
| 转结构体 | 无对应，靠验证器 | `r.Bind[T]()` 返回 `(T, error)` | `Valid<T>` 提取器 |
| 字段缺省 | `input('name', 'default')` | struct tag + 零值 | `Option<T>` 或 `#[default]` |
| 嵌套取值 | `$request->input('user.name')` | 嵌套 struct | 嵌套 struct |
| 解析失败 | 不会失败，拿到原始值 | `web.Fail(err)` 转错误响应 | `?` 向上传播 |

::: code-group

```php [PHP]
$name = $request->input('name');
$name = $request->input('name', 'Guest');

$user = $request->input('user.name');

$all = $request->all();
$subset = $request->only(['name', 'email']);
$rest = $request->except(['password']);

if ($request->filled('name')) {
    // 存在且非空
}
```

```go [Go]
type NewUser struct {
    Name  string `json:"name"`
    Email string `json:"email"`
}

func Store(r *web.Request) *web.Response {
    input, err := r.Bind[NewUser]()
    if err != nil {
        return web.Fail(err)
    }

    return web.Text("Hello " + input.Name)
}

// 已有结构体时用 BindInto
func Update(r *web.Request) *web.Response {
    var input NewUser
    if err := r.BindInto(&input); err != nil {
        return web.Fail(err)
    }
    return web.Text(input.Email)
}
```

```rust [Rust]
use laravel::prelude::*;

#[laravel::input]
pub struct NewUser {
    name: String,
    email: String,
}

pub async fn store(Valid(user): Valid<NewUser>) -> String {
    format!("Hello {}", user.name)
}

// 不用提取器时手动解析
pub async fn update(request: Request) -> laravel::Result<String> {
    let user: NewUser = request.parse().await?;
    Ok(user.email)
}
```

:::

`Valid<T>` 在解析的同时跑验证。
`r.Validate[T]` 是 Go 的对应入口。
验证规则本身放到[验证（Validation）](./validation.md)篇展开。

来源：[PHP 请求输入](https://laravel.com/php/docs/requests#retrieving-input) · [Go 请求](https://laravel.com/go/docs/requests) · [Rust 请求](https://laravel.com/rust/docs/requests)

## 3. Query 与 Header {#query-header}

Query 在三家都有类型化读法。
Header 的差别主要在「单值还是多值」。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 读单个 query | `$request->query('q')` | `r.Query[Q]()` 绑整体 | `Query<Q>` 提取器 |
| 读 query 结构 | 无对应 | `r.QueryInto(&filters)` | `request.query::<T>()` |
| 读 header | `$request->header('X')` | `r.Header.Get("X")` | `request.header("x")` 返回 `Option<&str>` |
| 读多个值 | `$request->headers->all()` | `r.Header.Values("X")` | `request.headers().get_all("x")` |
| Bearer token | `$request->bearerToken()` | `r.BearerToken()` | `request.bearer_token()` |
| 内容协商 | `$request->expectsJson()` | `r.ExpectsJSON()` / `r.Prefers(...)` | 由提取器处理 |

::: code-group

```php [PHP]
$q = $request->query('q', '');
$page = (int) $request->query('page', 1);

$agent = $request->header('User-Agent');
$token = $request->bearerToken();
$allHeaders = $request->headers->all();

if ($request->expectsJson()) {
    // ...
}
```

```go [Go]
type ProductFilters struct {
    Q      string `json:"q"`
    Page   int    `json:"page"`
    Status string `json:"status"`
}

func Index(r *web.Request) *web.Response {
    filters := ProductFilters{Page: 1}
    if err := r.QueryInto(&filters); err != nil {
        return web.Fail(err)
    }

    agent := r.Header.Get("User-Agent")
    values := r.Header.Values("X-Tag")
    token := r.BearerToken()

    return web.Text(agent + " " + token)
}
```

```rust [Rust]
use laravel::prelude::*;
use serde::Deserialize;

#[derive(Deserialize)]
#[laravel::query]
pub struct ProductFilters {
    q: String,
    page: u32,
}

pub async fn index(Query(filters): Query<ProductFilters>) -> String {
    format!("Page {} for '{}'", filters.page, filters.q)
}

pub async fn show(request: Request) {
    let agent = request.header("user-agent");

    for (name, value) in request.headers() {
        tracing::info!(header = %name, value = value.to_str().unwrap_or("(not text)"));
    }

    let token = request.bearer_token();
}
```

:::

Rust 的 `Query<T>` 可放任意参数位置，`Request` 仍须最后。
`Option<T>` 与 `#[default]` 让 query 字段宽松回退。

来源：[PHP 请求](https://laravel.com/php/docs/requests) · [Go 请求](https://laravel.com/go/docs/requests) · [Rust 请求](https://laravel.com/rust/docs/requests)

## 4. 原始 JSON 与上传文件 {#json-files}

少数场景不需要绑定结构体：
客户端发来数组、内容来自第三方、要自己决定解析时机。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 原始 JSON | `$request->json()->all()` | `r.JSON[T]()` | `request.json()` |
| 原始 body | `$request->getContent()` | 内嵌 `r.Body` | `request.content()` |
| 单文件 | `$request->file('avatar')` | `*web.Upload` 字段 | `UploadedFile` 字段 |
| 多文件 | `$request->file('photos')` 数组 | `[]*web.Upload` 字段 | `Vec<UploadedFile>` |
| 存盘 | `$file->store('avatars')` | `upload.Store(...)` | `avatar.store("dir").disk("public").await?` |
| 指定文件名 | `storeAs('avatars', 'a.png')` | `upload.StoreAs(...)` | `avatar.store_as("dir", "a.png")` |

::: code-group

```php [PHP]
$items = $request->json()->all();
$raw = $request->getContent();

if ($request->hasFile('avatar')) {
    $path = $request->file('avatar')->store('avatars');
    $named = $request->file('avatar')->storeAs('avatars', 'a.png');
}
```

```go [Go]
type Item struct {
    SKU      string `json:"sku"`
    Quantity int    `json:"quantity"`
}

type UpdateAvatar struct {
    Avatar *web.Upload `json:"avatar"`
}

func Import(r *web.Request) *web.Response {
    items, err := r.JSON[[]Item]()
    if err != nil {
        return web.Fail(err)
    }

    var form UpdateAvatar
    if err := r.BindInto(&form); err != nil {
        return web.Fail(err)
    }

    return web.Text(fmt.Sprintf("%d items", len(items)))
}
```

```rust [Rust]
use laravel::http::UploadedFile;
use laravel::prelude::*;

#[laravel::input]
pub struct UpdateProfile {
    #[validate(image)]
    avatar: Option<UploadedFile>,
}

pub async fn import(request: Request) -> laravel::Result<String> {
    let items: Vec<Item> = request.json()?;

    let bytes = request.content().await?;
    Ok(format!("Imported {} items", items.len()))
}

pub async fn upload(Valid(input): Valid<UpdateProfile>) -> laravel::Result<Redirect> {
    if let Some(avatar) = input.avatar {
        avatar.store("avatars").disk("public").await?;
    }
    Ok(redirect!(profile::show))
}
```

:::

Go 的 `*web.Upload` 提供 `Name`、`Size`、`ContentType()`、`Extension()`、`Open()`、`Path()`。
Rust 的 `UploadedFile` 用 `bytes().await` 读内容，用 `path()` 拿临时路径。

来源：[PHP 文件上传](https://laravel.com/php/docs/requests#retrieving-uploaded-files) · [Go 请求](https://laravel.com/go/docs/requests) · [Rust 请求](https://laravel.com/rust/docs/requests)
