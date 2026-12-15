# 共用组件速览（Shared Components）

## 0. 一句话结论

两家同为 PHP，大量底层组件同源：webman 复用 Composer 生态，日志直接用 Monolog，ORM 可选 Laravel 的 Illuminate Database。
差别不在组件本身，而在「自带还是自选」——Laravel 默认装好，webman 按需引入。

| 维度 | Laravel | webman |
| --- | --- | --- |
| ORM | 自带 Eloquent | 可选 Illuminate Database / ThinkORM / Medoo |
| 日志 | 自带，底层 Monolog | 直接用 Monolog，`config/log.php` 配置 |
| 模板 | 自带 Blade | 可选 Raw / Twig / Blade / ThinkPHP |
| 缓存 | 自带，多驱动 | `config/cache.php`，file / redis / array |
| 数据库配置 | `config/database.php` + `.env` | `config/database.php`，直接写在文件里 |
| 依赖来源 | 框架自带为主 | 全部来自 Composer |
| 复用方式 | 框架封装后暴露 | 装包后直接用原组件 API |

心智锚点：webman 的 `config/database.php` 就是把 Illuminate Database 的连接配置搬了过来；在 webman 里写查询用的仍是同一套 Eloquent / Query Builder。

来源：[webman 理念](https://www.workerman.net/doc/webman/#webman%E7%90%86%E5%BF%B5) · [webman 配置](https://www.workerman.net/doc/webman/config.html) · [Laravel 首页](https://laravel.com/php)

## 1. 为什么能共用 {#why}

webman 只保留路由、中间件、session、自定义进程接口四块核心，其余能力全部交给 Composer 生态。[webman 理念](https://www.workerman.net/doc/webman/#webman%E7%90%86%E5%BF%B5)

Laravel 的许多组件本来就发布在 Packagist 上。
webman 直接装这些包，便得到同源能力，例如 `illuminate/database` 与 `symfony/translation`。

结论是「同源不同壳」：底层 API 一样，差异只在初始化与配置入口。

## 2. 组件对照表 {#table}

| 能力 | Laravel 落点 | webman 落点 | 是否同源 |
| --- | --- | --- | --- |
| ORM / 查询 | `app/Models/` + Eloquent | `app/model/` + Illuminate Database 等 | 同源（选 Illuminate 时） |
| 日志 | `config/logging.php` | `config/log.php`，handler 为 Monolog | 同源（Monolog） |
| 模板 | `resources/views/*.blade.php` | `app/view/`，`config/view.php` 选引擎 | 可选同源（Blade） |
| 缓存 | `config/cache.php` | `config/cache.php` | 各自实现，配置项相似 |
| Redis | `config/database.php` | `config/redis.php` | 各自实现 |
| 多语言 | `lang/` + 翻译组件 | `config/translation.php` + `resource/translations/` | 可用 Symfony Translation |
| 异常处理 | 内核 + `bootstrap/app.php` | `config/exception.php` | 各自实现 |
| 容器 | 自带服务容器 | `config/container.php`，PSR-11 | 不同实现 |

来源：[webman 配置文件讲解](https://www.workerman.net/doc/webman/config.html#%E9%85%8D%E7%BD%AE%E6%96%87%E4%BB%B6%E8%AE%B2%E8%A7%A3) · [Laravel 配置](https://laravel.com/php/docs/configuration)

## 3. 日志：同一套 Monolog {#logging}

webman 的 `config/log.php` 直接把 handler 配成 `Monolog\Handler\RotatingFileHandler`，formatter 用 `Monolog\Formatter\LineFormatter`。[webman log.php](https://www.workerman.net/doc/webman/config.html#log.php)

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

webman 的 array 驱动是内存缓存，重启后失效。[webman cache.php](https://www.workerman.net/doc/webman/config.html#cache.php)

Laravel 的缓存驱动见 [Laravel 缓存](https://laravel.com/php/docs/cache)。

## 5. ORM：同一套 Eloquent 写法 {#orm}

webman 的数据库配置格式与 Illuminate Database 一致：`driver`、`host`、`database`、`username` 等字段都保留。[webman database.php](https://www.workerman.net/doc/webman/config.html#database.php)

如果 ORM 选 Illuminate Database，模型定义与查询写法和 Laravel 相同。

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
