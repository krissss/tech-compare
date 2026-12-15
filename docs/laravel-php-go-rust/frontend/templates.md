# 模板（Templates）

## 0. 一句话结论

模板决定数据在页面里怎么显示、怎么复用。

PHP 用 Blade，Go 用标准库 `html/template`，Rust 用 MiniJinja 的 Jinja 语法。

视图文件怎么放、数据怎么传见[视图（Views）](./views.md)；本篇只讲模板语言本身。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 引擎 | Blade，编译成 PHP | `html/template` | MiniJinja |
| 输出变量 | Blade 标签 | 动作标签 | Jinja 标签 |
| 条件 | 指令式 | 动作式 | 标签式 |
| 循环 | 指令式 | 动作式 | 标签式 |
| 布局 | `@extends` 与 `@section` | `define` 与 `template` | `extends` 与 `block` |
| 子视图 | `@include` | `template` 动作 | `include` |
| 未转义输出 | Blade 未转义标签 | 无直接语法 | 无直接语法 |
| 原始 HTML 包装 | `HtmlString` | `template.HTML` | `Html::raw` |
| 自定义逻辑 | Blade directive / component | `ViewFuncs` | `add_filter` / `add_function` |

心智锚点：
三家都默认转义输出，原始 HTML 必须显式标记。

布局与包含的语法不同，但思路一致：共享外壳，子视图只填差异区域。

