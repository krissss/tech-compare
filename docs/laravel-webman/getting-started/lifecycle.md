# 配置与生命周期（Configuration & Lifecycle）

## 0. 一句话结论

Laravel 的生命周期围绕「每请求引导」设计，Octane 把引导提到进程启动时；webman 天生只在进程启动时初始化一次。
两家都走「入口 → 中间件 → 路由 → 处理器 → 响应原路返回」，差别在应用何时构建、以及常驻对象怎么复用。

| 维度 | Laravel（FPM / Octane） | webman |
| --- | --- | --- |
| 应用构建 | FPM 每请求；Octane 启动一次 | 进程启动一次，`onWorkerStart` 初始化 |
| 入口 | `public/index.php` | `start.php` + `config/process.php` 的 `handler` |
| 底层服务器 | FPM / FrankenPHP / Swoole / RoadRunner | Workerman |
| 启动扩展点 | Service Provider 的 `register` / `boot` | `config/bootstrap.php` 回调 + 自定义进程 |
| 中间件注册 | `bootstrap/app.php` | `config/middleware.php` |
| 配置读取 | `config()` + `env()` | `config()` |
| 配置生效 | 改文件即生效，缓存需清；Octane 要 reload | 改文件需 reload / restart |
| 常驻坑 | 别把请求注进单例；静态数组会泄漏 | 控制器属性跨请求保留；别用静态成员存请求态 |

心智锚点：webman 的 Worker 进程 = Laravel Octane 的 worker。
两者的 `boot` 都只跑一次，之后所有请求共享已建好的对象。

