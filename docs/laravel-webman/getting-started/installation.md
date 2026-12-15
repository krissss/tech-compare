# 安装与目录（Installation & Structure）

## 0. 一句话结论

Laravel 用官方 CLI 建项目，装完自带全套；webman 用 Composer 建骨架，只给最小内核。
两者的配置与路由落点也不同：Laravel 配置散在 `config/`、路由在 `routes/`，webman 配置与路由都收在 `config/`。

| 维度 | Laravel | webman |
| --- | --- | --- |
| 环境要求 | PHP 8.5 + Composer + Laravel CLI | PHP >= 8.1 + Composer >= 2.0 |
| 建项目 | `laravel new` 交互式，可选语言 | `composer create-project` 交互式向导 |
| 开发启动 | `composer run dev`，一次拉起服务、队列、Vite | `php start.php start`，前台调试 |
| 生产启动 | FPM 托管或 Octane | `php start.php start -d`，守护进程 |
| 默认端口 | 8000 | 8787 |
| 配置落点 | `config/*.php` | `config/*.php` |
| 路由落点 | `routes/*.php` | `config/route.php` |
| 入口 | `public/index.php` | `start.php` + `config/process.php` |
| 代码根 | `app/`，PSR-4 `App\` | `app/`，命名空间 `app\` |
| 前端 | 默认带 Inertia + Vite | 不内置，模板引擎可选 |

心智锚点：把 webman 的 `config/route.php` 想成 Laravel 的 `routes/web.php`，把 `start.php` 想成「常驻版的 `public/index.php` + Octane 启动器」。

来源：[Laravel 安装](https://laravel.com/php/docs/installation) · [webman 安装](https://www.workerman.net/doc/webman/install.html) · [webman 目录结构](https://www.workerman.net/doc/webman/directory.html)

## 1. 创建项目 {#create}

两家都走交互式向导，但入口命令不同。

::: code-group

```php [Laravel]
# 先装 Laravel CLI
curl -fsSL https://laravel.com/install.sh | sh

# 建项目，交互提示里选 PHP
laravel new example-app
cd example-app
```

```php [webman]
# 需 PHP >= 8.1、Composer >= 2.0
composer create-project workerman/webman:~2.0

