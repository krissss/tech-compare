# 异步与进程（Async & Processes）

## 0. 一句话结论

Laravel 的异步靠队列 worker 与调度器，长驻靠 Octane；webman 的长驻是默认状态，异步靠 Workerman 的 Timer、协程与自定义进程。
前者把后台任务交给独立命令，后者把常驻逻辑直接写进进程类。

| 维度 | Laravel | webman |
| --- | --- | --- |
| 常驻形态 | Octane 可选，FPM 默认每请求重建 | 默认常驻，进程启动一次 |
| 进程数 | FPM pool / Octane workers | `config/process.php` 的 `count`，默认 CPU × 4 |
| 后台任务 | `queue:work` + 队列连接 | 自定义进程 / Composer 组件 |
| 定时任务 | `schedule:run` 由系统 cron 每分钟触发 | `Workerman\Timer` 或自定义进程内定时 |
| 事件 | 自带 Events / Listeners | 官方 `webman/event`（事件名 + `config/event.php` 回调） |
| 热更新 | `octane:reload`、`--watch` | monitor 进程监控文件或内存 |
| 协议扩展 | 需额外方案 | 原生 HTTP / WebSocket / TCP / UDP 进程 |

心智锚点：webman 的「自定义进程」≈ Laravel 里「一个常驻的 artisan 命令 + Octane 的长驻内存」，但 webman 把它做成了框架一等公民，配置与业务分离。

