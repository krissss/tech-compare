# 命令行（Console）

## 0. 一句话结论

三家都能定义一次性任务，从应用二进制直接执行。
差别在四处：

- 命令长成类、结构体还是 async 函数
- 输入靠 signature、flag 还是 clap 参数
- 输出靠方法还是 console 对象
- 注册靠目录扫描、列表还是自动发现

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 定义形态 | `Command` 子类 + `handle()` | 实现 `Name/Description/Run` 的结构体 | `#[command]` async 函数 |
| 生成命令 | `make:command` | `make:command` | 无，手写函数 |
| 参数 | signature 花括号 `{user}` | `FlagSet` + `Arguments()` | 函数参数 + `#[arg(..)]` |
| 选项 | `{--queue}` | `flags.IntVar(...)` | `#[arg(long)]` |
| 读输入 | `argument()` / `option()` | `c.Args` + 结构体字段 | 直接用函数参数 |
| 提问 | `ask()` / `secret()` / `choice()` | `c.Ask()` / `c.Secret()` / `c.Choice()` | `console.ask()` / `password()` / `choice()` |
| 输出 | `$this->info()` | `c.Info()` | `console.info()` |
| 进度条 | `withProgressBar()` | `c.Progress()` | `console.progress()` |
| 退出码 | `return 1` / `fail()` | `console.Exit(n)` | 返回 `u8` |
| 注册 | 扫描 `app/Console/Commands` | `commands.All` 列表 | 自动发现函数 |
| 常驻命令 | 无专门标记 | `LongRunning()` | `long_running` 属性 |
| 排他执行 | `Isolatable` + `--isolated` | 无对应 | 无对应 |
| 测试 | `$this->artisan()` | 无专门命令测试 API | `app.command()` |

心智锚点：PHP 命令是「一个类 + 一个 handle」。
Go 命令是「一个结构体 + 三个方法」。
Rust 命令是「一个 async 函数 + 参数列表」。
把 signature 字符串换成结构化参数，就走对了一半。

