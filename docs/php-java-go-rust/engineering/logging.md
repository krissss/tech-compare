# 日志（Logging）

## 0. 一句话结论

日志的差异集中在标准库做到哪一层：有的只给打印，有的给了级别，有的把结构化字段做进 API。

- PHP 的 `error_log` 只负责写一行文本， formatting 和级别靠生态库（PSR-3 / Monolog）
- Python 标准库 `logging` 有级别与 Handler，结构化靠额外库
- Java 的 `java.util.logging` 有级别和 Handler，但项目里通常换成 SLF4J + Logback
- Go 1.21 起 `log/slog` 进入标准库，原生支持级别和结构化字段
- Rust 标准库只有 `println!`，`log` 是门面 crate，实际输出由 `env_logger` 等实现

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 标准库入口 | `error_log` | `logging` 标准库 | `java.util.logging` | `log/slog`（Go 1.21+） | 无，`println!` |
| 级别 | 无（靠生态） | `DEBUG` / `INFO` / `ERROR` | `Level` | `slog.Level` | 门面定义 `Level` |
| 结构化字段 | 无 | 无原生键值字段 | 无原生支持 | `slog.Attr` | `log` 的键值语法 |
| 输出目标 | 文件 / syslog / 邮件 | Handler / Formatter | Handler | Handler | 由实现 crate 决定 |
| 常见生态 | PSR-3 + Monolog | structlog / python-json-logger | SLF4J + Logback | slog handler | `log` + `env_logger` |

心智锚点：Go 把结构化日志放进标准库，Rust 把日志拆成「门面 + 实现」两层，Python 标准库 `logging` 有级别与 Handler 但缺结构化字段，PHP 与 Java 的标准库方案在生产项目里通常被生态库替代。

来源：[PHP error_log](https://www.php.net/manual/en/function.error-log.php) · [Python logging](https://docs.python.org/3/library/logging.html) · [Java java.util.logging](https://docs.oracle.com/javase/tutorial/essential/logging/) · [Go slog](https://pkg.go.dev/log/slog) · [Rust log](https://docs.rs/log/latest/log/)

## 1. 打一条日志 {#basic}

最简单的日志调用，五家分别落在函数、Logger 对象、包级函数和宏上。[PHP error_log](https://www.php.net/manual/en/function.error-log.php) · [Java Logger](https://docs.oracle.com/javase/tutorial/essential/logging/loglevels.html) · [Go slog](https://pkg.go.dev/log/slog#Info) · [Rust log](https://docs.rs/log/latest/log/macro.info.html)

::: code-group

```php [PHP]
error_log('server started');
error_log('login failed for user 42', 3, '/var/log/app.log');
```

```python [Python]
import logging

logging.info('server started')
logging.warning('login failed for user 42')
```

```java [Java]
import java.util.logging.Logger;

Logger logger = Logger.getLogger("app");
logger.info("server started");
logger.warning("login failed for user 42");
```

```go [Go]
import "log/slog"

slog.Info("server started")
slog.Warn("login failed", "user_id", 42)
```

```rust [Rust]
log::info!("server started");
log::warn!("login failed for user {}", 42);
```

:::

## 2. 级别与阈值 {#levels}

级别用于过滤。PHP 的 `error_log` 没有级别概念，Java 与 Go 用枚举，Rust 由门面 crate 定义并在实现端过滤。[Java Level](https://docs.oracle.com/javase/tutorial/essential/logging/loglevels.html) · [Go Level](https://pkg.go.dev/log/slog#Level) · [Rust Level](https://docs.rs/log/latest/log/enum.Level.html)

::: code-group

```php [PHP]
// error_log 本身不分级，级别由 Monolog 等库提供
$logger->error('payment failed');
$logger->debug('request payload', $payload);
```

```python [Python]
logging.basicConfig(level=logging.INFO)
logging.debug('details')   # 被过滤
logging.error('db down')
```

```java [Java]
logger.setLevel(Level.INFO);
logger.fine("details");      // 被过滤
logger.severe("db down");    // 输出
```

```go [Go]
handler := slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{
    Level: slog.LevelInfo,
})
logger := slog.New(handler)
logger.Debug("details")  // 被过滤
logger.Error("db down")
```

```rust [Rust]
// 由实现 crate 设置阈值，例如 env_logger
// RUST_LOG=info cargo run
log::debug!("details");  // 被过滤
log::error!("db down");
```

:::

## 3. 结构化字段 {#structured}

结构化日志把上下文作为键值对输出，便于检索。Go 的 `slog` 与 Rust 的 `log` 原生支持，Java 标准库与 PHP 标准库不支持。[Go slog Attr](https://pkg.go.dev/log/slog#Attr) · [Rust log kv](https://docs.rs/log/latest/log/index.html#structured-logging)

::: code-group

```php [PHP]
// 标准库只能自己拼字符串
error_log(sprintf('request path=%s status=%d', $path, $status));
```

```python [Python]
# 标准库无原生键值字段，需自己拼
logging.info('request path=%s status=%d', path, status)
```

```java [Java]
// 标准库只支持参数占位
logger.log(Level.INFO, "request path={0} status={1}", new Object[]{path, status});
```

```go [Go]
slog.Info("request",
    "path", path,
    "status", status,
    "err", err,
)
```

```rust [Rust]
log::info!(
    path = path,
    status = status,
    error = %err,
    "request"
);
```

:::

## 4. 输出与配置 {#handler}

日志写到哪里、什么格式，由输出处理器决定。[Java Handler](https://docs.oracle.com/javase/tutorial/essential/logging/handlers.html) · [Go Handler](https://pkg.go.dev/log/slog#Handler) · [env_logger](https://docs.rs/env_logger/latest/env_logger/)

::: code-group

```php [PHP]
// 第二种参数 message_type=3 表示写入指定文件
error_log('message', 3, '/var/log/app.log');
// 生产项目通常配置 Monolog handler
```

```python [Python]
import logging

logging.basicConfig(
    filename='app.log',
    format='%(asctime)s %(levelname)s %(message)s',
)
logger = logging.getLogger(__name__)
```

```java [Java]
logger.setUseParentHandlers(false);
logger.addHandler(new ConsoleHandler());
// 生产项目通常换成 SLF4J + Logback 的 XML 配置
```

```go [Go]
handler := slog.NewJSONHandler(os.Stdout, nil)
slog.SetDefault(slog.New(handler))
// 输出为 JSON，方便采集
```

```rust [Rust]
fn main() {
    env_logger::init();
    log::info!("ready");
}
// RUST_LOG=debug 控制阈值，无需改代码
```

:::
