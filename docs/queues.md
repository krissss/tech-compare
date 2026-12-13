# 队列（Queues）

## 0. 一句话结论

三家都把耗时工作封装成 job，交给独立的 worker 在后台执行。
差别在四处：

- job 长成什么
- 怎么派发和指定队列
- 重试与超时写在哪
- 失败后怎么清理

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| job 形态 | `class` + `ShouldQueue` + `Queueable` trait | struct + `Handle(ctx) error` | struct + `#[derive(Queueable)]` + `#[job]` impl |
| 注册 | 无需注册，类自动加载 | 加进 `jobs.All` | 自动发现，无需注册 |
| 派发 | `ProcessPodcast::dispatch($podcast)` | `queue.Dispatch(r, job)` | `job.dispatch().await?` |
| 指定队列/连接/延迟 | `onQueue()` `onConnection()` `delay()` | `OnQueue()` `OnConnection()` `Delay()` | `.on_queue()` `.on_connection()` `.delay()` |
| 重试与退避 | `#[Tries]` attribute 或 `tries()` | `JobOptions() queue.Options` | `#[job(tries, backoff)]` |
| 超时 | `#[Timeout]` attribute | `queue.Options{Timeout}` | `#[job(timeout)]` |
| 失败清理 | `failed(?Throwable $e)` | `Failed(ctx, err)` | `async fn failed` |
| 链式 | `Bus::chain([...])` | chains | chains |
| 批次 | `Bus::batch([...])` | batches | batches |
| worker | `php artisan queue:work` | `laravel queue:work` | `laravel queue:work` |

心智锚点：job 是「一份可序列化的数据 + 一个执行方法」。
PHP 用 trait 和 attribute，Go 用结构体方法返回 options，Rust 用 `#[job]` 的属性参数。
把 `queue.Dispatch(r, job)` 记成 `job.dispatch().await` 就走对了一半。