来源：[Laravel Octane](https://laravel.com/php/docs/octane) · [Laravel 队列](https://laravel.com/php/docs/queues) · [webman 自定义进程](https://www.workerman.net/doc/webman/process.html)

## 1. 进程模型 {#model}

Laravel FPM 下没有常驻应用进程，Web 服务器每次请求都拉起一次引导。
Octane 引入 worker 常驻，服务由 FrankenPHP、Swoole 或 RoadRunner 提供。[Octane 介绍](https://laravel.com/php/docs/octane)

webman 启动即是一组 Worker 进程。
`config/process.php` 定义每个进程的处理类、监听地址与进程数。

::: code-group

```php [Laravel]
// Octane 常驻 worker，由服务器把请求喂入
// php artisan octane:start --workers=8
// app/Providers/AppServiceProvider.php 的 boot 只在 worker 启动时跑一次
public function boot(): void
{
    // 常驻初始化
}
```

```php [webman]
// config/process.php（节选）
return [
    'webman' => [
        'handler' => app\process\Http::class,
        'listen' => 'http://0.0.0.0:8787',
        'count' => cpu_count() * 4,
    ],
    'monitor' => [
        'handler' => app\process\Monitor::class,
        'reloadable' => false,
    ],
];
```

:::

webman 的 monitor 进程负责文件更新自动加载与内存泄漏检测，Linux 守护模式下默认开启。[webman 配置文件](https://www.workerman.net/doc/webman/config.html#process.php)

Laravel Octane 的 worker 数由 `--workers` 指定，代码更新需 `octane:reload`。[Octane 重载](https://laravel.com/php/docs/octane#reloading-the-workers)

## 2. 自定义进程 {#process}

这是 webman 的独有机制，Laravel 没有同形的 API。
webman 把 Workerman 的 `onXXX` 回调改成类方法，配置与业务分离。[webman 自定义进程](https://www.workerman.net/doc/webman/process.html#%E6%80%BB%E7%BB%93)

三类进程都能配：

- 自定义 HTTP 服务，继承 `Webman\App`
- 监听 WebSocket，实现 `onConnect` / `onMessage` / `onClose`
- 不监听端口的常驻任务进程，用 `Timer::add` 周期执行

::: code-group

```php [Laravel]
// Laravel 无「自定义监听进程」API。
// 常驻后台任务用队列 worker 承载：
// php artisan queue:work --queue=default
// 任务类：
class ProcessPodcast implements ShouldQueue
{
    public function handle(): void
    {
        // 后台执行
    }
}
```

```php [webman]
// app/TaskTest.php —— 非监听进程
namespace app;

use Workerman\Timer;
use support\Db;

class TaskTest
{
    public function onWorkerStart()
    {
        Timer::add(10, function () {
            Db::table('users')
                ->where('regist_timestamp', '>', time() - 10)
                ->get();
        });
    }
}

// config/process.php 中：
// 'task' => ['handler' => app\TaskTest::class]
```

:::

webman 的非监听进程省略 `listen` 则不占端口，`count` 省略默认为 1。[webman 非监听进程](https://www.workerman.net/doc/webman/process.html#%E8%87%AA%E5%AE%9A%E4%B9%89%E9%9D%9E%E7%9B%91%E5%90%AC%E8%BF%9B%E7%A8%8B%E4%BE%8B%E5%AD%90)

Laravel 的队列 worker 需要独立进程管理器守护，代码更新后要随之重启。[Laravel 队列](https://laravel.com/php/docs/queues#running-the-queue-worker)

### 2.1 WebSocket 监听 {#websocket}

webman 用同一个 `config/process.php` 起 WebSocket 服务，协议写在 `listen` 里。

```php
// app/Pusher.php
namespace app;

use Workerman\Connection\TcpConnection;

class Pusher
{
    public function onMessage(TcpConnection $connection, $data)
    {
        $connection->send($data);
    }
}

// config/process.php
// 'websocket_test' => [
//     'handler' => app\Pusher::class,
//     'listen' => 'websocket://0.0.0.0:8888',
//     'count' => 1,
// ],
```

来源：[webman WebSocket 监听](https://www.workerman.net/doc/webman/process.html#%E8%87%AA%E5%AE%9A%E4%B9%89websocket%E7%9B%91%E5%90%AC%E4%BE%8B%E5%AD%90)

Laravel 的实时广播走 Broadcasting 与外部驱动，不在此展开。[Laravel 广播](https://laravel.com/php/docs/broadcasting)

## 3. 定时任务 {#schedule}

两家都把「周期执行」和「Web 请求」解耦，但触发方式不同。

Laravel 定义调度，系统 cron 每分钟调一次 `schedule:run`，由框架判断该跑哪些任务。
webman 在进程里直接用 `Timer::add` 注册周期回调，不需要系统 cron。

::: code-group

```php [Laravel]
// routes/console.php
use Illuminate\Support\Facades\Schedule;

Schedule::command('report:generate')
    ->everyFiveMinutes();

// 系统 cron 每分钟触发一次入口：
// * * * * * cd /path-to-app && php artisan schedule:run >> /dev/null 2>&1
```

```php [webman]
// app/TaskTest.php 的 onWorkerStart
use Workerman\Timer;

Timer::add(300, function () {
    // 每 300 秒执行一次
});

// 不需要系统 cron，进程常驻即周期触发
```

:::

来源：[Laravel 调度](https://laravel.com/php/docs/scheduling) · [webman 自定义进程](https://www.workerman.net/doc/webman/process.html#%E8%87%AA%E5%AE%9A%E4%B9%89%E9%9D%9E%E7%9B%91%E5%90%AC%E8%BF%9B%E7%A8%8B%E4%BE%8B%E5%AD%90)

Laravel 的 `schedule:run` 依赖系统 cron 存在；无服务器环境可用 `schedule:work` 常驻运行调度器。[Laravel 调度](https://laravel.com/php/docs/scheduling#running-the-scheduler)

子分钟任务在 Octane / 常驻形态下要注意代码更新：webman 的 monitor 会 reload，Laravel 用 `schedule:interrupt` 打断旧代码。[Laravel 调度](https://laravel.com/php/docs/scheduling)

## 4. 事件 {#events}

Laravel 自带事件系统，用 `event()` 或 `Event` facade 触发，事件类与监听器是显式类。
webman 用官方 `webman/event` 组件，按事件名在 `config/event.php` 注册回调，处理函数可以是任意类方法、函数或闭包。[webman 事件](https://www.workerman.net/doc/webman/components/event.html)

::: code-group

```php [Laravel]
// app/Events/OrderShipped.php
class OrderShipped
{
    public function __construct(public Order $order) {}
}

// 触发
event(new OrderShipped($order));
```

```php [webman]
// composer require webman/event
// config/event.php
return [
    'order.shipped' => [
        [app\event\OrderShipped::class, 'handle'],
    ],
];

use Webman\Event\Event;

Event::dispatch('order.shipped', $order);
```

:::

Laravel 的事件类与监听器通过服务提供者或 `#[Listen]` 注册。
webman 的回调在 `config/event.php` 按事件名配置；`Event::emit()` 会自动捕获异常，`dispatch()` 不会。事件本身不是异步的，慢业务应交给消息队列。[webman 事件](https://www.workerman.net/doc/webman/components/event.html#%E8%AE%A2%E9%98%85%E4%BA%8B%E4%BB%B6)

Laravel 的事件与监听器见 [Laravel 事件](https://laravel.com/php/docs/events)。

## 5. 常驻下的共同约束 {#resident}

两条路线只要常驻，就要面对同一类问题：

- 进程级状态跨请求存活，别用静态属性或全局数组存请求态
- 代码更新不会自动生效，需 reload / restart
- 长连接与连接池在进程内复用，连接数要按进程数估算

Laravel Octane 提示静态数组会累积成内存泄漏，并提供依赖注入的常驻注意事项。[Octane 内存泄漏](https://laravel.com/php/docs/octane#managing-memory-leaks) · [Octane 依赖注入](https://laravel.com/php/docs/octane#dependency-injection-and-octane)

webman 的 monitor 进程可在 Linux 下开内存监控，文件更新后自动 reload；`server.php` 与 `process.php` 的改动仍需 restart。[webman 配置文件](https://www.workerman.net/doc/webman/config.html#process.php) · [webman 更改配置](https://www.workerman.net/doc/webman/config.html#%E6%9B%B4%E6%94%B9%E9%85%8D%E7%BD%AE)
