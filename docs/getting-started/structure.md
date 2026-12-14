# 目录结构（Project Structure）

## 0. 一句话结论

三家都把「一类东西放一处」，差别在分组单位。
PHP 用子目录加 Composer 自动加载，Go 与 Rust 把一类东西变成一个包或模块。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 代码根 | `app/` | 根目录平铺多个 Go 包 | `src/` |
| 分组单位 | 目录即命名空间，PSR-4 自动加载 | 每个目录一个 package | 每个目录一个 module，靠 `mod` 声明 |
| 配置落点 | `config/*.php` | 无配置文件，`.env` + `bootstrap/app.go` | `src/config/*.rs` |
| 路由落点 | `routes/*.php` | `routes/*.go` | `src/routes/*.rs` |
| 处理器落点 | `app/Http/Controllers/` | `handlers/` | `src/http/handlers/` |
| 模型落点 | `app/Models/` | `models/` | `src/models/` |
| 视图落点 | `resources/views/` | `resources/js/pages/` | `resources/js/pages/` |
| 命名约束 | 无 | module 恒为 `app` | `[lib]` 恒为 `app` |

心智锚点：`app/Models` ≈ `models/` ≈ `src/models`。
PHP 的一行 `Route::get`，在 Go 是 `route.Get`，在 Rust 是 `route.get`。

