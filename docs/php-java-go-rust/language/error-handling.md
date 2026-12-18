# 错误处理（Error Handling）

## 0. 一句话结论

五家对「可恢复错误」的表达方式不同，直接决定函数签名和调用方写法。

- PHP / Java 用异常，出错时中断当前流程并向上抛出
- Python 用异常，所有异常都继承 `BaseException`
- Go 用多返回值，把错误当普通值显式传递
- Rust 用 `Result<T, E>`，编译器强制调用方处理

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 可恢复错误 | `Throwable` 异常 | `BaseException` 异常 | `Exception` 异常 | `error` 接口返回值 | `Result<T, E>` |
| 不可恢复错误 | `Error` / fatal | 无此区分，异常皆非强制 | `Error` | `panic` | `panic!` |
| 函数签名体现 | 不体现 | 不体现 | `throws` 声明 checked | 返回值含 `error` | 返回 `Result<T, E>` |
| 调用方处理 | `try` / `catch` | `try` / `except` | `try` / `catch` | `if err != nil` | `?` / `match` |
| 强制处理 | 否 | 否 | checked 强制 | 否，靠约定 | 是，类型系统强制 |
| finally | `finally` | `finally` / `with` | `finally` | `defer` | RAII / Drop |

心智锚点：Go 把错误值化，Rust 把错误类型化，两者都让错误出现在函数签名里；PHP / Java / Python 用异常，让错误跳出正常控制流。

来源：[PHP Throwable](https://www.php.net/manual/en/class.throwable.php) · [Python 异常](https://docs.python.org/3/tutorial/errors.html) · [Java 异常](https://docs.oracle.com/javase/tutorial/essential/exceptions/index.html) · [Go error](https://go.dev/tour/flowcontrol/12) · [Rust 错误处理](https://doc.rust-lang.org/book/ch09-00-error-handling.html)

## 1. 抛出异常 {#throw}

PHP 的 `throw` 自 8.0 起是表达式，抛出的对象必须实现 `Throwable`。[PHP Throwable](https://www.php.net/manual/en/class.throwable.php)
Java 区分 checked 与 unchecked 异常，checked 必须声明或捕获。[Java 异常](https://docs.oracle.com/javase/tutorial/essential/exceptions/index.html)
Go 不抛异常，用 `errors.New` 或 `fmt.Errorf` 造错误值。
Rust 的 `panic!` 只用于不可恢复错误，可恢复错误返回 `Err`。[Rust 错误处理](https://doc.rust-lang.org/book/ch09-00-error-handling.html)

::: code-group

```php [PHP]
function divide(int $a, int $b): float
{
    if ($b === 0) {
        throw new InvalidArgumentException('division by zero');
    }
    return $a / $b;
}
```

```python [Python]
def divide(a, b):
    if b == 0:
        raise ValueError('division by zero')
    return a / b
```

```java [Java]
double divide(int a, int b) throws ArithmeticException {
    if (b == 0) {
        throw new ArithmeticException("division by zero");
    }
    return (double) a / b;
}
```

```go [Go]
func divide(a, b int) (float64, error) {
    if b == 0 {
        return 0, errors.New("division by zero")
    }
    return float64(a) / float64(b), nil
}
```

```rust [Rust]
fn divide(a: i32, b: i32) -> Result<f64, &'static str> {
    if b == 0 {
        return Err("division by zero");
    }
    Ok(a as f64 / b as f64)
}
```

:::

## 2. 捕获与处理 {#catch}

PHP 与 Java 用 `try` / `catch` / `finally`。Go 判断返回的 error 是否为 nil。Rust 用 `match` 或 `?` 运算符向上传播。[Rust `?`](https://doc.rust-lang.org/book/ch09-02-recoverable-errors-with-result.html)

::: code-group

```php [PHP]
try {
    $result = divide(10, 0);
} catch (InvalidArgumentException $e) {
    echo $e->getMessage();
} finally {
    echo 'done';
}
```

```python [Python]
try:
    result = divide(10, 0)
except ValueError as e:
    print(e)
finally:
    print('done')
```

```java [Java]
try {
    double result = divide(10, 0);
} catch (ArithmeticException e) {
    System.out.println(e.getMessage());
} finally {
    System.out.println("done");
}
```

```go [Go]
result, err := divide(10, 0)
if err != nil {
    fmt.Println(err)
    return
}
fmt.Println(result)
```

```rust [Rust]
match divide(10, 0) {
    Ok(v) => println!("{v}"),
    Err(e) => println!("{e}"),
}
// 或用 ? 直接向调用方传播
```

:::

## 3. 清理动作 {#cleanup}

PHP / Java 用 `finally`，无论是否出错都执行。Go 用 `defer`，在函数返回前执行。Rust 没有 finally，靠 `Drop` trait 在值离开作用域时自动清理。[Go defer](https://go.dev/tour/flowcontrol/12)

::: code-group

```php [PHP]
$file = fopen('data.txt', 'r');
try {
    // 处理文件
} finally {
    fclose($file);
}
```

```python [Python]
with open('data.txt') as f:
    data = f.read()
# 离开 with 自动关闭文件
```

```java [Java]
try (BufferedReader br = new BufferedReader(new FileReader("data.txt"))) {
    // try-with-resources，自动关闭
} catch (IOException e) {
    e.printStackTrace();
}
```

```go [Go]
f, err := os.Open("data.txt")
if err != nil {
    return err
}
defer f.Close()  // 函数返回前执行
// 处理文件
```

```rust [Rust]
use std::fs::File;

let file = File::open("data.txt")?;
// 无需手动关闭，file 离开作用域时自动 Drop
```

:::

## 4. 向上传播 {#propagate}

Rust 的 `?` 让错误传播最简洁，但要求返回类型是 `Result`。Go 靠逐层 `if err != nil` 返回。Java 的 checked 异常要求在签名声明。PHP 无需声明，异常自动冒泡。[Rust `?`](https://doc.rust-lang.org/book/ch09-02-recoverable-errors-with-result.html)

::: code-group

```php [PHP]
function loadUser(int $id): array
{
    // 异常自动向上冒泡，无需声明
    return fetch($id);
}
```

```python [Python]
def load_user(user_id):
    # 异常自动向上冒泡，无需声明
    return fetch(user_id)
```

```java [Java]
User loadUser(int id) throws IOException {
    // checked 异常必须声明或捕获
    return fetch(id);
}
```

```go [Go]
func loadUser(id int) (*User, error) {
    user, err := fetch(id)
    if err != nil {
        return nil, err  // 逐层返回
    }
    return user, nil
}
```

```rust [Rust]
fn load_user(id: i32) -> Result<User, FetchError> {
    let user = fetch(id)?;  // ? 自动解包或返回错误
    Ok(user)
}
```

:::
