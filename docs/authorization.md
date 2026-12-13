# 授权（Authorization）

## 0. 一句话结论

认证决定用户是谁，授权决定用户能做什么。
PHP 有 Gate 和 Policy 两套。
Go 与 Rust 只保留 Policy 一种。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 定义形态 | 闭包 Gate 或 Policy 类方法 | 返回 `auth.Ability[T]` 的普通函数 | `#[policy] impl` 块里的方法 |
| 注册 | 按命名约定自动发现，或 `Gate::policy()` | 不需要注册，导入 package 即可 | 不需要注册，按类型引用 |
| 检查 | `$user->can()` / `Gate::allows()` | `auth.Authorize()` / `auth.Can()` | `user.authorize()` / `user.can()` |
| 失败即中断 | `Gate::authorize()` | `auth.Authorize()` | `authorize(...).await?` |
| 只要布尔 | `Gate::allows()` | `auth.Can()` | `can(...).await?` |
| 拒绝带消息 | `Response::deny()` | `auth.Deny()` | `Access::deny()` |
| 伪装 404 | `Response::denyAsNotFound()` | `auth.DenyAsNotFound()` | `Access::deny_as_not_found()` |
| 管理员全放行 | Policy 的 `before()` 或 Gate 的 `before()` | `orAdmin` 包装函数 | `before()` 方法 |
| guest 参与判断 | 用户参数写成 `?User` | 返回 `auth.GuestAbility[T]` | 参数写成 `Option<&User>` |
| 拼错 ability | 运行时才发现 | 编译期报错 | 编译期报错 |

心智锚点：
三家都把「一条规则」表示成一个函数。
PHP 传字符串名 `'update'`，靠容器在运行时解析。
Go 传 `policies.UpdatePost(&post)`，Rust 传 `PostPolicy::update`，编译时就能查到。
把 `Gate::authorize('update', $post)` 记成 `auth.Authorize(r, policies.UpdatePost(&post))` 或 `user.authorize(PostPolicy::update, &post).await?`。

