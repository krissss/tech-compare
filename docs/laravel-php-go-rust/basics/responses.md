# 响应（Responses）

## 0. 一句话结论

三家都能从 handler 返回文本、JSON、视图和重定向。

差别在「响应是不是一个统一类型」，以及「元数据挂在哪」。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 响应类型 | 统一 `Response` 对象 | 统一 `*web.Response` | 任意 `IntoResponse`，字符串本身就是响应 |
| 构造入口 | `response()` helper | `web.Text()` / `web.JSON()` 等 | 直接返回值或类型构造器 |
| JSON | `response()->json($data)` | `web.JSON(data)` | `Json(data)` |
| 状态码 | `response('', 201)` | `.WithStatus(...)` | `(StatusCode, body)` |
| Header 与 Cookie | `$response->header()` / `withCookie()` | `.WithHeader()` / `.WithCookie()` | `.with_header()` / `.with_cookie()` |
| 重定向 | `redirect()->route('posts.show')` | `web.RedirectRoute(...)` | `redirect!(posts::show, ...)` |
| 大文件 | `response()->download()` | `web.Download()` | `File::download()` |
| 流式与 SSE | `response()->stream()` | `web.Stream()` | `Streamed::channel()` / `EventStream` |
| 错误 | 抛异常交 Handler 渲染 | `web.Fail(err)` | `Result::Err(err)` 用 `?` 传播 |

心智锚点：
PHP 与 Go 先把响应变成对象，再在对象上追加状态码和 Header。

Rust 让任何实现 `IntoResponse` 的值都能直接返回，元数据通过 trait 方法挂上去。

来源：[PHP 响应](https://laravel.com/php/docs/responses) · [Go 响应](https://laravel.com/go/docs/responses) · [Rust 响应](https://laravel.com/rust/docs/responses)

## 1. 基础响应 {#basic-response}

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

## 2. 状态码、Header 与 Cookie {#response-meta}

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

## 3. 重定向与闪存 {#redirects}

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

## 4. 文件下载与流式响应 {#streaming}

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
