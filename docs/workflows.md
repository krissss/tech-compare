# 工作流（Workflows）

## 0. 一句话结论

工作流把跨天流程写成一段顺序代码。
每步只执行一次，结果被保存，然后跨 sleep、webhook、部署和 worker 重启续跑。
PHP 官方暂无对应组件。
Go 与 Rust 都有内建工作流，跑在已有队列 worker 上。

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 官方组件 | 该实现暂无对应能力 | `go.laravel.com/workflow` | `laravel::workflow` |
| 定义形态 | 无 | struct + `Handle(run)` | struct + `#[workflow]` impl |
| 逻辑单元 | 无 | `run.Do` / `run.Step` | `run.step` |
| 挂起 | 无 | `run.Sleep` / `run.WaitFor` | `run.sleep` / `run.wait_for` |
| 状态存储 | 无 | 五张表或 `memory` | 五张表或 `memory` |
| 初始入口 | 无 | `workflow.Start` | `.start()` |
| 恢复信号 | 无 | `workflow.Resume` + token | `workflow::resume` + token |
| 续跑方式 | 无 | 每次推进是一个 queued job | 每次推进是一个 queued job |

心智锚点：把工作流想成「可暂停的函数」。
每次推进 worker 都从头跑一遍 `Handle` 或 `handle`。
已记录的 step 直接回放，只执行第一个没记录的 step。
Go 写方法，Rust 写 async 函数，PHP 侧该实现暂无对应能力。

