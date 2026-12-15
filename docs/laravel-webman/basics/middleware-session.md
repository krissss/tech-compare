# 中间件与会话（Middleware & Session）

## 0. 一句话结论

两家中间件都是洋葱模型，但接口不同：Laravel 用 `handle($request, $next)`，webman 用 `process($request, $handler)`，且必须实现 `Webman\MiddlewareInterface`。
会话 API 高度相似，`session()` 与 `$request->session()` 两边都有；差别在 webman 的 session 对象销毁时自动保存。

| 维度 | Laravel | webman |
| --- | --- | --- |
| 中间件接口 | 继承 `Middleware`，实现 `handle` | 实现 `Webman\MiddlewareInterface`，`process` |
| 下一层调用 | `$next($request)` | `$handler($request)` |
| 注册位置 | `bootstrap/app.php` 或路由 `->middleware()` | `config/middleware.php` |
| 层级 | 全局、路由组、路由 | 全局、应用、控制器、路由、方法 |
| Session 获取 | `session()` 或 `$request->session()` | `session()` 或 `$request->session()` |
| 常用方法 | `get`、`put`、`forget`、`flush` | `get`、`set`、`put`、`forget`、`flush` |
| 存储驱动 | file、cookie、database、redis 等 | file、redis、redis_cluster |
| 保存时机 | 响应写出前由内核保存 | session 对象销毁时自动保存 |
| 配置文件 | `config/session.php` | `config/session.php` |

心智锚点：把 webman 的 `$handler($request)` 当成 Laravel 的 `$next($request)`；把 `process` 当成 `handle`。洋葱模型的进出顺序完全一致。