来源：[PHP 结构](https://laravel.com/php/docs/structure) · [Go 结构](https://laravel.com/go/docs/structure) · [Rust 结构](https://laravel.com/rust/docs/structure)

## 1. 根目录树对照 {#root-tree}

下面三棵树按官方文档列出的目录整理，只保留应用代码会碰的层。

PHP 根目录，`public/` 是唯一对外目录：

```text
example-app/
├── app/
│   ├── Http/
│   ├── Models/
│   └── Providers/
├── bootstrap/
│   ├── app.php
│   └── cache/
├── config/
├── database/
│   ├── factories/
│   ├── migrations/
│   └── seeders/
├── public/
│   └── index.php
├── resources/
│   ├── css/
│   ├── js/
│   └── views/
├── routes/
│   ├── console.php
│   └── web.php
├── storage/
│   ├── app/
│   ├── framework/
│   └── logs/
├── tests/
└── vendor/
```

`app/` 装核心类，`bootstrap/` 装引导文件，`vendor/` 是 Composer 依赖。
`app.php` 引导框架，`cache/` 放路由与服务缓存。[PHP 根目录](https://laravel.com/php/docs/structure#the-root-directory)

Go 根目录，应用包直接平铺：

```text
example-app/
├── bootstrap/
│   ├── app.go
│   └── ssr/
├── database/
│   ├── factories/
│   ├── migrations/
│   ├── schema/
│   └── seeders/
├── events/
├── handlers/
├── jobs/
├── listeners/
├── models/
├── public/
│   └── build/
├── resources/
│   ├── css/
│   ├── images/
│   ├── js/
│   │   ├── pages/
│   │   └── app.tsx
│   ├── resources.go
│   └── views/
│       └── app.html
├── routes/
│   ├── api.go
│   ├── channels.go
│   └── web.go
├── services/
│   └── services.go
├── storage/
│   ├── app/
│   └── logs/
├── tests/
├── .env
├── go.mod
├── go.sum
├── main.go
├── package.json
└── vite.config.ts
```

`main.go` 是程序入口，`go.mod` 命名模块。
`bootstrap/app.go` 而非目录树描述应用，SSR 包在 `bootstrap/ssr/`。[Go 根目录](https://laravel.com/go/docs/structure#the-root-directory)

Rust 根目录，应用代码收进 `src/`：

```text
example-app/
├── bootstrap/
│   └── ssr/
├── database/
│   ├── migrations/
│   └── seeders/
├── public/
│   └── build/
├── resources/
│   ├── css/
│   ├── images/
│   ├── js/
│   │   ├── pages/
│   │   └── app.tsx
│   └── views/
│       └── app.html
├── src/
│   ├── app.rs
│   ├── config/
│   │   ├── cors.rs
│   │   ├── database.rs
│   │   └── services.rs
│   ├── console/
│   ├── events/
│   ├── features.rs
│   ├── http/
│   │   ├── handlers/
│   │   └── middleware/
│   ├── jobs/
│   ├── lib.rs
│   ├── listeners/
│   ├── mail/
│   ├── main.rs
│   ├── models/
│   ├── notifications.rs
│   ├── policies/
│   ├── routes/
│   │   ├── api.rs
│   │   ├── channels.rs
│   │   └── web.rs
│   ├── services/
│   └── testing.rs
├── storage/
│   ├── app/
│   └── logs/
├── tests/
├── .env
├── Cargo.toml
├── build.rs
├── package.json
└── vite.config.ts
```

`Cargo.toml` 带项目名、依赖与 database driver feature。
`build.rs` 在新增 migration 时触发重建。[Rust 根目录](https://laravel.com/rust/docs/structure#the-root-directory)

## 2. 应用代码放在哪 {#app-location}

### 2.1 PHP：一切在 app/ {#app-php}

`app/` 默认命名空间是 `App`，由 Composer 按 PSR-4 自动加载。
默认有 `Http`、`Models`、`Providers` 三个子目录。
别的目录靠 `make:*` 命令生成，例如 `app/Console` 要执行 `make:command` 才出现。[PHP app 目录](https://laravel.com/php/docs/structure#the-app-directory)

`Console` 与 `Http` 是进入应用核心的两种通道。
它们本身不放业务逻辑，只放命令、控制器、中间件与请求。[PHP Console 目录](https://laravel.com/php/docs/structure#the-console-directory)

### 2.2 Go：根目录按职责拆包 {#app-go}

每个目录是一个 Go package，装一类代码。
新应用自带 `bootstrap/`、`routes/`、`handlers/`、`models/`、`services/` 等。[Go 应用包](https://laravel.com/go/docs/structure#your-applications-packages)

没有独立的 `middleware/` 包。
中间件放进它所属功能的包，例如 `billing.Subscribed`。
自己建 `middleware` 包会和框架同名，用到两处的文件都得写导入别名。[Go 路由与中间件](https://laravel.com/go/docs/structure#routes-handlers-and-middleware)

### 2.3 Rust：一切在 src/ {#app-rust}

`src/` 下每个目录一个 module。
`src/app.rs` 用 `configure` 注册 migration、provider、认证守卫、路由与中间件。
`src/main.rs` 调 `run`，无参数就启动服务，带命令名就跑命令。[Rust src 目录](https://laravel.com/rust/docs/structure#the-src-directory)

中间件单独在 `src/http/middleware/`。
新 module 必须写进 `src/lib.rs`，文件再写进各自 `mod.rs`。
漏写 `mod` 行时 Rust 静默跳过，里面的东西不会运行。[Rust 新增模块](https://laravel.com/rust/docs/structure#adding-your-own-modules)

## 3. 五类文件的落点 {#file-landing}

一张表看全，配置与视图是三家差异最大的两处。

| 类别 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 配置 | `config/app.php` | 无文件，改 `bootstrap/app.go` | `src/config/database.rs` |
| 路由 | `routes/web.php` | `routes/web.go` | `src/routes/web.rs` |
| 处理器 | `app/Http/Controllers/` | `handlers/welcome/` | `src/http/handlers/welcome.rs` |
| 模型 | `app/Models/User.php` | `models/user.go` | `src/models/user.rs` |
| 视图 | `resources/views/welcome.blade.php` | `resources/js/pages/Welcome.tsx` | `resources/js/pages/Welcome.tsx` |

同一条「显示欢迎页」的链路，三家落点如下。

::: code-group

```php [PHP]
// routes/web.php
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\WelcomeController;

Route::get('/', [WelcomeController::class, 'show']);

// app/Http/Controllers/WelcomeController.php
namespace App\Http\Controllers;

class WelcomeController
{
    public function show()
    {
        // resources/views/welcome.blade.php
        return view('welcome', ['name' => config('app.name')]);
    }
}

// app/Models/User.php —— Eloquent 模型
namespace App\Models;

class User extends Model {}
```

```go [Go]
// routes/web.go
package routes

func Web(route *routing.Router) {
    route.Get("/", welcome.Show)
}

// handlers/welcome/show.go
package welcome

func Show(r *web.Request) *web.Response {
    // 按名字渲染 Welcome.tsx
    return inertia.Render("Welcome", props)
}

// models/user.go —— 读写 users 表的 struct
package models

type User struct {
    ID int64
}
```

```rust [Rust]
// src/routes/web.rs
route.get("/", welcome::show);

// src/http/handlers/welcome.rs
pub async fn show() -> impl IntoResponse {
    // 按名字渲染 Welcome.tsx
    inertia::render("Welcome", props)
}

// src/models/user.rs —— 读写 users 表的 struct
pub struct User {
    pub id: i64,
}
```

:::

PHP 的路由落在 `routes/`，`web.php` 带 session、CSRF 与 cookie 加密。
可选 `api.php` 无状态，`channels.php` 注册广播频道。[PHP Routes 目录](https://laravel.com/php/docs/structure#the-routes-directory)

Go 的 `web.go` 有 session、加密 cookie、CSRF 与 Inertia，`api.go` 无状态且 URI 自动加 `/api`。[Go 路由文件](https://laravel.com/go/docs/structure#routes-handlers-and-middleware)

Rust 的 `web.rs`、`api.rs`、`channels.rs` 分工相同。[Rust 路由文件](https://laravel.com/rust/docs/structure#routes-handlers-and-middleware)

视图侧，Go 与 Rust 都由 handler 按名字渲染 Inertia 页面组件。
根视图是 `resources/views/app.html`，`resources/resources.go` 把 views 编进二进制。[Go resources](https://laravel.com/go/docs/structure#the-resources-directory) · [Rust resources](https://laravel.com/rust/docs/structure#the-resources-directory)

## 4. 命名约束：module / library 恒为 app {#naming}

Go 的 `go.mod` 把 module 命名为 `app`，自己的包从 `app/...` 导入。
新增 `billing` 目录，包名就是 `app/billing`。[Go 根目录下命名说明](https://laravel.com/go/docs/structure#the-root-directory)

Rust 的 `[lib]` 名要留 `app`，测试和框架用这个名字导入代码。
`[package]` 可以改成想要的项目名。[Rust 根目录下命名说明](https://laravel.com/rust/docs/structure#the-root-directory)

::: code-group

```php [PHP]
<?php
// composer.json 用 PSR-4 映射，没有 module 名约束
// "autoload": { "psr-4": { "App\\": "app/" } }

namespace App\Models;

class User extends Model {}
```

```go [Go]
// go.mod
module app

// 自己的包从 app/... 导入
import "app/models"
```

```rust [Rust]
// Cargo.toml
// [lib]
// name = "app"

use app::models::User;
```

:::

PHP 无此约束，类放哪只要 Composer 能自动加载即可。[PHP 结构导言](https://laravel.com/php/docs/structure#introduction)
