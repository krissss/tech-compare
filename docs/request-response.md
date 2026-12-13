# 请求与响应（Request & Response）

## 0. 一句话结论

三家都把请求交给 handler，由 handler 返回响应。
差别在三个地方：

- 请求对象放在参数列表的哪一端
- 输入靠动态读取还是靠类型化绑定
- 响应是统一对象还是任意可转换类型

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 请求对象 | `Illuminate\Http\Request`<br>容器自动注入 | `*web.Request`<br>handler 第一个参数 | `Request`<br>必须放最后一个参数 |
| 底层对象 | 封装 Symfony Request | 内嵌 `*http.Request` | 封装 Axum 请求 |
| 读 body | `$request->input()` 动态取值 | `r.Bind[T]` / `r.BindInto()` 类型化 | `Valid<T>` 提取器 / `request.parse()` |
| 读 query | `$request->query()` | `r.Query[T]` / `r.QueryInto()` | `Query<T>` 提取器 |
| 读 JSON | `$request->json()->all()` | `r.JSON[T]` / `r.JSONInto()` | `request.json()` 反序列化 |
| 读文件 | `$request->file()` 返回 UploadedFile | `*web.Upload` 字段 | `UploadedFile` 字段 |
| 响应类型 | 统一 `Response` 对象 | 统一 `*web.Response` | 任意 `IntoResponse`<br>`String`、`Json<T>`、`Redirect` 等直接返回 |
| 构造响应 | `response()` helper | `web.Text()` / `web.JSON()` 等 | 直接返回值或类型构造器 |
| 状态码 | `response('', 201)` | `res.WithStatus(...)` | `(StatusCode, body)` 或 `.with_status()` |
| 错误处理 | 异常交 Handler 渲染 | `web.Fail(err)` 转响应 | `Result<T, E>` 直接 `?` |

心智锚点：
PHP 是一个万能 `Request` 对象，随时按需取值。
Go 把请求当参数传，用泛型方法把 body 直接绑成结构体。
Rust 用提取器在参数列表里声明「我要什么」，请求本体放最后兜底。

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

## 5. 基础响应 {#basic-response}

PHP 所有响应都是 `Response` 对象。
Go 所有响应都是 `*web.Response`。
Rust 只要实现 `IntoResponse` 就能直接当返回值，字符串本身就是响应。

| 响应 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 文本 | `response('Hello')` | `web.Text("Hello")` | `"Hello".to_string()` |
| JSON | `response()->json($data)` | `web.JSON(data)` | `Json(data)` |
| 视图 | `view('about')` | `web.View("about", data)` | `view("about", data!{})` |
| Inertia | `Inertia::render('Posts/Show')` | `inertia.Render("Posts/Show", props)` | `inertia::render("Posts/Show", props!{})` |
| 201 | `response()->json($post, 201)` | `web.Created(post)` | `Created(post)` |
| 204 | `response()->noContent()` | `web.NoContent()` | `NoContent` |
| 中断 | `abort(503)` | `web.Abort(503)` | `laravel::abort(503)` |
| 错误 | 抛异常 | `web.Fail(err)` | `Result::Err(err)` |

::: code-group

```php [PHP]
return response('Hello World');
return response('Hello World', 201)
    ->header('Content-Type', 'text/plain');

return response()->json(['status' => 'ok']);
return response()->json($post, 201);

return response()->noContent();
return view('about', ['company' => 'Laravel']);
```

```go [Go]
return web.Text("Hello World")
return web.JSON(Health{Status: "ok", Version: "1.0.0"})

return web.Created(post).WithHeader("Location", link)
return web.NoContent()

return web.View("about", data)
return inertia.Render("Posts/Show", inertia.Props{"post": post})
```

```rust [Rust]
use laravel::prelude::*;

pub async fn show() -> String {
    "Hello World".to_owned()
}

pub async fn health() -> Json<Value> {
    Json(json!({ "status": "ok" }))
}

pub async fn store() -> Created<Post> {
    Created(post)
}

pub async fn ping() -> NoContent {
    NoContent
}

pub async fn about() -> View {
    view("about", data! { company => "Laravel" })
}
```

