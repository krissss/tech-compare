# 验证（Validation）

## 0. 一句话结论

三家都在 handler 执行前把请求输入收敛成一个带类型的值。
PHP 在运行时拼规则数组。
Go 与 Rust 把规则挂在结构体字段上，先过字段类型，再过规则。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 规则定义处 | `rules()` 或 `validate()` 的字符串数组 | 结构体 `Rules()` 方法里的 `rule.Field` | `#[validate(...)]` 字段属性 |
| 输入载体 | `Request` 隐式携带 | `json` tag 结构体 | `#[laravel::input]` 结构体 |
| 触发点 | Form Request 类型提示自动触发 | handler 里 `r.Validate[T]()` | handler 最后参数 `Valid<T>` |
| 失败返回 | 抛 `ValidationException` | 返回 `error` 给 `web.Fail` | handler 不执行，框架直接响应 |
| 类型检查 | `'string'` / `'integer'` 规则 | 字段类型本身检查 | 字段类型本身检查 |
| 拼错字段名 | 运行期才发现 | 编译期报错 | 编译期报错 |
| 授权 | `authorize()` 方法 | `Authorize` 方法 | `authorize` 或 `anyone` / `authenticated` |
| 自定义规则 | `ValidationRule` 的 `validate()` | `Validate(ctx, field)` 方法 | `ValidationRule` 的 `validate()` |
| 错误消息 | `messages()` / `attributes()` | `.Message()` / `.Label()` | `.message()` / `label = ...` |
| 浏览器失败 | 重定向回上一页 | 重定向回上一页 | 重定向回上一页 |
| API 失败 | `422` JSON | `422` JSON | `422` JSON |

心智锚点：把 PHP 的规则字符串数组，换成 Go 的 `rule.Field(&f.X, ...)` 或 Rust 的 `#[validate(...)]`。
三家都保留「必填」「长度」「枚举」「唯一」这几类规则。
Go 与 Rust 多一层编译期检查：字段名写错、类型不匹配都过不了编译。

来源：[PHP 验证](https://laravel.com/php/docs/validation) · [Go 验证](https://laravel.com/go/docs/validation) · [Rust 验证](https://laravel.com/rust/docs/validation)

## 1. 定义输入与规则 {#define}

三家提供的都是同一份表单：「标题必填且唯一、最长 255；正文必填」。[PHP 快速上手](https://laravel.com/php/docs/validation#quick-writing-the-validation-logic) · [Go 定义输入](https://laravel.com/go/docs/validation#defining-the-input) · [Rust 定义输入](https://laravel.com/rust/docs/validation#typed-input)

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class PostController extends Controller
{
    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'unique:posts', 'max:255'],
            'body'  => ['required'],
        ]);

        // $validated 只含通过校验的字段

        return redirect('/posts');
    }
}
```

```go [Go]
package posts

import (
    "go.laravel.com/model"
    "go.laravel.com/validation"
    "go.laravel.com/validation/rule"

    "app/models"
)

type StorePost struct {
    Title string `json:"title"`
    Body  string `json:"body"`
}

func (f *StorePost) Rules() validation.Rules {
    return validation.For(f,
        rule.Field(&f.Title, rule.Required, rule.Max(255), model.Unique[models.Post]()),
        rule.Field(&f.Body, rule.Required),
    )
}
```

```rust [Rust]
use laravel::prelude::*;

use crate::models::Post;

#[laravel::input(fills = Post)]
#[validate(anyone)]
pub struct StorePost {
    #[validate(required, max_length(255), unique(Post::title))]
    title: String,
    #[validate(required)]
    body: String,
}
```

:::

PHP 的规则是按字段名索引的数组，规则本身是字符串。[PHP 快速上手](https://laravel.com/php/docs/validation#quick-writing-the-validation-logic)

Go 用字段指针 `&f.Title` 引用字段，拼错字段名编译不过。[Go 定义输入](https://laravel.com/go/docs/validation#defining-the-input)

Rust 用 `#[validate(...)]` 声明规则，字段类型本身也参与检查。[Rust 定义输入](https://laravel.com/rust/docs/validation#typed-input)