来源：[PHP Blade](https://laravel.com/php/docs/blade) · [Go 模板](https://laravel.com/go/docs/templates) · [Rust 模板](https://laravel.com/rust/docs/templates)

## 1. 模板语法与转义 {#syntax}

Blade 是编译成 PHP 的模板语言。
Go 用标准库 `html/template`。
Rust 用 Jinja 语法的 MiniJinja。
三家都会按输出位置自动转义。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 输出变量 | 双花括号 | 双花括号加点号 | 双花括号 |
| 条件 | 指令式 `if` | 动作式 `if` | 标签式 `if` |
| 循环 | 指令式 `foreach` | 动作式 `range` | 标签式 `for` |
| 布局继承 | section 与 yield | `define` 与 `template` | `extends` 与 `block` |
| 子视图 | `@include` 系列 | `template` 动作 | 见 templates guide |
| 循环状态 | `$loop` | 无对应 | 见 templates guide |
| 原生代码 | `@php` | 无对应 | 见 templates guide |

三家条件与循环各写一遍。

::: code-group

```php [PHP]
@if (count($records) === 1)
    I have one record!
@elseif (count($records) > 1)
    I have multiple records!
@else
    I don't have any records!
@endif

@foreach ($users as $user)
    @if ($loop->first)
        First.
    @endif
    <li>{{ $user->name }}</li>
@endforeach
```

```go [Go]
{{if .Users}}
    <ul>
        {{range .Users}}
            <li>{{.Name}}</li>
        {{end}}
    </ul>
{{else}}
    <p>No users</p>
{{end}}
```

```rust [Rust]
{% extends "layouts.app" %}

{% block content %}
    <ul>
        {% for user in users %}
            <li>{{ user.name }}</li>
        {% endfor %}
    </ul>
{% endblock %}
```

:::

Go 与 Rust 的视图页只给出部分语法。
完整语法分别见官方 templates guide。
来源：[PHP Blade Directives](https://laravel.com/php/docs/blade#blade-directives) · [Go 视图简介](https://laravel.com/go/docs/views#introduction) · [Rust 视图简介](https://laravel.com/rust/docs/views#introduction)

Blade 还提供了条件属性与一次性渲染。
`@class`、`@style` 处理 class 与 style。
`@checked`、`@selected`、`@disabled` 处理布尔属性。
`@once` 与 `@pushOnce` 避免重复 push 脚本。
来源：[PHP Conditional Classes](https://laravel.com/php/docs/blade#conditional-classes) · [PHP The once Directive](https://laravel.com/php/docs/blade#the-once-directive)

要让前端框架的花括号原样输出，Blade 用 `@` 前缀。
大段 JS 可用 `@verbatim` 包住。
来源：[PHP Blade and JavaScript Frameworks](https://laravel.com/php/docs/blade#blade-and-javascript-frameworks) · [PHP The verbatim Directive](https://laravel.com/php/docs/blade#the-verbatim-directive)

## 2. 原始 HTML 与转义 {#markup}

模板默认转义所有输出。
 handler 拼好的 HTML 会变成字面文本。
要渲染可信 HTML，必须显式标记。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 未转义输出 | Blade 未转义语法 | 无直接语法 | 无直接语法 |
| 包装类型 | `HtmlString` | `template.HTML` | `Html::raw` |
| 传值方式 | 直接放数组 | struct 字段赋值 | `.with_html()` |
| 注入 JSON | `Js::from` | 无对应 | 无对应 |

::: code-group

```php [PHP]
<?php

use Illuminate\Support\HtmlString;

$name = new HtmlString('<strong>Taylor</strong>');

// Blade 模板里用未转义语法输出
// Hello, {!! $name !!}.
```

```go [Go]
package posts

import (
    "html/template"

    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

type ShowPage struct {
    Post models.Post
    Body template.HTML
}

func Show(r *web.Request) *web.Response {
    post, err := model.Find[models.Post](r, 1)
    if err != nil {
        return web.Fail(err)
    }

    return web.View("posts.show", ShowPage{
        Post: post,
        Body: template.HTML(renderMarkdown(post.Body)),
    })
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::view::{Html, View};

use crate::models::Post;

pub async fn show(post: Post) -> View {
    let body = Html::raw(markdown::to_html(&post.body));

    view("posts.show", data! { post }).with_html("body", body)
}
```

:::

Blade 的默认输出会经过 `htmlspecialchars`。
`Js::from` 把 PHP 数组安全地转成前端可用的 JSON。
来源：[PHP Displaying Unescaped Data](https://laravel.com/php/docs/blade#displaying-unescaped-data) · [PHP Rendering JSON](https://laravel.com/php/docs/blade#rendering-json)

绝不把未经转义或净化的用户输入转成原始 HTML。
否则会引入 XSS 攻击。
来源：[Go Passing markup](https://laravel.com/go/docs/views#passing-markup) · [Rust Passing markup](https://laravel.com/rust/docs/views#passing-markup)

## 3. 片段渲染 {#fragments}

页面局部更新时，只渲染视图中的一个命名区域。
这样不用为第二次请求重写一份模板。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 片段声明 | 该实现暂无对应能力 | 标记待渲染区域 | `block` |
| 渲染片段 | 该实现暂无对应能力 | `Fragment` | `.fragment()` |
| 条件片段 | 该实现暂无对应能力 | 由 handler 控制 | `.fragment_if()` |
| 带错误渲染 | 该实现暂无对应能力 | `WithErrors` | 无对应 |

Rust 的命名 block：

```rust
<!-- resources/views/users/index.html -->

{% extends "layouts.app" %}

{% block content %}
    <form method="GET" action="/users">
        <input type="search" name="q">
        <button type="submit">Search</button>
    </form>

    <ul id="results">
        {% block results %}
            {% for user in users %}
                <li>{{ user.name }}</li>
            {% endfor %}
        {% endblock %}
    </ul>
{% endblock %}
```

::: code-group

```php [PHP]
// 该实现暂无对应能力
// Blade 官方文档未列出片段渲染 API
```

```go [Go]
package posts

import (
    "net/http"

    "go.laravel.com/web"
)

func Store(r *web.Request) *web.Response {
    // 表单校验失败时把片段送回 htmx
    return web.View("posts.create", nil).
        Fragment("form").
        WithStatus(http.StatusUnprocessableEntity)
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::view::View;

use crate::models::User;

#[laravel::query]
pub struct Search {
    #[default]
    q: String,
    fragment: Option<String>,
}

pub async fn index(Query(search): Query<Search>) -> laravel::Result<View> {
    let users = User::query()
        .filter(User::name.contains(&search.q))
        .get()
        .await?;

    let partial = search.fragment.as_deref() == Some("results");

    Ok(view("users.index", data! { users }).fragment_if(partial, "results"))
}
```

:::

Rust 的 `.fragment("results")` 无条件只渲染该 block。
`.fragment_if(cond, "results")` 让同一个 handler 同时服务完整页和局部请求。
请求带 `fragment=results` 时只返回 `results` block。
来源：[Go 片段渲染](https://laravel.com/go/docs/views#rendering-fragments) · [Rust 片段渲染](https://laravel.com/rust/docs/views#rendering-fragments)

## 4. 布局与包含 {#template-layout}

三家都把页头、导航、页脚提成布局，子视图只覆盖命名区域。

被包含的模板默认继承当前模板的变量；需要额外变量时显式传入。

::: code-group

```php [PHP]
<!-- resources/views/layouts/app.blade.php -->
<html>
<body>
    @yield('content')
</body>
</html>

<!-- 子视图 -->
@extends('layouts.app')

@section('content')
    @include('partials.nav')
@endsection
```

```go [Go]
<!-- resources/views/layout.html -->
{{block "content" .}}{{end}}

<!-- users/index.html -->
{{template "layout" .}}

{{define "content"}}
    {{template "posts.card" (dict "Post" .)}}
{{end}}
```

```rust [Rust]
<!-- resources/views/layouts/app.html -->
{% block content %}{% endblock %}

<!-- resources/views/users/index.html -->
{% extends "layouts.app" %}

{% block content %}
    {% include "partials.nav" %}
{% endblock %}
```

:::

Rust 的子块不覆盖时保留布局默认内容，要追加时用 Jinja 的 super 函数。

来源：[Go 布局](https://laravel.com/go/docs/templates#layouts) · [Rust 布局](https://laravel.com/rust/docs/templates#layouts)

## 5. 自定义函数与过滤器 {#template-functions}

模板里不适合写业务逻辑。

格式化与派生值放到 PHP 的 directive / component、Go 的 `ViewFuncs`、Rust 的 MiniJinja filter。

::: code-group

```php [PHP]
use Illuminate\Support\Facades\Blade;

public function boot(): void
{
    Blade::directive('money', function ($expression) {
        return "<?php echo number_format($expression / 100, 2); ?>";
    });
}

// 模板里用 @money($order->total_cents)
```

```go [Go]
// bootstrap/app.go
ViewFuncs: func(ctx context.Context) template.FuncMap {
    return template.FuncMap{
        "statusLabel": orders.StatusLabel,
        "plural":      str.Plural,
    }
},

// 模板里用 {{statusLabel .Status}}
```

```rust [Rust]
Application::configure().with_views(|views, _| {
    views.minijinja(|environment| {
        environment.add_filter("money", |cents: i64| {
            format!("${}.{:02}", cents / 100, cents % 100)
        });
    });
});

// 模板里用 {{ order.total|money }}
```

:::

来源：[Go 自定义函数](https://laravel.com/go/docs/templates#functions-of-your-own) · [Rust 自定义过滤器](https://laravel.com/rust/docs/templates#custom-filters-and-functions)
