# HTTP 入口（HTTP Entry）

## 0. 一句话结论

Laravel 把路由写在 `routes/`，控制器继承基类，请求与响应由内核和 facade 包装；webman 把路由写在 `config/route.php`，控制器是普通类，请求与响应由 `support\` 助手函数生成。
两者的「入口 → 路由 → 控制器 → 响应」骨架相同，落点与写法不同。

| 维度 | Laravel | webman |
| --- | --- | --- |
| 路由落点 | `routes/web.php`、`routes/api.php` | `config/route.php` |
| 默认路由 | 无，须显式定义 | `/{控制器}/{动作}`，按目录映射 |
| 路由 API | `Route::get` facade | `Route::any` / `Route::get`，`support\Route` |
| 控制器 | 继承 `Controller`，`app/Http/Controllers/` | 普通类，`app/controller/`，后缀 `Controller` |
| 请求对象 | `Illuminate\Http\Request` | `support\Request` |
| 响应助手 | `response()`、`JsonResponse` | `response()`、`json()`、`redirect()` |
| 参数绑定 | 路由模型绑定、依赖注入 | 方法参数自动绑定 + 类型转换 |
| 路由参数 | `{user}` | `{id}`、`{id:\d+}`、`[/{name}]` |

心智锚点：webman 的 `config/route.php` 对应 Laravel 的 `routes/web.php`；webman 的 `support\Request` 对应 Laravel 的 `Illuminate\Http\Request`，取值方法名大多相同。

来源：[Laravel 路由](https://laravel.com/php/docs/routing) · [Laravel 控制器](https://laravel.com/php/docs/controllers) · [webman 路由](https://www.workerman.net/doc/webman/route.html) · [webman 控制器](https://www.workerman.net/doc/webman/controller.html)

## 1. 路由 {#routing}

Laravel 没有默认路由，每条都要在 `routes/` 里声明。
webman 有默认路由规则 `http://127.0.0.1:8787/{控制器}/{动作}`，不写路由也能按目录访问。[webman 默认路由](https://www.workerman.net/doc/webman/route.html#%E9%BB%98%E8%AE%A4%E8%B7%AF%E7%94%B1%E8%A7%84%E5%88%99)

::: code-group

```php [Laravel]
// routes/web.php
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\UserController;

Route::get('/users/{user}', [UserController::class, 'show']);
Route::post('/users', [UserController::class, 'store']);

// 资源路由
Route::resource('photos', PhotoController::class);
```

```php [webman]
// config/route.php
use support\Request;
use Webman\Route;

Route::any('/user/{id}', [app\controller\UserController::class, 'get']);
Route::get('/test', function (Request $request) {
    return response('test');
});

// 资源路由
Route::resource('/test', app\controller\IndexController::class);
```

:::