来源：[Laravel 生命周期](https://laravel.com/php/docs/lifecycle) · [Octane](https://laravel.com/php/docs/octane) · [webman 配置](https://www.workerman.net/doc/webman/config.html)

## 1. 全流程：两条路径的根本差异 {#flow}

单看「一次请求内部」，两家都是「全局中间件 → 路由 → 控制器 → 响应原路返回」。
真正的分叉在应用实例活多久：FPM 每请求新建又销毁，Octane 与 webman 建一次后反复复用。
两张图把两条路径画到底，不汇合。

### 1.1 FPM：每个请求都重建应用 {#flow-fpm}

```mermaid
flowchart TD
    A1[请求 A 进入] --> A2[index.php 引导应用]
    A2 --> A3[内核与全局中间件]
    A3 --> A4[路由匹配与控制器]
    A4 --> A5[响应发出，应用销毁]
    A5 -.-> B1[请求 B 进入]
    B1 --> B2[index.php 重新引导]
    B2 --> B3[内核与全局中间件]
    B3 --> B4[路由匹配与控制器]
    B4 --> B5[响应发出，应用再次销毁]
```

每个请求都重复「引导 → 处理 → 销毁」整段，没有跨请求复用的应用实例。[Laravel 生命周期](https://laravel.com/php/docs/lifecycle#first-steps)

### 1.2 Octane / webman：构建一次，请求复用 {#flow-resident}

```mermaid
flowchart TD
    S0[进程启动] --> S1[构建应用与容器一次]
    S1 --> RA[请求 A]
    S1 --> RB[请求 B]
    S1 --> RN[请求 N]
    RA --> SH[同一应用实例依次处理]
    RB --> SH
    RN --> SH
    SH --> SR[响应发出，应用继续存活]
```

应用只在启动时构建一次，之后的请求共享已建好的服务。[Laravel 生命周期](https://laravel.com/php/docs/lifecycle#first-steps) · [Octane 介绍](https://laravel.com/php/docs/octane)

webman 由 `start.php` 按 `config/process.php` 拉起 Worker，进程初始化一次后反复处理请求。[webman 配置文件](https://www.workerman.net/doc/webman/config.html#process.php)

## 2. 启动扩展点 {#boot}

Laravel 用 Service Provider 承载启动逻辑，先对所有 provider 调 `register`，全部注册完再逐个 `boot`。
这样 `boot` 里能依赖任何已注册的容器绑定。[Laravel 服务提供者](https://laravel.com/php/docs/lifecycle#service-providers)

webman 用 `config/bootstrap.php` 登记启动类（实现 `Webman\Bootstrap`），进程启动时执行一次 `start()`；自定义进程类另有 `onWorkerStart` 钩子。[webman 业务初始化](https://www.workerman.net/doc/webman/others/bootstrap.html)

::: code-group

```php [Laravel]
// app/Providers/AppServiceProvider.php
namespace App\Providers;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // 全部 provider 的 register 先跑完
        $this->app->singleton(Service::class);
    }

    public function boot(): void
    {
        // register 完成后才逐个 boot
    }
}

// bootstrap/providers.php 列出用户提供者
```

```php [webman]
// app/bootstrap/MemReport.php —— 进程启动初始化类
namespace app\bootstrap;

use Webman\Bootstrap;
use Workerman\Timer;

class MemReport implements Bootstrap
{
    public static function start($worker)
    {
        Timer::add(10, function () {
            // 每 10 秒执行一次
        });
    }
}

// config/bootstrap.php —— 登记启动类，进程启动时加载
return [
    app\bootstrap\MemReport::class,
];
```

:::

Laravel 的用户提供者放 `app/Providers`，清单在 `bootstrap/providers.php`。[Laravel 生命周期](https://laravel.com/php/docs/lifecycle#service-providers)

webman 的 `bootstrap.php` 只在进程启动时跑，不在每个请求跑；这也是它和控制器构造函数的分界。[webman 业务初始化](https://www.workerman.net/doc/webman/others/bootstrap.html)

## 3. 配置读取与生效 {#config}

两家用同名的 `config()` 助手，点号读嵌套值。

::: code-group

```php [Laravel]
config('app.name');
config('app.name', 'default');

// 环境变量单独走 env()
env('APP_DEBUG', false);
```

```php [webman]
config();
config('app');
config('app.debug');
config('file.key1.key2');

// 第二个参数是默认值
config('payment.key', 'default');
```

:::

webman 的 `config()` 不支持动态改配置，必须改文件后 reload 或 restart；`server.php` 与 `process.php` 不支持 reload，只能 restart。[webman 获取配置](https://www.workerman.net/doc/webman/config.html#%E8%8E%B7%E5%8F%96%E9%85%8D%E7%BD%AE) · [webman 更改配置](https://www.workerman.net/doc/webman/config.html#%E6%9B%B4%E6%94%B9%E9%85%8D%E7%BD%AE)

webman 的 `config/` 子目录要被读取，目录下必须有 `app.php` 且 `enable => true`，否则读不到。[webman 特别提醒](https://www.workerman.net/doc/webman/config.html#%E7%89%B9%E5%88%AB%E6%8F%90%E9%86%92)

Laravel 改配置即生效；一旦用过 `config:cache`，改动要先清缓存。
Octane 下配置只在 boot 时读一次，改完需 `octane:reload`。[Laravel 配置](https://laravel.com/php/docs/configuration) · [Octane 重载](https://laravel.com/php/docs/octane#reloading-the-workers)

## 4. 请求到响应 {#request-response}

Laravel 的 HTTP 内核接 `Request`、返回 `Response`，把请求交给 router 分发，再让响应逐层退回中间件。[Laravel 内核](https://laravel.com/php/docs/lifecycle#http-console-kernels) · [Laravel 完成](https://laravel.com/php/docs/lifecycle#finishing-up)

webman 的中间件实现 `Webman\MiddlewareInterface`，`process` 收到请求与 `$handler`；调 `$handler($request)` 才继续向控制器深入，也可直接返回响应拦截。[webman 中间件](https://www.workerman.net/doc/webman/middleware.html#%E4%B8%AD%E9%97%B4%E4%BB%B6%E6%8E%A5%E5%8F%A3)

两家都在响应穿出阶段做收尾。

::: code-group

```php [Laravel]
// routes/web.php
Route::get('/users/{user}', [UserController::class, 'show'])
    ->middleware('auth');

// 响应逐层退回中间件后，内核调 send 发给浏览器
public function show(Request $request, User $user): Response
{
    return response()->view('users.show', compact('user'));
}
```

```php [webman]
// app/middleware/Test.php
public function process(Request $request, callable $handler): Response
{
    // 请求穿越阶段
    $response = $handler($request);   // 深入控制器
    // 响应穿出阶段，可改 header / cookie
    return $response;
}

// app/controller/UserController.php
public function show(Request $request)
{
    return response('hello');
}
```

:::

webman 的 404 请求默认不触发任何中间件，除非用 `Route::fallback(...)->middleware()` 挂载。[webman 中间件执行顺序](https://www.workerman.net/doc/webman/middleware.html#%E4%B8%AD%E9%97%B4%E4%BB%B6%E6%89%A7%E8%A1%8C%E9%A1%BA%E5%BA%8F)

## 5. 常驻内存的坑 {#resident}

常驻意味着进程里的对象跨请求存活，两家的风险点形状一样。

Laravel Octane 下不要把容器或请求注入单例构造函数，后续请求会拿到旧的；全局 `request` helper 始终返回当前请求，可安全使用。[Octane 依赖注入](https://laravel.com/php/docs/octane#dependency-injection-and-octane)

webman 里对应的是控制器属性。
`controller_reuse` 为 `true` 时控制器常驻，方法里改过的属性会带到下一个请求；为 `false` 时每请求新建实例，行为与传统框架一致。[webman 控制器生命周期](https://www.workerman.net/doc/webman/controller.html#%E6%8E%A7%E5%88%B6%E5%99%A8%E7%94%9F%E5%91%BD%E5%91%A8%E6%9C%9F)

::: code-group

```php [Laravel]
// Octane 下错误示例：请求被注入单例后跨请求复用
class UserService
{
    public function __construct(private Request $request) {}
    // 后续请求拿到的是第一次注入的 request
}
```

```php [webman]
// config/app.php: 'controller_reuse' => true 时错误示例
class FooController
{
    protected $model;

    protected function getModel($id)
    {
        // 第一次请求后 $this->model 被留住
        if (!$this->model) {
            $this->model = Model::find($id);
        }
        return $this->model;
    }
}
```

:::

两家的静态数组都会累积成内存泄漏，开发时要盯内存曲线；webman 的 monitor 进程可在 Linux 下开启内存监控。[Octane 内存泄漏](https://laravel.com/php/docs/octane#managing-memory-leaks) · [webman 配置文件](https://www.workerman.net/doc/webman/config.html#process.php)

reload / restart 的差别：

- Laravel Octane：`octane:reload` 优雅重启 worker 载入新代码，开发可用 `--watch` 自动重启
- webman：`reload` 重载业务代码，`server.php` 与 `process.php` 的改动必须 `restart`

[Octane 重载](https://laravel.com/php/docs/octane#reloading-the-workers) · [webman 更改配置](https://www.workerman.net/doc/webman/config.html#%E6%9B%B4%E6%94%B9%E9%85%8D%E7%BD%AE)
