# 辅助函数与小工具（Helpers）

## 0. 一句话结论

三家都有字符串、数组、日期工具。
差别在调用形态：

- PHP 是全局函数加 Facade 静态方法
- Go 是普通包函数，按包分组
- Rust 是类型上的 trait 方法，靠 prelude 导入

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 字符串入口 | `Str::studly()` | `str.Studly()` | `"x".studly()` |
| 全局函数 | 有，`dd()` / `blank()` / `value()` | 无 | 无 |
| 引入方式 | 全局自动加载 / `use` Facade | `import "go.laravel.com/str"` | `use laravel::prelude::*` |
| 数组点语法 | `Arr::get()` / `data_get()` | 该实现暂无对应能力 | 该实现暂无对应能力 |
| 数字格式化 | `Number::format()` | `number.Format()` | 该实现暂无对应能力 |
| 当前时间 | `now()` 返回 Carbon | `date.Now(ctx)` 返回 `time.Time` | `laravel::now()` 返回 `ZonedDateTime` |
| 随机 ID | `Str::uuid()` / `Str::ulid()` | `str.UUID()` / `str.ULID()` | `str::uuid()` / `str::ulid()` |
| 本机 dump | `dd()` / `dump()` | 该实现暂无对应能力 | 该实现暂无对应能力 |

心智锚点：
PHP 记「函数」。
Go 记「包名点函数」。
Rust 记「值点方法」。
同一个 studly，三家分别是 `Str::studly`、`str.Studly`、`"x".studly()`。
Go 与 Rust 都没有 `/helpers` 这样的总览页，也没有全局 helper 函数。

