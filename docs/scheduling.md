# 定时任务（Scheduling）

## 0. 一句话结论

三家都把调度写进代码，服务器只留一条每分钟的 cron。
差别在四处：

- 调度定义在哪里
- 任务长成什么
- 频率方法叫什么
- 怎么防重叠和多机去重

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 定义位置 | `routes/console.php` 或 `withSchedule` | `commands/schedule.go` 的 `Schedule` 函数 | `src/console/mod.rs` 的 `#[schedule::tasks]` |
| 定义闭包 | `Schedule::call(fn)` | `s.Call("name", fn)` | `schedule.call(fn)` |
| 调度命令 | `Schedule::command('x')` | `s.Command("x")` | `schedule.command("x")` |
| 调度 job | `Schedule::job(new X)` | `s.Job(jobs.X{})` | `schedule.job(X)` |
| 频率 | `->daily()` 流式 | `.Daily()` 流式 | `.daily()` 流式 |
| 时区 | 默认应用时区，`timezone()` 可改 | 一律 UTC | 一律 UTC |
| 防重叠 | `withoutOverlapping()` | `WithoutOverlapping()` | `without_overlapping()` |
| 单实例 | `onOneServer()` + `name()` | `OnOneRunner()` + `Name()` | `on_one_runner()` + `name()` |
| 运行命令 | `php artisan schedule:run` | `./app schedule:run` | `./app schedule:run` |
| 本地运行 | `schedule:work` | `laravel schedule:work` | `laravel schedule:work` |

心智锚点：调度器是「一张按分钟评估的任务表」。
PHP 用 `Schedule` facade 的静态方法，Go 用 `schedule.Schedule` 的方法链，Rust 用 `Schedule` 的蛇形方法链。
把 `Schedule::call(...)->daily()` 记成 `schedule.call(...).daily()` 就走对了一半。