Rust 的每个输入类型必须说明谁可以提交，`anyone`、`authenticated` 或 `authorize` 三选一，否则编译不过。[Rust 授权请求](https://laravel.com/rust/docs/validation#authorizing-the-request)

来源：[PHP 快速上手](https://laravel.com/php/docs/validation#quick-writing-the-validation-logic) · [Go 定义输入](https://laravel.com/go/docs/validation#defining-the-input) · [Rust 定义输入](https://laravel.com/rust/docs/validation#typed-input)

## 2. 触发验证与取回数据 {#trigger}

Form Request 把规则从 controller 挪到独立类，类型提示后自动执行。[PHP 创建 Form Request](https://laravel.com/php/docs/validation#creating-form-requests)

Go 在 handler 内调用 `r.Validate` 并拿到结构体。[Go 处理请求](https://laravel.com/go/docs/validation#handling-the-request)

Rust 用 `Valid<T>` 作为 handler 最后一个参数，因为要读请求体。[Rust 处理请求](https://laravel.com/rust/docs/validation#handling-the-request)

::: code-group

```php [PHP]
<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StorePostRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'title' => ['required', 'max:255'],
            'body'  => ['required'],
        ];
    }
}

// app/Http/Controllers/PostController.php
namespace App\Http\Controllers;

use App\Http\Requests\StorePostRequest;
use Illuminate\Http\RedirectResponse;

class PostController extends Controller
{
    public function store(StorePostRequest $request): RedirectResponse
    {
        $validated = $request->validated();
        $onlyTitle = $request->safe()->only(['title']);
        $exceptBody = $request->safe()->except(['body']);

        return redirect('/posts');
    }
}
```

```go [Go]
package posts

import (
    "go.laravel.com/model"
    "go.laravel.com/web"

    "app/models"
)

func Store(r *web.Request) *web.Response {
    form, err := r.Validate[StorePost]()
    if err != nil {
        return web.Fail(err)
    }

    post := models.Post{Title: form.Title, Body: form.Body}
    if err := model.Create(r, &post); err != nil {
        return web.Fail(err)
    }

    return web.RedirectRoute("posts.show", "post", post.ID)
}
```

```rust [Rust]
use laravel::model::create;
use laravel::prelude::*;

use crate::models::Post;

pub async fn store(Valid(form): Valid<StorePost>) -> laravel::Result<Redirect> {
    let post = create!(Post { ..form }).await?;

    Ok(redirect!(show, post.id))
}
```

:::

PHP 里 `$request->validate()` 返回校验后的数组，失败时抛 `ValidationException`。[PHP 快速上手](https://laravel.com/php/docs/validation#quick-writing-the-validation-logic)

Go 里 `Validate` 同时完成绑定与校验，失败的错误直接交给 `web.Fail`。[Go 处理请求](https://laravel.com/go/docs/validation#handling-the-request)

Rust 里 handler 只在输入通过全部规则后运行。[Rust 处理请求](https://laravel.com/rust/docs/validation#handling-the-request)

Go 要自己把允许写入的字段拷进模型，避免请求直接写模型全部字段。[Go 处理请求](https://laravel.com/go/docs/validation#handling-the-request)

Rust 的 `fills = Post` 让输入结构体成为模型 `Post` 的 fill struct，未声明的字段会被忽略。[Rust 定义输入](https://laravel.com/rust/docs/validation#typed-input)

来源：[PHP 创建 Form Request](https://laravel.com/php/docs/validation#creating-form-requests) · [Go 处理请求](https://laravel.com/go/docs/validation#handling-the-request) · [Rust 处理请求](https://laravel.com/rust/docs/validation#handling-the-request)

## 3. 常见规则怎么写 {#rules}

规则名不同，语义大体一一对应。

| 检查 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 必填 | `required` | `rule.Required` | `required` |
| 文本长度 | `max:255` / `min:2` | `rule.Max(255)` / `rule.Min(2)` | `max_length(255)` / `min_length(2)` |
| 枚举取值 | `in:draft,published` | `rule.In("draft", "published")` | `one_of("draft", "published")` |
| 邮箱 | `email` | `rule.Email` | `email` |
| 数据库唯一 | `unique:users,email` | `model.Unique[models.User]()` | `unique(User::email)` |
| 数据库存在 | `exists:rooms,id` | `model.Exists[models.Room]()` | `exists(Room::id)` |
| 日期先后 | `after:publish_at` | `rule.After(&f.StartsOn)` | `after(starts_on)` |
| 首错即停 | `bail` | `rule.Bail` | `bail` |

PHP 用 `string`、`integer`、`array` 这类规则检查类型。[PHP 可用规则](https://laravel.com/php/docs/validation#available-validation-rules)

Go 与 Rust 不需要类型规则，字段类型不合格时其它规则不会运行。[Go 可用规则](https://laravel.com/go/docs/validation#rules) · [Rust 可用规则](https://laravel.com/rust/docs/validation#rules)

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class UserController extends Controller
{
    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'role' => ['required', 'in:admin,editor'],
        ]);

        return redirect('/users');
    }
}
```

```go [Go]
package users

import (
    "go.laravel.com/model"
    "go.laravel.com/validation"
    "go.laravel.com/validation/rule"

    "app/models"
)

type StoreUser struct {
    Name  string `json:"name"`
    Email string `json:"email"`
    Role  string `json:"role"`
}

func (f *StoreUser) Rules() validation.Rules {
    return validation.For(f,
        rule.Field(&f.Name, rule.Required, rule.Max(255)),
        rule.Field(&f.Email, rule.Required, rule.Email, rule.Max(255), model.Unique[models.User]()),
        rule.Field(&f.Role, rule.Required, rule.In("admin", "editor")),
    )
}
```

```rust [Rust]
use laravel::prelude::*;

use crate::models::User;

#[laravel::input(fills = User)]
#[validate(anyone)]
pub struct StoreUser {
    #[validate(required, max_length(255))]
    name: String,
    #[validate(required, email, max_length(255), unique(User::email))]
    email: String,
    #[validate(required, one_of("admin", "editor"))]
    role: String,
}
```

:::

Go 的规则分两类：带参数的是函数调用如 `rule.Max(100)`，不带参数的是值如 `rule.Required`。[Go 可用规则](https://laravel.com/go/docs/validation#rules)

Rust 的规则写在属性里，可以链式调用如 `required.message(...)`。[Rust 可用规则](https://laravel.com/rust/docs/validation#rules)

来源：[PHP 可用规则](https://laravel.com/php/docs/validation#available-validation-rules) · [Go 可用规则](https://laravel.com/go/docs/validation#rules) · [Rust 可用规则](https://laravel.com/rust/docs/validation#rules)

## 4. 可选字段与请求未发送的字段 {#nullable}

三家的全局中间件都会把空字符串转成 `null`。[PHP 可选字段](https://laravel.com/php/docs/validation#a-note-on-optional-fields) · [Go 可选字段](https://laravel.com/go/docs/validation#optional-fields) · [Rust 可选字段](https://laravel.com/rust/docs/validation#optional-fields)

PHP 用 `nullable` 允许 `null`，用 `sometimes` 只在字段出现时校验。[PHP 可选字段](https://laravel.com/php/docs/validation#a-note-on-optional-fields) · [PHP 条件规则](https://laravel.com/php/docs/validation#conditionally-adding-rules)

Go 与 Rust 用泛型包装区分「没发」和「发了空」。[Go 未发送字段](https://laravel.com/go/docs/validation#fields-a-request-may-leave-out) · [Rust 未发送字段](https://laravel.com/rust/docs/validation#fields-a-request-may-leave-out)

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class ProfileController extends Controller
{
    public function update(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'max:255'],
            'publish_at' => ['nullable', 'date'],
            'subtitle' => ['sometimes', 'max:120'],
        ]);

        return redirect('/profile');
    }
}
```

```go [Go]
package profile

import (
    "go.laravel.com/db"
    "go.laravel.com/model"
    "go.laravel.com/validation"
    "go.laravel.com/validation/rule"
    "go.laravel.com/web"

    "app/models"
)

type EditProfile struct {
    Name validation.Sometimes[string]  `json:"name"`
    Bio  validation.Sometimes[*string] `json:"bio"`
}

func (f *EditProfile) Rules() validation.Rules {
    return validation.For(f,
        rule.Field(&f.Name, rule.Required, rule.Max(255)),
        rule.Field(&f.Bio, rule.Max(1000)),
    )
}

func Update(r *web.Request) *web.Response {
    form, err := r.Validate[EditProfile]()
    if err != nil {
        return web.Fail(err)
    }

    user := r.User[models.User]()
    if err := model.Update(r, user, db.Values{
        "name": form.Name,
        "bio":  form.Bio,
    }); err != nil {
        return web.Fail(err)
    }

    return web.Back()
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::validation::Sometimes;

#[laravel::input]
#[validate(authenticated)]
pub struct EditProfile {
    #[validate(required, max_length(255))]
    pub name: Sometimes<String>,
    #[validate(max_length(1000))]
    pub bio: Sometimes<Option<String>>,
}
```

:::

`Sometimes` 字段在请求没发时跳过全部规则，包括 `required`。[Go 未发送字段](https://laravel.com/go/docs/validation#fields-a-request-may-leave-out) · [Rust 未发送字段](https://laravel.com/rust/docs/validation#fields-a-request-may-leave-out)

Go 的 `Sometimes` 可以直接传给 `db.Values`，未发送的字段不会被写入。[Go 未发送字段](https://laravel.com/go/docs/validation#fields-a-request-may-leave-out)

Rust 的 `present()`、`is_missing()`、`is_null()` 用来自己判断字段状态。[Rust 未发送字段](https://laravel.com/rust/docs/validation#fields-a-request-may-leave-out)

来源：[PHP 可选字段](https://laravel.com/php/docs/validation#a-note-on-optional-fields) · [Go 未发送字段](https://laravel.com/go/docs/validation#fields-a-request-may-leave-out) · [Rust 未发送字段](https://laravel.com/rust/docs/validation#fields-a-request-may-leave-out)

## 5. 授权与依赖请求状态的规则 {#authorize}

规则固定不变时用静态声明。
规则依赖当前用户或路由模型时，三家都提供钩子。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 授权钩子 | Form Request 的 `authorize()` | 表单结构体的 `Authorize(r)` | `ValidatesRequest::authorize` |
| 简写 | 无 | `auth.Allow` / `auth.Deny` | `anyone` / `authenticated` |
| 动态规则 | Form Request 的 `rules()` | `Rules(r)` 返回 error | `ValidatesRequest::rules` |
| 策略集成 | `can()` 配合 gate / policy | `auth.Authorize` | `authorize(PostPolicy::update, ...)` |
| 执行时机 | 校验前 | 绑定输入前 | 校验前 |

::: code-group

```php [PHP]
<?php

namespace App\Http\Requests;

use App\Models\Comment;
use Illuminate\Foundation\Http\FormRequest;

class UpdateCommentRequest extends FormRequest
{
    public function authorize(): bool
    {
        $comment = Comment::find($this->route('comment'));

        return $comment && $this->user()->can('update', $comment);
    }

    public function rules(): array
    {
        return [
            'body' => ['required', 'max:1000'],
        ];
    }
}
```

```go [Go]
package teams

import (
    "go.laravel.com/auth"
    "go.laravel.com/validation"
    "go.laravel.com/validation/rule"
    "go.laravel.com/web"

    "app/models"
)

type UpdateTeam struct {
    Name string `json:"name"`
}

func (UpdateTeam) Authorize(r *web.Request) error {
    user := r.User[models.User]()

    return auth.Allow(user != nil && user.IsAdmin)
}

func (f *UpdateTeam) Rules(r *web.Request) (validation.Rules, error) {
    limit := 50
    if user := r.User[models.User](); user != nil && user.IsPremium {
        limit = 255
    }

    return validation.For(f,
        rule.Field(&f.Name, rule.Required, rule.Max(limit)),
    ), nil
}

func Update(r *web.Request) *web.Response {
    form, err := r.Validate[UpdateTeam]()
    if err != nil {
        return web.Fail(err)
    }

    return web.Back()
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::validation::{Rule, Rules, ValidatesRequest};

#[laravel::input]
pub struct UpdateTeam {
    #[validate(required, max_length(255))]
    name: String,
}

impl ValidatesRequest for UpdateTeam {
    async fn authorize(request: &Request) -> laravel::Result<bool> {
        let admin = request
            .user::<User>()
            .await?
            .is_some_and(|user| user.is_admin);

        Ok(admin)
    }

    async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
        let premium = request
            .user::<User>()
            .await?
            .is_some_and(|user| user.is_premium);

        Ok(rules.field("name", [Rule::max_length(if premium { 255 } else { 50 })]))
    }
}

pub async fn update(Valid(team): Valid<UpdateTeam>) -> laravel::Result<Redirect> {
    Ok(Redirect::back())
}
```

:::

Rust 的 `authorize` 是必填的，`rules` 可选；`anyone` 与 `authenticated` 是两种常见简写。[Rust 授权请求](https://laravel.com/rust/docs/validation#authorizing-the-request)

Rust 的 `authorize` 返回 `false` 时得到 `403`，且输入不会被校验。[Rust 授权请求](https://laravel.com/rust/docs/validation#authorizing-the-request)

Go 的 `Rules(r)` 可以返回错误，例如查询失败时让 `Validate` 一起返回该错误。[Go 请求钩子](https://laravel.com/go/docs/validation#request-hooks)

来源：[PHP 授权 Form Request](https://laravel.com/php/docs/validation#authorizing-form-requests) · [Go 请求钩子](https://laravel.com/go/docs/validation#request-hooks) · [Rust 请求钩子](https://laravel.com/rust/docs/validation#request-hooks)

## 6. 自定义规则与规则外的检查 {#custom}

### 6.1 自定义规则 {#custom-rule}

三家的自定义规则都是实现接口，不需集中注册。[PHP 使用 Rule 对象](https://laravel.com/php/docs/validation#using-rule-objects) · [Go 自定义规则](https://laravel.com/go/docs/validation#custom-rules) · [Rust 自定义规则](https://laravel.com/rust/docs/validation#custom-rules)

::: code-group

```php [PHP]
<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

class Uppercase implements ValidationRule
{
    /**
     * Run the validation rule.
     */
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (strtoupper($value) !== $value) {
            $fail('The :attribute must be uppercase.');
        }
    }
}

// app/Http/Controllers/CodeController.php
namespace App\Http\Controllers;

use App\Rules\Uppercase;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class CodeController extends Controller
{
    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'code' => ['required', new Uppercase()],
        ]);

        return redirect('/codes');
    }
}
```

```go [Go]
package rules

import (
    "context"
    "strings"

    "go.laravel.com/validation"
)

type Slug struct{}

func (Slug) Validate(ctx context.Context, field validation.Field) error {
    slug := field.String()
    if slug == "" || strings.Trim(slug, "abcdefghijklmnopqrstuvwxyz0123456789-") != "" {
        return field.Fail("The :attribute field must be a slug.")
    }

    return nil
}

// 使用
// rule.Field(&f.Slug, rule.Required, rule.Max(100), rules.Slug{})
```

```rust [Rust]
use laravel::prelude::*;
use laravel::validation::{Field, RuleError, ValidationRule};

pub struct Slug;

impl ValidationRule for Slug {
    async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
        match field.value.and_then(|value| value.as_str()) {
            Some(value) if value.chars().all(|c| c.is_ascii_lowercase() || c == '-') => Ok(()),
            _ => Err(field.reject("The :attribute field must be a slug.")),
        }
    }
}

#[laravel::input]
pub struct StoreArticle {
    #[validate(required, max_length(100), Slug)]
    slug: String,
}
```

:::

PHP 用 `php artisan make:rule Uppercase` 生成规则类。[PHP 使用 Rule 对象](https://laravel.com/php/docs/validation#using-rule-objects)

PHP 的一次性规则可以直接写闭包，收到 `$attribute`、`$value` 与 `$fail`。[PHP 使用闭包](https://laravel.com/php/docs/validation#using-closures)

Go 的规则只需提供 `Validate(ctx context.Context, field validation.Field) error`。[Go 自定义规则](https://laravel.com/go/docs/validation#custom-rules)

Rust 的规则实现 `ValidationRule`，校验方法可以是 `async`。[Rust 自定义规则](https://laravel.com/rust/docs/validation#custom-rules)

来源：[PHP 自定义验证规则](https://laravel.com/php/docs/validation#custom-validation-rules) · [Go 自定义规则](https://laravel.com/go/docs/validation#custom-rules) · [Rust 自定义规则](https://laravel.com/rust/docs/validation#custom-rules)

### 6.2 规则跑完后再追加错误 {#after-validation}

跨字段或与数据库有关的业务检查，三家都放在规则之后。[PHP 额外校验](https://laravel.com/php/docs/validation#performing-additional-validation) · [Go 追加错误](https://laravel.com/go/docs/validation#adding-errors-after-validation) · [Rust 追加错误](https://laravel.com/rust/docs/validation#adding-errors-after-validation)

::: code-group

```php [PHP]
<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class StoreBookingRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'room_id' => ['required', 'exists:rooms,id'],
            'starts_on' => ['required', 'date'],
            'ends_on' => ['required', 'date', 'after:starts_on'],
        ];
    }

    public function after(): array
    {
        return [
            function (Validator $validator) {
                if ($this->roomIsTaken()) {
                    $validator->errors()->add(
                        'starts_on',
                        'The room is already booked for some of those dates.'
                    );
                }
            },
        ];
    }
}
```

```go [Go]
package bookings

import (
    "go.laravel.com/date"
    "go.laravel.com/model"
    "go.laravel.com/validation"
    "go.laravel.com/validation/rule"
    "go.laravel.com/web"

    "app/models"
)

type StoreBooking struct {
    RoomID   int64     `json:"room_id"`
    StartsOn date.Date `json:"starts_on"`
    EndsOn   date.Date `json:"ends_on"`
}

func (f *StoreBooking) Rules() validation.Rules {
    return validation.For(f,
        rule.Field(&f.RoomID, rule.Required, model.Exists[models.Room]()),
        rule.Field(&f.StartsOn, rule.Required),
        rule.Field(&f.EndsOn, rule.Required, rule.After(&f.StartsOn)),
    )
}

func Store(r *web.Request) *web.Response {
    form, err := r.Validate[StoreBooking]()
    if err != nil {
        return web.Fail(err)
    }

    taken, err := model.Query[models.Booking]().
        WhereEq("room_id", form.RoomID).
        Exists(r)
    if err != nil {
        return web.Fail(err)
    }

    if taken {
        return web.Invalid("starts_on", "The room is already booked for some of those dates.")
    }

    return web.RedirectRoute("bookings.index")
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::time::civil::Date;
use laravel::validation::invalid;

use crate::models::{Booking, Room};

#[laravel::input]
#[validate(authenticated)]
pub struct StoreBooking {
    #[validate(required, exists(Room::id))]
    room_id: i64,
    #[validate(required, label = "arrival date")]
    starts_on: Date,
    #[validate(required, after(starts_on), label = "departure date")]
    ends_on: Date,
}

pub async fn store(Valid(form): Valid<StoreBooking>) -> laravel::Result<Redirect> {
    let taken = Booking::query()
        .filter(Booking::room_id.eq(form.room_id))
        .filter(Booking::starts_on.lt(form.ends_on))
        .filter(Booking::ends_on.gt(form.starts_on))
        .exists()
        .await?;

    if taken {
        invalid!(starts_on => "The room is already booked for some of those dates.");
    }

    Ok(redirect!(bookings::index))
}
```

:::

Go 的 `web.Invalid` 与 Rust 的 `invalid!` 都复用失败响应：浏览器重定向，API 得到 `422`。[Go 追加错误](https://laravel.com/go/docs/validation#adding-errors-after-validation) · [Rust 追加错误](https://laravel.com/rust/docs/validation#adding-errors-after-validation)

来源：[PHP 额外校验](https://laravel.com/php/docs/validation#performing-additional-validation) · [Go 追加错误](https://laravel.com/go/docs/validation#adding-errors-after-validation) · [Rust 追加错误](https://laravel.com/rust/docs/validation#adding-errors-after-validation)

## 7. 错误消息与字段显示名 {#messages}

三家都支持替换整条消息，也支持只改字段名。[PHP 自定义错误消息](https://laravel.com/php/docs/validation#customizing-the-error-messages) · [Go 自定义消息与标签](https://laravel.com/go/docs/validation#custom-messages-and-labels) · [Rust 自定义消息与标签](https://laravel.com/rust/docs/validation#custom-messages-and-labels)

`:attribute` 占位符会被字段名或标签替换。[PHP 自定义错误消息](https://laravel.com/php/docs/validation#customizing-the-error-messages) · [Go 自定义消息与标签](https://laravel.com/go/docs/validation#custom-messages-and-labels) · [Rust 自定义消息与标签](https://laravel.com/rust/docs/validation#custom-messages-and-labels)

::: code-group

```php [PHP]
<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreUserRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'email' => ['required', 'email'],
        ];
    }

    public function messages(): array
    {
        return [
            'email.required' => 'Please enter your :attribute.',
        ];
    }

    public function attributes(): array
    {
        return [
            'email' => 'email address',
        ];
    }
}
```

```go [Go]
package users

import (
    "go.laravel.com/validation"
    "go.laravel.com/validation/rule"
)

type StoreUser struct {
    Email string `json:"email"`
}

func (f *StoreUser) Rules() validation.Rules {
    return validation.For(f,
        rule.Field(&f.Email,
            rule.Required.Message("Please enter your :attribute."),
            rule.Email,
        ).Label("email address"),
    )
}
```

```rust [Rust]
use laravel::prelude::*;

#[laravel::input]
pub struct StoreUser {
    #[validate(
        required.message("Please enter your :attribute."),
        email,
        label = "email address",
    )]
    email: String,
}
```

:::

PHP 还可以把消息写成 `Validator::make` 的第三个参数。[PHP 手动创建验证器](https://laravel.com/php/docs/validation#manually-creating-validators)

标签只改消息文本，不改 `errors` 里的字段 key。[Go 自定义消息与标签](https://laravel.com/go/docs/validation#custom-messages-and-labels) · [Rust 自定义消息与标签](https://laravel.com/rust/docs/validation#custom-messages-and-labels)

来源：[PHP 自定义错误消息](https://laravel.com/php/docs/validation#customizing-the-error-messages) · [Go 自定义消息与标签](https://laravel.com/go/docs/validation#custom-messages-and-labels) · [Rust 自定义消息与标签](https://laravel.com/rust/docs/validation#custom-messages-and-labels)

## 8. 失败后的响应与错误显示 {#errors}

三家的响应规则一致。

| 场景 | 响应 |
| --- | --- |
| web 组的表单 | 重定向回上一页，错误和旧输入进 session |
| Inertia 表单 | 同样重定向，页面收到 `errors` prop |
| 期望 JSON 或 api 组 | `422`，错误为 JSON |
| 无 session 的浏览器请求 | `422` 错误页 |

来源：[PHP 显示验证错误](https://laravel.com/php/docs/validation#quick-displaying-the-validation-errors) · [Go 验证响应](https://laravel.com/go/docs/validation#validation-responses) · [Rust 验证响应](https://laravel.com/rust/docs/validation#validation-responses)

三家的模板写法各自不同，都在视图层读取错误与旧输入。

::: code-group

```php [PHP]
<!-- resources/views/post/create.blade.php -->

@if ($errors->any())
    <div class="alert alert-danger">
        <ul>
            @foreach ($errors->all() as $error)
                <li>{{ $error }}</li>
            @endforeach
        </ul>
    </div>
@endif

<input name="title" value="{{ old('title') }}">
@error('title')
    <p class="error">{{ $message }}</p>
@enderror
```

```go [Go]
<!-- resources/views/posts/create.html -->

<form method="POST" action="{{route "posts.store"}}">
    {{csrfField}}
    <label for="title">Title</label>
    <input id="title" name="title" value="{{old "title"}}">
    {{with error "title"}}<p class="error">{{.}}</p>{{end}}
    <button>Publish</button>
</form>
```

```rust [Rust]
<!-- resources/views/posts/create.html -->

<label for="title">Title</label>
<input id="title" name="title" value="{{ old('title', '') }}">

{% if error('title') %}
    <p class="error">{{ error('title') }}</p>
{% endif %}
```

:::

PHP 通过 `web` 中间件组提供的 `$errors` 变量读取消息。[PHP 显示验证错误](https://laravel.com/php/docs/validation#quick-displaying-the-validation-errors)

Go 用 `error` 与 `old` 模板函数，handler 里对应 `r.Session().Errors("")` 与 `r.Session().OldInput("title")`。[Go 显示错误与旧输入](https://laravel.com/go/docs/validation#errors-and-old-input)

Rust 用 `error('title')` 与 `old('title', '')`，handler 里对应 `request.old::<String>("title")`。[Rust 显示错误与旧输入](https://laravel.com/rust/docs/validation#errors-and-old-input)

三家的密码字段都不会被写入旧输入。[Go 显示错误与旧输入](https://laravel.com/go/docs/validation#errors-and-old-input) · [Rust 显示错误与旧输入](https://laravel.com/rust/docs/validation#errors-and-old-input)

API 的 JSON 结构三家一致：顶层 `message`，字段错误放在 `errors`，嵌套 key 用点号。[PHP 错误响应格式](https://laravel.com/php/docs/validation#validation-error-response-format) · [Go 验证响应](https://laravel.com/go/docs/validation#validation-responses) · [Rust 验证响应](https://laravel.com/rust/docs/validation#validation-responses)

```json
{
    "message": "The title field is required. (and 1 more error)",
    "errors": {
        "title": ["The title field is required."],
        "author.name": ["The author.name field is required."]
    }
}
```

来源：[PHP 错误响应格式](https://laravel.com/php/docs/validation#validation-error-response-format) · [Go 验证响应](https://laravel.com/go/docs/validation#validation-responses) · [Rust 验证响应](https://laravel.com/rust/docs/validation#validation-responses)

## 9. 嵌套结构与列表 {#nested}

嵌套对象用嵌套结构体表达，错误 key 用点号加下标。[PHP 嵌套数组输入](https://laravel.com/php/docs/validation#validating-nested-array-input) · [Go 嵌套对象](https://laravel.com/go/docs/validation#nested-objects) · [Rust 嵌套对象](https://laravel.com/rust/docs/validation#nested-objects)

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class OrderController extends Controller
{
    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'author.name' => ['required', 'max:255'],
            'author.description' => ['required'],
            'users.*.email' => ['required', 'email'],
        ]);

        return redirect('/orders');
    }
}
```

```go [Go]
package orders

import (
    "go.laravel.com/model"
    "go.laravel.com/validation"
    "go.laravel.com/validation/rule"

    "app/models"
)

type StoreOrder struct {
    Items []OrderItem `json:"items"`
    Tags  []string    `json:"tags"`
}

func (f *StoreOrder) Rules() validation.Rules {
    return validation.For(f,
        rule.Field(&f.Items, rule.Required, rule.Max(50)),
        rule.Field(&f.Tags,
            rule.Max(10),
            rule.Each(rule.Required, rule.Max(50), rule.Distinct),
        ),
    )
}

type OrderItem struct {
    ProductID int64   `json:"product_id"`
    Quantity  int     `json:"quantity"`
}

func (i *OrderItem) Rules() validation.Rules {
    return validation.For(i,
        rule.Field(&i.ProductID, rule.Required, model.Exists[models.Product]()),
        rule.Field(&i.Quantity, rule.Required, rule.Between(1, 99)),
    )
}
```

```rust [Rust]
use laravel::prelude::*;

use crate::models::Product;

#[laravel::input]
pub struct StoreOrder {
    #[validate(required, max_items(50))]
    items: Vec<OrderItem>,
    #[validate(max_items(10), distinct, each(required, max_length(50)))]
    tags: Vec<String>,
}

#[laravel::input]
pub struct OrderItem {
    #[validate(required, exists(Product::id))]
    product_id: i64,
    #[validate(required, min_value(1))]
    quantity: u32,
}
```

:::

Go 里 `[]OrderItem` 的每个元素用自己的 `Rules()`，单值列表用 `rule.Each`。[Go 验证列表](https://laravel.com/go/docs/validation#validating-lists)

Rust 里 `Vec<OrderItem>` 的每个元素用自己的规则，单值列表用 `each(...)`。[Rust 验证列表](https://laravel.com/rust/docs/validation#validating-lists)

列表元素的错误 key 带位置，例如 `items.2.quantity` 与 `tags.3`。[Go 验证列表](https://laravel.com/go/docs/validation#validating-lists) · [Rust 验证列表](https://laravel.com/rust/docs/validation#validating-lists)

来源：[PHP 验证数组](https://laravel.com/php/docs/validation#validating-arrays) · [Go 验证列表](https://laravel.com/go/docs/validation#validating-lists) · [Rust 验证列表](https://laravel.com/rust/docs/validation#validating-lists)

## 10. 同一页多个表单 {#bags}

同名字段出现在多个表单时，用命名错误包隔开。[PHP 命名错误包](https://laravel.com/php/docs/validation#named-error-bags) · [Go 多个表单](https://laravel.com/go/docs/validation#pages-with-several-forms) · [Rust 多个表单](https://laravel.com/rust/docs/validation#pages-with-several-forms)

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class LoginController extends Controller
{
    public function login(Request $request): RedirectResponse
    {
        $validated = $request->validateWithBag('login', [
            'email' => ['required', 'email'],
            'password' => ['required'],
        ]);

        // Blade 读取：{{ $errors->login->first('email') }}

        return redirect('/dashboard');
    }
}
```

```go [Go]
package auth

import (
    "go.laravel.com/web"
)

func Login(r *web.Request) *web.Response {
    form, err := r.ValidateIn[Login]("login")
    if err != nil {
        return web.Fail(err)
    }

    // 模板读取：{{with error "email" "login"}}<p>{{.}}</p>{{end}}

    return web.Back()
}
```

```rust [Rust]
use laravel::hash::Password;
use laravel::prelude::*;

#[laravel::input]
#[validate(anyone, form = "login")]
pub struct Login {
    #[validate(required, email)]
    email: String,
    #[validate(required)]
    password: Password,
}

// MiniJinja 读取：{% if error("email", form = "login") %}...{% endif %}
```

:::

PHP 的 `validateWithBag` 把错误写入具名 `MessageBag`。[PHP 命名错误包](https://laravel.com/php/docs/validation#named-error-bags)

Go 用 `r.ValidateIn[T]("login")` 指定包名，隐藏字段 `_form` 也能动态指定。[Go 多个表单](https://laravel.com/go/docs/validation#pages-with-several-forms)

Rust 用 `form = "login"` 声明包名，隐藏字段 `_form` 优先。[Rust 多个表单](https://laravel.com/rust/docs/validation#pages-with-several-forms)

来源：[PHP 命名错误包](https://laravel.com/php/docs/validation#named-error-bags) · [Go 多个表单](https://laravel.com/go/docs/validation#pages-with-several-forms) · [Rust 多个表单](https://laravel.com/rust/docs/validation#pages-with-several-forms)

## 11. 迁移要点速查 {#validation-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 规则字符串数组换成字段属性或 `rule.Field` | [§1](#define) |
| 数据取回方式：`validated()` / `r.Validate` / `Valid<T>` | [§2](#trigger) |
| 规则名对照表 | [§3](#rules) |
| `nullable` 与 `sometimes` 换成包装类型 | [§4](#nullable) |
| 授权与动态规则挪到表单类型上 | [§5](#authorize) |
| 自定义规则接口形态 | [§6.1](#custom-rule) |
| 规则外检查用 `after()` / `web.Invalid` / `invalid!` | [§6.2](#after-validation) |
| 消息与标签的三种写法 | [§7](#messages) |
| 失败响应与模板读取 | [§8](#errors) |
| 嵌套结构与列表 | [§9](#nested) |
| 多个表单用命名错误包隔开 | [§10](#bags) |