来源：[PHP 辅助函数](https://laravel.com/php/docs/helpers) · [PHP 字符串](https://laravel.com/php/docs/strings) · [Go 字符串与数字](https://laravel.com/go/docs/strings) · [Go 日期时间](https://laravel.com/go/docs/time) · [Rust 字符串](https://laravel.com/rust/docs/strings) · [Rust 日期时间](https://laravel.com/rust/docs/time) · [Rust Prelude](https://laravel.com/rust/docs/prelude)

## 1. 调用形态：函数、包、trait {#helper-form}

三家把同一类工具放在三种不同位置。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Str;
use Illuminate\Support\Number;

// Facade 静态方法
$slug = Str::slug('My First Post');

// Laravel 全局函数，自动加载
$today = now()->toDateString();

// Number Facade
$price = Number::currency(19.5, 'EUR');
```

```go [Go]
package posts

import (
    "go.laravel.com/number"
    "go.laravel.com/str"
)

// 普通包函数
slug := str.Slug("My First Post")
table := str.Plural(str.Snake("BlogPost"))
views := number.Abbreviate(1_250_000)
```

```rust [Rust]
use laravel::prelude::*;

// trait 方法，导入 prelude 后挂在值上
let slug = "My First Post".slug();
let table = "BlogPost".snake().plural();
```

:::

PHP 的全局 helper 由框架自动加载，不需要 `use`。
Rust 的方法来自 trait，文件没导入 prelude 就编译不过。
编译器报 `snake` 不存在时，先检查文件顶部的 `use`。

来源：[PHP 辅助函数](https://laravel.com/php/docs/helpers) · [Go 字符串与数字](https://laravel.com/go/docs/strings) · [Rust 字符串](https://laravel.com/rust/docs/strings) · [Rust Prelude](https://laravel.com/rust/docs/prelude)

## 2. 字符串 {#helper-string}

### 2.1 大小写与命名转换 {#string-case}

三家的函数名一一对应。
连续大写被当成一个词，所以 `UserID` 转成 `user_id`。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Str;

Str::studly('foo_bar');         // FooBar
Str::camel('foo_bar');          // fooBar
Str::snake('fooBar');           // foo_bar
Str::kebab('fooBar');           // foo-bar
Str::headline('EmailNotificationSent'); // Email Notification Sent
Str::slug('Hello World!');      // hello-world
```

```go [Go]
package demo

import "go.laravel.com/str"

str.Studly("blog_post")   // BlogPost
str.Camel("blog_post")    // blogPost
str.Snake("UserID")       // user_id
str.Kebab("BlogPost")     // blog-post
str.Headline("EmailNotificationSent") // Email Notification Sent
str.Slug("Hello World!")  // hello-world
```

```rust [Rust]
use laravel::prelude::*;

"foo_bar".studly();                    // FooBar
"foo_bar".camel();                     // fooBar
"UserID".snake();                      // user_id
"BlogPost".kebab();                    // blog-post
"EmailNotificationSent".headline();    // Email Notification Sent
"Hello World!".slug();                 // hello-world
```

:::

slug 默认保留重音字母。
要先转 ASCII，PHP 用 `Str::ascii()`，Go 用 `str.ASCII()`，Rust 用 `.ascii()`。

来源：[PHP 字符串](https://laravel.com/php/docs/strings) · [Go 字符串](https://laravel.com/go/docs/strings#case) · [Rust 字符串](https://laravel.com/rust/docs/strings#case)

### 2.2 截断、复数与掩码 {#string-truncate}

长度按 Unicode 字符算，不按字节算。
`"这是一段中文".take(2)` 得到 `"这是"`。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Str;

Str::limit('The quick brown fox jumps over the lazy dog', 20);
// The quick brown fox...

Str::words('Perfectly balanced, as all things should be.', 3);
// Perfectly balanced, as...

Str::plural('photo');       // photos
Str::singular('people');    // person
Str::mask('4242424242424242', '*', 0, -4);
// ************4242
```

```go [Go]
package demo

import (
    "fmt"
    "go.laravel.com/str"
)

str.Limit("The quick brown fox", 9)   // The quick...
str.Words("Perfectly balanced, as all things should be.", 3)
// Perfectly balanced, as...
str.Plural("photo")                   // photos
str.Singular("people")                // person
str.Mask("4242424242424242", '*', 0, -4)
// ************4242

summary := fmt.Sprintf("%d %s", 3, str.Plural("comment", 3))
```

```rust [Rust]
use laravel::prelude::*;

"The quick brown fox".limit(9);    // The quick...
"Perfectly balanced, as all things should be.".words(3);
// Perfectly balanced, as...
"photo".plural();                  // photos
"people".singular();               // person
"4242424242424242".mask('*', ..12);
// ************4242
```

:::

Go 的 `str.Plural` 多接一个数量参数时，数量为一返回单数，其余返回复数。
Rust 的 `mask` 收的是字符范围，Go 的 `Mask` 收的是起点加长度。

来源：[PHP 字符串](https://laravel.com/php/docs/strings) · [Go 字符串](https://laravel.com/go/docs/strings#shortening-and-wrapping) · [Rust 字符串](https://laravel.com/rust/docs/strings#shortening-and-wrapping)

### 2.3 随机字符串与 ID {#string-random}

三家都从系统安全随机源取值。
UUID7 与 ULID 把时间戳放在开头，能按时间排序，适合做主键。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Str;

$token = Str::random(40);
$password = Str::password(16);
$id = Str::uuid();
$ordered = Str::uuid7();
$ulid = Str::ulid();
```

```go [Go]
package demo

import "go.laravel.com/str"

token := str.Random(40)
password := str.Password(16)
id := str.UUID()
ordered := str.UUID7()
ulid := str.ULID()
```

```rust [Rust]
use laravel::str::{self, Ulid, Uuid};

let token: String = str::random(40);
let password: String = str::password(16);
let id: Uuid = str::uuid();
let ordered: Uuid = str::uuid7();
let ulid: Ulid = str::ulid();
```

:::

PHP 与 Go 的这几个函数都返回字符串。
Rust 的 `uuid`、`uuid7`、`ulid` 返回带类型的 `Uuid` / `Ulid`，要字符串时调 `.to_string()`。
Rust 模型用 `Uuid` 或 `Ulid` 主键时会自动生成 ID。

来源：[PHP 字符串](https://laravel.com/php/docs/strings) · [Go 字符串](https://laravel.com/go/docs/strings#random-strings-and-identifiers) · [Rust 字符串](https://laravel.com/rust/docs/strings#random-strings-and-identifiers)

## 3. 数组取值 {#helper-array}

只有 PHP 提供点语法取嵌套值。
Go 与 Rust 的框架没有对应 helper，直接用语言自带的 map 索引。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Arr;

$array = ['products' => ['desk' => ['price' => 100]]];

Arr::get($array, 'products.desk.price');          // 100
Arr::get($array, 'products.desk.discount', 0);    // 0

$data = ['product-one' => ['name' => 'Desk 1']];
data_get($data, '*.name');                        // ['Desk 1']
```

```go [Go]
package demo

// 框架未提供点语法取值 helper
// 用标准库的 map 索引，自己处理缺 key
m := map[string]map[string]int{"products": {"desk": 100}}

price, ok := m["products"]["desk"]
if !ok {
    price = 0
}
```

```rust [Rust]
// 框架未提供点语法取值 helper
// 用标准库的 HashMap 索引，自己处理缺 key
use std::collections::HashMap;

let mut products = HashMap::new();
products.insert("desk", 100);

let price = products.get("desk").copied().unwrap_or(0);
```

:::

PHP 的 `data_get` 还支持 `*` 通配符与 `{first}` / `{last}` 占位符。

来源：[PHP 辅助函数](https://laravel.com/php/docs/helpers)

## 4. 数字格式化 {#helper-number}

PHP 与 Go 提供数字格式化工具。
Rust 的官方文档暂无对应的数字 helper 页。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Number;

Number::format(1234567);       // 1,234,567
Number::abbreviate(1_250_000); // 1.3M
Number::fileSize(1536);        // 1.5 KB
Number::percentage(87.25, 1);  // 87.3%
Number::ordinal(22);           // 22nd
Number::currency(19.5, 'EUR'); // €19.50
```

```go [Go]
package demo

import "go.laravel.com/number"

number.Format(1234567)       // 1,234,567
number.Abbreviate(1_250_000) // 1.3M
number.FileSize(1536)        // 1.5 KB
number.Percentage(87.25, 1)  // 87.3%
number.Ordinal(22)           // 22nd
number.Cents(199950, "USD")  // $1,999.50
```

```rust [Rust]
// 该实现暂无对应能力
// Rust 官方文档没有 number helper 页
// 数字格式化交给 std 或第三方 crate
```

:::

两家都接受任意整型或浮点型，不必先转换模型里的 `int64`。
金额用整数分存储，`number.Cents` 负责除以 100 并加货币符号。

来源：[Go 字符串与数字](https://laravel.com/go/docs/strings#numbers) · [PHP 辅助函数](https://laravel.com/php/docs/helpers)

## 5. 日期与时间 {#helper-date}

### 5.1 当前时间与格式化 {#date-now}

必须走框架入口取当前时间，测试才能移动时钟。
PHP 的 `now()` 返回 Carbon。
Go 的 `date.Now` 要传 context。
Rust 的 `laravel::now()` 是全局函数。

::: code-group

```php [PHP]
<?php

$now = now();

$now->year();                       // 2026
$now->toDateString();               // 2026-10-05
$now->format('F j, Y');             // October 5, 2026
$now->format('M j, H:i');           // Oct 5, 14:30
```

```go [Go]
package demo

import (
    "time"
    "go.laravel.com/date"
)

func Show(r *web.Request) string {
    now := date.Now(r)

    _ = now.Year()
    _ = now.Format("January 2, 2006")
    _ = now.Format("Jan 2, 15:04")
    _ = now.Format(time.DateOnly)
    return now.Format("Monday, 3:04 PM")
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::time::Dates;

let now = laravel::now();

now.year();               // 2026
now.date();               // 2026-10-05
now.format("%B %-d, %Y"); // October 5, 2026
now.format("%b %-d, %H:%M"); // Oct 5, 14:30
```

:::

Go 没有应用级时区设置。
Rust 的时钟与测试时间旅行都用 UTC。
要显示用户本地时间，Go 用 `In`，Rust 用 `in_tz`。

来源：[Go 日期时间](https://laravel.com/go/docs/time) · [Rust 日期时间](https://laravel.com/rust/docs/time) · [PHP 辅助函数](https://laravel.com/php/docs/helpers)

### 5.2 运算与相对时间 {#date-math}

三家的日期运算都是不可变的，返回新值。

::: code-group

```php [PHP]
<?php

now()->plus(minutes: 5);
now()->plus(hours: 8);
now()->plus(weeks: 4);
now()->minus(minutes: 5);

// Carbon 的相对描述
now()->subMinutes(3)->diffForHumans(); // 3 minutes ago
```

```go [Go]
package demo

import (
    "time"
    "go.laravel.com/date"
)

func Ping(r *web.Request) {
    now := date.Now(r)

    _ = now.Add(2*time.Hour + 30*time.Minute)
    _ = now.AddDate(0, 0, 7)
    _ = date.AddMonths(now, 1)
    _ = date.StartOfDay(now)
    _ = date.ForHumans(r, now.Add(-3*time.Minute))
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::time::{Dates, ToSpan};

let now = laravel::now();

now.plus(1.week());
now.minus(3.days());
now.plus(2.hours().minutes(30));
now.plus(1.month());   // 1 月 31 日加一个月落在 2 月末

now.start_of_day()?;
now.for_humans();
```

:::

跨月加减时，Go 的 `date.AddMonths` 与 Rust 的 `plus(1.month())` 都会停在短月最后一天。
Go 的原生 `AddDate` 会溢出到三月。

来源：[Go 日期时间](https://laravel.com/go/docs/time) · [Rust 日期时间](https://laravel.com/rust/docs/time) · [PHP 辅助函数](https://laravel.com/php/docs/helpers)

## 6. 全局小工具与本机 dump {#helper-misc}

PHP 有一批全局小函数。
Go 与 Rust 没有对应入口。

::: code-group

```php [PHP]
<?php

blank('');        // true
blank(0);         // false
filled(0);        // true

$result = value(function (string $name) {
    return $name;
}, 'Taylor');     // Taylor

$user = tap(User::first(), function (User $user) {
    $user->name = 'Taylor';
    $user->save();
});

return optional($user->address)->street;

dump($value);
dd($value);       // dump 后停止脚本
```

```go [Go]
package demo

// 该实现暂无对应能力
// 没有 blank / tap / value / dd 全局函数
// 判空用 err != nil 或零值判断
// dump 用日志，见日志章节
```

```rust [Rust]
// 该实现暂无对应能力
// 没有 blank / tap / value / dd 全局函数
// 判空用 Option / Result
// dump 用 dbg! 或 tracing
```

:::

PHP 的 `report($e)` 也是全局函数，用于上报异常但继续请求，见错误处理章节。

来源：[PHP 辅助函数](https://laravel.com/php/docs/helpers)

## 7. 迁移要点速查 {#helpers-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 全局函数改成包函数或 trait 方法 | [§1](#helper-form) |
| 大小写与 slug 三家函数名对照 | [§2.1](#string-case) |
| 截断按 Unicode 字符算 | [§2.2](#string-truncate) |
| 随机 ID 的类型差异 | [§2.3](#string-random) |
| 点语法数组取值只有 PHP 有 | [§3](#helper-array) |
| Rust 无数字 helper 页 | [§4](#helper-number) |
| 取当前时间必须走框架入口 | [§5.1](#date-now) |
| 月份运算停在短月末 | [§5.2](#date-math) |
| `dd` / `tap` / `blank` 无对应能力 | [§6](#helper-misc) |
