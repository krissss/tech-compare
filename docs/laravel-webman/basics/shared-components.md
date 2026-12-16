# 共用组件速览（Shared Components）

## 0. 一句话结论

两家同为 PHP，大量底层组件同源：webman 复用 Composer 生态，日志直接用 Monolog，ORM 可选 Laravel 的 Illuminate Database。
差别不在组件本身，而在「自带还是自选」——Laravel 默认装好，webman 按需引入。

心智锚点：同一能力优先找同一套 Composer 组件，API 一致时只是引入方式不同。具体组件来源见下表。

## 1. 为什么能共用 {#why}

webman 官方把最小内核定为路由、中间件、session、自定义进程接口四块，其余能力尽量交给 Composer 生态。[webman 理念](https://www.workerman.net/doc/webman/#webman%E7%90%86%E5%BF%B5)

但 webman 另有一批不属于这四块、也不是普通 Composer 组件的框架特性：命令行 [webman/console](https://www.workerman.net/doc/webman/plugin/console.html)、HTTP / WebSocket / TCP / UDP 多协议进程、[插件机制](https://www.workerman.net/doc/webman/plugin.html)、热更新 monitor，以及[二进制打包](https://www.workerman.net/doc/webman/others/bin.html)。这些是 webman 自己的形态差异，不能归进「同源组件」，需要单独看。

Laravel 的许多组件本来就发布在 Packagist 上。
webman 直接装这些包，便得到同源能力，例如 `webman/database`（底层 Illuminate Database）与 `symfony/translation`。

结论是「同源不同壳」：底层 API 一样，差异只在初始化与配置入口。

## 2. 组件对照表 {#table}

下表按能力列组件来源，两边都优先给官方手册；同一行同源与否看最后一列。具体配置项不在此重复，需要时点链接查手册。

| 能力 | Laravel 组件及来源 | webman 组件及来源 | 是否同源 |
| --- | --- | --- | --- |
| ORM / 查询 | [Eloquent / Illuminate Database](https://laravel.com/php/docs/eloquent)（框架自带） | [webman/database](https://www.workerman.net/doc/webman/db/tutorial.html)（底层 Illuminate Database，带连接池）· [ThinkORM](https://www.workerman.net/doc/webman/db/thinkorm.html) · [Medoo](https://www.workerman.net/doc/webman/db/medoo.html) | 底层 Illuminate 时同源 |
| 日志 | [Laravel Logging](https://laravel.com/php/docs/logging)（底层 Monolog） | [webman 日志](https://www.workerman.net/doc/webman/log.html)（底层 Monolog） | 同源（Monolog） |
| 模板 | [Blade](https://laravel.com/php/docs/blade)（自带） | [Raw / Twig / Blade / ThinkPHP](https://www.workerman.net/doc/webman/view.html) | 选 Blade 时同源 |
| 缓存 | [Laravel Cache](https://laravel.com/php/docs/cache)（自带多驱动） | [webman 缓存](https://www.workerman.net/doc/webman/db/cache.html)（自带 file / redis / array） | 各自实现 |
| Redis | [Laravel Redis](https://laravel.com/php/docs/redis) | [webman Redis](https://www.workerman.net/doc/webman/config.html#redis.php) | 各自实现 |
| 多语言 | [Laravel Localization](https://laravel.com/php/docs/localization) | [webman 多语言](https://www.workerman.net/doc/webman/config.html#translation.php)（底层 Symfony Translation） | 选 Symfony 时同源 |
| 异常处理 | [Laravel Errors](https://laravel.com/php/docs/errors) | [webman 异常](https://www.workerman.net/doc/webman/exception.html) | 各自实现 |
| 容器 | [Laravel 服务容器](https://laravel.com/php/docs/container) | [Webman\Container](https://www.workerman.net/doc/webman/config.html#container.php)（底层 PSR-11） | 不同实现 |
| 事件 | [Laravel Events](https://laravel.com/php/docs/events) | [webman/event](https://www.workerman.net/doc/webman/components/event.html) | 不同 API |
| 队列 | [Laravel Queues](https://laravel.com/php/docs/queues) · [Horizon](https://laravel.com/php/docs/horizon) | [自定义进程](https://www.workerman.net/doc/webman/process.html) · [webman/redis-queue](https://www.workerman.net/plugin/12) | 不同实现 |
| Session | [Laravel Session](https://laravel.com/php/docs/session) | [webman Session](https://www.workerman.net/doc/webman/session.html) | 各自实现 |
| HTTP 请求 / 响应 | [Requests](https://laravel.com/php/docs/requests) · [Responses](https://laravel.com/php/docs/responses) | [Request](https://www.workerman.net/doc/webman/request.html) · [Response](https://www.workerman.net/doc/webman/response.html) | 不同 API |
| 路由 | [Laravel Routing](https://laravel.com/php/docs/routing) | [webman Route](https://www.workerman.net/doc/webman/route.html) | 不同 API |
| 中间件 | [Laravel Middleware](https://laravel.com/php/docs/middleware) | [webman Middleware](https://www.workerman.net/doc/webman/middleware.html) | 接口不同 |
| 认证授权 | [Authentication](https://laravel.com/php/docs/authentication) · [Authorization](https://laravel.com/php/docs/authorization) | [插件机制](https://www.workerman.net/doc/webman/plugin.html)，认证包自选 | 不同 |
| 命令行 | [Artisan](https://laravel.com/php/docs/artisan)（框架自带） | [webman/console](https://www.workerman.net/doc/webman/plugin/console.html)（底层 Symfony Console，需装包） | 不同 |

来源：[webman 手册](https://www.workerman.net/doc/webman/) · [webman 配置](https://www.workerman.net/doc/webman/config.html) · [Laravel 文档](https://laravel.com/php/docs)

## 3. 日志：同一套 Monolog {#logging}

webman 的 `config/log.php` 直接把 handler 配成 `Monolog\Handler\RotatingFileHandler`，formatter 用 `Monolog\Formatter\LineFormatter`。[webman 日志](https://www.workerman.net/doc/webman/log.html)

Laravel 的日志通道也基于 Monolog，配置入口在 `config/logging.php`。[Laravel 日志](https://laravel.com/php/docs/logging)

::: code-group

```php [Laravel]
// config/logging.php（节选）
'channels' => [
    'stack' => [
        'driver' => 'stack',
        'channels' => ['single'],
    ],
    'single' => [
        'driver' => 'single',
        'path' => storage_path('logs/laravel.log'),
        'level' => env('LOG_LEVEL', 'debug'),
    ],
],
```

```php [webman]
// config/log.php（节选）
return [
    'default' => [
        'handlers' => [[
            'class' => Monolog\Handler\RotatingFileHandler::class,
            'constructor' => [
                runtime_path() . '/logs/webman.log',
                7,
                Monolog\Logger::DEBUG,
            ],
            'formatter' => [
                'class' => Monolog\Formatter\LineFormatter::class,
            ],
        ]],
    ],
];
```

:::

webman 的日志目录在 `runtime/logs/`，Laravel 在 `storage/logs/`。

## 4. 缓存：配置项相似 {#cache}

两家缓存都提供 file、redis、array 之类的驱动，配置文件同名。

::: code-group

```php [Laravel]
// config/cache.php（节选）
return [
    'default' => env('CACHE_STORE', 'database'),
    'stores' => [
        'array' => ['driver' => 'array', 'serialize' => false],
        'redis' => ['driver' => 'redis', 'connection' => 'cache'],
    ],
];
```

```php [webman]
// config/cache.php（节选）
return [
    'default' => 'file',
    'stores' => [
        'file' => ['driver' => 'file', 'path' => runtime_path('cache')],
        'redis' => ['driver' => 'redis', 'connection' => 'default'],
        'array' => ['driver' => 'array'],
    ],
];
```

:::

webman 的 array 驱动是内存缓存，重启后失效。[webman 缓存](https://www.workerman.net/doc/webman/db/cache.html)

Laravel 的缓存驱动见 [Laravel 缓存](https://laravel.com/php/docs/cache)。

## 5. ORM：同一套 Eloquent 写法 {#orm}

webman 默认用独立包 `webman/database`（底层 Illuminate Database，额外带连接池），配置格式与 Laravel 一致：`driver`、`host`、`database`、`username` 等字段都保留。[webman 数据库](https://www.workerman.net/doc/webman/db/tutorial.html)

用这套包时，模型定义与查询写法和 Laravel 相同。

::: code-group

```php [Laravel]
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class User extends Model
{
    protected $table = 'users';
}

$user = User::find(1);
```

```php [webman]
namespace app\model;

use support\Model;

class User extends Model
{
    protected $connection = 'mysql';
    protected $table = 'user';
    protected $primaryKey = 'id';
    public $timestamps = false;
    protected $fillable = ['name', 'age'];
}

$user = User::find(1);
```

:::

webman 的 `support\Model` 提供 `connection`、`table`、`primaryKey`、`fillable` 等属性；`fillable` 要显式声明，防止前端传入不安全字段。[webman 控制器参数绑定](https://www.workerman.net/doc/webman/controller.html#%E6%A8%A1%E5%9E%8B%E5%AE%9E%E4%BE%8B)

webman 也可选 ThinkORM 或 Medoo，此时 API 就不是 Eloquent 那套。[webman 理念](https://www.workerman.net/doc/webman/#webman%E7%90%86%E5%BF%B5)

## 6. 模板：同源但默认不同 {#view}

Laravel 默认 Blade。
webman 的 `config/view.php` 默认 Raw，可换成 Twig、Blade 或 ThinkPHP。[webman view.php](https://www.workerman.net/doc/webman/config.html#view.php)

选 Blade 时两边模板语法一致。

::: code-group

```php [Laravel]
// 控制器
return view('users.show', ['name' => $name]);

// resources/views/users/show.blade.php
// <h1>{{ $name }}</h1>
```

```php [webman]
// 控制器
return view('user/hello', ['name' => $name]);

// app/view/user/hello.html（Blade 引擎下）
// <h1>{{ $name }}</h1>
```

:::

webman 的模板文件放在 `app/view/`，Laravel 放在 `resources/views/`。[webman 返回视图](https://www.workerman.net/doc/webman/response.html#%E8%BF%94%E5%9B%9E%E8%A7%86%E5%9B%BE) · [Laravel 视图](https://laravel.com/php/docs/views)

## 7. 边界：不共用的一部分 {#boundary}

不是所有能力都同源。
以下几处两家各走各的路，需分别看待：

- 容器：Laravel 服务容器与 webman 的 PSR-11 容器是不同实现
- 队列：Laravel 自带队列与 Horizon；webman 用自定义进程或 Composer 组件
- 认证授权：Laravel 自带 Guards、Policies；webman 走插件或自选包
- 部署单元：Laravel 依赖 FPM / Octane；webman 是常驻进程，可打包成二进制

来源：[Laravel 服务容器](https://laravel.com/php/docs/container) · [webman 自定义进程](https://www.workerman.net/doc/webman/process.html) · [webman 二进制打包](https://www.workerman.net/doc/webman/others/bin.html)

这部分差异在[异步与进程](../runtime/async-process.md)与[部署](../runtime/deployment.md)展开。
