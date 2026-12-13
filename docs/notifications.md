# 通知（Notifications）

## 0. 一句话结论

三家都用「一个通知描述事件，多个渠道各构建一条消息」的模型。
差别在三个地方：

- 通知和消息怎么定义
- 收件人怎么声明路由
- 渠道在运行期决定还是编译期决定

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 通知形态 | class + `via()` + `toMail()` | struct + `Messages()` | struct + `#[notification]` impl |
| 渠道方法 | `toMail` / `toDatabase` 等 | `Messages` 里填 `Mail` / `Channels` | `mail` / `sms` / `slack` 方法 |
| 收件人 | `Notifiable` trait + User model | 任意类型 + `MailAddress` 等方法 | 任意类型 + `ReceivesMail` 等 trait |
| 内置渠道 | mail / database / broadcast / vonage / slack | mail / sms / slack | mail / sms / slack |
| 选渠道 | `via()` 运行期返回 | `Messages()` 里决定是否填 | `channels()` 运行期或默认全发 |
| 缺路由 | 运行时拿到空值 | 零值跳过该渠道 | trait 缺失编译不过 |
| 发送 | `notify()` / `Notification::send()` | `notification.Queue` / `Send` | `notification::to().queue()` / `send()` |
| 队列 | `ShouldQueue` + `Queueable` | `notification.Queue` | `.queue()` |
| 测试 | `Notification::fake()` | `notificationtest.New` | `notification::fake()` |

心智锚点：PHP 把渠道写在通知类的 `via()` 里，收件人靠 trait。
Go 把渠道消息都塞进一个 `notification.Messages`，收件人靠约定的方法。
Rust 把每个渠道写成一个方法，收件人靠 trait，缺哪个 trait 就编译不过。

