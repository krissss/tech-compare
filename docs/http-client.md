# HTTP 客户端（HTTP Client）

## 0. 一句话结论

三家都封装底层库发出站请求，默认不在 4xx / 5xx 时抛异常。
差别在四处：

- 底层是 Guzzle、`net/http` 还是 reqwest
- 请求靠 facade 静态调用、包函数还是模块函数
- 失败靠检查状态码、返回 `error` 还是 `Result`
- 测试 fake 的用户态 API 完整程度不同

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 底层库 | Guzzle | `net/http` | reqwest |
| 入口 | `Http` facade | `httpclient` 包函数 | `client` 模块函数 |
| 请求形态 | `Http::get()` 一条链 | `httpclient.Get(ctx, url)` | `client::get(url).await?` |
| context | 无 | 必须传 `ctx` / `r` | 无，靠应用共享 client |
| JSON 请求体 | 数组，默认 `application/json` | `httpclient.JSON(v)` | `.json(json!(..))` |
| 响应读取 | `$response->json()` | `res.JSON[T]()` | `response.json::<T>()` |
| 失败默认 | 不抛异常 | 非 2xx 仍是 `nil` error | 非 2xx 仍是 `Ok` |
| 显式报错 | `throw()` | `EnsureSuccessful()` | `ensure_successful()` |
| 超时 | `timeout(3)` | `Timeout(3*time.Second)` | `.timeout(3.seconds())` |
| 重试 | `retry(3, 100)` | `Retry(3, 100*time.Millisecond)` | `.retry(3, 100.milliseconds())` |
| 并发 | `Http::pool()` / `batch()` | `task.Run()` / `task.Map()` | `task::try_join!` |
| 测试 fake | `Http::fake()` | `httpclienttest.New()` | 页面未展开 fake API |

心智锚点：一次请求就是「构造请求 → 发出 → 读响应 → 判断是否成功」。
PHP 用静态 facade 串方法，Go 用包函数加 `ctx`，Rust 用模块函数加 `await`。
把 `$response->successful()` 记成 `res.Successful()` 或 `response.successful()` 就走对了一半。

