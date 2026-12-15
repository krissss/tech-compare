# 部署（Deployment）

## 0. 一句话结论

两家上线都要反向代理与进程守护，但代理方式相反：Laravel 由 Nginx 把请求交给 FPM 或 Octane，webman 由 Nginx 代理到自带监听端口。
Laravel 部署源码，webman 既能部署源码也能打包成二进制。

| 维度 | Laravel | webman |
| --- | --- | --- |
| 部署单元 | 源码 + `vendor/` | 源码 + `vendor/`，或二进制包 |
| Web 服务器 | Nginx/Apache → FPM 或 Octane | Nginx → `proxy_pass` 到 8787 |
| 自带监听 | FPM 不自带；Octane 自带 | 默认 `http://0.0.0.0:8787` |
| 生产启动 | FPM pool 或 `octane:start` | `php start.php start -d` |
| 静态资源 | Nginx root 指 `public/` | Nginx root 指 `public/`，未命中再代理 |
| 进程守护 | systemd / Supervisor / 平台 | `-d` 守护或 systemd |
| 代码更新 | 部署后清缓存 / `octane:reload` | `reload` 或 `restart` |
| 托管平台 | Laravel Cloud | 自建服务器为主 |

心智锚点：webman 自己就是 Web 服务器，Nginx 只做静态资源与反向代理；Laravel 的 Web 服务器是 Nginx + FPM，应用本身不监听端口（Octane 除外）。