来源：[PHP 通知](https://laravel.com/php/docs/notifications) · [Go 通知](https://laravel.com/go/docs/notifications) · [Rust 通知](https://laravel.com/rust/docs/notifications)

## 1. 定义通知 {#define}

三家的通知都是一个数据容器加若干消息构建方法。[PHP 生成通知](https://laravel.com/php/docs/notifications#generating-notifications) · [Go 写通知](https://laravel.com/go/docs/notifications#writing-notifications) · [Rust 写通知](https://laravel.com/rust/docs/notifications#writing-notifications)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 生成命令 | `make:notification` | 无，手写 struct | 无，手写 struct |
| 存放位置 | `app/Notifications` | `app/notifications` 包 | `src/notifications.rs` |
| 数据 | public 属性/构造函数 | struct 字段 | struct 字段 |
| 消息入口 | `toMail()` 等方法 | 单个 `Messages()` | `#[notification]` impl 内多方法 |

Go 的 `Messages` 不收 `ctx`，不能查库也不能构建 URL。[Go 写通知](https://laravel.com/go/docs/notifications#writing-notifications)
要用的模型和 URL 先在 handler 里备好，再作为字段传进通知。
Rust 的渠道方法是同步的，但能直接拿到 route 和配置。[Rust 写通知](https://laravel.com/rust/docs/notifications#writing-notifications)

::: code-group

```php [PHP]
<?php

namespace App\Notifications;

use App\Models\Invoice;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class InvoicePaid extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public Invoice $invoice) {}

    public function via(object $notifiable): array
    {
        return ['mail', 'database'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->greeting('Hello!')
            ->line('One of your invoices has been paid!')
            ->action('View Invoice', url('/invoice/'.$this->invoice->id))
            ->line('Thank you for using our application!');
    }

    public function toArray(object $notifiable): array
    {
        return ['invoice_id' => $this->invoice->id];
    }
}
```

```go [Go]
// notifications/invoice_paid.go
package notifications

import (
    "fmt"

    "go.laravel.com/notification"
    "go.laravel.com/sms"

    "app/mails"
    "app/models"
)

type InvoicePaid struct {
    Invoice models.Invoice
}

func (n InvoicePaid) Messages(user *models.User) (notification.Messages, error) {
    return notification.Messages{
        Mail: mails.InvoicePaidEmail{Name: user.Name, InvoiceID: n.Invoice.ID},
        Channels: []any{
            sms.Text{Body: fmt.Sprintf("Invoice #%d is paid. Thanks!", n.Invoice.ID)},
        },
    }, nil
}
```

```rust [Rust]
use laravel::mail::Mailable;
use laravel::notification;

use crate::mail::InvoicePaidEmail;

pub struct InvoicePaid {
    pub invoice: Invoice,
}

#[notification]
impl InvoicePaid {
    fn mail(&self, user: &User) -> impl Mailable {
        InvoicePaidEmail {
            name: user.name.clone(),
            invoice_id: self.invoice.id,
        }
    }

    fn sms(&self, _user: &User) -> String {
        format!("Invoice #{} is paid. Thanks!", self.invoice.id)
    }
}
```

:::

来源：[PHP 生成通知](https://laravel.com/php/docs/notifications#generating-notifications) · [Go 写通知](https://laravel.com/go/docs/notifications#writing-notifications) · [Rust 写通知](https://laravel.com/rust/docs/notifications#writing-notifications)

## 2. 收件人与路由 {#notifiable}

收件人是能收通知的类型，不限于 User。[PHP Notifiable trait](https://laravel.com/php/docs/notifications#using-the-notifiable-trait) · [Go Notifiables](https://laravel.com/go/docs/notifications#notifiables) · [Rust Notifiables](https://laravel.com/rust/docs/notifications#notifiables)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 声明方式 | `use Notifiable` | 实现约定方法 | 实现 trait |
| 邮箱 | 自动读 `email` 属性 | `MailAddress()` | `ReceivesMail::mail_address()` |
| 手机 | 按渠道包约定 | `SMSNumber()` | `ReceivesSms::sms_number()` |
| Slack | 按渠道包约定 | `SlackRoute()` | `ReceivesSlack::slack_route()` |
| 缺值行为 | 运行时空值 | 零值跳过该渠道 | `None` 跳过该渠道 |
| 缺能力行为 | 运行时报错 | 发送时 panic | 编译不过 |

Go 的空手机号返回空字符串即可，该用户仍会收到邮件。[Go Notifiables](https://laravel.com/go/docs/notifications#notifiables)
Rust 缺 `ReceivesSms` 实现时，发送含 sms 的通知编译不过。[Rust Notifiables](https://laravel.com/rust/docs/notifications#notifiables)

::: code-group

```php [PHP]
<?php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Notifications\Notification;

class User extends Authenticatable
{
    use Notifiable;

    public function routeNotificationForMail(Notification $notification): array|string
    {
        // 只返回邮箱
        return $this->email_address;

        // 或返回邮箱与姓名
        // return [$this->email_address => $this->name];
    }
}
```

```go [Go]
// models/user.go
func (u User) MailAddress() mail.Address {
    return mail.Address{Name: u.Name, Email: u.Email}
}

func (u User) SMSNumber() string {
    return u.Phone
}

// models/team.go
func (t Team) SlackRoute() slack.Route {
    return slack.Route{Channel: t.SlackChannelID}
}
```

```rust [Rust]
use laravel::mail::Address;
use laravel::notification::{ReceivesMail, ReceivesSlack, ReceivesSms};
use laravel::slack::Route;
use laravel::sms::PhoneNumber;

impl ReceivesMail for User {
    fn mail_address(&self) -> Option<Address> {
        Some(Address::new(&self.email).with_name(&self.name))
    }
}

impl ReceivesSms for User {
    fn sms_number(&self) -> Option<PhoneNumber> {
        self.phone.as_deref().map(PhoneNumber::new)
    }
}

impl ReceivesSlack for Team {
    fn slack_route(&self) -> Option<Route> {
        self.slack_channel_id.as_deref().map(Route::channel)
    }
}
```

:::

来源：[PHP Notifiable trait](https://laravel.com/php/docs/notifications#using-the-notifiable-trait) · [Go Notifiables](https://laravel.com/go/docs/notifications#notifiables) · [Rust Notifiables](https://laravel.com/rust/docs/notifications#notifiables)

## 3. 发送通知 {#send}

三家都区分立即发送和入队发送。
handler 里多数应入队，别让响应等外部服务。[Go 发送通知](https://laravel.com/go/docs/notifications#sending-notifications) · [Rust 发送通知](https://laravel.com/rust/docs/notifications#sending-notifications)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 单个收件人 | `$user->notify()` | `notification.Queue(r, n, &user)` | `notification::to(&user).queue(n)` |
| 多个收件人 | `Notification::send()` | `notification.QueueAll` / `SendAll` | `notification::to(&teams).send(n)` |
| 立即 | `Notification::sendNow()` | `notification.Send` | `.send()` |
| 入队 | `ShouldQueue` 接口 | `notification.Queue` | `.queue()` |
| 延迟 | `->delay()` | `notification.Delay` | `.delay()` |
| 指定队列 | `onConnection` / `viaQueues` | `OnQueue` / `OnConnection` | `.on_queue()` / `.on_connection()` |
| 按需路由 | `Notification::route()` | `notification.Routes` | 无专门 API |

三家都按「收件人 × 渠道」拆 job。
三个收件人两个渠道会产生六个 job。

::: code-group

```php [PHP]
use App\Notifications\InvoicePaid;
use Illuminate\Support\Facades\Notification;

// Notifiable 上的 notify
$user->notify(new InvoicePaid($invoice));

// facade 发给一群收件人
Notification::send($users, new InvoicePaid($invoice));

// 即使实现了 ShouldQueue 也立即发
Notification::sendNow($developers, new DeploymentCompleted($deployment));

// 延迟
$user->notify((new InvoicePaid($invoice))->delay(now()->plus(minutes: 10)));

// 按需收件人
Notification::route('mail', 'taylor@example.com')
    ->route('slack', '#slack-channel')
    ->notify(new InvoicePaid($invoice));
```

```go [Go]
package invoices

import (
    "go.laravel.com/model"
    "go.laravel.com/notification"
    "go.laravel.com/web"

    "app/models"
    "app/notifications"
)

func Pay(r *web.Request) *web.Response {
    invoice, err := model.FromRoute[models.Invoice](r, "invoice")
    if err != nil {
        return web.Fail(err)
    }
    customer, err := model.Find[models.User](r, invoice.UserID)
    if err != nil {
        return web.Fail(err)
    }

    if err := notification.Queue(r, notifications.InvoicePaid{Invoice: invoice}, &customer); err != nil {
        return web.Fail(err)
    }

    return web.Back()
}

// 延迟并指定队列
err := notification.OnQueue("notifications").
    Delay(5*time.Minute).
    Queue(r, notifications.InvoicePaid{Invoice: invoice}, &customer)

// 按需收件人
ops := notification.Routes{
    "mail":  mail.Addr("ops@example.com", "Operations"),
    "slack": slack.Route{Channel: "C0123ABCDEF"},
}
err = notification.Send(ctx, notifications.ImportFinished{Rows: count}, ops)
```

```rust [Rust]
use laravel::notification;
use laravel::prelude::*;

use crate::models::Invoice;
use crate::notifications::InvoicePaid;

pub async fn pay(Params(id): Params<i64>) -> laravel::Result<Redirect> {
    let invoice = Invoice::query()
        .with(Invoice::user)
        .find_or_fail(id)
        .await?;

    notification::to(&invoice.user)
        .queue(InvoicePaid { invoice: invoice.clone() })
        .await?;

    Ok(Redirect::back())
}

// 延迟并指定队列
use laravel::time::ToSpan;

notification::to(&user)
    .queue(InvoicePaid { invoice })
    .delay(5.minutes())
    .on_queue("notifications")
    .await?;
```

:::

事务里的入队通知会等最外层提交，回滚则丢弃。[Go 队列通知](https://laravel.com/go/docs/notifications#queueing-notifications) · [Rust 队列通知](https://laravel.com/rust/docs/notifications#queueing-notifications)

来源：[PHP 发送通知](https://laravel.com/php/docs/notifications#sending-notifications) · [Go 发送通知](https://laravel.com/go/docs/notifications#sending-notifications) · [Rust 发送通知](https://laravel.com/rust/docs/notifications#sending-notifications)

## 4. 按需选渠道 {#channels}

有时要按用户偏好或通知数据决定发哪些渠道。
PHP 用 `via()`，Go 在 `Messages()` 里选择性填充，Rust 用 `channels()`。[PHP 指定渠道](https://laravel.com/php/docs/notifications#specifying-delivery-channels) · [Go 选渠道](https://laravel.com/go/docs/notifications#choosing-channels-for-each-notifiable) · [Rust 选渠道](https://laravel.com/rust/docs/notifications#choosing-channels-for-each-notifiable)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 入口 | `via($notifiable)` | `Messages()` 内判断 | `channels()` |
| 全发 | 返回全部渠道名 | 填满 `Mail` 和 `Channels` | 不定义 `channels()` |
| 条件加入 | `return ['mail', ...]` | `append` 到 `Channels` | `channels.add(Sms)` |
| 能否等待 | 否 | 否 | 否，不能查库 |

Rust 的 `channels.add` 是类型检查的。
没有对应 `#[via]` 方法或 `Receives` 实现就编译不过。[Rust 选渠道](https://laravel.com/rust/docs/notifications#choosing-channels-for-each-notifiable)

::: code-group

```php [PHP]
public function via(object $notifiable): array
{
    return $notifiable->prefers_sms ? ['vonage'] : ['mail', 'database'];
}
```

```go [Go]
func (n InvoicePaid) Messages(user *models.User) (notification.Messages, error) {
    messages := notification.Messages{
        Mail: mails.InvoicePaidEmail{Name: user.Name, InvoiceID: n.Invoice.ID},
    }

    if user.SMSAlerts && n.Invoice.Total >= 10_000 {
        text := sms.Text{Body: fmt.Sprintf("Invoice #%d is paid.", n.Invoice.ID)}
        messages.Channels = append(messages.Channels, text)
    }

    return messages, nil
}
```

```rust [Rust]
use laravel::notification;
use laravel::notification::{Mail, Selected, Sms};

#[notification]
impl InvoicePaid {
    // mail 与 sms 方法如前

    fn channels(&self, user: &User, channels: &mut Selected<Self, User>) {
        channels.add(Mail);

        if user.sms_alerts && self.invoice.total >= 10_000 {
            channels.add(Sms);
        }
    }
}
```

:::

来源：[PHP 指定渠道](https://laravel.com/php/docs/notifications#specifying-delivery-channels) · [Go 选渠道](https://laravel.com/go/docs/notifications#choosing-channels-for-each-notifiable) · [Rust 选渠道](https://laravel.com/rust/docs/notifications#choosing-channels-for-each-notifiable)

## 5. 邮件消息 {#mail}

三家都能用独立的 mailable 渲染邮件。[PHP 邮件通知](https://laravel.com/php/docs/notifications#mail-notifications) · [Go 邮件消息](https://laravel.com/go/docs/notifications#mail-messages) · [Rust 邮件消息](https://laravel.com/rust/docs/notifications#mail-messages)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 快速构造 | `MailMessage` 链式 | `mail.Message` | derived `Mailable` |
| 主题 | `->subject()` | `Subject` 字段 | `#[mail(subject = "...")]` |
| 视图 | `->view()` | `View` + `Data` | 约定模板路径 |
| 收件人 | 自动取邮箱 | 自动取邮箱 | 自动取邮箱 |
| 自定义发件人 | `->from()` | mailable 内设置 | mailable 内设置 |

PHP 的快捷邮件用 `greeting()`、`line()`、`lineIf()`、`action()` 拼装。[PHP 格式化邮件](https://laravel.com/php/docs/notifications#formatting-mail-messages)
出错通知可以调 `error()`，CTA 按钮会变红。

::: code-group

```php [PHP]
public function toMail(object $notifiable): MailMessage
{
    $url = url('/invoice/'.$this->invoice->id);

    return (new MailMessage)
        ->greeting('Hello!')
        ->line('One of your invoices has been paid!')
        ->lineIf($this->amount > 0, "Amount paid: {$this->amount}")
        ->action('View Invoice', $url)
        ->line('Thank you for using our application!');
}

// 错误通知
public function toMail(object $notifiable): MailMessage
{
    return (new MailMessage)
        ->error()
        ->subject('Invoice Payment Failed')
        ->line('...');
}
```

```go [Go]
// mails/invoice_paid.go
package mails

import (
    "fmt"

    "go.laravel.com/mail"
)

type InvoicePaidEmail struct {
    Name      string
    InvoiceID int64
}

func (m InvoicePaidEmail) Build() mail.Message {
    return mail.Message{
        Subject: fmt.Sprintf("Invoice #%d is paid", m.InvoiceID),
        View:    "mails.invoice-paid",
        Data:    m,
    }
}
```

```rust [Rust]
use laravel::mail::Mailable;

#[derive(Mailable)]
#[mail(subject = "Invoice #{invoice_id} is paid")]
pub struct InvoicePaidEmail {
    pub name: String,
    pub invoice_id: i64,
}
```

:::

来源：[PHP 邮件通知](https://laravel.com/php/docs/notifications#mail-notifications) · [Go 邮件消息](https://laravel.com/go/docs/notifications#mail-messages) · [Rust 邮件消息](https://laravel.com/rust/docs/notifications#mail-messages)

## 6. 自定义渠道 {#package-channel}

内置渠道不够时，三家都能扩展。[PHP 渠道](https://laravel.com/php/docs/notifications#specifying-delivery-channels) · [Go 写渠道](https://laravel.com/go/docs/notifications#writing-a-channel) · [Rust 写渠道](https://laravel.com/rust/docs/notifications#writing-a-channel)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 来源 | 社区渠道包 | package 提供 | crate 提供 |
| 消息类型 | 渠道包定义 | struct，被 `Channels` 识别 | struct + `#[via(..)]` |
| 路由声明 | 渠道包约定 | 实现渠道的接口 | 实现 `Receives<C>` |
| 自建渠道 | 按接口写 Channel | `notification.NewChannel` | `#[notification::channel]` |
| 稳定名字 | 类名 | channel name 字符串 | `name = "..."` |

Go 的渠道由三部分组成：名字、收件人的路由方法、发送消息的函数。[Go 写渠道](https://laravel.com/go/docs/notifications#writing-a-channel)
函数参数类型决定路由和消息类型，两者都要能 JSON 编解码。
消息类型带 `Validate() error` 时会在构建阶段校验。

::: code-group

```php [PHP]
// PHP 用社区渠道包，例如 laravel-notification-channels
// 安装后实现对应的 toXxx 方法并在 via() 里返回渠道名
public function via(object $notifiable): array
{
    return ['telegram'];
}

public function toTelegram(object $notifiable): mixed
{
    // 由渠道包提供 builder
    return TelegramMessage::create()->content('Invoice paid');
}
```

```go [Go]
package discord

import (
    "context"
    "errors"

    "go.laravel.com/httpclient"
    "go.laravel.com/notification"
)

type Notifiable interface {
    DiscordWebhookURL() string
}

type Message struct {
    Content string `json:"content"`
}

func (m Message) Validate() error {
    if len([]rune(m.Content)) > 2000 {
        return errors.New("a Discord message holds at most 2,000 characters")
    }
    return nil
}

var Channel = notification.NewChannel("discord", Notifiable.DiscordWebhookURL, send)

func send(ctx context.Context, webhookURL string, message Message) error {
    _, err := httpclient.RedactURL().JSON(message).EnsureSuccessful().Post(ctx, webhookURL)
    return err
}
```

```rust [Rust]
use laravel::http::client;
use laravel::notification;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy)]
pub struct Discord;

#[derive(Serialize, Deserialize)]
pub struct DiscordMessage {
    pub content: String,
}

#[notification::channel(name = "discord")]
impl Discord {
    async fn send(webhook_url: String, message: DiscordMessage) -> laravel::Result<()> {
        client::post(webhook_url)
            .redact_url()
            .json(&message)
            .ensure_successful()
            .await?;
        Ok(())
    }

    fn check(message: &DiscordMessage) -> laravel::Result<()> {
        if message.content.chars().count() > 2000 {
            return Err(laravel::abort_with(
                500,
                "a Discord message holds at most 2,000 characters",
            ));
        }
        Ok(())
    }
}
```

::

自定义渠道要显式给稳定名字。
否则移动或重命名实现后，队列里已有的 job 找不到发送函数。[Go 写渠道](https://laravel.com/go/docs/notifications#writing-a-channel) · [Rust 写渠道](https://laravel.com/rust/docs/notifications#writing-a-channel)

来源：[Go 写渠道](https://laravel.com/go/docs/notifications#writing-a-channel) · [Rust 写渠道](https://laravel.com/rust/docs/notifications#writing-a-channel)

## 7. 测试 {#test}

三家都用 fake 记录通知，不真的投递。
fake 仍会构建和渲染消息，模板错误照样让测试失败。[Go 测试](https://laravel.com/go/docs/notifications#testing) · [Rust 测试](https://laravel.com/rust/docs/notifications#testing)

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 安装 fake | `Notification::fake()` | `notificationtest.New(client)` | `notification::fake()` |
| 断言发给某人 | `assertSentTo` | `AssertSentTo` | `assert_sent_to` |
| 带条件断言 | 闭包 | 闭包 | `assert_sent_to_where` |
| 区分入队 | `assertQueued` | `Sent.Queued` | `sent.queued()` |
| 取邮件 | `assertSentOnDemand` | `Sent.Mail` | `sent.mail()` |

::: code-group

```php [PHP]
use Illuminate\Support\Facades\Notification;

Notification::fake();

// 执行发通知的动作

Notification::assertSentTo(
    $user,
    InvoicePaid::class,
    function (InvoicePaid $notification, array $channels) use ($invoice) {
        return $notification->invoice->id === $invoice->id;
    }
);

Notification::assertNothingSent();
```

```go [Go]
func TestPayingAnInvoiceNotifiesTheCustomer(t *testing.T) {
    client := tests.New(t)
    sent := notificationtest.New(client)

    customer := models.User{Name: "Taylor", Email: "taylor@laravel.com"}
    if err := model.Create(client.Context(), &customer); err != nil {
        t.Fatal(err)
    }

    invoice := models.Invoice{UserID: customer.ID, Total: 120_000}
    if err := model.Create(client.Context(), &invoice); err != nil {
        t.Fatal(err)
    }

    client.Post(fmt.Sprintf("/invoices/%d/pay", invoice.ID), nil).AssertRedirectBack()

    sent.AssertSentTo(&customer, func(paid notificationtest.Sent[notifications.InvoicePaid]) bool {
        return paid.Notification.Invoice.ID == invoice.ID && paid.Mail != nil
    })
}
```

```rust [Rust]
#[laravel::test]
async fn paying_an_invoice_notifies_the_customer(app: Application) -> laravel::Result<()> {
    let user = create!(User {
        name: "Taylor",
        email: "taylor@laravel.com",
        password: "password",
    })
    .await?;

    let invoice = create!(Invoice { user_id: user.id, total: 120_000 }).await?;

    let notifications = notification::fake();

    app.post(format!("/invoices/{}/pay", invoice.id)).await.assert_redirect();

    notifications.assert_sent_to_where::<InvoicePaid>(&user, |sent| {
        sent.notification().invoice.id == invoice.id && sent.sms().is_none()
    });

    Ok(())
}
```

::

notification fake 激活时，通知不会进 mail fake 或 SMS fake。[Go 测试](https://laravel.com/go/docs/notifications#testing) · [Rust 测试](https://laravel.com/rust/docs/notifications#testing)

来源：[PHP 测试通知](https://laravel.com/php/docs/notifications#testing) · [Go 测试](https://laravel.com/go/docs/notifications#testing) · [Rust 测试](https://laravel.com/rust/docs/notifications#testing)

## 8. 迁移要点速查 {#notifications-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| class 换成 struct 加方法或 `#[notification]` | [§1](#define) |
| `Notifiable` trait 换成约定方法或 `Receives*` trait | [§2](#notifiable) |
| `notify` 换成 `notification.Queue` 或 `.queue()` | [§3](#send) |
| `via()` 换成 `Messages()` 填充或 `channels()` | [§4](#channels) |
| `MailMessage` 换成 mailable | [§5](#mail) |
| 社区渠道换成 `NewChannel` 或 `#[notification::channel]` | [§6](#package-channel) |
| `Notification::fake()` 换成对应 fake | [§7](#test) |