来源：[Laravel 中间件](https://laravel.com/php/docs/middleware) · [webman 中间件](https://www.workerman.net/doc/webman/middleware.html) · [Laravel Session](https://laravel.com/php/docs/session) · [webman Session](https://www.workerman.net/doc/webman/session.html)

## 1. 中间件接口 {#interface}

两家都是请求穿进去、响应穿出来的洋葱结构，但接口签名不同。

::: code-group

```php [Laravel]
namespace App\Http\Middleware;

class EnsureTokenIsValid
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->input('token') !== 'secret') {
            return redirect('/login');
        }

        $response = $next($request); // 继续向控制器深入

        return $response;            // 响应穿出阶段
    }
}
```

```php [webman]
namespace app\middleware;

use Webman\MiddlewareInterface;
use Webman\Http\Response;
use Webman\Http\Request;

class AuthCheck implements MiddlewareInterface
{
    public function process(Request $request, callable $handler): Response
    {
        if (!session('user')) {
            return redirect('/user/login'); // 拦截，不再深入
        }

        $response = $handler($request);     // 继续向控制器深入

        return $response;                   // 响应穿出阶段
    }
}
```

:::

webman 的中间件必须实现 `Webman\MiddlewareInterface`，`process` 必须返回 `support\Response`；调 `$handler($request)` 才继续深入，直接返回助手函数生成的响应则停止。[webman 中间件接口](https://www.workerman.net/doc/webman/middleware.html#%E4%B8%AD%E9%97%B4%E4%BB%B6%E6%8E%A5%E5%8F%A3)

Laravel 的中间件在 `handle` 里调 `$next($request)` 把请求交给下一层，也可直接返回响应拦截。[Laravel 中间件](https://laravel.com/php/docs/middleware#defining-middleware)

## 2. 注册与顺序 {#register}

webman 的中间件分全局、应用、控制器、路由、方法五层，执行顺序固定。

| 顺序 | webman | Laravel |
| --- | --- | --- |
| 1 | 全局中间件 `''` | 全局中间件 |
| 2 | 应用中间件（多应用模式） | — |
| 3 | 控制器中间件（注解） | — |
| 4 | 路由中间件 | 路由中间件 |
| 5 | 方法中间件（注解） | — |

来源：[webman 中间件执行顺序](https://www.workerman.net/doc/webman/middleware.html#%E4%B8%AD%E9%97%B4%E4%BB%B6%E6%89%A7%E8%A1%8C%E9%A1%BA%E5%BA%8F) · [Laravel 中间件](https://laravel.com/php/docs/middleware#registering-middleware)

::: code-group

```php [Laravel]
// bootstrap/app.php
->withMiddleware(function (Middleware $middleware) {
    $middleware->append(EnsureTokenIsValid::class);       // 全局
    $middleware->alias(['auth' => Authenticate::class]);  // 别名
})

// routes/web.php
Route::get('/admin', [AdminController::class, 'index'])
    ->middleware('auth');
```

```php [webman]
// config/middleware.php
return [
    '' => [                       // 全局中间件
        app\middleware\AuthCheck::class,
    ],
    'api' => [                    // 应用中间件，仅多应用模式有效
        app\middleware\ApiOnly::class,
    ],
];

// 控制器或方法上用注解
#[Middleware(AuthCheck::class)]
class UserController { }
```

:::

webman 的 404 请求默认不触发任何中间件，除非用 `Route::fallback(...)->middleware()` 显式挂载。[webman 中间件执行顺序](https://www.workerman.net/doc/webman/middleware.html#%E4%B8%AD%E9%97%B4%E4%BB%B6%E6%89%A7%E8%A1%8C%E9%A1%BA%E5%BA%8F)

webman 还支持 `@` 超全局中间件，影响主项目及所有插件；Laravel 的全局中间件只作用于当前应用。[webman 超全局中间件](https://www.workerman.net/doc/webman/middleware.html#%E8%B6%85%E5%85%A8%E5%B1%80%E4%B8%AD%E9%97%B4%E4%BB%B6)

## 3. 中间件向控制器传值 {#pass-data}

两家都能把中间件算出的数据交给控制器。

Laravel 通常把数据放进请求属性，或用容器绑定。
webman 直接给 `$request` 挂动态属性。

::: code-group

```php [Laravel]
public function handle(Request $request, Closure $next): Response
{
    $request->merge(['user' => auth()->user()]);
    return $next($request);
}

// 控制器里 $request->input('user')
```

```php [webman]
public function process(Request $request, callable $handler): Response
{
    $request->data = 'some value'; // 挂到请求对象上
    return $handler($request);
}

// 控制器里 return response($request->data);
```

:::

来源：[Laravel 请求](https://laravel.com/php/docs/requests#accessing-the-request) · [webman 中间件向控制器传参](https://www.workerman.net/doc/webman/middleware.html#%E4%B8%AD%E9%97%B4%E4%BB%B6%E5%90%91%E6%8E%A7%E5%88%B6%E5%99%A8%E4%BC%A0%E5%8F%82)

## 4. 会话读写 {#session}

两家的 session 助手同名，方法名几乎一一对应。
webman 用 `set` 存单值，Laravel 用 `put`；两边都有 `put` 批量存。

::: code-group

```php [Laravel]
// 助手函数
session(['name' => 'tom']);
$value = session('name', 'default');

// 请求对象
$request->session()->put('name', 'tom');
$name = $request->session()->get('name');
$request->session()->forget('name');
$request->session()->flush();
```

```php [webman]
// 助手函数
session(['name' => 'tom']);
$value = session('name', 'default');

// 请求对象
$request->session()->set('name', 'tom');
$request->session()->put(['name' => 'tom', 'age' => 12]);
$name = $request->session()->get('name');
$request->session()->forget('name');
$request->session()->flush();
```

:::

Laravel 的 session 在响应写出前由内核保存。[Laravel Session](https://laravel.com/php/docs/session#storing-session-data)

webman 通过 `$request->session()` 拿到 `Workerman\Protocols\Http\Session` 实例，对象销毁时自动保存；若把 session 对象存进全局变量导致它不销毁，要手动调 `$session->save()`。[webman Session](https://www.workerman.net/doc/webman/session.html#%E4%BE%8B%E5%AD%90)

webman 的 `pull` 取到值并删除，`has` 在值为 null 时返回 false，`exists` 则只看键是否存在。[webman Session](https://www.workerman.net/doc/webman/session.html#%E8%8E%B7%E5%8F%96%E5%B9%B6%E5%88%A0%E9%99%A4session%E6%9F%90%E4%B8%AA%E5%80%BC) · [webman 判断存在](https://www.workerman.net/doc/webman/session.html#%E5%88%A4%E6%96%AD%E5%AF%B9%E5%BA%94session%E6%95%B0%E6%8D%AE%E6%98%AF%E5%90%A6%E5%AD%98%E5%9C%A8)

### 4.1 配置 {#session-config}

两家的 session 配置文件都叫 `config/session.php`，但驱动名不同。

| | Laravel | webman |
| --- | --- | --- |
| 默认驱动 | `file` | `file` |
| 存储类 | driver 名 | `FileSessionHandler` / `RedisSessionHandler` / `RedisClusterSessionHandler` |
| cookie 名 | `SESSION` | `PHPSID` |
| 过期 | 由驱动与 cookie 配置决定 | `lifetime`，默认 7 天 |
| httpOnly | 可配 | 默认 true |

来源：[Laravel Session 配置](https://laravel.com/php/docs/session#session-configuration) · [webman Session 配置](https://www.workerman.net/doc/webman/session.html#%E9%85%8D%E7%BD%AE%E6%96%87%E4%BB%B6)

::: code-group

```php [Laravel]
// config/session.php（节选）
return [
    'driver' => env('SESSION_DRIVER', 'file'),
    'lifetime' => env('SESSION_LIFETIME', 120),
    'http_only' => true,
    'same_site' => 'lax',
];
```

```php [webman]
// config/session.php（节选）
use Webman\Session\FileSessionHandler;

return [
    'handler' => FileSessionHandler::class,
    'type' => 'file',
    'session_name' => 'PHPSID',
    'lifetime' => 7 * 24 * 60 * 60,
    'http_only' => true,
    'gc_probability' => [1, 1000],
];
```

:::

webman 的 `same_site` 可选 `strict` / `lax` / `none`，用于防 CSRF 与用户追踪。[webman Session 配置](https://www.workerman.net/doc/webman/session.html#%E9%85%8D%E7%BD%AE%E6%96%87%E4%BB%B6)

webman 不建议在 session 里直接存类的实例对象，尤其来源不可控的实例，反序列化时有风险。[webman 安全相关](https://www.workerman.net/doc/webman/session.html#%E5%AE%89%E5%85%A8%E7%9B%B8%E5%85%B3)
