# 多语言（Translation）

## 0. 一句话结论

PHP 提供完整的本地化系统。
Go 与 Rust 的官方文档没有独立的翻译或本地化章节。
它们只有 `str.Plural` 这类英语字符串工具，不承担翻译职责。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 语言文件 | `lang/{locale}/*.php` 或 `lang/{locale}.json` | 官方文档未提供 | 官方文档未提供 |
| 初始化 | `lang:publish` 发布内置语言文件 | 无对应命令 | 无对应命令 |
| 默认语言 | `config/app.php` 的 `locale`，来自 `APP_LOCALE` | 无对应配置 | 无对应配置 |
| 回退语言 | `APP_FALLBACK_LOCALE` | 无对应配置 | 无对应配置 |
| 运行时切换 | `App::setLocale()` | 无对应 API | 无对应 API |
| 取字符串 | `__('messages.welcome')` | 无对应 API | 无对应 API |
| 占位符 | `:name` / `:NAME` / `:Name` | 无对应 API | 无对应 API |
| 复数 | `trans_choice()` 用竖线分隔候选译文 | `str.Plural` 仅英语名词复数 | `.plural()` 仅英语名词复数 |
| 覆盖包语言 | `lang/vendor/{package}/{locale}` | 无对应机制 | 无对应机制 |

心智锚点：
PHP 把翻译当成「按 locale 查表」，key 可以是短名，也可以是原文。
Go 与 Rust 目前把这件事留给应用层自己实现。
唯一容易混淆的是复数：`str.Plural("comment", 3)` 只把单词变成 `comments`，不产出任何译文。