来源：[PHP 队列](https://laravel.com/php/docs/queues) · [Go 队列](https://laravel.com/go/docs/queues) · [Rust 队列](https://laravel.com/rust/docs/queues)

## 1. 定义一个 Job {#queues-define}

::: code-group

```php [PHP]
<?php

namespace App\Jobs;

use App\Models\Podcast;
use App\Services\AudioProcessor;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

class ProcessPodcast implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public Podcast $podcast,
    ) {}

    public function handle(AudioProcessor $processor): void
    {
        // 处理上传的播客
    }
}
```

```go [Go]
// jobs/process_podcast.go
package jobs

import (
    "context"

    "go.laravel.com/model"

    "app/models"
    "app/store"
)

type ProcessPodcast struct {
    PodcastID int64
}

func (j ProcessPodcast) Handle(ctx context.Context) error {
    podcast, err := model.Find[models.Podcast](ctx, j.PodcastID)
    if err != nil {
        return err
    }

    return store.ProcessPodcast(ctx, podcast)
}

// jobs/jobs.go
var All = []any{
    ProcessPodcast{},
}
```

```rust [Rust]
// src/jobs/process_podcast.rs
use laravel::queue::{Queueable, job};

use crate::models::Podcast;

#[derive(Queueable)]
pub struct ProcessPodcast {
    pub podcast_id: i64,
}

#[job]
impl ProcessPodcast {
    async fn handle(self) -> laravel::Result<()> {
        let podcast = Podcast::find_or_fail(self.podcast_id).await?;

        Ok(())
    }
}
```

:::

PHP 的 job 实现 `ShouldQueue` 并使用 `Queueable` trait。
Go 的 job 是带 `Handle(ctx) error` 的 struct，要手动加进 `jobs.All`。
Rust 的 job 派生 `Queueable`，并用 `#[job]` 标记一个 impl。
`make:job` 命令可生成 PHP 和 Go 的 job 骨架。
队列会把 job 字段序列化，所以字段只放普通数据或模型，不放连接和文件句柄。

来源：[PHP 创建 Job](https://laravel.com/php/docs/queues#creating-jobs) · [Go 创建 Job](https://laravel.com/go/docs/queues#creating-jobs) · [Rust 创建 Job](https://laravel.com/rust/docs/queues#creating-jobs)

### 1.1 job 里直接用模型 {#queues-model}

三家都支持把模型存进 job。
派发时只序列化主键，`Handle` 前 worker 从数据库重新读取。

::: code-group

```php [PHP]
<?php

use App\Models\Podcast;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

class ProcessPodcast implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public Podcast $podcast,
    ) {}
}
```

```go [Go]
type SendWelcomeEmail struct {
    User models.User `queue:"model"`
}

func (j SendWelcomeEmail) Handle(ctx context.Context) error {
    // j.User.Email 已是最新数据
    return nil
}
```

```rust [Rust]
#[derive(Queueable)]
pub struct ProcessPodcast {
    pub podcast: Podcast,
}

#[job]
impl ProcessPodcast {
    async fn handle(self) -> laravel::Result<()> {
        // self.podcast 已重新加载
        Ok(())
    }
}
```

:::

关联关系不会被序列化，需要时显式加载。
模型行被删除时，worker 默认删掉 job。
Go 用 `FailWhenMissingModels`，Rust 用 `fail_when_missing_models` 改成让 job 永久失败。

来源：[PHP 创建 Job](https://laravel.com/php/docs/queues#creating-jobs) · [Go job 中的模型](https://laravel.com/go/docs/queues#models-in-jobs) · [Rust job 中的模型](https://laravel.com/rust/docs/queues#models-in-jobs)

## 2. 派发 Job {#queues-dispatch}

### 2.1 基础派发 {#dispatch-basic}

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use App\Jobs\ProcessPodcast;
use App\Models\Podcast;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class PodcastController extends Controller
{
    public function store(Request $request): RedirectResponse
    {
        $podcast = Podcast::create(/* ... */);

        ProcessPodcast::dispatch($podcast);
        ProcessPodcast::dispatchIf($accountActive, $podcast);
        ProcessPodcast::dispatchUnless($accountSuspended, $podcast);

        return redirect('/podcasts');
    }
}
```

```go [Go]
func Store(r *web.Request) *web.Response {
    podcast := models.Podcast{Title: form.Title}
    if err := model.Create(r, &podcast); err != nil {
        return web.Fail(err)
    }

    _, err := queue.Dispatch(r, jobs.ProcessPodcast{PodcastID: podcast.ID})
    if err != nil {
        return web.Fail(err)
    }

    return web.Redirect("/podcasts")
}
```

```rust [Rust]
use laravel::model::create;
use laravel::prelude::*;

use crate::jobs::ProcessPodcast;

pub async fn store(Valid(form): Valid<NewPodcast>) -> laravel::Result<Redirect> {
    let podcast = create!(Podcast { title: &form.title }).await?;

    ProcessPodcast { podcast }.dispatch().await?;

    Ok(Redirect::to("/podcasts"))
}
```

:::

派发返回 job 的 ID。
handler 传 `r`，其它地方传 `ctx`。
可从 handler、命令、调度任务、监听器或其它 job 里派发。

来源：[PHP 派发 Job](https://laravel.com/php/docs/queues#dispatching-jobs) · [Go 派发 Job](https://laravel.com/go/docs/queues#dispatching-jobs) · [Rust 派发 Job](https://laravel.com/rust/docs/queues#dispatching-jobs)

### 2.2 队列、连接与延迟 {#dispatch-options}

::: code-group

```php [PHP]
ProcessPodcast::dispatch($podcast)->onQueue('processing');
```

```go [Go]
_, err := queue.OnConnection("reports").
    OnQueue("podcasts").
    Delay(10 * time.Minute).
    Dispatch(r, jobs.ProcessPodcast{PodcastID: podcast.ID})
```

```rust [Rust]
ProcessPodcast { podcast }
    .dispatch()
    .on_connection("redis")
    .on_queue("podcasts")
    .delay(10.minutes())
    .await?;
```

:::

`onQueue` 只在同一连接内换队列，不换连接。
PHP 也支持 `onConnection()`，延迟用 `delay(now()->plus(minutes: 10))`。
Go 的 `DelayUntil(t)` 接受绝对时间。
`sync` 连接会忽略延迟，立即执行 job。
多队列可按优先级启动 worker，例如 `queue:work --queue=high,default`。

来源：[PHP 队列与连接](https://laravel.com/php/docs/queues#customizing-the-queue-and-connection) · [Go 连接队列与延迟](https://laravel.com/go/docs/queues#connections-queues-and-delays) · [Rust 连接队列与延迟](https://laravel.com/rust/docs/queues#connections-queues-and-delays)

### 2.3 同步派发 {#dispatch-sync}

想在当前进程立即执行、不走 worker 时用同步派发。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| API | `dispatchSync()` | `queue.DispatchSync()` | `dispatch_sync()` |
| 返回 | handle 结果 | handle 的 error | handle 的结果或错误 |
| 事务中 | 立即执行 | 立即执行 | 立即执行，能看到未提交写入 |

来源：[PHP 同步派发](https://laravel.com/php/docs/queues#synchronous-dispatching) · [Go 同步派发](https://laravel.com/go/docs/queues#synchronous-dispatching) · [Rust 同步派发](https://laravel.com/rust/docs/queues#synchronous-dispatching)

### 2.4 事务中的派发 {#dispatch-transaction}

在数据库事务里派发 job 时，三家都等事务提交后才真正入队。
事务回滚则丢弃 job。
Go 在事务内 `Dispatch` 立即返回 `JobID`，push 发生在 commit 后。
Rust 行为相同。
commit 后 push 失败时，错误由事务返回，但数据库改动已提交，应重试派发而不是重跑事务。

来源：[PHP 事务中的 Job](https://laravel.com/php/docs/queues#jobs-and-database-transactions) · [Go 事务中的 Job](https://laravel.com/go/docs/queues#jobs-and-database-transactions) · [Rust 事务中的 Job](https://laravel.com/rust/docs/queues#database-transactions)

## 3. 重试、退避与超时 {#queues-retry}

默认只尝试一次。失败一次即永久失败。
三家都在 job 定义处配置重试。

::: code-group

```php [PHP]
<?php

use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Queue\Attributes\Backoff;
use Illuminate\Queue\Attributes\Timeout;
use Illuminate\Queue\Attributes\Tries;

#[Tries(5)]
#[Backoff([10, 60])]
#[Timeout(120)]
class ProcessPodcast implements ShouldQueue
{
    use Queueable;
}
```

```go [Go]
func (ProcessPodcast) JobOptions() queue.Options {
    return queue.Options{
        Queue:   "podcasts",
        Tries:   3,
        Backoff: []time.Duration{10 * time.Second, time.Minute},
        Timeout: 2 * time.Minute,
    }
}
```

```rust [Rust]
use laravel::prelude::*;
use laravel::queue::job;

#[job(
    queue = "podcasts",
    tries = 3,
    backoff = [10.seconds(), 1.minutes()],
    timeout = 2.minutes(),
)]
impl ProcessPodcast {
    // ...
}
```

:::

`Backoff` 的每一项对应一次重试前的等待，最后一项对后续重试重复。
CLI 可用 `queue:work --tries=3` 给所有 job 设默认值，job 自身的配置优先。
按时间窗口重试时，PHP 用 `retryUntil()`，Go 用 `RetryFor`，Rust 用 `retry_for`。
频繁 release 的 job 可配 `MaxErrors` 限制意外错误次数。

来源：[PHP 最大尝试次数](https://laravel.com/php/docs/queues#max-job-attempts-and-timeout) · [Go 重试与超时](https://laravel.com/go/docs/queues#job-options) · [Rust 重试与超时](https://laravel.com/rust/docs/queues#job-options)

## 4. job 内部控制 {#queues-control}

worker 把当前尝试信息交给 job。
job 可删除、延迟重放或永久失败自己。

::: code-group

```php [PHP]
<?php

use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Queue\InteractsWithQueue;

class ProcessPodcast implements ShouldQueue
{
    use Queueable, InteractsWithQueue;

    public function handle(): void
    {
        if ($this->shouldSkip()) {
            $this->delete();

            return;
        }

        $this->release(30);
    }
}
```

```go [Go]
func (j ProcessPodcast) Handle(ctx context.Context) error {
    podcast, err := model.Find[models.Podcast](ctx, j.PodcastID)
    switch {
    case errors.Is(err, sql.ErrNoRows):
        return queue.Delete()
    case err != nil:
        return err
    case !podcast.Uploaded:
        return queue.Release(30 * time.Second)
    }

    return nil
}
```

```rust [Rust]
use laravel::queue::{Attempt, job};

#[job(retry_for = 1.hours())]
impl ProcessPodcast {
    async fn handle(self, attempt: &Attempt) -> laravel::Result<()> {
        if self.podcast.archived {
            attempt.delete();
            return Ok(());
        }

        attempt.release(30.seconds());

        Ok(())
    }
}
```

:::

PHP 用 `InteractsWithQueue` trait 拿到 `delete()` 与 `release()`。
Go 从 `Handle` 返回 `queue.Delete()`、`queue.Release(d)` 或 `queue.Fail(err)`。
Rust 从 `&Attempt` 调用 `delete()`、`release(d)` 或 `fail(err)`。
releases 会计入尝试次数，频繁重放宜用时间窗口。

来源：[PHP 手动交互](https://laravel.com/php/docs/queues#releasing-jobs) · [Go job 内部控制](https://laravel.com/go/docs/queues#inside-a-job) · [Rust job 内部控制](https://laravel.com/rust/docs/queues#inside-a-job)

## 5. 失败清理 {#queues-failed}

job 永久失败时可跑清理逻辑。

::: code-group

```php [PHP]
<?php

use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Throwable;

class ProcessPodcast implements ShouldQueue
{
    use Queueable;

    public function failed(?Throwable $exception): void
    {
        // 通知用户或回滚部分工作
    }
}
```

```go [Go]
func (j ProcessPodcast) Failed(ctx context.Context, err error) error {
    _, updateErr := db.Table("podcasts").
        WhereEq("id", j.PodcastID).
        Update(ctx, db.Values{"failure": err.Error()})

    return updateErr
}
```

```rust [Rust]
use laravel::queue::job;

#[job(tries = 3)]
impl ProcessPodcast {
    async fn failed(self, error: &laravel::Error) -> laravel::Result<()> {
        // 从存储里的 payload 重新反序列化，内存改动不会带进来
        Ok(())
    }
}
```

:::

失败 Hook 拿到的是从 payload 重建的新实例。
`handle` 里对内存对象做的修改不会带进失败 Hook。

来源：[PHP 失败后清理](https://laravel.com/php/docs/queues#cleaning-up-after-failed-jobs) · [Go 失败处理](https://laravel.com/go/docs/queues#handling-failures) · [Rust 失败处理](https://laravel.com/rust/docs/queues#handling-failures)

## 6. 防抖、唯一与限流 {#queues-debounce}

短时间内重复派发时，只执行最后一次叫防抖。

::: code-group

```php [PHP]
<?php

use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Queue\Attributes\DebounceFor;

#[DebounceFor(30)]
class UpdateSearchIndex implements ShouldQueue
{
    use Queueable;

    public function __construct(public int $productId) {}

    public function debounceId(): string
    {
        return (string) $this->productId;
    }
}
```

```go [Go]
type UpdateSearchIndex struct {
    PostID int64
}

func (UpdateSearchIndex) JobOptions() queue.Options {
    return queue.Options{DebounceFor: 30 * time.Second, MaxWait: 2 * time.Minute}
}

func (j UpdateSearchIndex) DebounceID() string {
    return strconv.FormatInt(j.PostID, 10)
}
```

```rust [Rust]
use laravel::queue::{Queueable, job};

#[derive(Queueable)]
pub struct UpdateSearchIndex {
    pub post_id: i64,
}

#[job(debounce_for = 30.seconds(), max_wait = 2.minutes())]
impl UpdateSearchIndex {
    fn debounce_id(&self) -> i64 {
        self.post_id
    }

    async fn handle(self) -> laravel::Result<()> {
        Ok(())
    }
}
```

:::

防抖状态存在默认 cache store。
多机部署要用共享 store，例如 `database` 或 `redis`，见[缓存](./cache.md)。
PHP 另有 `ShouldBeUnique` 保证同一时刻队列中只有一个实例。
限流用 job 中间件，见下一节。

来源：[PHP 防抖 Job](https://laravel.com/php/docs/queues#debounced-jobs) · [Go 防抖 Job](https://laravel.com/go/docs/queues#debounced-jobs) · [Rust 防抖 Job](https://laravel.com/rust/docs/queues#debounced-jobs)

## 7. Job 中间件 {#queues-middleware}

多个 job 共享的守卫逻辑抽成中间件。

::: code-group

```php [PHP]
<?php

namespace App\Jobs\Middleware;

use Closure;
use Illuminate\Support\Facades\Redis;

class RateLimited
{
    public function handle(object $job, Closure $next): void
    {
        Redis::throttle('key')->block(0)->allow(1)->every(5)->then(
            function () use ($job, $next) {
                $next($job);
            },
            function () use ($job) {
                $job->release(5);
            },
        );
    }
}

// 在 job 里挂上
public function middleware(): array
{
    return [new RateLimited];
}
```

```go [Go]
func (ProcessPodcast) Middleware() []queue.Middleware {
    return []queue.Middleware{RateLimit{}}
}
```

```rust [Rust]
use laravel::queue::{Next, middleware};
use laravel::rate_limit::{self, Limit};

#[middleware]
pub async fn mail_rate_limit(next: Next) -> laravel::Result<()> {
    rate_limit::attempt("mail", Limit::per_second(14)).await??;

    next.run().await
}
```

:::

PHP 用 `middleware()` 返回对象数组，也可用 `RateLimiter::for` 定义命名限流器。
Go 用 `Middleware()` 返回中间件切片。
Rust 用 `#[middleware]` 标记 async 函数，`next.run().await` 继续。
`next` 之前的参数由容器注入，之后的参数在挂载时传入。

来源：[PHP Job 中间件](https://laravel.com/php/docs/queues#job-middleware) · [Go Job 中间件](https://laravel.com/go/docs/queues#job-middleware) · [Rust Job 中间件](https://laravel.com/rust/docs/queues#job-middleware)

## 8. 链与批次 {#queues-chain-batch}

链按顺序执行，一个失败后面全停。
批次并行执行，通过回调汇总结果。

::: code-group

```php [PHP]
<?php

use App\Jobs\OptimizePodcast;
use App\Jobs\ProcessPodcast;
use App\Jobs\ReleasePodcast;
use Illuminate\Bus\Batch;
use Illuminate\Support\Facades\Bus;

Bus::chain([
    new ProcessPodcast,
    new OptimizePodcast,
    new ReleasePodcast,
])->dispatch();

$batch = Bus::batch([
    new ProcessPodcast,
    new OptimizePodcast,
])->then(function (Batch $batch) {
    // 全部完成
})->catch(function (Batch $batch, Throwable $e) {
    // 有 job 失败
})->dispatch();
```

```go [Go]
_, err = queue.NewChain(
    jobs.ProcessPodcast{PodcastID: podcast.ID},
    jobs.OptimizePodcast{PodcastID: podcast.ID},
    jobs.ReleasePodcast{PodcastID: podcast.ID},
).Dispatch(r)
```

```rust [Rust]
queue::chain((
    ProcessPodcast { podcast_id },
    OptimizePodcast { podcast_id },
))
.await?;
```

:::

PHP 的批次回调有 `then`、`catch`、`finally`、`progress`。
Go 与 Rust 的 chains 和 batches 用法见各自文档，此处只列入口。

来源：[PHP Job 链](https://laravel.com/php/docs/queues#job-chaining) · [Go Job 链](https://laravel.com/go/docs/queues#job-chains) · [Rust Job 链](https://laravel.com/rust/docs/queues#job-chains)

## 9. 运行 Worker {#queues-worker}

三家都用一个长驻进程拉取并执行 job。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 命令 | `php artisan queue:work` | `laravel queue:work` | `laravel queue:work` |
| 指定队列 | `--queue=high,default` | `--queue=high,default` | `--queue=high,default` |
| 指定尝试 | `--tries=3` | 见 job 的 `JobOptions` | 见 job 的 `#[job]` |
| 本地开发 | `sync` 连接直接跑 | 无数据库时用 `sync` | 无数据库时用 `sync` |
| 部署后 | 需重启 worker | 需重启 worker | 需重启 worker |

```bash
php artisan queue:work --queue=high,default --tries=3
laravel queue:work --queue=high,default
```

worker 是长驻进程，启动后不感知代码改动，部署时要重启。
生产环境用进程管理器守护 worker。

来源：[PHP 运行 Worker](https://laravel.com/php/docs/queues#running-the-queue-worker) · [Go 运行 Worker](https://laravel.com/go/docs/queues#running-the-worker) · [Rust 运行 Worker](https://laravel.com/rust/docs/queues#running-the-worker)

## 10. 队列测试 {#queues-test}

测试派发方时用 fake 断言 job 是否入队，不实际执行。

::: code-group

```php [PHP]
<?php

use App\Jobs\ProcessPodcast;
use Illuminate\Support\Facades\Queue;

Queue::fake();

ProcessPodcast::dispatch($podcast);

Queue::assertPushed(ProcessPodcast::class);
Queue::assertPushedOn('processing', ProcessPodcast::class);
```

```go [Go]
func TestPodcastIsQueued(t *testing.T) {
    client := tests.New(t)
    queued := queuetest.New(client)

    client.PostJSON("/api/podcasts", map[string]any{"title": "News"}).AssertCreated()

    queued.AssertPushed(func(job queuetest.Job[jobs.ProcessPodcast]) bool {
        return job.Queue == "podcasts"
    })
}
```

```rust [Rust]
use laravel::queue;
use laravel::testing::prelude::*;

#[laravel::test]
async fn podcast_is_queued(app: Application) -> laravel::Result<()> {
    let queue = queue::fake();

    queue.assert_pushed_where::<ProcessPodcast>(|job| job.queue() == "podcasts");

    Ok(())
}
```

:::

来源：[PHP 队列测试](https://laravel.com/php/docs/queues#testing) · [Go 队列测试](https://laravel.com/go/docs/queues#testing) · [Rust 队列测试](https://laravel.com/rust/docs/queues#testing)

## 11. 迁移要点速查 {#queues-migration}

| 要点 | 详见 |
| --- | --- |
| job 类改 struct 加 `#[job]` | [§1](#queues-define) |
| 模型字段序列化方式 | [§1.1](#queues-model) |
| 派发改成 `Dispatch` / `dispatch().await` | [§2.1](#dispatch-basic) |
| 连接队列延迟的写法差异 | [§2.2](#dispatch-options) |
| 同步派发的 API | [§2.3](#dispatch-sync) |
| 事务中入队的时机 | [§2.4](#dispatch-transaction) |
| 重试退避超时配置位置 | [§3](#queues-retry) |
| 删除重放失败的 API | [§4](#queues-control) |
| 失败 Hook 的名字 | [§5](#queues-failed) |
| 防抖与唯一的实现 | [§6](#queues-debounce) |
| 中间件从类改成函数或方法 | [§7](#queues-middleware) |
| 链与批次的入口 | [§8](#queues-chain-batch) |
| worker 命令与部署 | [§9](#queues-worker) |
| fake 断言的 API | [§10](#queues-test) |
