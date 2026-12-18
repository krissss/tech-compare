# 函数与闭包（Functions & Closures）

## 0. 一句话结论

五家都有函数和闭包，差别在函数能不能独立存在、参数怎么传、返回值怎么声明。

- PHP 函数可独立定义；Java 函数必须属于类；Go / Rust 函数可独立定义
- Python 函数可独立定义，多返回值靠元组，闭包直接捕获
- Go 支持多返回值；Rust 用元组；Java 需自定义类或泛型容器
- 闭包捕获方式不同：PHP 用 `use`，Java 只能捕获 effectively final 变量

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 函数归属 | 可独立 | 可独立 | 必须属于类 | 可独立 | 可独立 |
| 返回声明 | `: type` 可选 | 注解可选，非强制 | 必须写返回类型 | 返回类型后置 | `-> type` |
| 多返回值 | 靠数组 / 对象 | 元组 | 靠自定义类 | 原生多返回值 | 元组 |
| 闭包 | `function () use ()` / 箭头函数 | `lambda` | lambda | func literal | 闭包 `|...|` |
| 捕获变量 | `use` 显式列出 | 直接捕获，可 nonlocal | effectively final | 直接捕获引用 | 按借用规则捕获 |
| 高阶函数 | 可传入 callable | 函数是一等值 | 函数式接口 | 函数是一等值 | 函数指针 / 泛型 |

心智锚点：Go 的多返回值与 Python / Rust 的元组承担了「出错时同时返回值和错误」的职责；Java 需要包装成对象。

来源：[PHP 匿名函数](https://www.php.net/manual/en/functions.anonymous.php) · [Python 函数](https://docs.python.org/3/tutorial/controlflow.html#defining-functions) · [Java lambda](https://docs.oracle.com/javase/tutorial/java/javaOO/lambdaexpressions.html) · [Go 函数](https://go.dev/tour/moretypes/8) · [Rust 函数](https://doc.rust-lang.org/book/ch03-03-how-functions-work.html)

## 1. 函数定义 {#define}

PHP 函数可独立定义，也可作为类方法。Java 函数只能是类的方法。Go 与 Rust 的函数都在包 / 模块级别独立存在。[Rust 函数](https://doc.rust-lang.org/book/ch03-03-how-functions-work.html)

::: code-group

```php [PHP]
function add(int $a, int $b): int
{
    return $a + $b;
}

echo add(1, 2);
```

```python [Python]
def add(a: int, b: int) -> int:
    return a + b

print(add(1, 2))
```

```java [Java]
class MathUtil {
    static int add(int a, int b) {
        return a + b;
    }
}

System.out.println(MathUtil.add(1, 2));
```

```go [Go]
func add(a int, b int) int {
    return a + b
}

fmt.Println(add(1, 2))
```

```rust [Rust]
fn add(a: i32, b: i32) -> i32 {
    a + b  // 表达式即返回值，无 return
}

println!("{}", add(1, 2));
```

:::

## 2. 多返回值 {#multi-return}

Go 原生支持多个返回值，惯例是「值 + error」。Rust 用元组。PHP 靠数组或对象。Java 要定义专门的类或用泛型对。[Go 多返回值](https://go.dev/tour/basics/7)

::: code-group

```php [PHP]
function divide(int $a, int $b): array
{
    if ($b === 0) {
        return [null, 'division by zero'];
    }
    return [$a / $b, null];
}

[$result, $error] = divide(10, 2);
```

```python [Python]
def divide(a, b):
    if b == 0:
        return None, 'division by zero'
    return a / b, None

result, error = divide(10, 2)
```

```java [Java]
record Result(double value, String error) {}

Result divide(int a, int b) {
    if (b == 0) return new Result(0, "division by zero");
    return new Result((double) a / b, null);
}
```

```go [Go]
func divide(a, b int) (float64, error) {
    if b == 0 {
        return 0, errors.New("division by zero")
    }
    return float64(a) / float64(b), nil
}

result, err := divide(10, 2)
```

```rust [Rust]
fn divide(a: i32, b: i32) -> Result<f64, &'static str> {
    if b == 0 {
        return Err("division by zero");
    }
    Ok(a as f64 / b as f64)
}

let result = divide(10, 2);
```

:::

## 3. 闭包与捕获 {#closure}

PHP 匿名函数用 `use` 显式捕获外部变量，箭头函数自动按值捕获。Java lambda 只能捕获 effectively final 的局部变量。Go 的函数字面量直接捕获。Rust 闭包按借用规则捕获，默认借用。[PHP 匿名函数](https://www.php.net/manual/en/functions.anonymous.php) · [Rust 闭包](https://doc.rust-lang.org/book/ch13-01-closures.html)

::: code-group

```php [PHP]
$factor = 2;
$double = function (int $x) use ($factor): int {
    return $x * $factor;
};

$triple = fn (int $x) => $x * 3;  // 箭头函数
```

```python [Python]
factor = 2
double = lambda x: x * factor
# 函数内捕获外层变量用 nonlocal 声明后可改
```

```java [Java]
int factor = 2;  // effectively final
java.util.function.IntUnaryOperator doubleIt = x -> x * factor;
// factor = 3;  // 修改后 lambda 无法捕获
```

```go [Go]
factor := 2
double := func(x int) int {
    return x * factor  // 直接捕获
}
```

```rust [Rust]
let factor = 2;
let double = |x: i32| x * factor;  // 默认借用 factor
let result = double(4);
```

:::

## 4. 函数作为参数 {#higher-order}

五家都能把函数当参数传递，写法分别是 callable / 函数式接口 / 函数类型 / 泛型闭包参数。[Java lambda](https://docs.oracle.com/javase/tutorial/java/javaOO/lambdaexpressions.html)

::: code-group

```php [PHP]
function apply(callable $fn, int $value): int
{
    return $fn($value);
}

echo apply(fn (int $x) => $x + 1, 5);
```

```python [Python]
def apply(fn, value):
    return fn(value)

print(apply(lambda x: x + 1, 5))
```

```java [Java]
static int apply(IntUnaryOperator fn, int value) {
    return fn.applyAsInt(value);
}

apply(x -> x + 1, 5);
```

```go [Go]
func apply(fn func(int) int, value int) int {
    return fn(value)
}

apply(func(x int) int { return x + 1 }, 5)
```

```rust [Rust]
fn apply<F>(f: F, value: i32) -> i32
where
    F: Fn(i32) -> i32,
{
    f(value)
}

apply(|x| x + 1, 5);
```

:::
