# 测试（Testing）

## 0. 一句话结论

三家都能不启服务器，直接穿过路由、中间件与 handler 发请求，再断言响应。
差别在四处：

- 测试长成方法、`Test` 函数还是带属性的函数
- 应用与数据库怎么隔离
- 断言叫 `assertXxx`、`AssertXxx` 还是 `assert_xxx`
- 测试替身用 trait、option 还是 fake 模块

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 测试框架 | Pest / PHPUnit | 标准 `go test` | `#[laravel::test]` + Cargo |
| 测试目录 | `tests/Feature`、`tests/Unit` | `tests/feature`，包名 `feature_test` | `tests/` |
| 声明方式 | `test()` 或 `test_xxx()` 方法 | `func TestXxx(t *testing.T)` | `#[laravel::test] async fn` |
| 请求入口 | `$this->get()` | `client.Get()` | `app.get().await` |
| 断言风格 | `assertStatus()` | `AssertOK()` | `assert_ok()` |
| 认证 | `actingAs($user)` | `client.ActingAs(&user)` | `.acting_as(&user)` |
| 数据库 | `RefreshDatabase` trait | `laraveltest.RefreshDatabase` option | `.refresh_database()` |
| 隔离单位 | 每个测试方法重启应用 | 每个测试独立应用与事务 | 每个测试独立应用与数据库 |
| 运行 | `php artisan test` | `go test ./...` | `cargo test` |
| 并行 | `--parallel` 需 paratest | `t.Parallel()` | Cargo 默认并行 |
| 覆盖率 | `--coverage` 需 Xdebug / PCOV | 无内置 | 无内置 |
| 环境覆盖 | `phpunit.xml` 的 `<env>` | `laraveltest.Env` | `src/testing.rs` |

心智锚点：功能测试是「造应用 → 发请求 → 断言响应」。
PHP 用 trait 拼能力，Go 用 option 拼配置，Rust 用参数与工厂函数拼应用。
把 `$this->get()` 记成 `client.Get()` 或 `app.get().await` 就走对了一半。

