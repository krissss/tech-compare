# 类型系统（Type System）

## 0. 一句话结论

五家都区分整数、浮点、布尔、字符串，差别在类型何时确定、是否强制。

- PHP 运行时确定，变量本身无类型
- Python 运行时确定类型，变量可随时换类型
- Java / Go / Rust 编译期确定，变量类型固定
- Rust 额外把所有权纳入类型系统

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 类型检查 | 运行时 | 运行时，变量可换类型 | 编译期 | 编译期 | 编译期 |
| 类型声明 | 参数 / 返回可标注 | 函数参数可标注，非强制 | 变量必写类型 | 变量类型后置或推断 | 变量推断，标注用冒号 |
| 整数 | `int` 平台相关 | `int` 任意精度 | `int` 32 位，8 种基本类型 | `int` 平台相关，定长可选 | `i32` 默认，定长显式 |
| 字符串 | `string` 字节序列 | `str` 不可变 | `String` 不可变 | `string` 不可变字节序列 | `String` / `&str` |
| 空值 | `null` | `None` | `null` 仅引用类型 | 无 null，零值可用 | 无 null，用 `Option<T>` |
| 类型转换 | 自动 / 强制转换 | 显式 `int(x)` / `str(x)` | 显式 cast | 显式 `T(x)` | 显式 `as` |
| 类型推断 | 无 | 无需声明，靠推断 | 局部变量 `var` | `:=` / 无类型常量 | `let` 全面推断 |

心智锚点：Java / Go 用「显式声明 + 编译检查」，Rust 在此基础上追加强制的类型安全，PHP 与 Python 把检查留到运行期；Python 的类型注解靠 mypy 等工具校验。

来源：[PHP 类型](https://www.php.net/manual/en/language.types.php) · [Python 类型](https://docs.python.org/3/library/stdtypes.html) · [Java 基本类型](https://docs.oracle.com/javase/tutorial/java/nutsandbolts/datatypes.html) · [Go 基础类型](https://go.dev/tour/basics/11) · [Rust 数据类型](https://doc.rust-lang.org/book/ch03-02-data-types.html)

## 1. 基本类型 {#primitives}

Java 固定 8 种基本类型，宽度跨平台一致。[Java 基本类型](https://docs.oracle.com/javase/tutorial/java/nutsandbolts/datatypes.html)
Go 的 `int` 宽度随平台变化，需要定长时用 `int32` / `int64` 等。[Go 基础类型](https://go.dev/tour/basics/11)
Rust 默认整数是 `i32`，其余按位宽显式命名。[Rust 数据类型](https://doc.rust-lang.org/book/ch03-02-data-types.html)

::: code-group

```php [PHP]
$int = 42;
$float = 3.14;
$bool = true;
$string = 'hello';
$nothing = null;

// PHP 无定长整数类型
```

```python [Python]
i = 42
f = 3.14
flag = True
s = 'hello'
nothing = None

# int 任意精度，无定长整数类型
```

```java [Java]
int i = 42;         // 32 位
long l = 42L;       // 64 位
double d = 3.14;
boolean flag = true;
char c = 'A';       // 16 位 Unicode
String s = "hello";
```

```go [Go]
var i int = 42      // 平台相关宽度
var i64 int64 = 42  // 定长
var f float64 = 3.14
var flag bool = true
var s string = "hello"
```

```rust [Rust]
let i = 42;         // 默认 i32
let i64: i64 = 42;  // 定长
let f = 3.14_f64;   // 默认 f64
let flag = true;
let c = 'A';        // char，4 字节 Unicode
let s = "hello";
```

:::

## 2. 空值表达 {#null}

PHP / Java 用 `null` 表示「没有值」。Go 没有 null，用类型的零值。Rust 没有 null，用 `Option<T>` 显式表达可能缺失。[Rust Option](https://doc.rust-lang.org/book/ch10-01-syntax.html)

::: code-group

```php [PHP]
function findUser(int $id): ?User
{
    return $id === 1 ? new User() : null;
}
```

```python [Python]
def find_user(user_id):
    return User() if user_id == 1 else None

# 注解只提示，运行期不强制
def find_user_typed(user_id: int) -> User | None: ...
```

```java [Java]
public User findUser(int id) {
    return id == 1 ? new User() : null;
}
// null 只能赋给引用类型，不能赋给 int 等基本类型
```

```go [Go]
func findUser(id int) (*User, error) {
    if id != 1 {
        return nil, errors.New("not found")
    }
    return &User{}, nil
}
// 值类型没有 nil，只有零值，如 int 为 0
```

```rust [Rust]
fn find_user(id: i32) -> Option<User> {
    if id == 1 { Some(User {}) } else { None }
}
// 调用方必须处理 Some / None，编译器强制
```

:::

## 3. 类型转换 {#conversion}

PHP 按上下文自动转换，Java / Go / Rust 都要求显式写出转换意图。[Go 类型转换](https://go.dev/tour/basics/13)

::: code-group

```php [PHP]
$sum = '5' + 3;      // 自动转成数字，结果 8
$int = (int) '42';   // 强制转换
```

```python [Python]
total = '5' + 3   # TypeError，不自动转换
i = int('42')     # 显式转换
```

```java [Java]
int i = 42;
long l = i;          // 自动 widening
int narrowed = (int) l;  // 显式 narrowing
```

```go [Go]
var i int = 42
var f float64 = float64(i)  // 必须显式
// var x int = f;  // 编译报错
```

```rust [Rust]
let i = 42i32;
let l = i as i64;    // 显式 as
// let x: i32 = l;  // 编译报错
```

:::

## 4. 类型别名与推断 {#inference}

Java 用 `var` 做局部变量推断，Go 用 `:=`，Rust 的 `let` 天然推断。[Java var](https://docs.oracle.com/javase/javatools/api/java/jdk/javadoc/doclet/com/sun/javadoc/SeeTag.html)

::: code-group

```php [PHP]
// PHP 无类型推断，变量无静态类型
$name = 'Alice';
```

```python [Python]
name: str = 'Alice'  # 注解，运行期不检查
count = 1               # 推断为 int
```

```java [Java]
var name = "Alice";  // Java 10+，仅局部变量
// var 不能用于字段、方法参数、返回类型
```

```go [Go]
name := "Alice"  // 推断为 string
count := 1       // 推断为 int
```

```rust [Rust]
let name = "Alice";  // 推断为 &str
let mut count = 1;   // 推断为 i32
let labeled: u64 = 1;  // 需要时手动标注
```

:::