:::

来源：[PHP 响应](https://laravel.com/php/docs/responses) · [Go 响应](https://laravel.com/go/docs/responses) · [Rust 响应](https://laravel.com/rust/docs/responses)

## 6. 状态码、Header 与 Cookie {#response-meta}

三家都能在响应对象上追加元数据。
Rust 的做法是给任意响应挂 trait 方法，不改变原类型。

::: code-group

```php [PHP]
$response = response('Accepted', 202);

$response->header('Content-Type', 'application/rss+xml');
$response->headers->set('Cache-Control', 'no-store');

$response->withCookie(cookie('theme', 'dark', 60));
$response->withoutCookie('theme');

return $response;
```

```go [Go]
return web.Text("Accepted").
    WithStatus(http.StatusAccepted).
    WithHeader("Cache-Control", "no-store")

res := web.Text("...")
res.Header.Add("Link", next)

return web.Back().
    WithCookie(cookie.Forever("theme", "dark")).
    WithoutCookie("other")
```

```rust [Rust]
use laravel::prelude::*;

pub async fn feed() -> impl IntoResponse {
    (StatusCode::ACCEPTED, "Accepted")
        .into_response()
        .with_header("content-type", "application/rss+xml")
        .with_cookie(("theme", "dark"))
}

pub async fn cached() -> String {
    "cached".with_headers([("cache-control", "no-store")])
}

pub async fn reset(request: Request) -> Redirect {
    Redirect::back().without_cookie("theme")
}
```

:::

来源：[PHP 响应](https://laravel.com/php/docs/responses) · [Go 响应](https://laravel.com/go/docs/responses) · [Rust 响应](https://laravel.com/rust/docs/responses)

## 7. 重定向与闪存 {#redirects}

重定向的写法三家接近。
差别在「带上一次输入」与「回到意图地址」的入口。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 固定地址 | `redirect('/dashboard')` | `web.Redirect("/dashboard")` | `Redirect::to("/dashboard")` |
| 回上一页 | `redirect()->back()` | `web.Back()` | `Redirect::back()` |
| 按路由 | `redirect()->route('posts.show', $post)` | `web.RedirectRoute("posts.show", "post", &post)` | `redirect!(posts::show, &post)` |
| 带查询串 | 拼 URL 或用 `route` 参数 | `.WithQuery(url.Values{...})` | `.with_query([("tab", "comments")])` |
| 带锚点 | 拼 URL | `.WithFragment("reply")` | `.with_fragment("reply")` |
| 带 flash | `->with('status', 'Saved')` | `.With("status", "Saved")` | `.with("status", "Saved")` |
| 带旧输入 | `->withInput()` | `.WithInput()` | 由 session 层提供 |
| 意图地址 | `redirect()->intended()` | `auth.RedirectIntended()` | `Redirect::intended(...)` |

::: code-group

```php [PHP]
return redirect('/home/dashboard');

return redirect()->route('posts.show', $post)
    ->with('status', 'Profile updated!');

return redirect()->back()
    ->withErrors(['email' => 'Invalid address'])
    ->withInput();

return redirect()->intended('/dashboard');
```

```go [Go]
return web.Redirect("/home/dashboard")

return web.RedirectRoute("posts.show", "post", &post).
    WithQuery(url.Values{"tab": {"comments"}}).
    WithFragment("reply")

return web.Back().
    With("status", "Profile saved.").
    WithError("coupon", "That coupon has expired.").
    WithInput()

return auth.RedirectIntendedRoute("dashboard")
```

```rust [Rust]
use laravel::prelude::*;

pub async fn store() -> Redirect {
    Redirect::to("/home/dashboard")
}

pub async fn update() -> Redirect {
    redirect!(posts::show, &post)
        .with_query([("tab", "comments")])
        .with_fragment("reply")
}

pub async fn destroy() -> Redirect {
    Redirect::back().with("status", "Profile updated!")
}

pub async fn guarded() -> Redirect {
    Redirect::to("/login").status(303)
}
```

:::

Rust 的 `redirect!` 直接复用[命名路由那节的 handler 标识](./routing.md#named-routes)。
路由 URI 改了不用改这里。

来源：[PHP 重定向](https://laravel.com/php/docs/responses#redirects) · [Go 响应](https://laravel.com/go/docs/responses) · [Rust 响应](https://laravel.com/rust/docs/responses)

## 8. 文件下载与流式响应 {#streaming}

大文件不一次性读进内存。
三家都提供流式出口。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 本地文件 | `response()->file($path)` | `web.File(path)` | `File::new(path)` |
| 下载 | `response()->download($path, $name)` | `web.Download(path, name)` | `File::download(path).name(name)` |
| 磁盘文件 | `Storage::download(...)` | `web.DiskDownload(disk, path, name)` | `.disk("public")` |
| 内存内容 | `response()->streamDownload(...)` | `web.Attachment(name, reader)` | `Download::new(name, content)` |
| 流式 body | `response()->stream(...)` | `web.Stream(func(w io.Writer) error {...})` | `Streamed::channel(...)` |
| 流式 JSON | `response()->streamJson(...)` | `web.StreamJSON(iterator)` | `JsonStream::try_new(cursor)` |
| SSE | 无内置 | 无内置 | `EventStream::channel(...)` |

::: code-group

```php [PHP]
return response()->download(
    storage_path('app/reports/q3.pdf'),
    'Q3 Report.pdf',
);

return response()->stream(function () {
    echo 'chunk';
    flush();
}, 200, ['Content-Type' => 'text/event-stream']);

return response()->streamJson(function () {
    foreach (User::cursor() as $user) {
        yield $user;
    }
});
```

```go [Go]
return web.Download("storage/reports/q3.pdf", "Q3 Report.pdf")

return web.DiskDownload(storage.From(r), "invoices/2026-11.pdf", "invoice.pdf")

return web.Attachment("users.csv", strings.NewReader(export.String()))

return web.Stream(func(w io.Writer) error {
    _, err := w.Write([]byte("chunk"))
    return err
})

return web.StreamJSON(model.Query[models.User]().LazyByID(r, 500))
```

```rust [Rust]
use laravel::prelude::*;

pub async fn report() -> Download {
    File::download("storage/reports/q3.pdf").name("Q3 Report.pdf")
}

pub async fn export() -> Download {
    Download::new("users.csv", csv)
}

pub async fn stream() -> Streamed {
    Streamed::channel(async |sender| {
        sender.send("chunk").await?;
        Ok(())
    }).content_type("text/markdown")
}

pub async fn users() -> JsonStream<User> {
    JsonStream::try_new(User::query().cursor()).key("users")
}

pub async fn events() -> EventStream {
    EventStream::channel(async |sender| {
        sender.send(Event::new("done", "complete")).await?;
        Ok(())
    })
}
```

:::

Go 可用 `r.OnFinish(func() { ... })` 在请求结束后清理临时文件。
Rust 的 `File::new(...).delete_after_send()` 达到同样效果。

来源：[PHP 流式响应](https://laravel.com/php/docs/responses#streamed-responses) · [Go 响应](https://laravel.com/go/docs/responses) · [Rust 响应](https://laravel.com/rust/docs/responses)

## 9. 迁移要点速查 {#request-response-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| Request 在参数列表中的位置 | [§1](#request-entry) |
| `input()` 换成类型化绑定 | [§2](#input) |
| query 与 header 的读法 | [§3](#query-header) |
| 原始 JSON 与文件 | [§4](#json-files) |
| `response()` 换成返回值类型 | [§5](#basic-response) |
| 状态码与 Cookie 的挂法 | [§6](#response-meta) |
| `redirect()->route` 换成 handler 标识 | [§7](#redirects) |
| 大文件与 SSE | [§8](#streaming) |
| 验证规则归到验证篇 | [验证（Validation）](./validation.md) |