来源：[PHP Testing](https://laravel.com/php/docs/testing) · [Go Testing](https://laravel.com/go/docs/testing) · [Rust Testing](https://laravel.com/rust/docs/testing)

## 1. 写一个功能测试 {#testing-first}

::: code-group

```php [PHP]
<?php

test('the application returns a successful response', function () {
    $response = $this->get('/');

    $response->assertStatus(200);
});
```

```go [Go]
package feature_test

import (
    "testing"

    "app/tests"
)

func TestTheWelcomePageRenders(t *testing.T) {
    client := tests.New(t)

    client.Get("/").AssertOK()
}
```

```rust [Rust]
use laravel::testing::prelude::*;

#[laravel::test]
async fn the_application_returns_a_successful_response(app: Application) {
    app.get("/").await.assert_ok();
}
```

:::

三家都不走真实网络。
PHP 的 `$this->get()` 返回 `Illuminate\Testing\TestResponse`。
Go 的 `tests.New(t)` 从 `bootstrap.Options` 构建应用并返回测试 client。
Rust 的 `#[laravel::test]` 把应用作为参数注入，无参数的函数按轻量单元测试跑。
Rust 的 `laravel::testing::prelude` 同时导入 test client trait 与 `json!`。

来源：[PHP HTTP Tests](https://laravel.com/php/docs/http-tests) · [Go 编写测试](https://laravel.com/go/docs/testing#writing-tests) · [Rust 编写测试](https://laravel.com/rust/docs/testing)

## 2. 运行与并行 {#testing-run}

::: code-group

```php [PHP]
php artisan test
php artisan test --testsuite=Feature --stop-on-failure

composer require brianium/paratest --dev
php artisan test --parallel --processes=4

php artisan test --coverage --min=80.3
php artisan test --profile
```

```go [Go]
go test ./...
go test ./tests/feature -run Invitations
go test -v ./...
go test -race ./...
```

```rust [Rust]
cargo test
cargo test invitations
cargo nextest run
cargo test -- --nocapture
```

:::

PHP 并行需要 `brianium/paratest`，并为每个进程建独立测试数据库。
Go 建议 CI 上加 `-race` 发现未加锁的共享数据。
Rust 的 Cargo 默认并行，每个测试有独立应用与数据库，互不等待。
PHP 的覆盖率依赖 Xdebug 或 PCOV。

来源：[PHP 运行测试](https://laravel.com/php/docs/testing#running-tests) · [Go 运行测试](https://laravel.com/go/docs/testing#running-tests) · [Rust 运行测试](https://laravel.com/rust/docs/testing#running-tests)

## 3. 环境与配置 {#testing-env}

| 环节 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 环境名 | `testing` | `testing` | `testing` |
| 默认覆盖 | `phpunit.xml` 的 `<env>` | `laraveltest.Env` | `with_envs` |
| 备选文件 | `.env.testing` | `.env.testing` | `.env.testing` |
| 缓存驱动 | `array` | `memory` | `memory` |
| 队列连接 | 测试可改 | `sync` | `sync` |
| 缺 `APP_KEY` | 用配置默认值 | 自动生成 | `for_testing` 自动补 |
| 配置缓存 | `WithCachedConfig` trait | 无对应 | 无对应 |

::: code-group

```php [PHP]
<?php

// phpunit.xml
// <env name="APP_ENV" value="testing"/>
// <env name="CACHE_STORE" value="array"/>

// 单个测试里改一个变量
config(['services.stripe.timeout' => 5]);

$this->assertSame(5, config('services.stripe.timeout'));
```

```go [Go]
package tests

import (
    "testing"

    "go.laravel.com/laraveltest"

    "app/bootstrap"
)

func New(t testing.TB, with ...laraveltest.Option) *laraveltest.Client {
    with = append([]laraveltest.Option{
        laraveltest.Env(map[string]string{
            "APP_ENV":       "testing",
            "CACHE_STORE":   "memory",
            "QUEUE_CONNECTION": "sync",
            "SESSION_DRIVER": "memory",
        }),
        laraveltest.RefreshDatabase,
    }, with...)

    return laraveltest.New(t, bootstrap.Options(), with...)
}

// 单个测试覆盖
func TestPricesAreShownInEuros(t *testing.T) {
    client := tests.New(t, laraveltest.Env(map[string]string{"BILLING_CURRENCY": "eur"}))
    client.Get("/pricing").AssertSee("€")
}
```

```rust [Rust]
// src/testing.rs
use laravel::Application;
use laravel::foundation::ApplicationBuilder;

pub fn configure() -> ApplicationBuilder {
    crate::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_envs([
            ("APP_ENV", "testing"),
            ("CACHE_STORE", "memory"),
            ("QUEUE_CONNECTION", "sync"),
            ("SESSION_DRIVER", "memory"),
        ])
        .refresh_database()
}

// 给部分测试换应用
fn app_in_euros() -> Application {
    app::testing::configure().with_env("BILLING_CURRENCY", "eur").create()
}

#[laravel::test(app = app_in_euros)]
async fn prices_are_shown_in_euros(app: Application) {
    app.get("/pricing").await.assert_see("€");
}
```

:::

Go 读变量顺序是 shell 优先，再读 `.env`，最后套 `tests.New` 的覆盖项。
Rust 的 `for_testing` 同样让 shell 优先于 `.env`，再套 `src/testing.rs` 的覆盖项。
三家都能创建 `.env.testing` 替代 `.env`，覆盖项仍叠加其上。
PHP 清配置缓存后才能让 `phpunit.xml` 的新变量生效，见[配置 §测试中的配置](./configuration.md#cfg-test)。

来源：[PHP 环境](https://laravel.com/php/docs/testing#environment) · [Go 配置测试](https://laravel.com/go/docs/testing#configuring-your-tests) · [Rust 配置测试](https://laravel.com/rust/docs/testing#configuring-your-tests)

## 4. 发请求与传输入 {#testing-request}

| 场景 | PHP | Go | Rust |
| --- | --- | --- | --- |
| GET | `get('/posts')` | `client.Get("/posts")` | `app.get("/posts").await` |
| 表单 | `post('/posts', $data)` | `Post(path, url.Values)` | `.form([..])` |
| JSON | `postJson('/api', $data)` | `PostJSON(path, map)` | `.json(json!(..))` |
| 原始 body | `call()` 自定义 | `PostBody(path, mime, bytes)` | `.body(text, mime)` |
| 自定义 header | `withHeaders([...])` | `WithHeader(k, v)` | `.header(k, v)` |
| Bearer token | `withToken($t)` | `WithToken(t)` | `.token(t)` |
| 来源页 | `from('/sign-up')` | `From("/sign-up")` | `.from("/sign-up")` |
| 跟随重定向 | 默认跟随 | 默认跟随 | `.follow_redirects()` |

::: code-group

```php [PHP]
<?php

$response = $this->withHeaders(['X-Header' => 'Value'])
    ->post('/user', ['name' => 'Sally']);

$response->assertStatus(201);

$this->postJson('/api/user', ['name' => 'Sally'])
    ->assertStatus(201)
    ->assertJson(['created' => true]);

$this->withSession(['banned' => false])->get('/');
```

```go [Go]
client.WithHeader("Accept-Language", "fr").Get("/").AssertSee("Bienvenue")

client.Post("/sign-up", url.Values{
    "name":     {"Taylor"},
    "email":    {"taylor@laravel.com"},
    "password": {"secret123"},
}).AssertRedirect("/dashboard")

client.PostJSON("/api/users", map[string]any{"name": "Abigail"}).
    AssertCreated()

client.WithHeader("Stripe-Signature", signature).
    PostBody("/webhooks/stripe", "application/json", []byte(`{"type": "invoice.paid"}`)).
    AssertOK()
```

```rust [Rust]
use laravel::testing::prelude::*;

app.post("/sign-up")
    .form([
        ("name", "Taylor"),
        ("email", "taylor@laravel.com"),
        ("password", "secret123"),
    ])
    .await
    .assert_redirect_to("/dashboard");

app.post("/api/users")
    .json(json!({ "name": "Abigail", "email": "abigail@laravel.com" }))
    .await
    .assert_created();

app.post("/webhooks/stripe")
    .header("content-type", "application/json")
    .body(r#"{"type": "invoice.paid"}"#)
    .await
    .assert_ok();
```

:::

三家的测试客户端都自动标记为同源请求，因此能通过 CSRF 校验。
Go 表单类型是 `url.Values`，`nil` 表示不发送输入。
Go 的 `WithHeader` 与 `WithToken` 派生出的 client 共享 cookies，不会丢 session。
Rust 混合值类型的 query 要用 `json!` 或 Serialize struct，因为数组元素类型必须一致。

来源：[PHP 发请求](https://laravel.com/php/docs/http-tests#making-requests) · [Go 发请求](https://laravel.com/go/docs/testing#making-requests) · [Rust 发请求](https://laravel.com/rust/docs/testing#making-requests)

## 5. 响应断言 {#testing-assert}

::: code-group

```php [PHP]
<?php

$response = $this->get('/posts');

$response->assertOk()
    ->assertSee('Laravel')
    ->assertDontSee('Draft Post')
    ->assertHeader('Content-Type', 'text/html; charset=utf-8');

$this->post('/posts', ['title' => 'Hello'])
    ->assertRedirect('/posts');

$this->postJson('/sign-up', ['email' => 'bad'])
    ->assertStatus(422)
    ->assertJsonValidationErrors('email');
```

```go [Go]
client.Get("/posts").
    AssertOK().
    AssertSee("Taylor's Post").
    AssertDontSee("Draft Post").
    AssertSeeInOrder("First Post", "Second Post")

client.Post("/posts", url.Values{"title": {"Hello"}}).
    AssertRedirect("/posts").
    AssertOK().
    AssertSee("Post created!")

client.Post("/sign-up", url.Values{"email": {"taylor"}}).
    AssertInvalid("email", "password").
    AssertValid("name").
    AssertInvalidMessage("email", "valid email")
```

```rust [Rust]
app.get("/posts")
    .await
    .assert_ok()
    .assert_see("Taylor's Post")
    .assert_dont_see("Draft Post")
    .assert_see_in_order(&["First Post", "Second Post"]);

app.post("/posts")
    .form([("title", "Hello")])
    .await
    .assert_redirect_to("/posts");

app.post("/sign-up")
    .form([("email", "taylor")])
    .await
    .assert_invalid(&["email", "password"])
    .assert_valid(&["name"]);
```

:::

三家断言失败都会报告期望值与实际响应，并允许链式继续。
Go 和 Rust 的断言返回 response 本身，可继续调下一个断言。
Go 的校验断言同时读 422 JSON 响应与表单回传的 session。
PHP 的 `assertJsonValidationErrors` 对应 Go 的 `AssertInvalid` 与 Rust 的 `assert_invalid`。

来源：[PHP 可用断言](https://laravel.com/php/docs/http-tests#available-assertions) · [Go 可用断言](https://laravel.com/go/docs/testing#available-assertions) · [Rust 可用断言](https://laravel.com/rust/docs/testing#available-assertions)

## 6. JSON API 断言 {#testing-json}

::: code-group

```php [PHP]
<?php

$this->getJson('/api/users')
    ->assertOk()
    ->assertJson([
        'data' => [
            ['name' => 'Taylor'],
            ['name' => 'Abigail'],
        ],
    ])
    ->assertJsonPath('meta.total', 2);

$this->getJson('/api/users')->assertJsonStructure([
    'data' => [
        '*' => ['id', 'name', 'team' => ['id', 'name']],
    ],
    'meta' => ['total'],
]);
```

```go [Go]
client.GetJSON("/api/users").AssertOK().AssertJSON(map[string]any{
    "data": []any{
        map[string]any{"name": "Taylor"},
        map[string]any{"name": "Abigail"},
    },
})

client.GetJSON("/api/users").
    AssertJSONPath("data.0.name", "Taylor").
    AssertJSONCount("data", 2).
    AssertJSONMissingPath("data.0.password")

client.GetJSON("/api/users").AssertJSONStructure(map[string]any{
    "data": map[string]any{"*": []any{"id", "name"}},
    "meta": []any{"total"},
})
```

```rust [Rust]
app.get("/api/users")
    .await
    .assert_ok()
    .assert_json(json!({
        "data": [
            { "name": "Taylor" },
            { "name": "Abigail" },
        ],
    }))
    .assert_json_path("meta.total", 2);

app.get("/api/users")
    .await
    .assert_json_structure(json!({
        "data": { "*": ["id", "name", { "team": ["id", "name"] }] },
        "meta": ["total"],
    }));
```

:::

三家的 `assertJson` 系列都是部分匹配，忽略多出的 key 与尾部元素。
数组元素从索引 0 起按顺序比较。
完整匹配用 PHP 的 `assertExactJson`、Go 的 `AssertExactJSON`、Rust 的 `assert_exact_json`。
允许数组乱序用 Go 的 `AssertSimilarJSON` 或 Rust 的 `assert_similar_json`。

来源：[PHP JSON 断言](https://laravel.com/php/docs/http-tests#testing-json-apis) · [Go JSON 断言](https://laravel.com/go/docs/testing#testing-json-apis) · [Rust JSON 断言](https://laravel.com/rust/docs/testing#testing-json-apis)

## 7. 认证、Session 与 Cookie {#testing-auth}

| 场景 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 以用户身份 | `actingAs($user)` | `client.ActingAs(&user)` | `.acting_as(&user)` |
| 已登录断言 | `assertAuthenticated()` | `AssertAuthenticated()` | `assert_authenticated()` |
| 指定用户 | `assertAuthenticatedAs($u)` | `AssertAuthenticatedAs(&u)` | `assert_authenticated_as(&u)` |
| 访客断言 | `assertGuest()` | `AssertGuest()` | `assert_guest()` |
| 预置 session | `withSession([...])` | `WithSession(map)` | `.with_session(json!(..))` |
| session 断言 | `assertSessionHas()` | `AssertSessionHas()` | `assert_session_has()` |
| 发送 cookie | `withCookie(k, v)` | `WithCookie(k, v)` | `.cookie(k, v)` |
| 第二个浏览器 | 换 client 实例 | `NewBrowser()` | 换 `Application` 参数 |

::: code-group

```php [PHP]
<?php

use App\Models\User;

$user = User::factory()->create();

$this->actingAs($user)
    ->withSession(['banned' => false])
    ->get('/dashboard')
    ->assertOk();

$this->post('/login', [
    'email' => $user->email,
    'password' => 'password',
])->assertRedirect('/dashboard');
```

```go [Go]
user := client.Create(factories.User)

client.ActingAs(&user).Get("/dashboard").AssertOK()

client.WithSession(map[string]any{"coupon": "WELCOME10"}).
    Post("/checkout", nil).
    AssertRedirect("/orders").
    AssertSessionHas("status", "Order placed!").
    AssertSessionMissing("coupon")

client.WithCookie("theme", "dark").Get("/").AssertSee("dark")
```

```rust [Rust]
use laravel::model::create;
use laravel::testing::prelude::*;

let user = create!(User {
    name: "Taylor",
    email: "taylor@laravel.com",
    password: "password",
})
.await?;

app.get("/dashboard").acting_as(&user).await.assert_ok();

app.post("/checkout")
    .with_session(json!({ "coupon": "WELCOME10" }))
    .await
    .assert_redirect_to("/orders")
    .assert_session_has("status", "Order placed!")
    .assert_session_missing("coupon");
```

:::

Go 用 `NewBrowser()` 模拟第二台设备，它与原 client 共享数据库但 cookie jar 独立。
再调一次 `tests.New` 不会得到第二个浏览器，而是拿到另一个应用。
session 断言只作用于跑 session 中间件的路由，例如 `web` 组。
Rust 的 session key 支持点语法，例如 `settings.theme`。

来源：[PHP 认证测试](https://laravel.com/php/docs/http-tests#session-and-authentication) · [Go 以用户身份测试](https://laravel.com/go/docs/testing#acting-as-a-user) · [Rust 以用户身份测试](https://laravel.com/rust/docs/testing#acting-as-a-user)

## 8. 数据库与 factory {#testing-db}

::: code-group

```php [PHP]
<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('a user can be created', function () {
    $user = User::factory()->create();

    $this->assertDatabaseHas('users', ['email' => $user->email]);
});
```

```go [Go]
func TestUsersSeeTheirDashboard(t *testing.T) {
    client := tests.New(t)
    user := client.Create(factories.User, func(u *models.User) {
        u.Email = "taylor@laravel.com"
    })

    client.ActingAs(&user).Get("/dashboard").AssertOK()
}
```

```rust [Rust]
use laravel::model::create;
use laravel::testing::prelude::*;

#[laravel::test]
async fn the_archive_lists_every_post(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    let posts = Post::factory()
        .for_(Post::user, &user)
        .count(3)
        .create()
        .await?;

    app.seed(seeders::posts).await;

    Ok(())
}
```

:::

三家都给每个测试一份由 migrations 构建的干净数据库，并在结束时回滚写入。
Go 的 `tests.New` 默认带 `laraveltest.RefreshDatabase`，测试按编号借用独立副本。
Rust 的 `refresh_database()` 在 `src/testing.rs` 里开启，新应用默认已包含。
Rust 自增 ID 不会因回滚归零，断言要用应用返回的 ID 而不是固定值 `1`。
Go 支持 MySQL、PostgreSQL 与 SQLite，MySQL / PostgreSQL 要求测试用户有建删库权限。

来源：[Go 数据库测试](https://laravel.com/go/docs/testing#testing-the-database) · [Rust 数据库测试](https://laravel.com/rust/docs/testing#testing-the-database)

## 9. 文件上传与假文件 {#testing-upload}

::: code-group

```php [PHP]
<?php

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

Storage::fake('avatars');

$response = $this->post('/avatar', [
    'avatar' => UploadedFile::fake()->image('avatar.jpg'),
]);

$response->assertStatus(302);

Storage::disk('avatars')->assertExists('avatar.jpg');
```

```go [Go]
png, err := os.ReadFile("testdata/avatar.png")
if err != nil {
    t.Fatal(err)
}

client.Upload("/profile/avatar", url.Values{"caption": {"Me"}}, webtest.File{
    Field:   "avatar",
    Name:    "avatar.png",
    Content: png,
}).AssertRedirect("/profile")

client.Upload("/profile/avatar", nil, webtest.FakeImage("avatar", "avatar.png", 640, 480)).
    AssertRedirect("/profile")
```

```rust [Rust]
use laravel::http::client::Attachment;
use laravel::testing::prelude::*;

app.post("/avatar")
    .attach("avatar", Attachment::from_path("tests/fixtures/taylor.png"))
    .form([("name", "Taylor")])
    .await
    .assert_ok();

app.post("/documents")
    .attach("document", Attachment::fake("report.pdf", 6_000))
    .await
    .assert_invalid(&["document"]);
```

:::

假文件用零字节填充，检查文件内容的规则会拒绝它。
Go 的 `webtest.FakeImage` 生成合法 PNG，`webtest.FakeFile` 生成指定大小文件。
Rust 的 `Attachment::fake_image` 生成合法 PNG，`Attachment::fake` 生成指定大小文件。
PHP 的 `Storage::fake()` 把磁盘换成内存盘，配合 `assertExists` 检查落盘。
Go 的 fixture 放 `testdata` 目录。

来源：[Go 文件上传](https://laravel.com/go/docs/testing#uploading-files) · [Rust 文件上传](https://laravel.com/rust/docs/testing#uploading-files)

## 10. 测试替身 {#testing-fake}

| 目标 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 邮件 | `Mail::fake()` | `MAIL_MAILER=log` | `MAIL_MAILER=log` |
| 队列 | `Queue::fake()` | `QUEUE_CONNECTION=sync` | `QUEUE_CONNECTION=sync` |
| 事件 | `Event::fake()` | 用 option 换监听列表 | fake 模块 |
| HTTP 出站 | `Http::fake()` | `httpclienttest` | fake 模块 |
| 磁盘 | `Storage::fake()` | `laraveltest.FakeDisk` | fake 模块 |
| 异常 | `Exceptions::fake()` | `AssertReported` | `assert_reported` |

::: code-group

```php [PHP]
<?php

use App\Exceptions\InvalidOrderException;
use Illuminate\Support\Facades\Exceptions;

Exceptions::fake();

$this->get('/order/1');

Exceptions::assertReported(InvalidOrderException::class);
Exceptions::assertNotReported(InvalidOrderException::class);
Exceptions::assertNothingReported();
```

```go [Go]
client.Post("/checkout", nil).AssertPaymentRequired().AssertError(store.ErrCardDeclined)

client.Post("/checkout", nil).AssertErrorWhere(func(err *store.DeclinedError) bool {
    return err.Reason == "insufficient funds"
})

client.Post("/checkout", nil).AssertNothingReported()
```

```rust [Rust]
app.post("/checkout")
    .await
    .assert_payment_required()
    .assert_error::<PaymentFailed>();

app.post("/checkout")
    .await
    .assert_error_where(|error: &PaymentFailed| error.reason == "insufficient funds");

app.post("/checkout").await.assert_nothing_reported();
```

:::

Go 与 Rust 的默认测试配置把邮件、短信走 log，队列走 sync，广播与 otel 走 discard。
这些驱动本身不联网，等于替身。
Go 的下载、缓存、feature、session、workflow store 默认走 memory。
PHP 的 `withoutExceptionHandling()` 与 `Exceptions::fake()` 用来观察异常，本文只列到断言层。

来源：[PHP 异常测试](https://laravel.com/php/docs/http-tests#exception-handling) · [Go 错误测试](https://laravel.com/go/docs/testing#testing-errors) · [Rust 错误测试](https://laravel.com/rust/docs/testing#testing-errors)

## 11. 迁移要点速查 {#testing-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 测试声明改成函数或属性宏 | [§1](#testing-first) |
| 运行命令与并行开关 | [§2](#testing-run) |
| 环境覆盖改成 option 或工厂函数 | [§3](#testing-env) |
| 发请求入口换成 client 或 app | [§4](#testing-request) |
| 断言前缀大小写有别 | [§5](#testing-assert) |
| JSON 部分匹配语义一致 | [§6](#testing-json) |
| 认证与 session 断言改名 | [§7](#testing-auth) |
| 数据库隔离默认已开 | [§8](#testing-db) |
| 假文件 API 三家不同 | [§9](#testing-upload) |
| 服务替身多用默认驱动 | [§10](#testing-fake) |
