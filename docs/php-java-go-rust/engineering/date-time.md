# 日期与时间（Date & Time）

## 0. 一句话结论

日期时间的差异集中在两点：标准库覆盖到哪一层，以及时间点是绝对值还是带时区的日历值。

- PHP 用 `DateTimeImmutable`，解析、格式化、差值都在类里
- Python 用标准库 `datetime`，时区靠 `zoneinfo`，无需第三方库
- Java 8 的 `java.time` 把时间点、本地日期、时区拆成不同类
- Go 只有一个 `time.Time`，布局字符串用固定参考时间而非格式符
- Rust 标准库只给 `Instant` / `SystemTime` / `Duration`，日历日期要装 `chrono`

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 核心类型 | `DateTimeImmutable` | `datetime` / `date` / `time` | `Instant` / `LocalDate` / `ZonedDateTime` | `time.Time` | 标准库无日历类型 |
| 时区 | `DateTimeZone` | `zoneinfo.ZoneInfo` | `ZoneId` | `time.Location` | `chrono-tz` 等库 |
| 格式化 | `Y-m-d` 格式符 | `strftime` / `isoformat` 格式符 | `DateTimeFormatter` 格式符 | `2006-01-02` 参考时间 | `strftime` 风格格式符 |
| 可变性 | Immutable 变体不改原对象 | 不可变 | 不可变 | `Time` 值类型 | 不可变 |
| 常用生态 | 标准库够用 | 标准库够用 | 标准库够用 | 标准库够用 | `chrono` / `time` |

心智锚点：Go 的布局字符串看起来像日期，实际是模板；Python 用 `strftime` 格式符加 `zoneinfo` 做时区；Rust 标准库只解决「计时」和「时间戳」，「年月份」属于生态库。