来源：[PHP Artisan](https://laravel.com/php/docs/artisan) · [Go Console](https://laravel.com/go/docs/console) · [Rust Console](https://laravel.com/rust/docs/console)

## 1. 定义一个命令 {#console-define}

::: code-group

```php [PHP]
<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Support\DripEmailer;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('mail:send {user}')]
#[Description('Send a marketing email to a user')]
class SendEmails extends Command
{
    public function handle(DripEmailer $drip): void
    {
        $drip->send(User::find($this->argument('user')));
    }
}
```

```go [Go]
package commands

import (
    "context"
    "flag"

    "go.laravel.com/console"
    "go.laravel.com/date"
    "go.laravel.com/db"
)

type PrunePosts struct {
    days int
}

func (*PrunePosts) Name() string        { return "posts:prune" }
func (*PrunePosts) Description() string { return "Delete drafts nobody edited in a while" }

func (p *PrunePosts) Flags(flags *flag.FlagSet) {
    flags.IntVar(&p.days, "days", 30, "Delete drafts older than this many days")
}

func (p *PrunePosts) Run(ctx context.Context, c *console.Console) error {
    cutoff := date.Now(ctx).AddDate(0, 0, -p.days)

    deleted, err := db.Table("posts").
        WhereNull("published_at").
        Where("updated_at", "<", cutoff).
        Delete(ctx)
    if err != nil {
        return err
    }

    c.Successf("Deleted %d drafts.", deleted)

    return nil
}
```

```rust [Rust]
use laravel::console::{Console, command};
use laravel::model::update;

use crate::models::Post;

/// Publish a draft post.
#[command("posts:publish")]
pub async fn publish_post(
    /// The ID of the post to publish.
    id: i64,
    /// Publish the post again if it is already published.
    #[arg(long)]
    force: bool,
    console: &mut Console,
) -> laravel::Result<()> {
    let mut post = Post::find_or_fail(id).await?;

    if post.published_at.is_some() && !force {
        console.info(format!("Post `{id}` is already published."));

        return Ok(());
    }

    update!(post { published_at: laravel::now() }).await?;
    console.success(format!("Post `{id}` published."));

    Ok(())
}
```

:::

PHP 通过构造函数或 `handle()` 签名做容器注入。
Go 的 `Run` 拿到 `ctx`，用法和 handler 里的 `r` 一致。
Rust 除 CLI 参数外还能注入 `&mut Console`、`Inject<T>`、`Section<T>`、`&Application`，顺序任意。
Rust 的函数 doc comment 会变成 `list` 与 `--help` 里的描述。

来源：[PHP 命令结构](https://laravel.com/php/docs/artisan#command-structure) · [Go 编写命令](https://laravel.com/go/docs/console#writing-commands) · [Rust 编写命令](https://laravel.com/rust/docs/console#writing-commands)

## 2. 参数与选项 {#console-args}

| 形态 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 必填参数 | `{user}` | `Arguments()` 里 `Required: true` | 非 `Option` 的类型 |
| 可选参数 | `{user?}` | `Required: false` | `Option<T>` |
| 带默认值 | `{user=foo}` | `flags.IntVar` 的第三个参数 | `#[arg(default_value_t = 0)]` |
| 布尔开关 | `{--queue}` | `flags.BoolVar` | `bool` + `#[arg(long)]` |
| 多值 | `{user*}` / `{--id=*}` | `Many: true` | `Vec<T>` |
| 短名 | `{--Q|queue=}` | flag 包自带 | `#[arg(short, long)]` |
| 描述 | `{user : The ID}` | `Description` 字段 | 参数 doc comment |

::: code-group

```php [PHP]
<?php

namespace App\Console\Commands;

use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('mail:send
    {user : The ID of the user}
    {--queue=default : The queue name}
    {--force : Force send}
')]
class SendEmails extends Command
{
    public function handle(): void
    {
        $userId = $this->argument('user');
        $queue = $this->option('queue');
        $force = $this->option('force');
    }
}
```

```go [Go]
type PublishPosts struct {
    force bool
}

func (*PublishPosts) Name() string        { return "posts:publish" }
func (*PublishPosts) Description() string { return "Publish draft posts" }

func (p *PublishPosts) Flags(flags *flag.FlagSet) {
    flags.BoolVar(&p.force, "force", false, "Publish already published posts again")
}

func (p *PublishPosts) Arguments() []laravel.Argument {
    return []laravel.Argument{
        {Name: "ID", Description: "The IDs of the posts to publish", Required: true, Many: true},
    }
}

func (p *PublishPosts) Run(ctx context.Context, c *console.Console) error {
    posts := db.Table("posts").WhereIn("id", c.Args)
    _ = posts
    return nil
}
```

```rust [Rust]
use laravel::console::{Console, command};

/// Publish draft posts.
#[command("posts:publish")]
pub async fn publish_posts(
    /// The IDs of the posts to publish.
    #[arg(required = true)]
    ids: Vec<i64>,
    /// Publish posts that are already published again.
    #[arg(short, long)]
    force: bool,
    /// Publish only posts with at least this many votes.
    #[arg(long, value_name = "VOTES", default_value_t = 0)]
    min_votes: i64,
    console: &mut Console,
) -> laravel::Result<()> {
    Ok(())
}
```

:::

Go 没有 `Arguments()` 方法时命令不接受参数，收到参数会拒绝。
Go 每个命令内置 `-q`、`-v`、`-vv`、`-vvv`、`-n`、`-h`，不能声明同名 option。
Rust 的 snake_case 参数会被 clap 转成 kebab-case，例如 `min_votes` 变成 `--min-votes`。
Rust 需要 clap trait 时从 `laravel::console` 导入 `clap`，不要另加依赖。

来源：[PHP 定义输入](https://laravel.com/php/docs/artisan#defining-input-expectations) · [Go 参数与 Flags](https://laravel.com/go/docs/console#arguments-and-options) · [Rust 参数与 Flags](https://laravel.com/rust/docs/console#arguments-and-options)

## 3. 提问与输出 {#console-io}

| 用途 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 文本 | `ask()` | `c.Ask(ctx, ...)` | `console.ask()` |
| 隐藏输入 | `secret()` | `c.Secret(ctx, ...)` | `console.password()` |
| 确认 | `confirm()` | `c.Confirm(ctx, ..., true)` | `console.confirm().default(true)` |
| 单选 | `choice()` | `c.Choice(ctx, ...)` | `console.choice()` |
| 多选 | `choice()` 第五个参数 | `c.MultiChoice(ctx, ...)` | `console.multiselect()` |
| 必填校验 | Laravel Prompts | `console.Required()` | `.required(true)` |
| 自动补全 | `anticipate()` | `console.Suggest(...)` | `.autocomplete(...)` |
| 信息输出 | `info()` | `c.Info()` | `console.info()` |
| 错误输出 | `error()` | `c.Error()` | `console.error()` |
| 表格 | `table()` | `c.Table()` | `console.table()` |

::: code-group

```php [PHP]
<?php

namespace App\Console\Commands;

use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('user:create')]
class CreateUser extends Command
{
    public function handle(): void
    {
        $name = $this->ask('What is your name?', 'Taylor');
        $password = $this->secret('Choose a password');

        if ($this->confirm('Create the user?', true)) {
            $language = $this->choice(
                'Which language do you prefer?',
                ['PHP', 'Go', 'Rust'],
                $defaultIndex = 0
            );

            $this->info("Creating {$name} with {$language}.");
        }
    }
}
```

```go [Go]
func (c *CreateUser) Run(ctx context.Context, con *console.Console) error {
    name, err := con.Ask(ctx, "What is your name?", console.Default("Taylor"))
    if err != nil {
        return err
    }

    password, err := con.Secret(ctx, "Choose a password", console.Required())
    if err != nil {
        return err
    }

    create, err := con.Confirm(ctx, "Create the user?", true)
    if err != nil || !create {
        return err
    }

    language, err := con.Choice(ctx, "Which language?", []string{"Go", "Rust"},
        console.Default("Go"))
    if err != nil {
        return err
    }

    con.Infof("Creating %s with %s.", name, language)
    _ = password
    return nil
}
```

```rust [Rust]
use laravel::console::{Console, command};

/// Create a user.
#[command("user:create")]
pub async fn create_user(console: &mut Console) -> laravel::Result<()> {
    let name = console.ask("What is your name?").default("Taylor").await?;
    let password = console.password("Choose a password").required(true).await?;

    if !console.confirm("Create the user?").default(true).await? {
        return Ok(());
    }

    let language = console
        .choice("Which language?", ["Rust", "Go"])
        .default("Rust")
        .await?;

    console.info(format!("Creating {name} with {language}."));
    let _ = password;

    Ok(())
}
```

:::

PHP 的 `ask()` 第二个参数是默认值。
Go 每个 prompt 都接收命令 context，用户按 Ctrl+C 会返回 context error，命令以 130 退出。
Rust 用户按 Ctrl+C 时返回 `PromptError::Cancelled`，用 `?` 传播会以 130 退出且不报告错误。
三家在 `--no-interaction` / `-n` 下都用默认值回答，Rust 要求每个 prompt 都定义 `.default(..)`。

来源：[PHP 提问](https://laravel.com/php/docs/artisan#prompting-for-input) · [Go 提示输入](https://laravel.com/go/docs/console#prompting-for-input) · [Rust 提示输入](https://laravel.com/rust/docs/console#prompting-for-input)

## 4. 进度条 {#console-progress}

::: code-group

```php [PHP]
<?php

use App\Models\User;

$users = $this->withProgressBar(User::all(), function (User $user) {
    $this->performTask($user);
});

$bar = $this->output->createProgressBar(count($users));
$bar->start();
foreach ($users as $user) {
    $this->performTask($user);
    $bar->advance();
}
$bar->finish();
```

```go [Go]
bar := c.Progress(len(drafts), "Deleting drafts...")

for _, draft := range drafts {
    if err := model.Delete(ctx, &draft); err != nil {
        bar.Fail("Couldn't delete the drafts.")
        return err
    }

    bar.Advance(1)
}

bar.Finish("Drafts deleted.")

// 不知道总数时用 spinner
spinner := c.Spinner("Loading users...")
spinner.Finish("Users loaded.")
```

```rust [Rust]
let mut progress = console.progress(drafts.len() as u64, "Deleting drafts...")?;

for draft in drafts {
    draft.delete().await?;
    progress.advance(1);
}

progress.finish("Drafts deleted.")?;

// 不知道总数时用 spinner
let spinner = console.spinner("Loading users...")?;
spinner.finish("Users loaded.")?;
```

:::

Go 的 progress bar 与 spinner 必须以 `Finish`、`Cancel` 或 `Fail` 结束。
Rust 的 progress display 会持有 `&mut Console` 的可变借用，所以要在启动进度条前完成所有提问。
非终端输出时三家的进度条都只显示结束消息。

来源：[PHP 进度条](https://laravel.com/php/docs/artisan#progress-bars) · [Go 显示进度](https://laravel.com/go/docs/console#showing-progress) · [Rust 显示进度](https://laravel.com/rust/docs/console#showing-progress)

## 5. 退出码与错误 {#console-exit}

::: code-group

```php [PHP]
<?php

public function handle(): int
{
    if (! $this->send()) {
        $this->error('Something went wrong.');

        return 1;
    }

    // fail() 立即终止命令，返回退出码 1
    // $this->fail('Something went wrong.');

    return 0;
}
```

```go [Go]
func (p *PrunePosts) Run(ctx context.Context, c *console.Console) error {
    problems, err := findBrokenLinks(ctx)
    if err != nil {
        return err
    }

    if len(problems) > 0 {
        c.Errorf("%d posts have broken links.", len(problems))

        return console.Exit(3)
    }

    return nil
}
```

```rust [Rust]
use laravel::console::{Console, command};

/// Publish a draft post.
#[command("posts:publish")]
pub async fn publish_post(id: i64, console: &mut Console) -> laravel::Result<u8> {
    let mut post = Post::find_or_fail(id).await?;

    if post.published_at.is_some() {
        console.error(format!("Post `{id}` is already published."));

        return Ok(1);
    }

    update!(post { published_at: laravel::now() }).await?;

    Ok(0)
}
```

:::

PHP 的 `handle()` 无返回且成功时退出码是 0。
Go 的 `Run` 返回 `nil` 是 0，返回 error 或 panic 是 1，命令行用法错误是 2。
Go 的 `console.Exit(n)` 只改退出码，不额外打印或报告。
Rust 返回 `()` 或 `Ok(())` 是 0，返回 `u8` 指定退出码，返回 `Err` 是 1。

来源：[PHP 退出码](https://laravel.com/php/docs/artisan#exit-codes) · [Go 退出状态](https://laravel.com/go/docs/console#exit-status) · [Rust 退出状态](https://laravel.com/rust/docs/console#exit-status)

## 6. 注册与运行 {#console-register}

| 环节 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 默认注册 | 扫描 `app/Console/Commands` | 无，要写进 `All` | 自动发现 `#[command]` 函数 |
| 额外注册 | `withCommands([...])` | `Options.Commands` | `commands.add::<T>()` |
| 闭包命令 | `Artisan::command()` | 无对应 | 无对应 |
| 别名 | 无 | `Aliases()` | `visible_alias` |
| 开发运行 | `php artisan` | `laravel` CLI | `laravel` CLI |
| 生产运行 | `php artisan` | `./app` 二进制 | `./app` 二进制 |

::: code-group

```php [PHP]
// bootstrap/app.php
->withCommands([
    __DIR__.'/../app/Domain/Orders/Commands',
])

// routes/console.php
use Illuminate\Support\Facades\Artisan;

Artisan::command('mail:send {user}', function (string $user) {
    $this->info("Sending email to: {$user}!");
})->purpose('Send a marketing email to a user');
```

```go [Go]
// commands/commands.go
var All = []laravel.Command{
    &PrunePosts{},
    &PublishPosts{},
}

// bootstrap/app.go
func Options() laravel.Options {
    return laravel.Options{
        Commands: commands.All,
    }
}

// 别名
func (*PublishPosts) Aliases() []string { return []string{"publish"} }
```

```rust [Rust]
// src/app.rs
Application::configure()
    .with_commands(|commands, _config| {
        commands.add::<PublishPost>();
    })

// 命令函数只要模块被 mod 声明就会自动发现
// 别名写在属性里
#[command("posts:publish", visible_alias = "publish")]
```

:::

PHP 的闭包绑定到底层命令实例，能直接用 `info()` 等 helper。
Go 的 `make:command` 会同时写命令文件并追加到 `All`。
Rust 的函数命令自动发现，只有 command struct 要显式 `commands.add`。
Rust 注册同名命令会替换之前的定义，可覆盖 package 或框架命令。

来源：[PHP 注册命令](https://laravel.com/php/docs/artisan#registering-commands) · [Go 注册命令](https://laravel.com/go/docs/console#registering-commands) · [Rust 注册命令](https://laravel.com/rust/docs/console#registering-commands)

## 7. 常驻、信号与排他 {#console-lifecycle}

| 能力 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 排他执行 | `Isolatable` + `--isolated` | 无对应 | 无对应 |
| 捕获信号 | 无对应 | `Signals()` + `c.Signals` | `trap_shutdown()` |
| 常驻标记 | 无对应 | `LongRunning()` | `long_running` |
| 中断退出码 | 无约定 | `console.Exit(130)` | `Ok(130)` |

::: code-group

```php [PHP]
<?php

use Illuminate\Contracts\Console\Isolatable;

class SendEmails extends Command implements Isolatable
{
    public function isolatableId(): string
    {
        return $this->argument('user');
    }

    public function isolationLockExpiresAt(): DateTimeInterface|DateInterval
    {
        return now()->plus(minutes: 5);
    }
}

// php artisan mail:send 1 --isolated
```

```go [Go]
func (*WatchFeeds) LongRunning() bool { return true }

func (*WatchFeeds) Run(ctx context.Context, c *console.Console) error {
    ticker := time.NewTicker(5 * time.Minute)
    defer ticker.Stop()

    for {
        if err := feeds.Refresh(ctx); err != nil {
            return err
        }

        select {
        case <-ctx.Done():
            return nil
        case <-ticker.C:
        }
    }
}
```

```rust [Rust]
use laravel::console::command;
use laravel::prelude::*;
use laravel::task;

/// Fetch new posts from every feed until stopped.
#[command("feeds:watch", long_running, with_ticks)]
pub async fn watch_feeds() -> laravel::Result<()> {
    loop {
        feeds::refresh().await?;
        task::sleep(5.minutes()).await;
    }
}
```

:::

PHP 的 `Isolatable` 用默认 cache driver 拿原子锁，要求 memcached、redis、dynamodb、database、file 或 array。
Go 与 Rust 默认收到 Ctrl+C 就结束 context，长驻命令要显式等到安全点再退出。
Rust 的 `with_ticks` 给常驻命令周期 tick，标记 `run_on_shutdown` 的 tick 在退出时最后跑一次。
周期执行命令交给调度器，见[调度 §命令任务](./scheduling.md#schedule-command)。

来源：[PHP 排他命令](https://laravel.com/php/docs/artisan#isolatable-commands) · [Go 信号处理](https://laravel.com/go/docs/console#handling-signals) · [Rust 信号处理](https://laravel.com/rust/docs/console#handling-signals)

## 8. 测试命令 {#console-test}

::: code-group

```php [PHP]
<?php

test('console command', function () {
    $this->artisan('inspire')->assertExitCode(0);
});

test('question command', function () {
    $this->artisan('question')
        ->expectsQuestion('What is your name?', 'Taylor Otwell')
        ->expectsQuestion('Which language do you prefer?', 'PHP')
        ->expectsOutput('Your name is Taylor Otwell and you prefer PHP.')
        ->doesntExpectOutput('Ruby')
        ->assertExitCode(0);
});
```

```go [Go]
// Go 没有专门的命令测试 API。
// 命令用 tests.New(t) 构建应用，再直接调用命令的 Run。
func TestPrunePosts(t *testing.T) {
    cmd := &commands.PrunePosts{}

    err := cmd.Run(context.Background(), &console.Console{})

    if err != nil {
        t.Fatal(err)
    }
}
```

```rust [Rust]
use laravel::model::create;
use laravel::testing::prelude::*;

use app::models::{Post, User};

#[laravel::test]
async fn it_publishes_a_post(app: Application) -> laravel::Result<()> {
    let user = create!(User {
        name: "Taylor",
        email: "taylor@laravel.com",
        password: "password",
    })
    .await?;

    let post = create!(Post {
        title: "My first post",
        user: &user,
    })
    .await?;

    app.command(&format!("posts:publish {}", post.id))
        .await
        .assert_successful()
        .assert_error_output_contains("published.");

    Ok(())
}
```

:::

PHP 把命令字符串和参数传给 `$this->artisan()`，再用期望链断言交互与退出码。
Rust 把 `laravel` 后面的命令字符串传给 `app.command()`，断言结果用 `assert_successful()` 等。
Rust 的脚本化答案作用于底层 choice value，不是显示标签。
Go 的队列、监听器、命令测试都用 `tests.New`，其环境构建不在本文展开。

来源：[PHP Console Tests](https://laravel.com/php/docs/console-tests) · [Rust 测试命令](https://laravel.com/rust/docs/console#testing-commands)

## 9. 迁移要点速查 {#console-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 类改成结构体方法或 async 函数 | [§1](#console-define) |
| signature 改成 flag 或 clap 参数 | [§2](#console-args) |
| 提问与输出 API 改名 | [§3](#console-io) |
| 进度条要在提问后启动 | [§4](#console-progress) |
| 退出码改成返回值 | [§5](#console-exit) |
| 注册改成列表或自动发现 | [§6](#console-register) |
| `Isolatable` 是 PHP 专属 | [§7](#console-lifecycle) |
| 命令测试的三种写法 | [§8](#console-test) |
