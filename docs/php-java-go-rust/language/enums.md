# 枚举与模式匹配（Enums & Pattern Matching）

## 0. 一句话结论

枚举和模式匹配常一起出现：前者限定取值，后者按值的形状分支。五家的支持程度差异很大。

- PHP 8.1 才有原生枚举，case 不能携带数据，匹配靠 `match`
- Python 3.11 起有 `Enum`，`match` 从 3.10 起支持
- Java 枚举从 5 起就有，case 可带字段；switch 表达式在 Java 14 引入，模式匹配在 Java 21 定型
- Go 没有枚举类型，用有类型的常量加 `iota` 模拟，匹配靠 `switch`
- Rust 的枚举是代数数据类型，变体可直接携带数据，`match` 强制穷尽

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 语言支持 | PHP 8.1+ | 有，Python 3.11+ | Java 5+ | 无，靠 `iota` 常量 | 语言内置 |
| case 携带数据 | 不支持 | 可带字段 | 支持，构造器字段 | 不支持 | 支持，变体字段 |
| 匹配语法 | `match` 表达式 | `match` 语句（3.10+） | `switch` 表达式 / 模式 | `switch` / type switch | `match` 表达式 |
| 解构 | 无 | 类模式 / 位置模式 | record 模式（预览） | type switch 取动态类型 | 直接解构变体 |
| 穷尽检查 | 漏匹配抛 `UnhandledMatchError` | 无编译期穷尽检查 | 枚举 switch 可检查 | 无，靠 `default` | 编译期强制 |

心智锚点：Rust 的枚举是「类型 + 数据」，PHP / Java / Python 基本是「一组命名常量」；Python 的 `match` 支持解构但无编译期穷尽检查。