来源：[PHP DateTime](https://www.php.net/manual/en/class.datetime.php) · [Python datetime](https://docs.python.org/3/library/datetime.html) · [Java java.time](https://docs.oracle.com/javase/tutorial/datetime/) · [Go time](https://pkg.go.dev/time) · [Rust std::time](https://doc.rust-lang.org/std/time/index.html) · [chrono](https://docs.rs/chrono/latest/chrono/)

## 1. 当前时间与时区 {#now}

PHP、Java、Go 的标准库都能直接拿带时区的时间；Rust 标准库只能拿时间戳和单调时钟。[PHP DateTime](https://www.php.net/manual/en/class.datetime.php) · [Java ZonedDateTime](https://docs.oracle.com/javase/tutorial/datetime/iso/zoneddatetime.html) · [Go Location](https://pkg.go.dev/time#Location) · [Rust SystemTime](https://doc.rust-lang.org/std/time/struct.SystemTime.html)

::: code-group

```php [PHP]
$tz = new DateTimeZone('Asia/Shanghai');
$now = new DateTimeImmutable('now', $tz);
echo $now->format('Y-m-d H:i:s P');
```

```python [Python]
from datetime import datetime
from zoneinfo import ZoneInfo

now = datetime.now(ZoneInfo('Asia/Shanghai'))
print(now.isoformat())
```

```java [Java]
ZonedDateTime now = ZonedDateTime.now(ZoneId.of("Asia/Shanghai"));
System.out.println(now.format(DateTimeFormatter.ISO_ZONED_DATE_TIME));
```

```go [Go]
loc, err := time.LoadLocation("Asia/Shanghai")
if err != nil {
    return err
}
now := time.Now().In(loc)
fmt.Println(now.Format(time.RFC3339))
```

```rust [Rust]
use std::time::{SystemTime, UNIX_EPOCH};

let now = SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .expect("clock went backwards");
println!("{}", now.as_secs());
```

:::

## 2. 解析与格式化 {#format}

格式符是五家最容易写错的地方。Go 用参考时间 `Mon Jan 2 15:04:05 MST 2006` 作模板，不是 `%Y` 这类占位符。[Go 格式化](https://pkg.go.dev/time#Format) · [Java DateTimeFormatter](https://docs.oracle.com/javase/tutorial/datetime/iso/formatting.html) · [chrono format](https://docs.rs/chrono/latest/chrono/struct.DateTime.html#method.format)

::: code-group

```php [PHP]
$now = new DateTimeImmutable('2026-12-17 09:30:00');
echo $now->format('Y-m-d H:i:s');  // 2026-12-17 09:30:00

$date = DateTimeImmutable::createFromFormat('Y-m-d', '2026-12-17');
```

```python [Python]
from datetime import datetime

dt = datetime.strptime('2026-12-17 09:30:00', '%Y-%m-%d %H:%M:%S')
print(dt.strftime('%Y-%m-%d'))
```

```java [Java]
LocalDateTime dt = LocalDateTime.parse("2026-12-17T09:30:00");
String text = dt.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));

LocalDate date = LocalDate.parse("2026-12-17");
```

```go [Go]
dt, err := time.Parse("2006-01-02 15:04:05", "2026-12-17 09:30:00")
if err != nil {
    return err
}
fmt.Println(dt.Format("2006-01-02"))
```

```rust [Rust]
use chrono::{DateTime, NaiveDateTime, Utc};

let dt = NaiveDateTime::parse_from_str("2026-12-17 09:30:00", "%Y-%m-%d %H:%M:%S")?;
let utc: DateTime<Utc> = DateTime::from_naive_utc_and_offset(dt, Utc);
println!("{}", utc.format("%Y-%m-%d"));
```

:::

## 3. 加减与差值 {#arithmetic}

五家都支持加一段时间并求差，区别在时长单位是否显式。[PHP DateInterval](https://www.php.net/manual/en/class.dateinterval.php) · [Java Duration](https://docs.oracle.com/javase/tutorial/datetime/iso/period.html) · [Go Duration](https://pkg.go.dev/time#Duration) · [chrono Duration](https://docs.rs/chrono/latest/chrono/struct.TimeDelta.html)

::: code-group

```php [PHP]
$now = new DateTimeImmutable('2026-12-17');
$later = $now->modify('+3 days');
$diff = $later->diff($now);
echo $diff->days;  // 3
```

```python [Python]
from datetime import datetime, timedelta

now = datetime(2026, 12, 17)
later = now + timedelta(days=3)
gap = later - now
print(gap.days)
```

```java [Java]
LocalDate now = LocalDate.of(2026, 12, 17);
LocalDate later = now.plusDays(3);
long days = java.time.temporal.ChronoUnit.DAYS.between(now, later);
```

```go [Go]
now := time.Date(2026, 12, 17, 0, 0, 0, 0, time.UTC)
later := now.Add(72 * time.Hour)
gap := later.Sub(now)
fmt.Println(gap.Hours())
```

```rust [Rust]
use chrono::{Duration, NaiveDate};

let now = NaiveDate::from_ymd_opt(2026, 12, 17).unwrap();
let later = now + Duration::days(3);
let gap = later - now;
println!("{}", gap.num_days());
```

:::

## 4. 标准库边界 {#boundary}

Rust 标准库刻意不处理日历：没有「月」「年」的加减，也没有时区数据库。`Instant` 只适合计时，`SystemTime` 只适合时间戳。日历运算要装 `chrono` 或 `time`，时区名要装 `chrono-tz`。[Rust std::time](https://doc.rust-lang.org/std/time/index.html)

::: code-group

```php [PHP]
// 标准库覆盖日历、时区、差值
$nextMonth = (new DateTimeImmutable('2026-12-17'))->modify('+1 month');
```

```python [Python]
# 标准库覆盖日历、时区、差值
from zoneinfo import ZoneInfo
from datetime import timedelta

next_week = datetime.now(ZoneInfo('Asia/Shanghai')) + timedelta(days=7)
```

```java [Java]
// java.time 覆盖日历、时区、差值
LocalDate nextMonth = LocalDate.of(2026, 12, 17).plusMonths(1);
```

```go [Go]
// time 包覆盖日历、时区、差值
nextMonth := time.Date(2026, 12, 17, 0, 0, 0, 0, time.UTC).AddDate(0, 1, 0)
```

```rust [Rust]
// std 只能计时
let start = std::time::Instant::now();
// 日历需要外部库
use chrono::{Duration, NaiveDate};
let next_month = NaiveDate::from_ymd_opt(2026, 12, 17).unwrap() + Duration::days(31);
```

:::