# 跳过交互向导
composer create-project workerman/webman:~2.0 --no-interaction
```

:::

Laravel 的 CLI 装在 `~/.laravel/bin`，装完要重开终端。
若输出不以 `Laravel CLI` 开头，说明 PATH 里有 Herd 或旧 installer，调整 shell 配置顺序。[Laravel 安装](https://laravel.com/php/docs/installation#resolving-path-conflicts)

webman 若报 Composer 镜像代理错误，执行 `composer config -g --unset repos.packagist` 取消代理。[webman 安装](https://www.workerman.net/doc/webman/install.html#1.%20%E5%88%9B%E5%BB%BA%E9%A1%B9%E7%9B%AE)

Laravel CLI 建项目时会顺带生成 `.env`（含 `APP_KEY`）、安装并编译前端。
webman 只生成最小骨架，没有前端编译这一步。[Laravel 创建应用](https://laravel.com/php/docs/installation#creating-an-application)

## 2. 启动与访问 {#run}

开发期两者都在前台跑，但 Laravel 一次拉起多个服务。

::: code-group

```php [Laravel]
cd example-app
npm install && npm run build
composer run dev
# 访问 http://localhost:8000
```

```php [webman]
cd webman
# 调试方式，输出打印到终端，终端关闭即停
php start.php start
# 访问 http://127.0.0.1:8787
```

:::

Laravel 的 `dev` 脚本同时启动开发服务器、队列 worker 与 Vite。[Laravel 创建应用](https://laravel.com/php/docs/installation#creating-an-application)

webman 的 `start` 是前台调试；正式环境用 `-d` 转守护进程。[webman 运行](https://www.workerman.net/doc/webman/install.html#2.%20%E8%BF%90%E8%A1%8C)

Windows 下 webman 双击 `windows.bat` 或运行 `php windows.php`；Docker 用 `docker-compose up`。[webman 运行](https://www.workerman.net/doc/webman/install.html#2.%20%E8%BF%90%E8%A1%8C)

若启动报错，多半是函数被禁用，按官方的函数禁用检查页解除。[webman 安装](https://www.workerman.net/doc/webman/install.html#2.%20%E8%BF%90%E8%A1%8C)

## 3. 目录树对照 {#tree}

两家都用 `app/` 作代码根，但 webman 把配置与路由一并收进 `config/`。

```text
Laravel（节选）                    webman
example-app/                       webman/
├── app/                           ├── app/
│   ├── Http/                      │   ├── controller/
│   ├── Models/                    │   ├── model/
│   └── Providers/                 │   ├── view/
├── bootstrap/                     │   ├── middleware/
│   ├── app.php                    │   ├── process/
│   └── providers.php              │   └── functions.php
├── config/                        ├── config/
├── database/                      │   ├── app.php
├── public/                        │   ├── route.php
│   └── index.php                  │   ├── process.php
├── resources/                     │   └── server.php
├── routes/                        ├── public/
│   └── web.php                    ├── runtime/
├── storage/                       ├── start.php
└── vendor/                        └── vendor/
```

来源：[Laravel 目录结构](https://laravel.com/php/docs/structure#the-root-directory) · [webman 目录结构](https://www.workerman.net/doc/webman/directory.html)

几个落点差异：

- Laravel 的路由在 `routes/`，webman 在 `config/route.php`
- Laravel 的运行时可写目录是 `storage/`，webman 是 `runtime/`，需可写权限
- webman 把启动入口放在根目录 `start.php`，Laravel 放在 `public/index.php`
- webman 自带 `app/process/` 放自定义进程，Laravel 没有对应目录

[webman 目录结构](https://www.workerman.net/doc/webman/directory.html) · [Laravel 目录结构](https://laravel.com/php/docs/structure#the-app-directory)

## 4. 配置与路由文件 {#files}

webman 把更多运行时行为放进配置文件，包括监听地址与进程数。

::: code-group

```php [Laravel]
// config/app.php —— 只管应用配置
return [
    'name' => env('APP_NAME', 'Laravel'),
    'env' => env('APP_ENV', 'production'),
    'debug' => env('APP_DEBUG', false),
];
```

```php [webman]
// config/app.php —— 应用配置
return [
    'debug' => true,
    'default_timezone' => 'Asia/Shanghai',
    'controller_suffix' => 'Controller',
    'controller_reuse' => false,
];

// config/process.php —— 进程、监听地址、进程数都在这里
// 'listen' => 'http://0.0.0.0:8787'
// 'count' => cpu_count() * 4
```

:::

webman 的 `config/server.php` 与 `config/process.php` 在 1.6.0 后把监听、进程数等字段迁到了 `process.php`，老版本字段仍在 `server.php` 里以注释标注。[webman 配置文件](https://www.workerman.net/doc/webman/config.html#%E9%85%8D%E7%BD%AE%E6%96%87%E4%BB%B6%E8%AE%B2%E8%A7%A3)

Laravel 的配置读取走 `config()`，环境变量走 `env()`。
webman 同样有 `config()`，但没有 Laravel 那套 `.env` 自动加载作为默认配置源。[Laravel 配置](https://laravel.com/php/docs/configuration) · [webman 配置](https://www.workerman.net/doc/webman/config.html#%E8%8E%B7%E5%8F%96%E9%85%8D%E7%BD%AE)

## 5. 前端与视图落点 {#frontend}

Laravel 默认带 Inertia + React + TypeScript + Tailwind + Vite，视图页在 `resources/js/pages/`。[Laravel 安装](https://laravel.com/php/docs/installation#creating-an-application)

webman 不内置前端工具链。
模板引擎由 `config/view.php` 选，可选 Raw、Twig、Blade、ThinkPHP，默认 Raw；普通模板放在 `app/view/`。[webman 配置](https://www.workerman.net/doc/webman/config.html#view.php) · [webman 响应](https://www.workerman.net/doc/webman/response.html#%E8%BF%94%E5%9B%9E%E8%A7%86%E5%9B%BE)

具体组件对应关系见[共用组件速览](../basics/shared-components.md)。