来源：[webman nginx 代理](https://www.workerman.net/doc/webman/others/nginx-proxy.html) · [webman 二进制打包](https://www.workerman.net/doc/webman/others/bin.html) · [Laravel 部署](https://laravel.com/php/docs/deployment)

## 1. 部署准备 {#prepare}

Laravel 上线前装生产依赖并清缓存。
webman 无需前端构建，装依赖即可；也可打包成二进制免 PHP 环境。

::: code-group

```php [Laravel]
composer install --optimize-autoloader --no-dev
php artisan config:cache
php artisan route:cache
php artisan view:cache
```

```php [webman]
composer install --no-dev

# 可选：打包成二进制，无需 PHP 环境即可运行
# php build.php
```

:::

Laravel 的缓存命令把配置、路由、视图编成缓存，减少每次请求的解析开销。[Laravel 部署](https://laravel.com/php/docs/deployment#optimization)

webman 支持二进制打包，打包后无需 PHP 环境即可直接运行。[webman 二进制打包](https://www.workerman.net/doc/webman/others/bin.html)

## 2. 反向代理 {#proxy}

webman 官方建议前面挂 Nginx：静态资源交给 Nginx，webman 专注业务，还能让多个站点共用 80/443 端口。[webman nginx 代理](https://www.workerman.net/doc/webman/others/nginx-proxy.html)

关键差异：webman 的 Nginx `root` 必须指向 `public/`，指向项目根会导致配置文件被外网下载。[webman nginx 代理](https://www.workerman.net/doc/webman/others/nginx-proxy.html)

::: code-group

```nginx [Laravel]
server {
    listen 80;
    server_name example.com;
    root /var/www/example-app/public;

    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }

    location ~ \.php$ {
        fastcgi_pass unix:/run/php/php8.5-fpm.sock;
        fastcgi_index index.php;
        include fastcgi_params;
    }
}
```

```nginx [webman]
upstream webman {
    server 127.0.0.1:8787;
    keepalive 10240;
}

server {
    listen 80;
    server_name example.com;
    root /your/webman/public;   # 必须是 public 目录

    location / {
        try_files $uri @proxy;
    }

    location @proxy {
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_pass http://webman;
    }

    location ~ \.php$ { return 404; }
    location ~ /\. { return 404; }
}
```

:::

webman 的 `@proxy` 让静态文件走 Nginx、未命中才回 webman，同时黑名单拦掉 `.php` 与点开头文件。[webman nginx 代理](https://www.workerman.net/doc/webman/others/nginx-proxy.html)

Laravel 的 `try_files` 把未命中路径交给 `index.php`，由 FPM 解析。[Laravel 部署](https://laravel.com/php/docs/deployment#nginx)

走代理时 webman 需透传 `X-Forwarded-Proto`，`$request->header('x-forwarded-proto')` 才能判断 http / https；真实 IP 用 `$request->getRealIp()`。[webman 获取请求 url](https://www.workerman.net/doc/webman/request.html#%E8%8E%B7%E5%8F%96%E8%AF%B7%E6%B1%82url) · [webman 获取客户端真实 IP](https://www.workerman.net/doc/webman/request.html#%E8%8E%B7%E5%8F%96%E8%AF%B7%E6%B1%82%E5%AE%A2%E6%88%B7%E7%AB%AF%E7%9C%9F%E5%AE%9EIP)

## 3. 启动与守护 {#daemon}

两家都不该让进程挂在前台终端，需交给进程管理器。

::: code-group

```php [Laravel]
# FPM 由系统服务托管，Nginx 通过 socket 转发
sudo systemctl restart php8.5-fpm

# Octane 由 Supervisor / systemd 守护
php artisan octane:start --server=frankenphp --workers=8
```

```php [webman]
# 守护方式启动，终端关闭后仍运行
php start.php start -d

# 常用操作
php start.php status     # 查看状态
php start.php reload     # 平滑重载业务代码
php start.php restart    # 重启，改 server.php / process.php 必须用它
php start.php stop       # 停止
```

:::

webman 的 `reload` 让新业务代码入内存，不中断服务；但 `server.php` 与 `process.php` 的改动必须 `restart`。[webman 运行](https://www.workerman.net/doc/webman/install.html#2.%20%E8%BF%90%E8%A1%8C) · [webman 更改配置](https://www.workerman.net/doc/webman/config.html#%E6%9B%B4%E6%94%B9%E9%85%8D%E7%BD%AE)

Laravel Octane 用 `octane:reload` 让新代码载入 worker，开发可用 `--watch` 自动重启。[Octane 重载](https://laravel.com/php/docs/octane#reloading-the-workers)

两边都默认监听本地回环地址：webman 是 `127.0.0.1:8787`，容器或跨机访问时把 `listen` 改为 `http://0.0.0.0:8787`。[webman 配置文件](https://www.workerman.net/doc/webman/config.html#process.php)

## 4. 目录与权限 {#dirs}

两家都只需让少数目录可写，代码目录保持只读更稳。

| | Laravel | webman |
| --- | --- | --- |
| 需可写 | `storage/`、`bootstrap/cache/` | `runtime/` |
| 对外根目录 | `public/` | `public/` |
| 运行时数据 | `storage/` | `runtime/`，含 logs、sessions、cache |
| 配置落点 | `config/`，生产建议缓存 | `config/`，改动需 reload / restart |

来源：[Laravel 部署](https://laravel.com/php/docs/deployment) · [webman 目录结构](https://www.workerman.net/doc/webman/directory.html)

webman 的 `runtime/` 必须可写，log、session、cache 都落在里面。[webman 目录结构](https://www.workerman.net/doc/webman/directory.html)

## 5. 健康检查 {#health}

两家都把健康探测做成轻量端点，但入口不同。

Laravel 无内置专用端点，通常自己注册一个路由；Go / Rust 的 Laravel 实现才有内置 `/up`。
webman 也没有内置 `/up`，可用闭包路由返回状态。

::: code-group

```php [Laravel]
// routes/api.php
Route::get('/health', fn () => response()->json(['status' => 'ok']));
```

```php [webman]
// config/route.php
Route::any('/health', function (Request $request) {
    return json(['status' => 'ok']);
});
```

:::

来源：[Laravel 路由](https://laravel.com/php/docs/routing) · [webman 闭包路由](https://www.workerman.net/doc/webman/route.html#%E9%97%AD%E5%8C%85%E8%B7%AF%E7%94%B1)

webman 另可用 `php start.php status` 看进程状态，作为进程级的健康信号。[webman 运行](https://www.workerman.net/doc/webman/install.html#2.%20%E8%BF%90%E8%A1%8C)