来源：[PHP 枚举](https://www.php.net/manual/en/language.enumerations.php) · [PHP match](https://www.php.net/manual/en/control-structures.match.php) · [Python Enum](https://docs.python.org/3/library/enum.html) · [Java enum](https://docs.oracle.com/javase/tutorial/java/javaOO/enum.html) · [Java switch 模式匹配](https://openjdk.org/jeps/441) · [Go iota](https://go.dev/doc/effective_go#constants) · [Rust 枚举](https://doc.rust-lang.org/book/ch06-00-enums.html) · [Rust 模式](https://doc.rust-lang.org/book/ch18-00-patterns.html)

## 1. 定义枚举 {#define}

PHP 与 Java 把枚举写成独立类型，Go 用常量组，Rust 用带变体的 `enum`。[PHP 枚举](https://www.php.net/manual/en/language.enumerations.php) · [Java enum](https://docs.oracle.com/javase/tutorial/java/javaOO/enum.html) · [Go iota](https://go.dev/doc/effective_go#constants) · [Rust 枚举](https://doc.rust-lang.org/book/ch06-00-enums.html)

::: code-group

```php [PHP]
enum Status: string
{
    case Pending = 'pending';
    case Paid = 'paid';
}

echo Status::Paid->value;  // paid
```

```python [Python]
from enum import Enum

class Status(str, Enum):
    PENDING = 'pending'
    PAID = 'paid'

print(Status.PAID.value)
```

```java [Java]
enum Status {
    PENDING("pending"),
    PAID("paid");

    private final String value;

    Status(String value) {
        this.value = value;
    }

    String value() {
        return value;
    }
}
```

```go [Go]
type Status int

const (
    Pending Status = iota
    Paid
)

var names = map[Status]string{
    Pending: "pending",
    Paid:    "paid",
}
```

```rust [Rust]
enum Status {
    Pending,
    Paid,
}

impl Status {
    fn value(&self) -> &'static str {
        match self {
            Status::Pending => "pending",
            Status::Paid => "paid",
        }
    }
}
```

:::

## 2. 变体携带数据 {#payload}

只有 Java 的构造器和 Rust 的变体能把数据挂在枚举上。PHP 的 case 不允许属性，Go 的常量只能存编译期常量。[Rust 枚举](https://doc.rust-lang.org/book/ch06-00-enums.html#enums-and-pattern-matching)

::: code-group

```php [PHP]
// case 不能带字段，数据只能放在外部结构里
enum Status: string
{
    case Pending = 'pending';
    case Paid = 'paid';
}

$history = [[Status::Pending, 'created'], [Status::Paid, 'confirmed']];
```

```python [Python]
class Result(Enum):
    OK = (200, 'ok')
    NOT_FOUND = (404, 'missing')

    def __init__(self, code, message):
        self.code = code
        self.message = message
```

```java [Java]
enum Result {
    OK(200, "ok"),
    NOT_FOUND(404, "missing");

    private final int code;
    private final String message;

    Result(int code, String message) {
        this.code = code;
        this.message = message;
    }
}
```

```go [Go]
// 常量无法携带运行期数据，改用结构体
type Result struct {
    Code    int
    Message string
}

var (
    OK        = Result{Code: 200, Message: "ok"}
    NotFound  = Result{Code: 404, Message: "missing"}
)
```

```rust [Rust]
enum Message {
    Quit,
    Text(String),
    Move { x: i32, y: i32 },
}

let msg = Message::Text(String::from("hello"));
```

:::

## 3. 按值分支 {#match}

PHP 的 `match` 是严格相等比较并返回表达式值。Java 的 `switch` 表达式同样返回值，Go 的 `switch` 是语句，Rust 的 `match` 是表达式且可解构。[PHP match](https://www.php.net/manual/en/control-structures.match.php) · [Java switch 表达式](https://docs.oracle.com/javase/tutorial/java/nutsandbolts/switch.html)

::: code-group

```php [PHP]
$label = match ($status) {
    Status::Pending => '待支付',
    Status::Paid    => '已支付',
};
```

```python [Python]
match status:
    case Status.PENDING:
        label = '待支付'
    case Status.PAID:
        label = '已支付'
```

```java [Java]
String label = switch (status) {
    case PENDING -> "待支付";
    case PAID    -> "已支付";
};
```

```go [Go]
func label(s Status) string {
    switch s {
    case Pending:
        return "待支付"
    case Paid:
        return "已支付"
    default:
        return "未知"
    }
}
```

```rust [Rust]
let label = match status {
    Status::Pending => "待支付",
    Status::Paid    => "已支付",
};
```

:::

## 4. 解构与类型分支 {#destructure}

Rust 的 `match` 直接拆出变体内字段；Go 的 type switch 取出接口变量的动态类型；Java 的模式匹配用 `case 类型 变量`；PHP 没有解构能力。[Rust 模式](https://doc.rust-lang.org/book/ch18-00-patterns.html) · [Go type switch](https://go.dev/tour/methods/16) · [Java switch 模式匹配](https://openjdk.org/jeps/441)

::: code-group

```php [PHP]
// 无解构，只能先判断类型再取值
if ($value instanceof Order) {
    $id = $value->id;
}
```

```python [Python]
point = (1, 2)
match point:
    case (0, y):
        print(f'x=0 y={y}')
    case (x, 0):
        print(f'y=0 x={x}')
    case (x, y):
        print(f'{x},{y}')
```

```java [Java]
String describe(Object value) {
    return switch (value) {
        case Integer i -> "int " + i;
        case String s  -> "str " + s;
        default        -> "unknown";
    };
}
```

```go [Go]
func describe(value any) string {
    switch v := value.(type) {
    case int:
        return fmt.Sprintf("int %d", v)
    case string:
        return "str " + v
    default:
        return "unknown"
    }
}
```

```rust [Rust]
let label = match message {
    Message::Quit        => "quit",
    Message::Text(text)  => text.as_str(),
    Message::Move { x, y } => {
        // x、y 直接从变体中解出
        "move"
    }
};
```

:::

## 5. 穷尽性 {#exhaustive}

Rust 把漏分支做成编译错误。Java 覆盖全部枚举 case 后可省略 `default`，但模式 switch 通常需要兜底。Go 没有检查，惯例是补 `default`。PHP 漏匹配时抛 `UnhandledMatchError`。[Rust match](https://doc.rust-lang.org/book/ch06-02-match.html)

::: code-group

```php [PHP]
// 没有 default，漏匹配运行时抛 UnhandledMatchError
$label = match ($status) {
    Status::Pending => '待支付',
};
```

```python [Python]
# Python 无穷尽检查，须用 case _ 兜底
match status:
    case Status.PENDING:
        label = '待支付'
    case _:
        label = '未知'
```

```java [Java]
// 枚举 case 写全即可，无需 default
String label = switch (status) {
    case PENDING -> "待支付";
    case PAID    -> "已支付";
};
```

```go [Go]
// 编译器不检查是否写全
func label(s Status) string {
    switch s {
    case Pending:
        return "待支付"
    }
    return "未知"
}
```

```rust [Rust]
// 少写一个变体，编译失败
let label = match status {
    Status::Pending => "待支付",
    Status::Paid    => "已支付",
};
```

:::
