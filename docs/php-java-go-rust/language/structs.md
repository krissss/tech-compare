# 结构体与类（Structs & Classes）

## 0. 一句话结论

五家都能定义「数据 + 行为」，差别在复用机制和构造方式。

- PHP / Java 用 class + 继承
- Python 用 `class` + `@dataclass`，靠多继承与协议复用
- Go 用 struct + 方法 + 接口隐式实现，没有继承
- Rust 用 struct + impl + trait，没有继承

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 数据容器 | `class` | `class` / `@dataclass` | `class` | `struct` | `struct` |
| 方法 | 类内方法 | 实例方法 `self` | 类内方法 | receiver 方法 | `impl` 块 |
| 复用 | 继承 + trait | 多继承 + mixin + `Protocol` | 继承 + interface | 嵌入组合 | trait + 泛型 |
| 接口实现 | `implements` 显式 | 无显式声明，方法集匹配 | `implements` 显式 | 隐式，方法集匹配即可 | `impl Trait for Type` 显式 |
| 构造 | `__construct()` | `__init__()` / dataclass | 构造器 | 结构体字面量 | 关联函数 `new()` |
| 字段可见性 | public/protected/private | 靠命名约定 `_` | public/protected/private | 首字母大小写决定 | 默认私有，`pub` 开放 |

心智锚点：PHP / Java / Python 靠继承复用，Python 另有多继承 mixin 与 `Protocol`；Go 靠组合与隐式接口，Rust 靠 trait 与组合。

来源：[PHP 类](https://www.php.net/manual/en/language.oop5.basic.php) · [Python 类](https://docs.python.org/3/tutorial/classes.html) · [Java 类](https://docs.oracle.com/javase/tutorial/java/javaOO/classes.html) · [Go struct](https://go.dev/tour/moretypes/2) · [Rust struct](https://doc.rust-lang.org/book/ch05-01-defining-structs.html)

## 1. 定义与构造 {#define}

PHP / Java 用构造器初始化。Go 用结构体字面量。Rust 习惯定义 `new` 关联函数，约定而非语法。[Rust struct](https://doc.rust-lang.org/book/ch05-01-defining-structs.html)

::: code-group

```php [PHP]
class User
{
    public function __construct(
        public string $name,
        public int $age,
    ) {}

    public function greet(): string
    {
        return "Hi, {$this->name}";
    }
}

$user = new User('Alice', 30);
```

```python [Python]
from dataclasses import dataclass

@dataclass
class User:
    name: str
    age: int

    def greet(self):
        return f'Hi, {self.name}'

user = User('Alice', 30)
```

```java [Java]
public class User {
    private final String name;
    private final int age;

    public User(String name, int age) {
        this.name = name;
        this.age = age;
    }

    public String greet() {
        return "Hi, " + name;
    }
}
```

```go [Go]
type User struct {
    Name string
    Age  int
}

func (u User) Greet() string {
    return "Hi, " + u.Name
}

user := User{Name: "Alice", Age: 30}
```

```rust [Rust]
struct User {
    name: String,
    age: u32,
}

impl User {
    fn new(name: String, age: u32) -> Self {
        Self { name, age }
    }

    fn greet(&self) -> String {
        format!("Hi, {}", self.name)
    }
}
```

:::

## 2. 方法归属 {#method}

PHP / Java 方法定义在类内部。Go 用 receiver 参数把函数绑定到类型。Rust 用 `impl` 块集中放方法。[Go 方法](https://go.dev/tour/methods/4) · [Rust 方法](https://doc.rust-lang.org/book/ch05-03-method-syntax.html)

::: code-group

```php [PHP]
class Counter
{
    private int $value = 0;

    public function inc(): void
    {
        $this->value++;
    }
}
```

```python [Python]
class Counter:
    def __init__(self):
        self.value = 0

    def inc(self):
        self.value += 1  # self 显式传入
```

```java [Java]
class Counter {
    private int value = 0;

    public void inc() {
        this.value++;
    }
}
```

```go [Go]
type Counter struct {
    value int
}

func (c *Counter) Inc() {
    c.value++  // 指针 receiver 才能修改
}
```

```rust [Rust]
struct Counter {
    value: i32,
}

impl Counter {
    fn inc(&mut self) {
        self.value += 1;  // &mut self 才能修改
    }
}
```

:::

## 3. 接口实现 {#interface}

PHP / Java 显式声明 `implements`。Go 只要方法集匹配就自动实现，无需声明。Rust 用 `impl Trait for Type` 显式实现。[PHP 接口](https://www.php.net/manual/en/language.oop5.interfaces.php) · [Rust trait](https://doc.rust-lang.org/book/ch10-02-traits.html)

::: code-group

```php [PHP]
interface Greeter
{
    public function greet(): string;
}

class User implements Greeter
{
    public function greet(): string
    {
        return 'Hi';
    }
}
```

```python [Python]
from typing import Protocol

class Greeter(Protocol):
    def greet(self) -> str: ...

class User:
    def greet(self) -> str:
        return 'Hi'
# User 结构性匹配 Greeter，无需显式继承
```

```java [Java]
interface Greeter {
    String greet();
}

class User implements Greeter {
    public String greet() {
        return "Hi";
    }
}
```

```go [Go]
type Greeter interface {
    Greet() string
}

type User struct{}

func (u User) Greet() string {
    return "Hi"
}
// User 自动实现 Greeter，无需声明
```

```rust [Rust]
trait Greeter {
    fn greet(&self) -> String;
}

struct User;

impl Greeter for User {
    fn greet(&self) -> String {
        "Hi".to_string()
    }
}
```

:::

## 4. 复用方式 {#reuse}

PHP 用 trait 做水平复用。Java 只能单继承类，但可多实现接口，接口可有默认方法。Go 用结构体嵌入。Rust 用 trait 默认实现和组合。[PHP trait](https://www.php.net/manual/en/language.oop5.traits.php)

::: code-group

```php [PHP]
trait Loggable
{
    public function log(string $msg): void
    {
        echo $msg;
    }
}

class User
{
    use Loggable;
}
```

```python [Python]
class Loggable:
    def log(self, msg):
        print(msg)

class User(Loggable):
    pass
# 多继承或 mixin 提供水平复用
```

```java [Java]
interface Loggable {
    default void log(String msg) {
        System.out.println(msg);
    }
}

class User implements Loggable {}
```

```go [Go]
type Loggable struct{}

func (l Loggable) Log(msg string) {
    fmt.Println(msg)
}

type User struct {
    Loggable  // 嵌入，方法被提升
}
```

```rust [Rust]
trait Loggable {
    fn log(&self, msg: &str) {
        println!("{msg}");
    }
}

struct User;
impl Loggable for User {}  // 用默认实现
```

:::