Laravel 的路由文件路径与分组由框架约定，`web.php` 带 session、CSRF 与 cookie 加密，`api.php` 无状态。[Laravel 路由](https://laravel.com/php/docs/routing)

webman 的路由可以用闭包、类、注解、资源四种写法，注解路由需要 webman-framework >= v2.2.0。[webman 注解路由](https://www.workerman.net/doc/webman/route.html#%E6%B3%A8%E8%A7%A3%E8%B7%AF%E7%94%B1)

不想要默认路由时，webman 在 `config/route.php` 末尾调 `Route::disableDefaultRoute()`。[webman 禁用默认路由](https://www.workerman.net/doc/webman/route.html#%E7%A6%81%E7%94%A8%E9%BB%98%E8%AE%A4%E8%B7%AF%E7%94%B1)

### 1.1 路由参数与正则 {#params}

两家用同样的 `{key}` 占位，webman 额外支持正则约束与可选段。

::: code-group

```php [Laravel]
Route::get('/user/{id}', [UserController::class, 'show'])
    ->whereNumber('id');

Route::get('/user/{name?}', [UserController::class, 'show']);
```

```php [webman]
Route::any('/user/{id:\d+}', function (Request $request, $id) {
    return response($id);
});

// [] 表示可选
Route::any('/user[/{name}]', function (Request $request, $name = null) {
    return response($name ?? 'tom');
});
```

:::

webman 的路由参数从控制器方法的第二个参数开始依次传入，第一个参数固定是 `$request`。[webman 路由参数](https://www.workerman.net/doc/webman/route.html#%E8%B7%AF%E7%94%B1%E5%8F%82%E6%95%B0)

Laravel 的 `whereNumber` 属于路由约束，写法和 webman 的 `{id:\d+}` 不同但目的一致。[Laravel 路由参数](https://laravel.com/php/docs/routing#route-parameters)

### 1.2 URL 生成 {#url}

两家都有 `route()` 助手，按路由名反查 URL。

```php
// Laravel
route('users.show', ['user' => 1]);

// webman
Route::any('/blog/{id}', [BlogController::class, 'view'])->name('blog.view');
route('blog.view', ['id' => 100]); // /blog/100
```

来源：[Laravel URL 生成](https://laravel.com/php/docs/routing#generating-urls) · [webman URL 生成](https://www.workerman.net/doc/webman/route.html#url%E7%94%9F%E6%88%90)

## 2. 控制器 {#controller}

Laravel 控制器继承 `Controller`，放在 `app/Http/Controllers/`。
webman 控制器是普通类，放在 `app/controller/`，类名默认带 `Controller` 后缀。[Laravel 控制器](https://laravel.com/php/docs/controllers) · [webman 控制器](https://www.workerman.net/doc/webman/controller.html)

::: code-group

```php [Laravel]
namespace App\Http\Controllers;

class UserController extends Controller
{
    public function show(Request $request, User $user): Response
    {
        return response()->view('users.show', compact('user'));
    }
}
```

```php [webman]
namespace app\controller;

use support\Request;

class UserController
{
    public function index(Request $request)
    {
        return response('hello index');
    }

    public function hello(Request $request)
    {
        return response('hello webman');
    }
}
```

:::

webman 的控制器后缀由 `config/app.php` 的 `controller_suffix` 决定，默认 `Controller`；设为空则类名不带后缀。官方建议保留后缀，避免与模型类名冲突。[webman 控制器后缀](https://www.workerman.net/doc/webman/controller.html#%E6%8E%A7%E5%88%B6%E5%99%A8%E5%90%8E%E7%BC%80)

Laravel 支持控制器作为 invokable 单方法类，webman 用默认路由的 `{动作}` 段映射到对应方法。[Laravel 控制器](https://laravel.com/php/docs/controllers#single-action-controllers) · [webman 默认路由](https://www.workerman.net/doc/webman/route.html#%E9%BB%98%E8%AE%A4%E8%B7%AF%E7%94%B1%E8%A7%84%E5%88%99)

### 2.1 参数绑定 {#binding}

两家都支持把输入直接绑到方法参数，但机制不同。

Laravel 是依赖注入与路由模型绑定：类型提示 `User $user` 会按路由参数查库。
webman 是按名字从路由参数、GET、POST 取值，再按声明类型转换，优先级为路由参数 > GET > POST。[webman 控制器参数绑定](https://www.workerman.net/doc/webman/controller.html#%E6%8E%A7%E5%88%B6%E5%99%A8%E5%8F%82%E6%95%B0%E7%BB%91%E5%AE%9A)

::: code-group

```php [Laravel]
// 路由：/users/{user}
public function show(User $user): Response
{
    // $user 已按路由参数查好
    return response()->json($user);
}
```

```php [webman]
// 路由：/user/{name}/{age}
public function create(string $name, int $age = 18): Response
{
    // 按参数名取值并转成声明的类型
    return json(['name' => $name, 'age' => $age]);
}
```

:::

webman 传入的值无法转成声明类型时抛 `support\exception\InputTypeException`。[webman 控制器参数绑定](https://www.workerman.net/doc/webman/controller.html#%E6%8E%A7%E5%88%B6%E5%99%A8%E5%8F%82%E6%95%B0%E7%BB%91%E5%AE%9A)

## 3. 请求 {#request}

Laravel 的请求是 `Illuminate\Http\Request` 对象，webman 是 `support\Request`。
两者都由框架自动注入到方法第一个参数，取值方法名大多一致。

::: code-group

```php [Laravel]
public function store(Request $request): Response
{
    $name = $request->input('name', 'tom');
    $all = $request->all();
    $only = $request->only(['name', 'email']);
    $header = $request->header('X-Token');
    return response()->json($all);
}
```

```php [webman]
public function store(Request $request): Response
{
    $name = $request->input('name', 'tom');
    $all = $request->all();
    $only = $request->only(['name', 'email']);
    $header = $request->header('x-token'); // key 全小写
    return json($all);
}
```

:::

webman 的 `header()` 返回的所有 key 都是小写，取值时要用小写名。[webman 获取 header](https://www.workerman.net/doc/webman/request.html#%E8%8E%B7%E5%8F%96header)

webman 另有 `get()` / `post()` 分开取参数，原始包体用 `rawBody()`，类似 FPM 下的 `php://input`。[webman 获取请求参数](https://www.workerman.net/doc/webman/request.html#%E8%8E%B7%E5%BE%97%E8%AF%B7%E6%B1%82%E5%8F%82%E6%95%B0get) · [webman 原始包体](https://www.workerman.net/doc/webman/request.html#%E8%8E%B7%E5%BE%97%E5%8E%9F%E5%A7%8B%E8%AF%B7%E6%B1%82post%E5%8C%85%E4%BD%93)

Laravel 的请求方法见 [Laravel 请求](https://laravel.com/php/docs/requests)。

### 3.1 文件上传 {#upload}

两家都从 `$request->file()` 取上传文件。

webman 返回 `webman\Http\UploadFile` 实例数组，该类继承 `SplFileInfo`，用 `move()` 保存，不支持 `move_uploaded_file()`。[webman 获取上传文件](https://www.workerman.net/doc/webman/request.html#%E8%8E%B7%E5%8F%96%E4%B8%8A%E4%BC%A0%E6%96%87%E4%BB%B6)

上传大小受 `config/server.php` 的 `max_package_size` 限制，默认 10M。[webman 配置文件](https://www.workerman.net/doc/webman/config.html#server.php)

## 4. 响应 {#response}

两家用同名的 `response()` 助手，webman 额外提供 `json()`、`xml()`、`redirect()`、`view()` 等快捷函数。

::: code-group

```php [Laravel]
public function show(): Response
{
    return response()
        ->view('users.show', ['name' => 'tom'])
        ->header('X-Header-One', 'value')
        ->cookie('foo', 'bar');
}

public function data(): JsonResponse
{
    return response()->json(['code' => 0]);
}
```

```php [webman]
public function show(Request $request): Response
{
    return response('hello webman')
        ->header('Content-Type', 'text/plain')
        ->cookie('foo', 'bar');
}

public function data(): Response
{
    return json(['code' => 0, 'msg' => 'ok']);
}
```

:::

webman 的响应是 `support\Response` 对象，`response()` 的第二、三个参数是状态码与头数组。[webman 响应](https://www.workerman.net/doc/webman/response.html#%E8%BF%94%E5%9B%9E%E4%B8%80%E4%B8%AA%E4%BB%BB%E6%84%8F%E5%93%8D%E5%BA%94)

webman 的 `response()->file()` 支持大文件分段发送，按客户端接收速度读取，非阻塞，不挤占其它请求。[webman 返回文件流](https://www.workerman.net/doc/webman/response.html#%E8%BF%94%E5%9B%9E%E6%96%87%E4%BB%B6%E6%B5%81)

Laravel 的响应构造与 `JsonResponse` 见 [Laravel 响应](https://laravel.com/php/docs/responses)。

## 5. 回退与 404 {#fallback}

两家都能自定义路由未命中时的行为。

Laravel 用 fallback 路由，webman 用 `Route::fallback()`。

```php
// Laravel
Route::fallback(function () {
    return response()->view('404', status: 404);
});

// webman
Route::fallback(function () {
    return json(['code' => 404, 'msg' => '404 not found']);
});
```

来源：[Laravel 路由 fallback](https://laravel.com/php/docs/routing#fallback-routes) · [webman 处理 404](https://www.workerman.net/doc/webman/route.html#%E5%A4%84%E7%90%86404)