来源：[PHP HTTP Client](https://laravel.com/php/docs/http-client) · [Go HTTP Client](https://laravel.com/go/docs/http-client) · [Rust HTTP Client](https://laravel.com/rust/docs/http-client)

## 1. 发请求与读响应 {#client-request}

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Http;

$response = Http::get('http://example.com');

$response->body();
$response->json();
$response->status();
$response->successful();
$response->failed();
$response->clientError();
$response->serverError();

// 响应实现 ArrayAccess，可直接取 JSON 字段
$name = Http::get('http://example.com/users/1')['name'];
```

```go [Go]
package profiles

import (
    "go.laravel.com/httpclient"
    "go.laravel.com/web"
)

func Show(r *web.Request) *web.Response {
    res, err := httpclient.Get(r, "https://api.github.com/users/taylorotwell")
    if err != nil {
        return web.Fail(err)
    }

    return web.Text(res.Text())
}

// 结构体字段要带 json tag，编码用 encoding/json/v2
type GitHubUser struct {
    Login string `json:"login"`
    Name  string `json:"name"`
}

user, err := res.JSON[GitHubUser]()
```

```rust [Rust]
use laravel::http::client;
use serde::Deserialize;

#[derive(Deserialize)]
pub struct GitHubUser {
    pub login: String,
    pub name: String,
}

let response = client::get("https://example.com/users").await?;

response.status();
response.successful();
response.failed();
response.text();

let user: GitHubUser = client::get("https://api.github.com/users/taylorotwell")
    .await?
    .json()?;
```

:::

三家在 handler、命令、队列任务、监听器里都能发请求。
Go 的 `ctx` 可以是 handler 的 `r`、job / listener / command 的 `ctx`。
Rust 自己 spawn 任务要用 `laravel::task::spawn`，不用 `tokio::spawn`，否则拿不到应用的 client context。
Rust 的响应体在请求完成时已缓冲，所以 `json()` 与 `text()` 是同步方法。

来源：[PHP 发请求](https://laravel.com/php/docs/http-client#making-requests) · [Go 发请求](https://laravel.com/go/docs/http-client#making-requests) · [Rust 发请求](https://laravel.com/rust/docs/http-client#making-requests)

## 2. 请求体与查询参数 {#client-data}

| 形态 | PHP | Go | Rust |
| --- | --- | --- | --- |
| JSON body | `Http::post(url, $data)` | `httpclient.JSON(v)` | `.json(json!(..))` |
| 表单 | `asForm()->post()` | `httpclient.Form(url.Values)` | `.form([..])` |
| 原始 body | `withBody($s, $mime)` | `httpclient.Body(b, mime)` | `.body(s, mime)` |
| 文件流 body | 无对应 | `httpclient.BodyFile(path, mime)` | `.body_file(path, mime)` |
| 查询参数 | `get(url, $data)` | `QueryParam()` / `Query()` | `.query(..)` |
| multipart | `attach()` | `Attach()` / `AttachFile()` | `.attach()` |

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Http;

// 默认 application/json
Http::post('http://example.com/users', [
    'name' => 'Steve',
    'role' => 'Network Administrator',
]);

// GET 查询参数
Http::get('http://example.com/users', ['name' => 'Taylor', 'page' => 1]);

Http::asForm()->post('http://example.com/users', ['name' => 'Sara']);

Http::withBody(base64_encode($photo), 'image/jpeg')->post('http://example.com/photo');

Http::attach('attachment', file_get_contents('photo.jpg'), 'photo.jpg')
    ->post('http://example.com/attachments');
```

```go [Go]
httpclient.JSON(map[string]string{"name": "Steve"}).
    Post(r, "https://example.com/users")

httpclient.QueryParam("name", "Taylor").
    QueryParam("page", "2").
    Get(r, "https://example.com/users")

httpclient.Form(url.Values{"name": {"Sara"}}).
    Post(r, "https://example.com/users")

httpclient.Body([]byte("Remember the milk."), "text/plain").
    Put(r, "https://example.com/notes/1")

httpclient.Attach("report", httpclient.AttachFile("storage/app/reports/q3.pdf")).
    Form(url.Values{"quarter": {"Q3"}}).
    Post(r, "https://example.com/reports")
```

```rust [Rust]
use laravel::http::client;

client::post("https://example.com/users")
    .json(json!({ "name": "Steve", "role": "Network Administrator" }))
    .await?;

client::get("https://example.com/users")
    .query([("name", "Taylor"), ("role", "admin")])
    .await?;

client::post("https://example.com/users")
    .form([("name", "Sara"), ("role", "Privacy Consultant")])
    .await?;

client::put("https://example.com/notes/1")
    .body("Remember the milk.", "text/plain")
    .await?;

client::post("https://example.com/reports")
    .attach("report", Attachment::from_path("storage/app/reports/q3.pdf"))
    .form([("quarter", "Q3")])
    .await?;
```

:::

上传文件要在 handler 内转发，不能放进队列任务或后台任务。
原因是响应发出后 Laravel 会清理临时上传文件。
Go 的 `AttachFile` 与 Rust 的 `Attachment::from_path` 都按应用 base path 解析相对路径。
Go 的每次 `QueryParam` 调用都把参数追加到 URL 已有参数之后。

来源：[PHP 请求数据](https://laravel.com/php/docs/http-client#request-data) · [Go 请求数据](https://laravel.com/go/docs/http-client#request-data) · [Rust 请求数据](https://laravel.com/rust/docs/http-client#request-data)

## 3. 请求头与认证 {#client-auth}

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Http;

Http::withHeaders([
    'X-First' => 'foo',
    'X-Second' => 'bar',
])->post('http://example.com/users', ['name' => 'Taylor']);

Http::acceptJson()->get('http://example.com/users');

Http::replaceHeaders(['X-Replacement' => 'bar'])
    ->post('http://example.com/users', ['name' => 'Taylor']);

Http::withBasicAuth('taylor@laravel.com', 'secret')->post(/* ... */);

Http::withToken('token')->post(/* ... */);
```

```go [Go]
httpclient.Headers(map[string]string{"X-Tenant": "acme"}).
    Header("Idempotency-Key", "user-1234").
    JSON(map[string]string{"name": "Taylor"}).
    Post(r, "https://example.com/users")

httpclient.AcceptJSON().Get(r, "https://example.com/users")

httpclient.Token("your-token").Get(r, "https://api.github.com/user")

httpclient.BasicAuth("taylor@laravel.com", "secret").Get(r, "https://example.com/user")

httpclient.RedactURL().JSON(message).EnsureSuccessful().Post(r, webhookURL)
```

```rust [Rust]
use laravel::http::client;

client::post("https://example.com/users")
    .headers([("x-tenant", "acme"), ("x-locale", "en")])
    .header("idempotency-key", "user-1234")
    .json(json!({ "name": "Taylor" }))
    .await?;

client::get("https://example.com/users").accept_json().await?;

client::get("https://api.github.com/user").token("your-token").await?;

client::get("https://example.com/user")
    .basic_auth("taylor@laravel.com", "secret")
    .await?;

client::post(webhook_url)
    .redact_url()
    .json(json!({ "content": "Deployed to production." }))
    .ensure_successful()
    .await?;
```

:::

同名 header 会替换此前的值。
密钥与 token 不要写进源码，应从配置注入，见[配置 §自定义配置](./configuration.md#cfg-custom)。
Go 的 `RedactURL()` 与 Rust 的 `redact_url()` 让日志只留 scheme 与 host，适合 URL 里带 secret 的 webhook。
Rust 自动把 `Authorization`、`Proxy-Authorization`、`Cookie` 标成敏感值并从调试输出里抹掉。
三家都支持 API key 放在自定义 header，用 `withHeaders` / `Header` / `header` 即可。

来源：[PHP 请求头](https://laravel.com/php/docs/http-client#headers) · [Go 请求头](https://laravel.com/go/docs/http-client#headers) · [Rust 请求头](https://laravel.com/rust/docs/http-client#headers)

## 4. URL 参数与编码 {#client-url-params}

::: code-group

```php [PHP]
<?php

Http::withUrlParameters([
    'endpoint' => 'https://laravel.com',
    'page'     => 'docs',
    'version'  => '13.x',
    'topic'    => 'validation',
])->get('{+endpoint}/{page}/{version}/{topic}');
```

```go [Go]
httpclient.URLParameters("owner", "laravel", "repo", "framework").
    Get(r, "https://api.github.com/repos/{owner}/{repo}")

// 不编码整个值，例如塞入 base URL
httpclient.URLParameters("api", "https://api.example.com/v2").
    Get(r, "{+api}/users")
```

```rust [Rust]
use laravel::http::client;

client::get("https://api.github.com/repos/{owner}/{repo}")
    .url_parameters([("owner", "laravel"), ("repo", "framework")])
    .await?;

client::get("{+api}/users")
    .url_parameters([("api", "https://api.example.com/v2")])
    .await?;
```

:::

不要用 `sprintf` 或 `format!` 拼用户输入到 URL。
像 `../admin` 这样的值会改变请求路径。
`{name}` 会把值编码成单个 path segment。
`{+name}` 不编码，适合整段 base URL。

来源：[PHP URI Templates](https://laravel.com/php/docs/http-client#making-requests) · [Go URL Parameters](https://laravel.com/go/docs/http-client#url-parameters) · [Rust URL Parameters](https://laravel.com/rust/docs/http-client#url-parameters)

## 5. Base URL 与可复用客户端 {#client-base-url}

::: code-group

```php [PHP]
<?php

// AppServiceProvider::boot
Http::macro('github', function () {
    return Http::withHeaders(['X-Example' => 'example'])
        ->baseUrl('https://github.com');
});

$response = Http::github()->get('/');
```

```go [Go]
// services/services.go
type Services struct {
    GitHub *httpclient.Client
}

func New(env *config.Env, app *laravel.App) Services {
    return Services{
        GitHub: httpclient.BaseURL("https://api.github.com").
            Token(env.String("GITHUB_TOKEN", "")).
            AcceptJSON().
            EnsureSuccessful(),
    }
}

// handler
user, err := services.From(r).GitHub.Get(r, "/user")
```

```rust [Rust]
use laravel::config::Section;
use laravel::http::client::{self, PendingRequest};

use crate::config::services::GitHub;

fn github(config: &GitHub) -> PendingRequest {
    client::base_url("https://api.github.com")
        .token(&config.token)
        .accept_json()
        .ensure_successful()
}

pub async fn show(config: Section<GitHub>) -> laravel::Result<Json<serde_json::Value>> {
    let github = github(&config);
    let user: serde_json::Value = github.get("/user").await?.json()?;
    Ok(Json(json!({ "user": user })))
}
```

:::

Go 要从 `httpclient` 包函数起手，不要从 `httpclient.New` 起手，否则测试 fake 失效。
Go 的 client 可在 goroutine 之间共享，每个 option 返回新 client 不改原值。
Go 全局配置在 `bootstrap/app.go` 的 `HTTP` option 里，返回值也要基于传入的 client 构建。
Rust 的共享 client 在 `src/app.rs` 用 `app.instance(Client::new()...)` 注册。
Rust 用 `app.instance` 而不是 lazy `singleton`，保证启动期发请求时 client 已就绪。

来源：[PHP 宏](https://laravel.com/php/docs/http-client#macros) · [Go 复用客户端](https://laravel.com/go/docs/http-client#base-urls-and-reusable-clients) · [Rust 复用请求](https://laravel.com/rust/docs/http-client#base-urls-and-reusable-requests)

## 6. 超时、重试与错误 {#client-retry}

| 项 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 默认总超时 | 30 秒 | 30 秒 | 30 秒 |
| 默认连接超时 | 10 秒 | 10 秒 | 10 秒 |
| 单次超时 | `timeout(3)` | `Timeout(3*time.Second)` | `.timeout(3.seconds())` |
| 连接超时 | `connectTimeout(3)` | `ConnectTimeout(d)` | `.connect_timeout(d)` |
| 重试 | `retry(3, 100)` | `Retry(3, 100*time.Millisecond)` | `.retry(3, 100.milliseconds())` |
| 指数退避 | 闭包算间隔 | 多个 wait 参数 | `Backoff::exponential` |
| 总重试预算 | 无对应 | `TotalTimeout(d)` | `.total_timeout(d)` |
| 条件重试 | `retry` 第三个参数 | `RetryWhen(fn)` | `.retry_when(fn)` |
| 非 2xx 报错 | `throw()` | `EnsureSuccessful()` | `.ensure_successful()` |

::: code-group

```php [PHP]
<?php

Http::timeout(3)->get(/* ... */);
Http::connectTimeout(3)->get(/* ... */);

Http::retry(3, 100)->post(/* ... */);
Http::retry(3, function (int $attempt, Exception $exception) {
    return $attempt * 100;
})->post(/* ... */);

$response = Http::retry(3, 100, throw: false)->post(/* ... */);

$response = Http::post(/* ... */);
$response->throw();
$response->throwIfStatus(403);
$response->throwUnlessStatus(200);
```

```go [Go]
res, err := httpclient.Timeout(3 * time.Second).Get(r, "https://example.com")

res, err = httpclient.JSON(map[string]string{"event": "order.shipped"}).
    Retry(3, 100*time.Millisecond).
    Post(r, "https://example.com/webhooks")

res, err = httpclient.Timeout(2 * time.Second).
    Retry(5, 200*time.Millisecond, 400*time.Millisecond, 800*time.Millisecond).
    TotalTimeout(5 * time.Second).
    Get(r, "https://api.github.com/users/taylorotwell")

res, err := httpclient.EnsureSuccessful().Get(r, "https://api.github.com/users/taylorotwell")

var failed *httpclient.ConnectionError
var status *httpclient.StatusError
switch {
case errors.As(err, &failed) && failed.Timeout():
    // ...
case errors.As(err, &status) && status.Response.Status == http.StatusNotFound:
    // ...
case err != nil:
    return web.Fail(err)
}
```

```rust [Rust]
use laravel::http::client::{self, Backoff, Error};
use laravel::prelude::*;

client::get("https://example.com").timeout(3.seconds()).await?;

client::post("https://example.com/webhooks")
    .json(json!({ "event": "order.shipped" }))
    .retry(3, 100.milliseconds())
    .await?;

client::get("https://example.com")
    .retry(5, Backoff::exponential(100.milliseconds()))
    .await?;

let request = client::get("https://api.github.com/users/taylorotwell")
    .timeout(2.seconds())
    .retry(5, Backoff::exponential(200.milliseconds()))
    .total_timeout(5.seconds())
    .ensure_successful();

match request.await {
    Ok(response) => {}
    Err(Error::Connection(error)) if error.is_timeout() => {}
    Err(Error::Status(response)) if response.status() == 404 => {}
    Err(error) => return Err(error.into()),
}
```

:::

`429` 或 `503` 带 `Retry-After` 时，三家在剩余预算内会至少等那么久再重试。
预算不够就停止重试并返回错误。
重试会重发同一个请求，只应对幂等操作或带 idempotency key 的请求。
PHP 全部重试失败抛 `RequestException`，`throw: false` 时返回最后一个响应。
连接失败即使 `throw: false` 仍抛 `ConnectionException`。
Go 的错误类型有 `ConnectionError`、`StatusError`、`DecodeError`。
Rust 的变体有 `Error::Connection`、`Error::Status`、`Error::Decode`、`Error::Invalid`。

来源：[PHP 重试](https://laravel.com/php/docs/http-client#retries) · [Go 重试](https://laravel.com/go/docs/http-client#retries) · [Rust 重试](https://laravel.com/rust/docs/http-client#retries)

## 7. 并发请求 {#client-concurrent}

::: code-group

```php [PHP]
<?php

use Illuminate\Http\Client\Pool;
use Illuminate\Support\Facades\Http;

$responses = Http::pool(fn (Pool $pool) => [
    $pool->as('first')->get('http://localhost/first'),
    $pool->as('second')->get('http://localhost/second'),
]);

$responses['first']->ok();

$responses = Http::pool(fn (Pool $pool) => [
    // ...
], concurrency: 5);
```

```go [Go]
var repo, release *httpclient.Response

err := task.Run(r,
    func(ctx context.Context) (err error) {
        repo, err = httpclient.EnsureSuccessful().
            Get(ctx, "https://api.github.com/repos/laravel/framework")
        return err
    },
    func(ctx context.Context) (err error) {
        release, err = httpclient.EnsureSuccessful().
            Get(ctx, "https://api.github.com/repos/laravel/framework/releases/latest")
        return err
    },
)
if err != nil {
    return web.Fail(err)
}

orgs := []string{"laravel", "golang"}
responses, err := task.Map(r, orgs, 5, func(ctx context.Context, org string) (*httpclient.Response, error) {
    return httpclient.URLParameters("org", org).Get(ctx, "https://api.github.com/orgs/{org}")
})
```

```rust [Rust]
use laravel::http::client;
use laravel::task;

let (repository, release) = task::try_join!(
    client::get("https://api.github.com/repos/laravel/framework").send(),
    client::get("https://api.github.com/repos/laravel/framework/releases/latest").send(),
)?;

use laravel::stream::{self, StreamExt};

let responses: Vec<_> = stream::iter(["laravel", "symfony", "rust-lang"])
    .map(|org| {
        client::get("https://api.github.com/orgs/{org}")
            .url_parameters([("org", org)])
            .send()
    })
    .buffered(5)
    .collect()
    .await;
```

:::

PHP 的 `pool` 按加入顺序返回结果，`as()` 可改成按名字取。
`pool` 不能和 `withHeaders` 等方法链用，配置要写在池内每个请求上。
Go 的 `task.Run` 在一个函数失败时会结束另一个函数的 context。
Go 的 `task.Map` 限制并发数并保持输入顺序。
Rust 的 `.buffered(limit)` 同样限制并发并保持顺序。

来源：[PHP 并发请求](https://laravel.com/php/docs/http-client#concurrent-requests) · [Go 并发请求](https://laravel.com/go/docs/http-client#concurrent-requests) · [Rust 并发请求](https://laravel.com/rust/docs/http-client#concurrent-requests)

## 8. 流式与 SSE {#client-stream}

::: code-group

```php [PHP]
<?php

// 该实现在本文引用的官方页面中未展开流式响应 API。
// 批处理可在响应发出后执行，避免阻塞用户请求。
Http::batch(fn (\Illuminate\Http\Client\Batch $batch) => [
    $batch->get('http://localhost/first'),
    $batch->get('http://localhost/second'),
])->then(function ($batch, array $results) {
    // ...
})->defer();
```

```go [Go]
res, err := httpclient.EnsureSuccessful().
    Stream(r, http.MethodGet, "https://example.com/exports/orders.csv")
if err != nil {
    return web.Fail(err)
}
defer res.Body.Close()

if err := storage.Use("local").WriteStream(r, "exports/orders.csv", res.Body); err != nil {
    return web.Fail(err)
}

for event, err := range httpclient.Events(res.Body) {
    if err != nil || event.Data == "[DONE]" {
        break
    }
}
```

```rust [Rust]
use laravel::http::client;
use laravel::stream::TryStreamExt;

let response = client::get("https://example.com/exports/orders.csv")
    .ensure_successful()
    .stream()
    .await?;

let mut chunks = response.chunks();

while let Some(chunk) = chunks.try_next().await? {
    // 处理每个字节块
}

let mut events = client::post("https://api.openai.com/v1/chat/completions")
    .token(&openai.key)
    .json(json!({ "model": "gpt-6.2-sol", "stream": true }))
    .stream()
    .await?
    .events();
```

:::

Go 的 `Stream` 返回标准 `*http.Response`，用完要 `defer res.Body.Close()`。
Rust 的 `stream()` 返回 `StreamedResponse`，body 只能消费一次。
Rust 的 body 消费方式是 `chunks()`、`events()` 或 `into_response()`。
流式时超时按每次等待 body 计算，活跃的长流不会超时。
Go 的自定义 client 用 `httpclient.Transport` 与 `CheckRedirect` 配传输层。
Rust 用 `configure_transport` 配底层 reqwest。

来源：[Go 流式响应](https://laravel.com/go/docs/http-client#streaming-responses) · [Rust 流式响应](https://laravel.com/rust/docs/http-client#streaming-responses)

## 9. 测试 fake {#client-fake}

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Http;

Http::fake([
    'github.com/*' => Http::response(['foo' => 'bar'], 200),
    '*'            => Http::sequence()
        ->push('Hello World', 200)
        ->pushStatus(404),
]);

Http::get('https://github.com/laravel/framework');

Http::assertSent(function (\Illuminate\Http\Client\Request $request) {
    return $request->url() === 'https://github.com/laravel/framework' &&
           $request->hasHeader('X-First', 'foo');
});

Http::assertSentCount(1);
Http::assertNothingSent();
Http::preventStrayRequests();
```

```go [Go]
package feature_test

import (
    "testing"

    "go.laravel.com/httpclienttest"

    "app/tests"
)

func TestShowsAGitHubProfile(t *testing.T) {
    client := tests.New(t)

    github := httpclienttest.New(client).
        Respond("api.github.com/users/*", httpclienttest.JSON(map[string]string{
            "login": "taylorotwell",
        })).
        Respond("*", httpclienttest.Text("Hello World"))

    client.Get("/profile").AssertOK()

    github.AssertSentCount(1)
}
```

```rust [Rust]
// 该实现的官方 HTTP Client 页面只说明可在测试中 fake 出站响应，
// 未在页面中展开 fake 的用户态 API。
// after_response 钩子能观察到 fake 响应。
Application::configure()
    .with_services(|app| {
        app.instance(
            Client::new().after_response(|response| {
                tracing::debug!(status = %response.status(), "API response");
            }),
        );
    })
```

:::

PHP 的 `Http::fake()` 无参数时对每个请求返回空 200。
未匹配的 URL 默认真的会发出，用 `*` 兜底或 `preventStrayRequests()` 阻止。
Go 每个测试的 application 有独立 fake，一个 client 第二次调 `httpclienttest.New` 会让测试失败。
Go 的 fake 请求仍经过 client 的 hooks 与重试，但不等待重试间隔。
Go 的 `httpclienttest.NewSequence` 可让同一 URL 先失败再成功，`WhenEmpty` 定义序列耗尽后的回答。
三家都不要 fake 自带 `http.Client` 的第三方 SDK，这类请求不走框架的 client。

来源：[PHP 测试](https://laravel.com/php/docs/http-client#testing) · [Go 测试](https://laravel.com/go/docs/http-client#testing)

## 10. 迁移要点速查 {#client-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 静态 facade 改成包函数或模块函数 | [§1](#client-request) |
| context 只在 Go 里要显式传 | [§1](#client-request) |
| 请求体与查询参数写法 | [§2](#client-data) |
| 认证与 header 改名 | [§3](#client-auth) |
| URL 参数用占位符别拼接 | [§4](#client-url-params) |
| 复用 client 从包函数起手 | [§5](#client-base-url) |
| 非 2xx 默认不报错 | [§6](#client-retry) |
| 并发改成 task 或 pool | [§7](#client-concurrent) |
| 流式 API 只有 Go/Rust 展开 | [§8](#client-stream) |
| fake 断言的 API 名字 | [§9](#client-fake) |
