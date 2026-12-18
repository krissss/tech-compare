# 泛型（Generics）

## 0. 一句话结论

五家对泛型的支持程度不同：PHP 没有语言级泛型，Python 靠注解与类型检查工具模拟，Java / Go / Rust 都有语言级泛型，但实现机制不同。

- Java 用类型擦除，运行时看不到泛型参数
- Go 从 1.18 起支持泛型，用类型参数约束
- Rust 用单态化，编译期生成具体类型代码
- PHP 用混合类型 + 文档注解模拟，运行时不检查容器元素类型
- Python 用 `TypeVar` / PEP 695 语法，运行期泛型信息部分保留

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 语言支持 | 无原生泛型 | 有，3.5+ 注解，3.12+ 新语法 | 有，Java 5+ | 有，Go 1.18+ | 有，语言内置 |
| 实现机制 | `mixed` + PHPDoc | 类型参数 + 擦除到对象 | 类型擦除 | 类型参数 + 字典 / 单态 | 单态化 |
| 语法 | 函数参数用 `mixed` | `def f[T](x: T) -> T` | `<T>` | `[T any]` | `<T>` |
| 约束 | 无语言级约束 | `T: Comparable` / bound | `extends` / `super` | 接口约束 | trait bound |
| 运行期可见 | 不适用 | 部分保留在 `__annotations__` | 不可见 | 视实现而定 | 可见，已单态化 |
| 典型用途 | 集合靠 `array` + 注解 | `list[str]` / `dict[str, int]` | `List<String>` | `func Map[T, U]` | `Vec<T>` / `Result<T, E>` |

心智锚点：Rust / Go / Python 把泛型写成函数和类型的参数，Java 用尖括号包裹类型，PHP 只能靠注解表达意图；Python 的泛型注解默认靠类型检查工具而非运行时。

来源：[PHP 类型声明](https://www.php.net/manual/en/language.types.declarations.php) · [Python typing](https://docs.python.org/3/library/typing.html) · [Java 泛型](https://docs.oracle.com/javase/tutorial/java/generics/index.html) · [Go 泛型](https://go.dev/doc/tutorial/generics) · [Rust 泛型](https://doc.rust-lang.org/book/ch10-01-syntax.html)

## 1. 泛型函数 {#function}

Java / Go / Rust 都能定义泛型函数，语法位置不同。PHP 通常用 `mixed` 加文档注解。[Go 泛型](https://go.dev/doc/tutorial/generics) · [Rust 泛型](https://doc.rust-lang.org/book/ch10-01-syntax.html)

::: code-group

```php [PHP]
/**
 * @template T
 * @param T $value
 * @return T
 */
function identity(mixed $value): mixed
{
    return $value;
}
// 运行期不保证输入与输出同类型
```

```python [Python]
from typing import TypeVar

T = TypeVar('T')

def identity(value: T) -> T:
    return value

# Python 3.12+
def identity[T](value: T) -> T:
    return value
```

```java [Java]
public static <T> T identity(T value) {
    return value;
}

String s = identity("hello");
// 类型擦除，运行期 T 为 Object
```

```go [Go]
func identity[T any](value T) T {
    return value
}

s := identity("hello")
n := identity(42)
```

```rust [Rust]
fn identity<T>(value: T) -> T {
    value
}

let s = identity("hello");
let n = identity(42);
// 编译期为每种类型生成一份代码
```

:::

## 2. 泛型类型 {#type}

Java 的 `List<String>`、Rust 的 `Vec<T>`、Go 的自定义泛型结构都用于容器。PHP 的 `array` 无法标注元素类型，靠工具链静态分析。[Java 泛型](https://docs.oracle.com/javase/tutorial/java/generics/index.html)

::: code-group

```php [PHP]
/** @var list<int> $numbers */
$numbers = [1, 2, 3];
// 元素类型靠 PHPStan / Psalm 检查，PHP 本身不管
```

```python [Python]
from typing import Generic, TypeVar

T = TypeVar('T')

class Box(Generic[T]):
    def __init__(self, value: T):
        self.value = value

b: Box[int] = Box(42)
```

```java [Java]
List<String> names = new ArrayList<>();
names.add("Alice");
// names.add(123);  // 编译期报错
// 运行期 List 只存 Object，泛型被擦除
```

```go [Go]
type Box[T any] struct {
    Value T
}

b := Box[int]{Value: 42}
```

```rust [Rust]
struct Box<T> {
    value: T,
}

let b = Box { value: 42 };
// Box<i32> 与 Box<String> 是不同类型
```

:::

## 3. 类型约束 {#bounds}

约束限制泛型参数必须满足的能力。Java 用 extends，Go 用接口，Rust 用 trait bound。[Rust trait bound](https://doc.rust-lang.org/book/ch10-02-traits.html)

::: code-group

```php [PHP]
// 无语言级泛型约束
// 用 interface + 运行时 instanceof 检查
```

```python [Python]
from typing import TypeVar

T = TypeVar('T', int, float)

def total(values: list[T]) -> T:
    return sum(values)
```

```java [Java]
public static <T extends Comparable<T>> T max(T a, T b) {
    return a.compareTo(b) > 0 ? a : b;
}
```

```go [Go]
type Number interface {
    ~int | ~float64
}

func sum[T Number](values []T) T {
    var total T
    for _, v := range values {
        total += v
    }
    return total
}
```

```rust [Rust]
fn largest<T: PartialOrd + Copy>(list: &[T]) -> T {
    let mut result = list[0];
    for &item in list {
        if item > result {
            result = item;
        }
    }
    result
}
```

:::

## 4. 运行期差异 {#runtime}

类型擦除与单态化是两种极端：Java 运行期丢失泛型信息，Rust 编译期展开为具体类型。Go 依实现策略而定，PHP 没有泛型信息。

::: code-group

```php [PHP]
// 无泛型信息，无法通过反射还原元素类型
$list = [1, 'two', 3.0];  // 合法，混合类型
```

```python [Python]
numbers: list[int] = [1, 'two', 3.0]  # 注解，运行期不阻止
# 需 mypy / pyright 静态检查
```

```java [Java]
List<String> strings = new ArrayList<>();
List<Integer> ints = new ArrayList<>();
// strings.getClass() == ints.getClass()  // true，都被擦除为 ArrayList
```

```go [Go]
// 泛型参数在编译期处理
// 反射中可见实例化后的具体类型
```

```rust [Rust]
// 单态化：identity::<i32> 与 identity::<&str>
// 是两个独立编译的函数，无运行期开销
```

:::