来源：[PHP 本地化](https://laravel.com/php/docs/localization) · [Go 字符串与数字](https://laravel.com/go/docs/strings#plurals) · [Rust 字符串](https://laravel.com/rust/docs/strings#plurals)

## 1. 语言文件放哪 {#translation-files}

PHP 有两种组织方式。
短 key 用 `lang/{locale}/` 下的 PHP 数组，适合框架内置消息这类固定条目。
原文当 key 用 `lang/{locale}.json`，适合条目多、原文即标识的场景。

::: code-group

```php [PHP]
// 短 key：lang/en/messages.php
return [
    'welcome' => 'Welcome to our application!',
];

// 原文当 key：lang/es.json
{
    "I love programming.": "Me encanta programar."
}
```

```go [Go]
// Go 官方文档未提供翻译文件或本地化 API。
// str 包只处理字符串形状，不读取语言文件。
```

```rust [Rust]
// Rust 官方文档未提供翻译文件或本地化 API。
// Str trait 只处理字符串形状，不读取语言文件。
```

:::

默认骨架不含 `lang` 目录。
用 `lang:publish` 发布 Laravel 内置语言文件后再改。

```bash
php artisan lang:publish
```

地区变体按 ISO 15897 命名，例如英式英语用 `en_GB`，不用 `en-gb`。
不要定义与其它语言文件名冲突的 key，例如同时存在 `nl/action.php` 却没有 `nl.json` 时，`__('Action')` 会返回整个 `nl/action.php` 数组。

来源：[PHP 定义翻译字符串](https://laravel.com/php/docs/localization#defining-translation-strings) · [PHP 发布语言文件](https://laravel.com/php/docs/localization#publishing-the-language-files)

## 2. 配置语言与回退 {#translation-locale}

PHP 的默认语言来自 `config/app.php` 的 `locale`，通常由 `APP_LOCALE` 设置。
缺省的条目走回退语言，由 `APP_FALLBACK_LOCALE` 设置。
单个请求可以运行时切换。

::: code-group

```php [PHP]
use Illuminate\Support\Facades\App;

Route::get('/greeting/{locale}', function (string $locale) {
    if (! in_array($locale, ['en', 'es', 'fr'])) {
        abort(400);
    }

    App::setLocale($locale);

    // ...
});

$locale = App::currentLocale();

if (App::isLocale('en')) {
    // ...
}
```

```go [Go]
// Go 官方文档未提供 locale 配置或运行时切换 API。
// 应用需要自己保存当前语言，并自行选择文案来源。
```

```rust [Rust]
// Rust 官方文档未提供 locale 配置或运行时切换 API。
// 应用需要自己保存当前语言，并自行选择文案来源。
```

:::

PHP 的复数器还能切换语言，影响 Eloquent 等框架内部把单数转复数的规则。
支持 `french`、`norwegian-bokmal`、`portuguese`、`spanish`、`turkish`。
自定义复数器语言后，要给模型的表名做显式定义。

```php
use Illuminate\Support\Pluralizer;

public function boot(): void
{
    Pluralizer::useLanguage('spanish');
}
```

来源：[PHP 配置语言](https://laravel.com/php/docs/localization#configuring-the-locale) · [PHP 复数器语言](https://laravel.com/php/docs/localization#pluralization-language)

## 3. 取字符串 {#translation-get}

`__` 找不到 key 时返回 key 本身，不会抛异常。
短 key 用点语法，原文 key 直接传原文。
Blade 里通过 echo 语法输出。

::: code-group

```php [PHP]
echo __('messages.welcome');
echo __('I love programming.');

// Blade
// {{ __('messages.welcome') }}
```

```go [Go]
// Go 官方文档未提供翻译取值 API。
// 语言选择、key 查找与回退都需应用自行实现。
```

```rust [Rust]
// Rust 官方文档未提供翻译取值 API。
// 语言选择、key 查找与回退都需应用自行实现。
```

:::

来源：[PHP 取翻译字符串](https://laravel.com/php/docs/localization#retrieving-translation-strings)

## 4. 占位符替换 {#translation-placeholders}

占位符以 `:` 开头。
全大写让替换值也全大写，首字母大写让替换值首字母大写。
传对象时会调 `__toString`，第三方类无法改时可用 `Lang::stringable()` 注册格式化器。

::: code-group

```php [PHP]
// lang/en/messages.php
'welcome' => 'Welcome, :name',
'hello'   => 'Hello, :NAME',
'bye'     => 'Goodbye, :Name',

echo __('messages.welcome', ['name' => 'dayle']);
// Welcome, dayle
// Hello, DAYLE
// Goodbye, Dayle

use Illuminate\Support\Facades\Lang;

public function boot(): void
{
    Lang::stringable(function (Money $money) {
        return $money->formatTo('en_GB');
    });
}
```

```go [Go]
// Go 官方文档未提供翻译占位符 API。
// fmt.Sprintf 可格式化文本，但不按 locale 查表。
```

```rust [Rust]
// Rust 官方文档未提供翻译占位符 API。
// format! 可格式化文本，但不按 locale 查表。
```

:::

来源：[PHP 替换翻译字符串参数](https://laravel.com/php/docs/localization#replacing-parameters-in-translation-strings)

## 5. 复数 {#translation-pluralization}

这是三家表面最相似、但职责完全不同的地方。
PHP 的复数属于翻译：一条字符串按数量选不同译文，用 `|` 分隔，由 `trans_choice()` 取值。
Go 与 Rust 的 `Plural` / `plural` 属于字符串工具：只把英文名词变单复数，不产出译文。

| 场景 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 定义 | `'apples' => 'one apple\|many apples'` | 无译文规则 | 无译文规则 |
| 取值 | `trans_choice('messages.apples', 10)` | `str.Plural("comment", n)` | `"comment".plural()` |
| 区间 | `{0}…[1,19]…[20,*]…` | 无 | 无 |
| 计数占位符 | `:count` | 无 | 无 |
| 规则语言 | 可切复数器语言 | 固定英语 | 固定英语 |

::: code-group

```php [PHP]
// lang/en/messages.php
'apples'     => 'There is one apple|There are many apples',
'range'      => '{0} There are none|[1,19] There are some|[20,*] There are many',
'minutes'    => '{1} :value minute ago|[2,*] :value minutes ago',
'with_count' => '{0} There are none|{1} There is one|[2,*] There are :count',

echo trans_choice('messages.apples', 10);
echo trans_choice('time.minutes_ago', 5, ['value' => 5]);
```

```go [Go]
import "go.laravel.com/str"

// 只按英语规则选单词形状，返回 comment 或 comments。
// 不查语言文件，也不产出译文。
summary := fmt.Sprintf("%d %s", len(comments), str.Plural("comment", len(comments)))
```

```rust [Rust]
use laravel::prelude::*;

// 只按英语规则选单词形状，返回 comment 或 comments。
// 不查语言文件，也不产出译文。
let table = "BlogPost".snake().plural(); // blog_posts
```

:::

来源：[PHP 复数](https://laravel.com/php/docs/localization#pluralization) · [Go Plurals](https://laravel.com/go/docs/strings#plurals) · [Rust Plurals](https://laravel.com/rust/docs/strings#plurals)

## 6. 覆盖扩展包的语言文件 {#translation-overrides}

PHP 扩展包自带语言文件时，不改包源码。
把同名文件放到 `lang/vendor/{package}/{locale}`，只写要覆盖的条目，其余仍从包里取。

::: code-group

```php [PHP]
// lang/vendor/hearthfire/en/messages.php
return [
    'welcome' => 'Welcome to Hearthfire',
];
```

```go [Go]
// Go 官方文档未提供扩展包语言文件覆盖机制。
```

```rust [Rust]
// Rust 官方文档未提供扩展包语言文件覆盖机制。
```

:::

来源：[PHP 覆盖包语言文件](https://laravel.com/php/docs/localization#overriding-package-language-files)

## 7. 迁移要点速查 {#translation-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| PHP 两种语言文件形态 | [§1](#translation-files) |
| locale 与回退语言怎么设 | [§2](#translation-locale) |
| `__()` 的短 key 与原文 key | [§3](#translation-get) |
| 占位符大小写规则 | [§4](#translation-placeholders) |
| `trans_choice` 与 `str.Plural` 不是一回事 | [§5](#translation-pluralization) |
| 包语言文件覆盖 | [§6](#translation-overrides) |
| 视图里输出译文 | [视图模板](./views.md) |