来源：[Go 工作流](https://laravel.com/go/docs/workflows) · [Rust 工作流](https://laravel.com/rust/docs/workflows)

## 1. 定义一个工作流 {#define}

Go 的 workflow 是 struct，字段是输入，逻辑写在 `Handle` 里。[Go 定义工作流](https://laravel.com/go/docs/workflows#defining-workflows)
Rust 的 workflow 是派生 `Queueable` 的 struct，配一个 `#[workflow]` impl。[Rust 定义工作流](https://laravel.com/rust/docs/workflows#defining-workflows)
两家的字段都要能序列化。
字段要带 `json` tag，且尽量只放 ID 这类简单数据。
PHP 侧该实现暂无对应能力，最接近的是队列任务链与批处理。

::: code-group

```php [PHP]
// 该实现暂无对应能力：PHP 官方文档没有 workflows 组件
// 跨天流程只能用 delayed job 链 + 状态列自己拼
// 见队列文档的任务链与任务批处理章节
```

```go [Go]
// workflows/onboard_user.go
package workflows

import (
    "context"
    "time"

    "go.laravel.com/workflow"
)

type OnboardUser struct {
    UserID int64 `json:"user_id"`
}

func (o OnboardUser) Handle(run *workflow.Run) error {
    if err := run.Do("send welcome email", o.sendWelcomeEmail); err != nil {
        return err
    }
    if err := run.Sleep(3 * 24 * time.Hour); err != nil {
        return err
    }
    return run.Do("send tips", o.sendTips)
}

func (o OnboardUser) sendWelcomeEmail(ctx context.Context) error {
    return nil
}

func (o OnboardUser) sendTips(ctx context.Context) error {
    return nil
}
```

```rust [Rust]
// src/workflows/onboard_user.rs
use laravel::queue::Queueable;
use laravel::time::ToSpan;
use laravel::workflow::{Run, workflow};

#[derive(Queueable)]
pub struct OnboardUser {
    pub user_id: i64,
}

#[workflow]
impl OnboardUser {
    async fn handle(self, run: &Run) -> laravel::Result<()> {
        run.step("send welcome email", self.send_welcome_email()).await?;

        run.sleep(3.days()).await?;

        run.step("send tips", self.send_tips()).await?;

        Ok(())
    }
}
```

:::

来源：[Go 定义工作流](https://laravel.com/go/docs/workflows#defining-workflows) · [Rust 定义工作流](https://laravel.com/rust/docs/workflows#defining-workflows)

## 2. 注册到应用 {#register}

worker 推进时要按名字找到工作流。
所以两家都要把类型注册进应用。
Go 在 `workflows.All` 列值，再传给 `laravel.Options.Workflows`。
Rust 用 `#[workflow]` 生成注册，默认名是类型的模块路径。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 注册清单 | 无 | `workflows.All` | `#[workflow]` |
| 接入点 | 无 | `laravel.Options.Workflows` | 自动 |
| 稳定名字 | 无 | `WorkflowName()` | `#[workflow(name = "...")]` |
| 专用队列 | 无 | `WorkflowOptions()` | `#[workflow(queue = "...")]` |

部署前给工作流固定名字。
否则重命名或移动类型会让在途的 run 找不到实现。[Rust 定义工作流](https://laravel.com/rust/docs/workflows#defining-workflows)

::: code-group

```php [PHP]
// 该实现暂无对应能力：无需注册工作流类型
```

```go [Go]
// workflows/workflows.go
package workflows

var All = []any{
    OnboardUser{},
    ApproveExpense{},
}

// bootstrap/app.go
return laravel.Options{
    Jobs:      jobs.All,
    Workflows: workflows.All,
}

// 固定名字与队列（可选）
func (Checkout) WorkflowName() string {
    return "orders.checkout"
}

func (Checkout) WorkflowOptions() workflow.Options {
    return workflow.Options{Queue: "workflows"}
}
```

```rust [Rust]
#[workflow(name = "orders.checkout", queue = "workflows")]
impl Checkout {
    async fn handle(self, run: &Run) -> laravel::Result<()> {
        run.step("charge card", self.charge_card()).await?;
        Ok(())
    }
}
```

:::

来源：[Go Setup](https://laravel.com/go/docs/workflows#setup) · [Rust 定义工作流](https://laravel.com/rust/docs/workflows#defining-workflows)

## 3. 推进模型 {#advance}

每次推进都是一个 queued job。[Go 推进](https://laravel.com/go/docs/workflows#how-a-run-advances)
worker 从头调用 `Handle` 或 `handle`。
已记录的 step 直接返回保存值。
第一个没记录的 step 才真正执行。
遇到 sleep、wait 或重试退避时挂起。
挂起的操作不返回，worker 结束当前 job，下次到点再推进。
没有 worker 会因为工作流在睡觉而空转。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 每次推进 | 无 | 一个 queued job | 一个 queued job |
| 入口重复跑 | 无 | `Handle` 从头 | `handle` 从头 |
| 已记录 step | 无 | 回放保存值 | 回放保存值 |
| 挂起时 | 无 | 操作不返回 | 操作不返回 |
| 确定性要求 | 无 | 同一点必须同路径 | 同一点必须同路径 |

Go 的规则：所有 I/O 放进 step，只在字段和 step/sleep/wait 返回值上分支。[Go Handle 规则](https://laravel.com/go/docs/workflows#rules-for-handle)
Rust 同理，`handle` 若 await 非 `Run` 操作就直接失败。[Rust handle 规则](https://laravel.com/rust/docs/workflows#rules-for-handle)

::: code-group

```php [PHP]
// 该实现暂无对应能力：没有从头部重放的执行模型
```

```go [Go]
func (o OnboardUser) Handle(run *workflow.Run) error {
    // 第 1 次推进：执行并保存
    // 第 2 次推进：直接返回已保存的结果
    projects, err := run.Step("count projects", o.countProjects)
    if err != nil {
        return err
    }
    if projects > 0 {
        return nil
    }
    return run.Do("send tips", o.sendTips)
}
```

```rust [Rust]
#[workflow]
impl OnboardUser {
    async fn handle(self, run: &Run) -> laravel::Result<()> {
        // 第 1 次推进：执行并保存
        // 第 2 次推进：直接返回已保存的结果
        if run.step("count projects", self.count_projects()).await? == 0 {
            run.step("send tips", self.send_tips()).await?;
        }
        Ok(())
    }
}
```

:::

来源：[Go 推进](https://laravel.com/go/docs/workflows#how-a-run-advances) · [Rust 推进](https://laravel.com/rust/docs/workflows#how-a-run-advances)

## 4. 步骤、重试与幂等 {#steps}

`Step` 执行一次并保存返回值。
只返回错误的步骤用 `Do` 或返回 `()` 的 step。
step 名在一次 run 内必须唯一。
循环里要把索引或 key 拼进名字。
值每轮都过一遍 JSON，所以要能序列化再反序列化。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 带返回值 | 无 | `run.Step` | `run.step` |
| 只返回错误 | 无 | `run.Do` | `run.step` + `()` |
| 默认重试 | 无 | 3 次，退避 10 秒与 1 分钟 | 3 次，退避 10 秒与 1 分钟 |
| 定制 | 无 | `Tries` / `Backoff` / `Timeout` | `.tries` / `.backoff` / `.timeout` |
| 立即失败 | 无 | `workflow.Fatal` | `workflow::fatal` |
| 幂等键 | 无 | `CurrentStep(ctx).Key` | `current_step().key()` |

worker 在 step 完成后、结果保存前崩溃，step 会重跑。
把 `Key` 或 `step.key()` 当幂等键传给支付网关，避免重复扣款。[Go 步骤](https://laravel.com/go/docs/workflows#steps) · [Rust 步骤](https://laravel.com/rust/docs/workflows#steps)

::: code-group

```php [PHP]
// 该实现暂无对应能力：没有可重放的持久化 step
```

```go [Go]
receipt, err := run.Step("charge card", c.chargeCard,
    workflow.Tries(5),
    workflow.Backoff(10*time.Second, time.Minute, 10*time.Minute),
    workflow.Timeout(30*time.Second),
)
if err != nil {
    return Receipt{}, err
}

// 幂等键
func (c Checkout) chargeCard(ctx context.Context) (Receipt, error) {
    res, err := httpclient.Header("Idempotency-Key", workflow.CurrentStep(ctx).Key).
        JSON(map[string]int64{"order_id": c.OrderID}).
        EnsureSuccessful().
        Post(ctx, "https://payments.example.com/charges")
    if err != nil {
        return Receipt{}, err
    }
    return res.JSON[Receipt]()
}
```

```rust [Rust]
let receipt = run
    .step("charge card", self.charge_card())
    .tries(5)
    .backoff([10.seconds(), 1.minutes(), 10.minutes()])
    .timeout(30.seconds())
    .await?;

// 幂等键
async fn charge_card(&self) -> laravel::Result<Receipt> {
    let step = workflow::current_step();

    client::post("https://payments.example.com/charges")
        .header("Idempotency-Key", step.key())
        .json(json!({ "order_id": self.order_id }))
        .await?;

    Ok(Receipt::default())
}
```

:::

来源：[Go 步骤](https://laravel.com/go/docs/workflows#steps) · [Rust 步骤](https://laravel.com/rust/docs/workflows#steps)

## 5. 并行步骤 {#parallel}

当前 worker 上也能并行跑多个 step。
Go 用 `run.Go`，返回 task，用 `Wait` 取值。
Rust 用 `task::try_join!`，任一步永久失败就取消其余。
跨多个 worker 扇出时，两家都靠 job batch 加一个恢复 token。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 本地并行 | 无 | `run.Go` + `task.Wait` | `task::try_join!` |
| 失败处理 | 无 | `Wait` 返回错误 | 取消其余 step |
| 跨 worker | 无 | job batch + token | job batch + token |

下一次挂起或生成 token 前，必须等所有 task 结束。[Go 并行步骤](https://laravel.com/go/docs/workflows#parallel-steps)
Rust 要避免 `task::select!` 和把 step 包进 spawn。[Rust handle 规则](https://laravel.com/rust/docs/workflows#rules-for-handle)

::: code-group

```php [PHP]
// 该实现暂无对应能力：没有并行 step 原语
```

```go [Go]
projects := run.Go("count projects", o.countProjects)
teammates := run.Go("count teammates", o.countTeammates)

p, err := projects.Wait()
if err != nil {
    return err
}
t, err := teammates.Wait()
if err != nil {
    return err
}
```

```rust [Rust]
use laravel::task;

let (projects, teammates) = task::try_join!(
    run.step("count projects", self.count_projects()),
    run.step("count teammates", self.count_teammates()),
)?;
```

:::

来源：[Go 并行步骤](https://laravel.com/go/docs/workflows#parallel-steps) · [Rust 并行步骤](https://laravel.com/rust/docs/workflows#parallel-steps)

## 6. 睡眠与等待恢复 {#wait}

`Sleep` 挂起一段时间，`SleepUntil` 挂起到某时刻。
sleep 是延迟队列 job，所以要支持延迟的连接。
SQS FIFO 不支持延迟，`sync` 会停在第一个 sleep。
等待外部人来决策时用 token。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 睡一段时间 | 无 | `run.Sleep` | `run.sleep` |
| 睡到某时刻 | 无 | `run.SleepUntil` | `run.sleep_until` |
| 命名 sleep | 无 | `workflow.Named` | `.named()` |
| 等待 token | 无 | `run.WaitFor` | `run.wait_for` |
| 带超时等待 | 无 | `run.WaitWithin` | `.timeout()` |
| 送值 | 无 | `workflow.Resume` | `workflow::resume` |
| 提前送值缓冲 | 无 | 由 store 处理 | `.claim()` |

token 是标识符，不是密钥。
要给恢复路由加授权策略或签名 URL。[Go 等待与恢复](https://laravel.com/go/docs/workflows#waiting-and-resuming) · [Rust 等待与恢复](https://laravel.com/rust/docs/workflows#waiting-and-resuming)
同一时刻只有一个未完成 run 能占用一个 token。
token 里带上记录 ID 和 `run.ID()`，避免旧页面误判新 run。

::: code-group

```php [PHP]
// 该实现暂无对应能力：没有可挂起的 wait/token 模型
```

```go [Go]
token := workflow.Token[Decision](
    fmt.Sprintf("expenses.%d.decision.%s", a.ExpenseID, run.ID()),
)
decision, err := run.WaitFor(token)
if err != nil {
    return err
}

// 另一个请求里送值
resumed, err := workflow.Resume(r, token, workflows.Approved)
if resumed == workflow.ResumeNotFound {
    // 没有未完成的 run 占用该 token
}
```

```rust [Rust]
let token = format!("expenses.{}.decision.{}", self.expense_id, run.id());

let decision = run
    .wait_for::<Decision>(token.clone())
    .timeout(3.days())
    .await?;

// 另一个请求里送值
let resumed = workflow::resume(token, Decision::Approved).await?;
if resumed == Resumed::NotFound {
    // 没有未完成的 run 占用该 token
}
```

:::

来源：[Go 睡眠](https://laravel.com/go/docs/workflows#sleeping) · [Rust 睡眠](https://laravel.com/rust/docs/workflows#sleeping) · [Go 等待与恢复](https://laravel.com/go/docs/workflows#waiting-and-resuming) · [Rust 等待与恢复](https://laravel.com/rust/docs/workflows#waiting-and-resuming)

## 7. 启动、去重与属性 {#start}

Go 的 `workflow.Start` 保存 run 并入队第一次推进，返回 run ID。[Go 启动 run](https://laravel.com/go/docs/workflows#starting-runs)
Rust 由 `#[workflow]` 生成 `.start()`，await 后返回 `RunId`。[Rust 启动 run](https://laravel.com/rust/docs/workflows#starting-runs)
连接和队列在启动时选定，贯穿整个 run。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 启动 | 无 | `workflow.Start` | `.start()` |
| 指定队列 | 无 | `OnConnection` / `OnQueue` | `.on_connection` / `.on_queue` |
| 延迟启动 | 无 | `Delay` / `DelayUntil` | `.delay()` |
| 只启动一次 | 无 | `StartOnce` + key | `.unique()` |
| 属性 | 无 | `workflow.Attribute` | `.attribute()` |
| 运行后改属性 | 无 | `run.SetAttribute` | `run.set_attribute()` |
| 完成即清理数据 | 无 | `PurgeWhenFinished` | `.purge_when_finished()` |

重复提交表单或 webhook 会启动两次 run。
用去重键防止第二次启动。
已有未完成 run 占用 key 时，返回已存在的那个。[Go 只启动一次](https://laravel.com/go/docs/workflows#starting-a-run-once) · [Rust 只启动一次](https://laravel.com/rust/docs/workflows#starting-a-run-once)

::: code-group

```php [PHP]
// 该实现暂无对应能力：没有 run、去重键或属性
```

```go [Go]
id, err := workflow.OnConnection("redis").
    OnQueue("workflows").
    Delay(time.Hour).
    Attribute("tenant", "acme").
    PurgeWhenFinished().
    Start(r, workflows.OnboardUser{UserID: user.ID})

started, err := workflow.StartOnce(r, "expenses.42", workflows.ApproveExpense{ExpenseID: 42})
if started.Outcome == workflow.StartedExisting {
    // 已经有一个未完成的 run
}
```

```rust [Rust]
let run_id = OnboardUser { user_id: user.id }
    .start()
    .on_connection("redis")
    .on_queue("workflows")
    .delay(1.hours())
    .attribute("tenant", "acme")
    .purge_when_finished()
    .await?;

let started = ApproveExpense { expense_id: 42 }
    .start()
    .unique(format!("expenses.42"))
    .await?;

if let Started::Existing(run_id) = started {
    // 已经有一个未完成的 run
}
```

:::

属性在推进结束时保存，值要短且不含敏感信息。
清理后仍保留 ID、状态、属性和步骤名，但输入显示为 `<data deleted>`。

来源：[Go 启动 run](https://laravel.com/go/docs/workflows#starting-runs) · [Rust 启动 run](https://laravel.com/rust/docs/workflows#starting-runs)

## 8. 存储与命令 {#store}

默认存 `database`，测试自动切 `memory`。
`memory` 在进程退出时丢掉所有 run，不能用于生产。
`WORKFLOW_STORE` 用来选 store。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 默认 store | 无 | `database` | `database` |
| 测试 store | 无 | `memory` | `memory` |
| 建表 | 无 | `workflow.CreateTables` | `laravel::workflow::tables!()` |
| 换连接 | 无 | `DB_WORKFLOW_CONNECTION` | `DB_WORKFLOW_CONNECTION` |
| 列表 | 无 | `workflow:list` | `workflow:list` |
| 详情 | 无 | `workflow:show` | `workflow:show` |
| 清理 | 无 | `workflow:prune` | `workflow:prune` |
| 手动推进 | 无 | `workflow:recover` | `workflow:recover` |

五张表：`workflow_runs`、`workflow_steps`、`workflow_waits`、`workflow_resumes`、`workflow_attributes`。[Go 工作流表](https://laravel.com/go/docs/workflows#the-workflow-tables) · [Rust 工作流表](https://laravel.com/rust/docs/workflows#the-workflow-tables)

::: code-group

```php [PHP]
// 该实现暂无对应能力：没有工作流存储与命令
```

```go [Go]
// database/migrations/2026_01_01_000000_create_workflow_tables.go
func createWorkflowTables(ctx context.Context) error {
    return workflow.CreateTables(ctx)
}

// 选 store
return laravel.Options{
    Workflows: workflows.All,
    Register: func(app *laravel.Registrar) error {
        app.WorkflowStore("dynamodb", dynamo.NewStore(
            app.Env().String("DYNAMO_WORKFLOWS_TABLE", "workflows"),
        ))
        return nil
    },
}
```

```rust [Rust]
// database/migrations/2026_01_01_000000_create_workflow_tables.rs
laravel::workflow::tables!();

// src/config/workflow.rs
#[config::section]
fn workflow(env: &Env) -> Workflow {
    let mut workflow = Workflow::from_env(env);
    workflow.add_store("database", DatabaseStore::new().connection("workflows"));
    workflow
}
```

:::

来源：[Go 选择 store](https://laravel.com/go/docs/workflows#choosing-a-store) · [Rust 选择 store](https://laravel.com/rust/docs/workflows#choosing-a-store)

## 9. 迁移要点速查 {#workflows-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| PHP 该实现暂无对应能力 | 见开头结论 |
| struct 加 `Handle` 或 `#[workflow]` impl | [§1](#define) |
| 注册清单与稳定名字 | [§2](#register) |
| 每次推进从头重放 | [§3](#advance) |
| step 唯一、重试、幂等键 | [§4](#steps) |
| 并行与跨 worker 扇出 | [§5](#parallel) |
| sleep、token、恢复与超时 | [§6](#wait) |
| 启动、去重与属性 | [§7](#start) |
| 五张表与 CLI 命令 | [§8](#store) |