来源：[PHP 授权](https://laravel.com/php/docs/authorization) · [Go 授权](https://laravel.com/go/docs/authorization) · [Rust 授权](https://laravel.com/rust/docs/authorization)

## 1. Gate 是 PHP 专属 {#gate}

Gate 适合不绑定模型的操作，例如看管理员面板。
Go 与 Rust 把这类操作直接写成无记录 ability，见 §2.2。

```php
<?php

namespace App\Providers;

use App\Models\Post;
use App\Models\User;
use Illuminate\Auth\Access\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        Gate::define('update-post', function (User $user, Post $post) {
            return $user->id === $post->user_id;
        });

        Gate::define('edit-settings', function (User $user) {
            return $user->isAdmin
                ? Response::allow()
                : Response::deny('You must be an administrator.');
        });
    }
}
```

检查 Gate 的几种入口：

- `Gate::allows('update-post', $post)` 返回 bool
- `Gate::authorize('update-post', $post)` 失败抛 `AuthorizationException`
- `Gate::inspect('edit-settings')` 拿完整响应与消息
- `Gate::forUser($user)->allows(...)` 指定用户
- `Gate::any(...)` 与 `Gate::none(...)` 检查多个 ability
- `Gate::allowIf(...)` 与 `Gate::denyIf(...)` 做内联授权

内联授权不执行已注册的 `before` 与 `after` 钩子。
PostPolicy 这类围绕模型的规则见 §2。

来源：[PHP 编写 Gate](https://laravel.com/php/docs/authorization#writing-gates) · [PHP Gate 响应](https://laravel.com/php/docs/authorization#gate-responses) · [PHP 内联授权](https://laravel.com/php/docs/authorization#inline-authorization)

## 2. 定义 Policy {#policy}

三家都按「动作 + 模型」命名 ability。
常见名字是 `viewAny`、`view`、`create`、`update`、`delete`、`restore`、`forceDelete`。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 位置 | `app/Policies/PostPolicy.php` | `policies/post.go` | `src/policies/post.rs` |
| 发现 | `app/Models/Policies` 或 `app/Policies` | 无需发现 | 无需发现 |
| 生成命令 | `php artisan make:policy PostPolicy --model=Post` | 无 | 无 |
| 返回 | `bool` 或 `Response` | `error`，`nil` 表示允许 | `bool` 或 `Access` |
| helper | 类里的普通方法 | 同文件未导出函数 | 另一个不带 `#[policy]` 的 `impl` |

::: code-group

```php [PHP]
<?php

namespace App\Policies;

use App\Models\Post;
use App\Models\User;
use Illuminate\Auth\Access\Response;

class PostPolicy
{
    public function update(User $user, Post $post): bool
    {
        return $user->id === $post->user_id;
    }

    public function delete(User $user, Post $post): Response
    {
        return $user->id === $post->user_id
            ? Response::allow()
            : Response::deny('You do not own this post.');
    }

    public function owns(User $user, Post $post): bool
    {
        return $user->id === $post->user_id;
    }
}
```

```go [Go]
package policies

import (
    "context"

    "go.laravel.com/auth"

    "app/models"
)

func UpdatePost(post *models.Post) auth.Ability[models.User] {
    return func(_ context.Context, user *models.User) error {
        return auth.Allow(ownsPost(user, post))
    }
}

func DeletePost(post *models.Post) auth.Ability[models.User] {
    return func(_ context.Context, user *models.User) error {
        return auth.Allow(ownsPost(user, post))
    }
}

func ownsPost(user *models.User, post *models.Post) bool {
    return user.ID == post.UserID
}
```

```rust [Rust]
use laravel::auth::policy;

use crate::models::{Post, User};

pub struct PostPolicy;

#[policy]
impl PostPolicy {
    pub fn update(user: &User, post: &Post) -> bool {
        Self::owns(user, post)
    }

    pub fn delete(user: &User, post: &Post) -> bool {
        Self::owns(user, post)
    }
}

impl PostPolicy {
    fn owns(user: &User, post: &Post) -> bool {
        user.id == post.user_id
    }
}
```

:::

Rust 的 `#[policy]` 会把块内每个函数当 ability。
helper 必须放到另一个不带注解的 `impl`。
Go 用大小写区分导出与私有，helper 小写开头即可。
Policy 作用的模型见[模型](./models.md)。

来源：[PHP 编写 Policy](https://laravel.com/php/docs/authorization#writing-policies) · [Go 编写 policies](https://laravel.com/go/docs/authorization#writing-policies) · [Rust 编写 policies](https://laravel.com/rust/docs/authorization#writing-policies)

### 2.1 拒绝响应与状态码 {#response}

默认拒绝是 `403`，消息是 `This action is unauthorized.`
要隐藏资源是否存在，三家都提供 404 拒绝。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 允许 | `Response::allow()` | 返回 `nil` 或 `auth.Allow(true)` | `Access::allow()` |
| 带消息拒绝 | `Response::deny('...')` | `auth.Deny('...')` | `Access::deny('...')` |
| 404 拒绝 | `Response::denyAsNotFound()` | `auth.DenyAsNotFound()` | `Access::deny_as_not_found()` |
| 自定义状态码 | `Response::denyWithStatus(401)` | `auth.DenyWithStatus(401)` | `Access::deny_with_status(401)` |

::: code-group

```php [PHP]
use App\Models\Post;
use App\Models\User;
use Illuminate\Auth\Access\Response;

public function update(User $user, Post $post): Response
{
    return $user->id === $post->user_id
        ? Response::allow()
        : Response::deny('You do not own this post.');
}

public function view(User $user, Post $post): Response
{
    return $user->team_id === $post->team_id
        ? Response::allow()
        : Response::denyAsNotFound();
}
```

```go [Go]
func UpdatePost(post *models.Post) auth.Ability[models.User] {
    return func(_ context.Context, user *models.User) error {
        if user.ID != post.UserID {
            return auth.Deny("You do not own this post.")
        }
        return nil
    }
}

func ViewProject(project *models.Project) auth.Ability[models.User] {
    return func(_ context.Context, user *models.User) error {
        if user.TeamID != project.TeamID {
            return auth.DenyAsNotFound()
        }
        return nil
    }
}
```

```rust [Rust]
use laravel::auth::{Access, policy};

#[policy]
impl PostPolicy {
    pub fn update(user: &User, post: &Post) -> Access {
        if user.id == post.user_id {
            Access::allow()
        } else {
            Access::deny("You do not own this post.")
        }
    }

    pub fn view(user: &User, project: &Project) -> Access {
        if user.team_id == project.team_id {
            Access::allow()
        } else {
            Access::deny_as_not_found()
        }
    }
}
```

:::

来源：[PHP Policy 响应](https://laravel.com/php/docs/authorization#policy-responses) · [Go 拒绝响应](https://laravel.com/go/docs/authorization#denying-with-a-message) · [Rust Policy responses](https://laravel.com/rust/docs/authorization#denying-with-a-message)

### 2.2 无记录的 ability {#no-record}

创建文章这类动作没有目标模型。
PHP 给 `can()` 传类名，Go 与 Rust 的函数或方法不收模型参数。

::: code-group

```php [PHP]
<?php

namespace App\Policies;

use App\Models\User;

class PostPolicy
{
    public function create(User $user): bool
    {
        return $user->role == 'writer';
    }
}

// 控制器里传类名
if ($request->user()->cannot('create', Post::class)) {
    abort(403);
}
```

```go [Go]
func CreatePost() auth.Ability[models.User] {
    return func(_ context.Context, user *models.User) error {
        return auth.Allow(user.EmailVerifiedAt != nil)
    }
}

// 检查
if err := auth.Authorize(r, policies.CreatePost()); err != nil {
    return web.Fail(err)
}
```

```rust [Rust]
#[policy]
impl PostPolicy {
    pub fn create(user: &User) -> bool {
        user.email_verified_at.is_some()
    }
}

// 检查时第二参数传 ()
user.authorize(PostPolicy::create, ()).await?;
```

:::

不绑定模型的后台面板，PHP 放独立 Gate，Go 放 `policies/admin.go`，Rust 放 `AdminPolicy`。

来源：[PHP 无模型方法](https://laravel.com/php/docs/authorization#methods-without-models) · [Go 无记录 ability](https://laravel.com/go/docs/authorization#abilities-without-a-record) · [Rust 无记录 ability](https://laravel.com/rust/docs/authorization#abilities-without-a-record)

### 2.3 guest 处理 {#guests}

默认未登录用户直接拒绝，ability 方法体不会执行。
要放行 guest，三家都要改签名。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 默认 | 返回 `false` | 直接拒绝，不跑 ability | 直接拒绝，不跑方法体 |
| 放行写法 | `?User $user` | 返回 `auth.GuestAbility[T]` | 参数 `Option<&User>` |
| guest 时收到 | `null` | `nil` user | `None` |

::: code-group

```php [PHP]
<?php

namespace App\Policies;

use App\Models\Post;
use App\Models\User;

class PostPolicy
{
    public function update(?User $user, Post $post): bool
    {
        return $user?->id === $post->user_id;
    }
}
```

```go [Go]
func ViewPost(post *models.Post) auth.GuestAbility[models.User] {
    return func(_ context.Context, user *models.User) error {
        return auth.Allow(post.Published || user != nil && user.ID == post.UserID)
    }
}
```

```rust [Rust]
#[policy]
impl PostPolicy {
    pub fn view(user: Option<&User>, post: &Post) -> bool {
        post.published || user.is_some_and(|user| user.id == post.user_id)
    }
}
```

:::

来源：[PHP Guest Users](https://laravel.com/php/docs/authorization#guest-users) · [Go Guests](https://laravel.com/go/docs/authorization#guests) · [Rust Guests](https://laravel.com/rust/docs/authorization#guests)

### 2.4 管理员全放行 {#before}

不要让每个 ability 都检查 `is_admin`。
三家都有统一拦截点，但形态不同。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 拦截点 | Policy 的 `before()` | `orAdmin` 包装函数 | Policy 的 `before()` |
| 返回 | `bool\|null` | `error` | `Option<bool>` |
| 全放行 | `true` | `nil` | `Some(true)` |
| 继续判断 | `null` | 调被包装的 ability | `None` |
| 按 ability 名判断 | 第二参数 `$ability` | 需自己改包装器 | 第二参数 `&str` |

::: code-group

```php [PHP]
<?php

namespace App\Policies;

use App\Models\User;

class PostPolicy
{
    public function before(User $user, string $ability): bool|null
    {
        if ($ability === 'forceDelete') {
            return null;
        }

        return $user->isAdministrator() ? true : null;
    }
}
```

```go [Go]
func orAdmin(ability auth.Ability[models.User]) auth.Ability[models.User] {
    return func(ctx context.Context, user *models.User) error {
        if user.IsAdmin {
            return nil
        }
        return ability(ctx, user)
    }
}

func UpdatePost(post *models.Post) auth.Ability[models.User] {
    return orAdmin(func(_ context.Context, user *models.User) error {
        return auth.Allow(user.ID == post.UserID)
    })
}
```

```rust [Rust]
#[policy]
impl PostPolicy {
    fn before(user: &User, ability: &str) -> Option<bool> {
        if ability == "force_delete" {
            return None;
        }

        user.is_admin.then_some(true)
    }
}
```

:::

Go 的 `orAdmin` 收不到 `nil` user。
`GuestAbility` 需要自己的包装器，并先判空。
PHP 的 `before` 在 policy 没有同名方法时不会被调用。

来源：[PHP Policy Filters](https://laravel.com/php/docs/authorization#policy-filters) · [Go 管理员全放行](https://laravel.com/go/docs/authorization#allowing-administrators-everything) · [Rust before](https://laravel.com/rust/docs/authorization#before)

### 2.5 异步与查库 {#async-check}

ability 里可以查数据库、读时钟、调服务。
PHP 的 policy 方法是同步的。
Go 与 Rust 把请求 context 传进 ability。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 拿 context | 不需要，靠容器 | `context.Context` 参数 | `async` + `await` |
| 非授权错误 | 抛异常 | 返回普通 error，请求 500 | 返回 `Err`，请求 500 |
| 授权拒绝 | `Response::deny()` | `auth.Deny()` | `Access::deny()` |

::: code-group

```php [PHP]
<?php

namespace App\Policies;

use App\Models\Post;
use App\Models\User;
use Illuminate\Auth\Access\Response;

class PostPolicy
{
    public function delete(User $user, Post $post): Response
    {
        if ($user->id !== $post->user_id) {
            return Response::deny('You do not own this post.');
        }

        if ($post->comments()->exists()) {
            return Response::deny("You can't delete a post with comments.");
        }

        return Response::allow();
    }
}
```

```go [Go]
func DeletePost(post *models.Post) auth.Ability[models.User] {
    return func(ctx context.Context, user *models.User) error {
        if user.ID != post.UserID {
            return auth.Deny("You do not own this post.")
        }

        commented, err := model.Query[models.Comment]().
            Where("post_id", "=", post.ID).
            Exists(ctx)
        if err != nil {
            return err
        }

        if commented {
            return auth.Deny("You can't delete a post with comments.")
        }

        return nil
    }
}
```

```rust [Rust]
use laravel::auth::{Access, policy};

use crate::models::{Comment, Post, User};

#[policy]
impl PostPolicy {
    pub async fn delete(user: &User, post: &Post) -> laravel::Result<Access> {
        if user.id != post.user_id {
            return Ok(Access::deny("You do not own this post."));
        }

        if Comment::query().filter(Comment::post_id.eq(post.id)).exists().await? {
            return Ok(Access::deny("You can't delete a post with comments."));
        }

        Ok(Access::allow())
    }
}
```

:::

来源：[PHP Policy 方法](https://laravel.com/php/docs/authorization#policy-methods) · [Go 查库 ability](https://laravel.com/go/docs/authorization#abilities-that-query-the-database) · [Rust 异步检查](https://laravel.com/rust/docs/authorization#asynchronous-checks)

## 3. 检查 ability {#check}

三家都提供「中断式」和「布尔式」两种检查。
中断式适合写操作，布尔式适合前端分支。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 中断 | `Gate::authorize()` | `auth.Authorize()` | `authorize(...).await?` |
| 布尔 | `Gate::allows()` / `$user->can()` | `auth.Can()` | `can(...).await?` |
| 指定其他用户 | `Gate::forUser($user)` | `auth.AuthorizeFor()` | 用那个用户调用 `authorize` |
| 指定其他主体 | 传类名或模型 | `auth.AuthorizeFor(r, &team, ...)` | 给 Team 实现 `Authorizable` |
| 布尔指定主体 | `Gate::forUser(...)->allows()` | `auth.Allows()` | `team.can(...).await?` |

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use App\Models\Post;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class PostController extends Controller
{
    public function update(Request $request, Post $post): RedirectResponse
    {
        if ($request->user()->cannot('update', $post)) {
            abort(403);
        }

        Gate::authorize('update', $post);

        $allowed = Gate::allows('update-post', $post);

        return redirect('/posts');
    }
}
```

```go [Go]
func Edit(r *web.Request) *web.Response {
    post, err := model.FromRoute[models.Post](r, "post")
    if err != nil {
        return web.Fail(err)
    }

    if err := auth.Authorize(r, policies.UpdatePost(&post)); err != nil {
        return web.Fail(err)
    }

    canDelete, err := auth.Can(r, policies.DeletePost(&post))
    if err != nil {
        return web.Fail(err)
    }

    return inertia.Render("Posts/Edit", inertia.Props{"canDelete": canDelete})
}
```

```rust [Rust]
use laravel::inertia::{self, Page, props};
use laravel::prelude::*;

use crate::models::{Post, User};
use crate::policies::post::PostPolicy;

pub async fn edit(
    user: Authenticated<User>,
    post: Post,
) -> laravel::Result<Page> {
    user.authorize(PostPolicy::update, &post).await?;

    Ok(inertia::render("Posts/Edit", props! { "post" => &post }))
}

pub async fn show(
    user: Authenticated<User>,
    post: Post,
) -> laravel::Result<Page> {
    let can_delete = user.can(PostPolicy::delete, &post).await?;

    Ok(inertia::render("Posts/Show", props! { "post" => &post, "canDelete" => can_delete }))
}
```

:::

PHP 的 `can()` 有注册 policy 时走 policy，否则找同名 Gate。
路由模型绑定见[路由](./routing.md)。

来源：[PHP 通过 User 模型授权](https://laravel.com/php/docs/authorization#via-the-user-model) · [Go 检查 abilities](https://laravel.com/go/docs/authorization#checking-abilities) · [Rust 检查 abilities](https://laravel.com/rust/docs/authorization#checking-abilities)

### 3.1 多参数 {#args}

一个动作依赖两个模型时，三家都按顺序传参。
Rust 用 tuple，最多三个额外参数。

::: code-group

```php [PHP]
use App\Models\Category;
use App\Models\User;
use Illuminate\Support\Facades\Gate;

Gate::define('create-post', function (User $user, Category $category, bool $pinned) {
    if (! $user->canPublishToGroup($category->group)) {
        return false;
    } elseif ($pinned && ! $user->canPinPosts()) {
        return false;
    }

    return true;
});

if (Gate::check('create-post', [$category, $pinned])) {
    // 允许
}
```

```go [Go]
func MovePost(post *models.Post, category *models.Category) auth.Ability[models.User] {
    return func(_ context.Context, user *models.User) error {
        return auth.Allow(user.ID == post.UserID && !category.Locked)
    }
}

if err := auth.Authorize(r, policies.MovePost(&post, &category)); err != nil {
    return web.Fail(err)
}
```

```rust [Rust]
#[policy]
impl PostPolicy {
    pub fn move_to(user: &User, post: &Post, category: &Category) -> bool {
        user.id == post.user_id && !category.locked
    }
}

user.authorize(PostPolicy::move_to, (&post, &category)).await?;
```

:::

来源：[PHP 额外上下文](https://laravel.com/php/docs/authorization#gates-supplying-additional-context) · [Go 多参数](https://laravel.com/go/docs/authorization#passing-more-arguments) · [Rust 多参数](https://laravel.com/rust/docs/authorization#passing-more-arguments)

### 3.2 表单授权 {#form-authz}

表单自己检查权限，所有用它的 handler 都自动受保护。
这样不会漏掉某条路由的 `authorize` 调用。

::: code-group

```php [PHP]
<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdatePostRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('update', $this->route('post'));
    }

    public function rules(): array
    {
        return ['title' => ['required', 'max:255']];
    }
}
```

```go [Go]
type UpdatePost struct {
    Title string `json:"title"`
}

func (UpdatePost) Authorize(r *web.Request) error {
    post, err := model.FromRoute[models.Post](r, "post")
    if err != nil {
        return err
    }

    return auth.Authorize(r, policies.UpdatePost(&post))
}

func (f *UpdatePost) Rules() validation.Rules {
    return validation.For(f, rule.Field(&f.Title, rule.Required, rule.Max(255)))
}
```

```rust [Rust]
use laravel::prelude::*;

use crate::models::Post;
use crate::policies::post::PostPolicy;

#[laravel::input]
#[validate(authorize(PostPolicy::update, route("post")))]
pub struct UpdatePost {
    #[validate(required, max_length(255))]
    title: String,
}

pub async fn update(post: Post, Valid(input): Valid<UpdatePost>) -> laravel::Result<Redirect> {
    Ok(Redirect::back())
}
```

:::

三家都是在校验输入前检查权限。
无权时拿到的是拒绝响应，不是字段校验错误。
表单校验见[表单验证](./validation.md)。

来源：[Go 授权表单](https://laravel.com/go/docs/authorization#authorizing-a-form) · [Rust 授权表单](https://laravel.com/rust/docs/authorization#authorizing-a-form)

### 3.3 其他主体类型 {#subject}

ability 的第一参数不一定是用户。
团队套餐限制项目数就是典型场景。

::: code-group

```php [PHP]
use App\Models\Team;
use Illuminate\Support\Facades\Gate;

Gate::define('create-project', function (Team $team) {
    return $team->projects_count < $team->project_limit;
});

// 当前用户所属 team 传入即可
Gate::authorize('create-project', $team);
```

```go [Go]
func CreateProject() auth.Ability[models.Team] {
    return func(_ context.Context, team *models.Team) error {
        return auth.Allow(team.ProjectsCount < team.ProjectLimit)
    }
}

if err := auth.AuthorizeFor(r, &team, policies.CreateProject()); err != nil {
    return web.Fail(err)
}

allowed, err := auth.Allows(r, &team, policies.CreateProject())
```

```rust [Rust]
use laravel::auth::{Authorizable, policy};

use crate::models::Team;

impl Authorizable for Team {}

pub struct ProjectPolicy;

#[policy]
impl ProjectPolicy {
    pub fn create(team: &Team) -> bool {
        team.projects_count < team.project_limit
    }
}

team.authorize(ProjectPolicy::create, ()).await?;
```

:::

Rust 的一个 policy 只能用一种主体类型。
用户与团队都要检查时，写两个 policy。

来源：[Go 非用户类型](https://laravel.com/go/docs/authorization#checking-types-other-than-users) · [Rust 非用户类型](https://laravel.com/rust/docs/authorization#checking-types-other-than-users)

## 4. 前端共享权限 {#frontend}

隐藏按钮不等于保护端点。
handler 仍必须调用授权检查。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| Blade / 模板 | `@can` / `@cannot` / `@canany` | `can` / `cannot` 模板函数 | 模板里读 `can.update` |
| Inertia | 共享 props | `auth.permissions.*` 键 | `auth => json!({...})` |
| 全局共享 | view composer | `share` 函数里的点号键 | `share` 方法 |

::: code-group

```php [PHP]
{{--
@can('update', $post)
    <a href="{{ route('posts.edit', $post) }}">Edit</a>
@endcan
--}}

<?php
// 控制器里把结果传 views
return view('posts.show', [
    'post' => $post,
    'can' => ['update' => $request->user()->can('update', $post)],
]);
```

```go [Go]
func share(r *web.Request) (inertia.Props, error) {
    canCreatePosts, err := auth.Can(r, policies.CreatePost())
    if err != nil {
        return nil, err
    }

    return inertia.Props{
        "name":                         config.From(r).App.Name,
        "auth.user":                    models.CurrentUser(r),
        "auth.permissions.post.create": canCreatePosts,
    }, nil
}
```

```rust [Rust]
use laravel::http::Request;
use laravel::inertia::{self, Props, props};
use serde_json::json;

impl inertia::Middleware for HandleInertiaRequests {
    async fn share(&self, request: &Request) -> laravel::Result<Props> {
        let user: Option<User> = request.user().await?;

        Ok(props! {
            auth => json!({
                "user": user,
                "permissions": {
                    "post": { "create": request.can(PostPolicy::create, ()).await? },
                },
            }),
        })
    }
}
```

:::

Go 的视图模板函数要在 `bootstrap/app.go` 的 `ViewFuncs` 注册。
点号开头的 Inertia 键会合并进 `auth` prop。

来源：[Go 前端共享](https://laravel.com/go/docs/authorization#sharing-abilities-with-the-frontend) · [Rust 前端共享](https://laravel.com/rust/docs/authorization#sharing-abilities-with-the-frontend) · [PHP Blade 指令](https://laravel.com/php/docs/authorization#via-blade-templates)

## 5. 授权测试 {#authz-test}

三家都能以指定用户发请求，并断言 403。
Go 与 Rust 还能把 ability 当普通函数直接单测。

::: code-group

```php [PHP]
<?php

use App\Models\Post;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PostTest extends TestCase
{
    use RefreshDatabase;

    public function test_only_the_author_may_update_a_post(): void
    {
        $author = User::factory()->create();
        $other = User::factory()->create();
        $post = Post::factory()->for($author)->create();

        $this->actingAs($other)
            ->put("/posts/{$post->id}", ['title' => 'Goodbye'])
            ->assertForbidden();

        $this->actingAs($author)
            ->put("/posts/{$post->id}", ['title' => 'Goodbye'])
            ->assertRedirect();
    }
}
```

```go [Go]
func TestOnlyTheAuthorMayUpdateAPost(t *testing.T) {
    client := tests.New(t)
    author := client.Create(factories.User)
    other := client.Create(factories.User)

    post := models.Post{UserID: author.ID, Title: "Hello", Published: true}
    if err := model.Create(client.Context(), &post); err != nil {
        t.Fatal(err)
    }

    path := "/posts/" + strconv.FormatInt(post.ID, 10)

    client.ActingAs(&other).PutJSON(path, map[string]string{"title": "Goodbye"}).
        AssertForbidden().
        AssertJSONPath("message", "You do not own this post.")

    client.ActingAs(&author).PutJSON(path, map[string]string{"title": "Goodbye"}).
        AssertRedirect(path)

    // ability 可直接调用
    _ = policies.UpdatePost(&post)(client.Context(), &author)
}
```

```rust [Rust]
use laravel::model::create;
use laravel::testing::prelude::*;

#[laravel::test]
async fn only_the_author_may_update_a_post(app: Application) -> laravel::Result<()> {
    let author = create!(User { name: "Taylor" }).await?;
    let other = create!(User { name: "Abigail" }).await?;
    let post = create!(Post { user_id: author.id, published: true }).await?;

    app.put(format!("/posts/{}", post.id))
        .acting_as(&other)
        .json(json!({ "title": "Goodbye" }))
        .await
        .assert_forbidden()
        .assert_json_path("message", "You do not own this post.");

    // policy 方法可直接调用，before 也会执行
    assert!(PostPolicy::update(&author, &post));

    Ok(())
}
```

:::

来源：[Go 测试](https://laravel.com/go/docs/authorization#testing) · [Rust 测试](https://laravel.com/rust/docs/authorization#testing)

## 6. 迁移要点速查 {#authorization-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| PHP 的 Gate 在 Go/Rust 变成无记录 ability | [§1](#gate) · [§2.2](#no-record) |
| 字符串 ability 名换成函数引用 | [§2](#policy) |
| policy 不需要注册 | [§2](#policy) |
| helper 要移出 `#[policy]` 块 | [§2](#policy) |
| 拒绝状态码三家一一对应 | [§2.1](#response) |
| guest 参与判断要改签名 | [§2.3](#guests) |
| `before` 换成包装函数或 `Option<bool>` | [§2.4](#before) |
| 查库授权在 Go/Rust 是异步或带 context | [§2.5](#async-check) |
| 中断式与布尔式检查 | [§3](#check) |
| 多参数用函数顺序或 tuple | [§3.1](#args) |
| 表单授权避免漏检查 | [§3.2](#form-authz) |
| 团队主体要单独实现 | [§3.3](#subject) |
| 隐藏按钮不能替代端点检查 | [§4](#frontend) |
| 授权测试可直接调用 policy | [§5](#authz-test) |
