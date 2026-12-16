# 总览（Overview）

## 0. 一句话结论

同为 PHP 框架，Laravel 是全栈全家桶，webman 是常驻内存最小内核。
前者替你定好目录、ORM、队列与前端；后者以路由、中间件、session、自定义进程接口为内核，另自带命令行、多协议监听、插件机制与热更新，其余组件交给 Composer 生态。

| 维度 | Laravel | webman |
| --- | --- | --- |
| 定位 | 全栈框架，开箱即用 | 最小内核，按需拼装 |
| 底层 | Symfony 组件栈 + FPM / Octane | Workerman |
| 运行模型 | FPM 每请求重建；Octane 启动一次后常驻 | 进程启动一次，请求常驻复用 |
| 默认端口 | 开发 8000 | 8787 |
| 自带能力 | 路由、ORM、队列、缓存、认证、前端等全套 | 路由、中间件、session、自定义进程接口 + 命令行、多协议、插件机制、热更新、二进制打包 |
| 生态来源 | 框架自带为主 | 组件复用 Composer，框架特有能力自带 |
| 协议 | HTTP 为主 | HTTP / WebSocket / TCP / UDP |
| 版本基线 | PHP 8.5，Laravel 13.x | PHP >= 8.1，webman v2 |
| 许可 | MIT | MIT |

心智锚点：webman 约等于「Laravel Octane 的常驻模型 + 最小内核」——一次启动、请求常驻，但不自带 ORM 与队列。

来源：[Laravel 首页](https://laravel.com/php) · [webman 首页](https://www.workerman.net/doc/webman/)

## 1. 定位差异 {#positioning}

Laravel 把应用需要的东西打包进框架。
目录约定、Eloquent、队列、缓存、认证、Blade、Vite 前端都在安装时备好。
新建项目即可写业务，不必逐项选型。

webman 反其道而行。
最小内核是四个：路由、中间件、session、自定义进程接口。
其余 ORM、缓存、日志等通用组件由开发者从 Composer 自行挑选，官方首页明确写了这一理念。[webman 理念](https://www.workerman.net/doc/webman/#webman%E7%90%86%E5%BF%B5)

但「四块」只说对了组件部分，webman 另有一批框架自带的特殊能力：命令行 [webman/console](https://www.workerman.net/doc/webman/plugin/console.html)、基于 Workerman 的 WebSocket / TCP / UDP 多协议进程、[基础插件与应用插件两级机制](https://www.workerman.net/doc/webman/plugin.html)、热更新 monitor，以及[二进制打包](https://www.workerman.net/doc/webman/others/bin.html)。这些不是 Composer 通用组件，也不是 Laravel 默认栈的对应物，是 webman 独有形态，后面分篇展开。

结果是一个反向的取舍：

- Laravel 起步快，组件统一，但带一套并非所有项目都需要的默认栈
- webman 起步要做组件选型，但只装自己用的，边界清楚

## 2. 运行模型 {#runtime-model}

Laravel 的默认运行时是 PHP-FPM。
每个请求从 `public/index.php` 重新引导应用，请求结束即销毁。

Octane 改变了这一点。
它用 FrankenPHP、Swoole 或 RoadRunner 把应用 boot 一次后常驻，再由服务器把请求高速喂进去。[Octane 介绍](https://laravel.com/php/docs/octane)

webman 天生就是常驻模型。
`start.php` 启动后拉起多个 Worker 进程，每个进程在 `onWorkerStart` 阶段初始化一次，之后反复处理请求。[webman 配置文件](https://www.workerman.net/doc/webman/config.html#%E9%85%8D%E7%BD%AE%E6%96%87%E4%BB%B6)

差异带来共同的约束：

- 常驻下不要在单例或控制器属性里缓存请求级数据
- 改代码需要 reload 或 restart 才会重新载入
- 静态数组与全局缓存要自己回收，避免跨请求污染与内存泄漏

webman 用 `controller_reuse` 控制控制器是否复用，Laravel Octane 用 `octane:reload` 让新代码入内存。[webman 控制器生命周期](https://www.workerman.net/doc/webman/controller.html#%E6%8E%A7%E5%88%B6%E5%99%A8%E7%94%9F%E5%91%BD%E5%91%A8%E6%9C%9F) · [Octane 重载](https://laravel.com/php/docs/octane#reloading-the-workers)

## 3. 能力边界与生态复用 {#capability}

两者的能力边界不同，但都站在 Composer 生态上。

Laravel 的组件大多是自有实现：Eloquent、Blade、队列、事件、验证。
webman 则直接复用成熟组件：ORM 可选 webman/database（底层 Illuminate Database，带连接池）、ThinkORM 或 Medoo，日志用 Monolog，模板用 Raw / Twig / Blade / ThinkPHP。[webman 理念](https://www.workerman.net/doc/webman/#webman%E7%90%86%E5%BF%B5) · [webman 配置](https://www.workerman.net/doc/webman/config.html)

因此同一类功能在两边常常是「同源但不同封装」。
共用组件的对应关系集中放在[共用组件速览](./basics/shared-components.md)，此处不逐项展开。

webman 还多了 Laravel 默认栈没有的协议能力。
它基于 Workerman，可直接监听 WebSocket、TCP、UDP，也能配置自定义进程。[webman 自定义进程](https://www.workerman.net/doc/webman/process.html)

## 4. 术语对照 {#terms}

| Laravel | webman | 说明 |
| --- | --- | --- |
| `routes/web.php` | `config/route.php` | 路由定义落点 |
| 无默认路由，须显式定义 | `/{控制器}/{动作}` 默认路由 | webman 可按目录直接映射控制器 |
| `app/Http/Controllers/` | `app/controller/` | 控制器目录 |
| `bootstrap/app.php` | `config/middleware.php` | 中间件注册处 |
| Service Provider 的 `register` / `boot` | `config/bootstrap.php` 的启动回调 | 启动扩展点 |
| `php artisan queue:work` | 自定义进程 / Composer 组件 | 后台任务载体 |
| `php artisan schedule:run` | `Workerman\Timer` | 定时任务 |

来源：[Laravel 结构](https://laravel.com/php/docs/structure) · [webman 路由](https://www.workerman.net/doc/webman/route.html) · [webman 进程](https://www.workerman.net/doc/webman/process.html)