来源：[PHP 调度](https://laravel.com/php/docs/scheduling) · [Go 调度](https://laravel.com/go/docs/scheduling) · [Rust 调度](https://laravel.com/rust/docs/scheduling)

## 1. 定义调度 {#schedule-define}

::: code-group

```php [PHP]
<?php

// routes/console.php
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schedule;

Schedule::call(function () {
    DB::table('recent_users')->delete();
})->daily();
```

```go [Go]
// commands/schedule.go
package commands

import (
    "context"

    "go.laravel.com/db"
    "go.laravel.com/schedule"
)

func Schedule(ctx context.Context, s *schedule.Schedule) {
    s.Call("prune-recent-users", func(ctx context.Context) error {
        _, err := db.Table("recent_users").Delete(ctx)
        return err
    }).Daily()
}
```

```rust [Rust]
// src/console/mod.rs
use laravel::db;
use laravel::schedule::{self, Schedule};

#[schedule::tasks]
fn schedule(schedule: &mut Schedule) {
    schedule.call(prune_recent_users).daily();
}

async fn prune_recent_users() -> laravel::Result<()> {
    db::table("recent_users").delete().await?;

    Ok(())
}
```

:::

PHP 默认写在 `routes/console.php`。
想让该文件只放命令，可在 `bootstrap/app.php` 用 `withSchedule`。
Go 写在 `commands/schedule.go` 的 `Schedule` 函数，由 `Options.Schedule` 传入。
Rust 写在带 `#[schedule::tasks]` 的函数里，Laravel 自动发现。
`Call` 要起一个任务名，用于日志、列表和锁。
用 `schedule:list` 查看所有任务及下次运行时间。

来源：[PHP 定义调度](https://laravel.com/php/docs/scheduling#defining-schedules) · [Go 定义调度](https://laravel.com/go/docs/scheduling#defining-schedules) · [Rust 定义调度](https://laravel.com/rust/docs/scheduling#defining-schedules)

### 1.1 回调里取依赖 {#schedule-inject}

::: code-group

```php [PHP]
Schedule::call(new DeleteRecentUsers)->daily();
// 类通过构造函数注入依赖，由容器解析
```

```go [Go]
func Schedule(ctx context.Context, s *schedule.Schedule) {
    billing := services.From(ctx).Billing

    if billing.SyncEnabled {
        s.Call("sync-invoices", billing.SyncDueInvoices).DailyAt(billing.SyncAt)
    }
}
```

```rust [Rust]
use laravel::config::Section;
use laravel::container::Inject;
use laravel::schedule::{self, Schedule};

#[schedule::tasks]
fn schedule(schedule: &mut Schedule) {
    schedule.call(sync_invoices).hourly();
}

async fn sync_invoices(
    billing: Inject<BillingService>,
    config: Section<Billing>,
) -> laravel::Result<()> {
    billing.sync_due_invoices(&config.account_id).await?;

    Ok(())
}
```

:::

三家的回调都在新的应用上下文里运行。
Go 用 `services.From(ctx)`、`config.From(ctx)` 取服务与配置。
Rust 用 `Inject<T>`、`Section<T>` 注入。
调度定义本身要读配置时，Go 从 `Schedule` 函数的 `ctx` 取，Rust 加第二个参数 `&Config`。

来源：[Go 定义调度](https://laravel.com/go/docs/scheduling#defining-schedules) · [Rust 定义调度](https://laravel.com/rust/docs/scheduling#defining-schedules)

## 2. 调度命令、程序与 Job {#schedule-tasks}

### 2.1 命令与外部程序 {#schedule-command}

::: code-group

```php [PHP]
<?php

use App\Console\Commands\SendEmailsCommand;
use Illuminate\Support\Facades\Schedule;

Schedule::command('emails:send Taylor --force')->daily();
Schedule::command(SendEmailsCommand::class, ['Taylor', '--force'])->daily();
Schedule::exec('node /home/forge/script.js')->daily();
```

```go [Go]
func Schedule(ctx context.Context, s *schedule.Schedule) {
    s.Command("emails:send Taylor --force").DailyAt("08:00")
    s.Command("backup:run --disk", config.From(ctx).Filesystems.Default).Daily()
    s.Exec("node", "scripts/report.js").Hourly()
    s.Shell("node scripts/report.js | gzip > storage/report.gz").Daily()
}
```

```rust [Rust]
use laravel::config::Config;
use laravel::schedule::{self, Schedule};

#[schedule::tasks]
fn schedule(schedule: &mut Schedule, config: &Config) {
    schedule.command("emails:send Taylor --force").daily_at("08:00");
    schedule.command("backup:run --disk").args([&config.filesystems.default]).daily();
    schedule.exec("node").args(["scripts/report.js"]).hourly();
    schedule.shell("node scripts/report.js | gzip > storage/report.gz").daily();
}
```

:::

三家都提供「跑应用命令」和「跑外部程序」两类入口。
Go 的 `Command` 按 shell 规则拆词但不启动 shell。
需要管道或重定向时，Go 用 `Shell`，Rust 用 `shell`。
只把可信字符串传给 shell，不要传用户输入。
动态参数单独传，避免转义：PHP 用数组，Go 用追加参数，Rust 用 `args`。

来源：[PHP 调度 Artisan 命令](https://laravel.com/php/docs/scheduling#scheduling-artisan-commands) · [Go 调度命令与程序](https://laravel.com/go/docs/scheduling#scheduling-commands-and-programs) · [Rust 调度命令与程序](https://laravel.com/rust/docs/scheduling#scheduling-commands-and-programs)

### 2.2 调度队列 Job {#schedule-job}

回调跑在 `schedule:run` 进程里，部署或崩溃会中断长任务。
超过几秒的工作应调度成队列 job。

::: code-group

```php [PHP]
<?php

use App\Jobs\Heartbeat;
use Illuminate\Support\Facades\Schedule;

Schedule::job(new Heartbeat)->everyFiveMinutes();
Schedule::job(new Heartbeat, 'heartbeats', 'sqs')->everyFiveMinutes();
```

```go [Go]
func Schedule(ctx context.Context, s *schedule.Schedule) {
    s.Job(jobs.SendWeeklyDigest{}).
        OnConnection("redis").
        OnQueue("emails").
        WeeklyOn(time.Monday, "08:00")
}
```

```rust [Rust]
use laravel::schedule::{self, Schedule, Weekday};

use crate::jobs::SendWeeklyDigest;

#[schedule::tasks]
fn schedule(schedule: &mut Schedule) {
    schedule
        .job(SendWeeklyDigest)
        .on_connection("redis")
        .on_queue("emails")
        .weekly_on(Weekday::Monday, "08:00");
}
```

:::

到点时调度器把 job 推入队列，由 worker 执行。
队列与连接的细节见队列篇，此处只列调度入口。

来源：[PHP 调度 Job](https://laravel.com/php/docs/scheduling#scheduling-queued-jobs) · [Go 调度 Job](https://laravel.com/go/docs/scheduling#scheduling-queued-jobs) · [Rust 调度 Job](https://laravel.com/rust/docs/scheduling#scheduling-queued-jobs)

## 3. 频率与约束 {#schedule-frequency}

频率方法可链式组合。

| 语义 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 每分钟 | `everyMinute()` | `EveryMinute()` | `every_minute()` |
| 每五分钟 | `everyFiveMinutes()` | `EveryFiveMinutes()` | `every_five_minutes()` |
| 每小时 | `hourly()` | `Hourly()` | `hourly()` |
| 每小时某分 | `hourlyAt(17)` | `HourlyAt(17)` | `hourly_at(17)` |
| 每天 | `daily()` | `Daily()` | `daily()` |
| 每天某时 | `dailyAt('13:00')` | `DailyAt("13:00")` | `daily_at("13:00")` |
| 每周 | `weekly()` | `Weekly()` | `weekly()` |
| 指定周几 | `weeklyOn(1, '8:00')` | `WeeklyOn(time.Monday, "08:00")` | `weekly_on(Weekday::Monday, "08:00")` |
| 每月 | `monthly()` | `Monthly()` | `monthly()` |
| 自定义 cron | `cron('* * * * *')` | `Cron("*/5 * * * *")` | `cron("*/5 * * * *")` |
| 每秒 | `everySecond()` | `EverySecond()` | `every_second()` |

约束方法也三家一一对应。

| 语义 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 工作日 | `weekdays()` | `Weekdays()` | `weekdays()` |
| 指定周几 | `mondays()` 等 | `Mondays()` 等 | `mondays()` 等 |
| 指定日期 | `days([0, 3])` | `Days(time.Sunday, time.Wednesday)` | `days([...])` |
| 时间点 | `at('13:00')` | `At("13:00")` | `at("13:00")` |
| 区间内 | `between('8:00', '17:00')` | `Between("08:00", "17:00")` | `between("08:00", "17:00")` |
| 区间外 | `unlessBetween(...)` | `UnlessBetween(...)` | `unless_between(...)` |
| 环境 | `environments([...])` | `Environments(...)` | `environments([...])` |
| 条件 | `when(fn)` / `skip(fn)` | `When(fn)` / `Skip(fn)` | `when(...)` / `skip(...)` |

::: code-group

```php [PHP]
Schedule::call(function () {
    // ...
})->weekly()->mondays()->at('13:00');

Schedule::command('foo')
    ->weekdays()
    ->hourly()
    ->timezone('America/Chicago')
    ->between('8:00', '17:00');
```

```go [Go]
s.Command("reports:generate").Weekly().Mondays().At("13:00")
s.Command("emails:send").Hourly().Between("08:00", "17:00")
```

```rust [Rust]
schedule.command("reports:generate").weekly().mondays().at("13:00");
schedule.command("emails:send").hourly().between("08:00", "17:00");
```

:::

来源：[PHP 频率选项](https://laravel.com/php/docs/scheduling#schedule-frequency-options) · [Go 频率与约束](https://laravel.com/go/docs/scheduling#frequencies-and-constraints) · [Rust 频率与约束](https://laravel.com/rust/docs/scheduling#frequencies-and-constraints)

## 4. 时区 {#schedule-timezone}

三家对时区的默认处理不同。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 默认 | 用应用时区 | 一律 UTC | 一律 UTC |
| 单任务设置 | `timezone('America/New_York')` | 无对应 | 无对应 |
| 全局默认 | 配置 `schedule_timezone` | 无对应 | 无对应 |
| 跟随夏令时 | 用 `timezone()` | 调度两个 UTC 小时，谓词里判断本地小时 | 调度两个 UTC 小时，谓词里判断本地小时 |

Go 与 Rust 的 `When` 谓词可调用服务或注入配置。
夏令时切换时任务可能跑两次或一次不跑，跨时区业务要小心。

::: code-group

```php [PHP]
Schedule::command('report:generate')
    ->timezone('America/New_York')
    ->at('2:00');
```

```go [Go]
chicago, _ := time.LoadLocation("America/Chicago")

s.Command("reports:send").TwiceDaily(13, 14).When(func(ctx context.Context) (bool, error) {
    return date.Now(ctx).In(chicago).Hour() == 8, nil
})
```

```rust [Rust]
schedule
    .command("reports:send")
    .twice_daily(13, 14)
    .when(async || -> laravel::Result<bool> {
        Ok(laravel::now().in_tz("America/Chicago")?.hour() == 8)
    });
```

:::

来源：[PHP 时区](https://laravel.com/php/docs/scheduling#timezones) · [Go 时区](https://laravel.com/go/docs/scheduling#timezones) · [Rust 时区](https://laravel.com/rust/docs/scheduling#timezones)

## 5. 防重叠与单实例 {#schedule-overlap}

防重叠管单机上一次任务没跑完的情况。
单实例管多台机器同时跑调度器的情况。

| 语义 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 防重叠 | `withoutOverlapping()` | `WithoutOverlapping()` | `without_overlapping()` |
| 锁超时 | `withoutOverlapping(10)` | `WithoutOverlappingFor(10 * time.Minute)` | `without_overlapping_for(10.minutes())` |
| 单实例 | `onOneServer()` | `OnOneRunner()` | `on_one_runner()` |
| 任务命名 | `name('x')` | `Name("x")` | `name("x")` |
| 全部单实例 | `alwaysOnOneServer()` | 无对应 | 无对应 |
| 清理锁 | `schedule:clear-cache` | `laravel schedule:clear-cache` | `laravel schedule:clear-cache` |

锁存在 cache store 里，多机必须共享同一 store，见[缓存](./cache.md)。
`memory` 驱动只在本进程有效，跨进程无效。
同一 job 类型用不同参数调度多次时，要给每次任务单独命名。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Schedule;

Schedule::command('emails:send')->withoutOverlapping(10);
Schedule::command('report:generate')->fridays()->at('17:00')->onOneServer();
Schedule::job(new CheckUptime('https://laravel.com'))
    ->name('check_uptime:laravel.com')
    ->everyFiveMinutes()
    ->onOneServer();
```

```go [Go]
func Schedule(ctx context.Context, s *schedule.Schedule) {
    s.UseCache(cache.Use("database"))
    s.Command("emails:send").EveryMinute().WithoutOverlapping()
    s.Command("reports:generate").Fridays().At("17:00").OnOneRunner()
    s.Job(jobs.SendDigest{Plan: "pro"}).Name("pro-digest").Daily().OnOneRunner()
}
```

```rust [Rust]
#[schedule::tasks]
fn schedule(schedule: &mut Schedule) {
    schedule.use_cache("database");
    schedule.command("emails:send").every_minute().without_overlapping();
    schedule.command("reports:generate").fridays().at("17:00").on_one_runner();
}
```

:::

来源：[PHP 防重叠](https://laravel.com/php/docs/scheduling#preventing-task-overlaps) · [Go 防重叠](https://laravel.com/go/docs/scheduling#preventing-overlap) · [Rust 防重叠](https://laravel.com/rust/docs/scheduling#preventing-overlap)

## 6. 顺序、后台与亚分钟 {#schedule-advanced}

到的任务默认同时启动。
PHP 可用 `runInBackground()` 让任务并行。
Go 与 Rust 默认并发，用阻塞标记让后续任务等待。

| 语义 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 后台并行 | `runInBackground()` | 默认并发 | 默认并发 |
| 等待前序 | 默认串行 | `Blocking()` | `blocking()` |
| 亚分钟 | `everySecond()` | `EverySecond()` | `every_second()` |
| 中断亚分钟 | `schedule:interrupt` | `schedule:interrupt` | `schedule:interrupt` |

亚分钟任务到期后，`schedule:run` 会持续跑到分钟结束。
部署时用 `schedule:interrupt` 让旧进程尽早退出。
亚分钟任务应只做很轻的工作，重活派发到队列。

来源：[PHP 后台任务](https://laravel.com/php/docs/scheduling#background-tasks) · [Go 顺序执行](https://laravel.com/go/docs/scheduling#running-tasks-in-order) · [Rust 并发任务](https://laravel.com/rust/docs/scheduling#concurrent-tasks)

## 7. 输出与任务钩子 {#schedule-hooks}

三家都能把命令输出写到文件，并在任务前后插钩子。

| 语义 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 覆盖写 | `sendOutputTo($file)` | `SendOutputTo(path)` | `send_output_to(path)` |
| 追加写 | `appendOutputTo($file)` | `AppendOutputTo(path)` | `append_output_to(path)` |
| 前钩子 | `before(fn)` | `Before(fn)` | `.before(...)` |
| 后钩子 | `after(fn)` | `After(fn)` | `.after(...)` |
| 成功 | `onSuccess(fn)` | `OnSuccess(fn)` | `.on_success(...)` |
| 失败 | `onFailure(fn)` | `OnFailure(fn)` | `.on_failure(...)` |

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Schedule;

Schedule::command('emails:send')
    ->daily()
    ->before(function () {
        // 任务即将执行
    })
    ->onSuccess(function () {
        // 任务成功
    })
    ->onFailure(function () {
        // 任务失败
    });
```

```go [Go]
s.Command("emails:send").Daily().
    Before(func(ctx context.Context) error {
        slog.InfoContext(ctx, "Sending the emails.")
        return nil
    }).
    OnSuccess(func(ctx context.Context, result schedule.Result) error {
        slog.InfoContext(ctx, "Sent the emails.", "duration", result.Duration)
        return nil
    }).
    OnFailure(func(ctx context.Context, result schedule.Result) error {
        slog.ErrorContext(ctx, "Couldn't send the emails.", "error", result.Err)
        return nil
    })
```

```rust [Rust]
use laravel::event::Event;
use laravel::schedule::TaskResult;

schedule
    .command("emails:send")
    .daily()
    .before(async || tracing::info!("Sending emails"))
    .on_success(async |result: Event<TaskResult>| {
        tracing::info!(duration = %result.duration, "Sent emails");
    })
    .on_failure(async |result: Event<TaskResult>| {
        tracing::error!(error = ?result.error, "Couldn't send emails");
    });
```

:::

Go 的钩子收到 `schedule.Result`，含 `Err`、`ExitCode`、`Duration` 和输出路径。
Rust 的钩子收到 `Event<TaskResult>`。
失败定义为返回错误、panic 或非零退出码。

来源：[PHP 任务钩子](https://laravel.com/php/docs/scheduling#task-hooks) · [Go 任务钩子](https://laravel.com/go/docs/scheduling#task-hooks) · [Rust 任务钩子](https://laravel.com/rust/docs/scheduling#task-hooks)

## 8. 运行调度器 {#schedule-run}

三家都靠服务器上的一条 cron 每分钟触发 `schedule:run`。

```bash
# PHP
* * * * * cd /path-to-your-project && php artisan schedule:run >> /dev/null 2>&1

# Go 与 Rust（用编译后的二进制）
* * * * * cd /path-to-your-app && ./app schedule:run >> /dev/null 2>&1
```

| 场景 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 生产 | `schedule:run` | `./app schedule:run` | `./app schedule:run` |
| 本地 | `schedule:work` | `laravel schedule:work` | `laravel schedule:work` |
| 列表 | `schedule:list` | `laravel schedule:list` | `laravel schedule:list` |
| 托管 | 无对应 | Laravel Cloud 代管 | Laravel Cloud 代管 |

`schedule:run` 运行当前分钟所有到期任务，然后退出。
调度器不补跑停机期间错过的分钟。
本地用 `schedule:work` 在前台每分钟触发，不用配 cron。

来源：[PHP 运行调度器](https://laravel.com/php/docs/scheduling#running-the-scheduler) · [Go 运行调度器](https://laravel.com/go/docs/scheduling#running-the-scheduler) · [Rust 运行调度器](https://laravel.com/rust/docs/scheduling#running-the-scheduler)

## 9. 调度测试 {#schedule-test}

调度器只决定「何时跑」，测试直接测任务本身。
把工作放进命名的函数、命令或 job，测试里直接调用。
如果用了内联闭包，测试拿不到它，应先把逻辑提取成命名函数。

```rust
#[laravel::test]
async fn pruning_recent_users_empties_the_table(app: Application) -> laravel::Result<()> {
    app::console::prune_recent_users().await?;

    app.assert_database_count("recent_users", 0).await;

    Ok(())
}
```

来源：[PHP 调度](https://laravel.com/php/docs/scheduling) · [Go 调度测试](https://laravel.com/go/docs/scheduling#testing) · [Rust 调度测试](https://laravel.com/rust/docs/scheduling#testing)

## 10. 迁移要点速查 {#scheduling-migration}

| 要点 | 详见 |
| --- | --- |
| 定义入口改成函数加属性标记 | [§1](#schedule-define) |
| 回调里取依赖的方式 | [§1.1](#schedule-inject) |
| 命令与外部程序的拆词差异 | [§2.1](#schedule-command) |
| 长任务改成调度队列 job | [§2.2](#schedule-job) |
| 频率与约束方法名大小写 | [§3](#schedule-frequency) |
| Go/Rust 一律按 UTC 计算 | [§4](#schedule-timezone) |
| 防重叠与单实例的命名要求 | [§5](#schedule-overlap) |
| 顺序与亚分钟的处理 | [§6](#schedule-advanced) |
| 钩子的接收参数类型 | [§7](#schedule-hooks) |
| 生产 cron 与本地命令 | [§8](#schedule-run) |
| 测试直接调任务本身 | [§9](#schedule-test) |
