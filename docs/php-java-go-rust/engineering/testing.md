# 测试（Testing）

## 0. 一句话结论

五家都有内置或主流的测试框架，差别在断言怎么写、测试怎么组织、命令怎么跑。

- PHP 用 PHPUnit / Pest，第三方工具
- Python 标准库自带 `unittest`，生态主流是 pytest
- Java 用 JUnit，第三方但事实标准
- Go 标准库自带 `testing`，无需额外框架
- Rust 内置 `#[test]` 与 `cargo test`

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 框架 | PHPUnit / Pest | pytest / unittest | JUnit 5 | 标准库 `testing` | 标准库 `#[test]` |
| 断言 | `$this->assertEquals` | `assert` / pytest 断言 | `assertEquals` | 手写 `if` + `t.Error` | `assert_eq!` |
| 测试发现 | 约定文件名 `*Test.php` | `test_*.py` 文件与函数 | 注解 / 命名约定 | `_test.go` 文件 | `#[test]` 标记 |
| 运行命令 | `vendor/bin/phpunit` | `pytest` / `python -m unittest` | `mvn test` / `gradle test` | `go test ./...` | `cargo test` |
| 表格驱动 | dataProvider | `@pytest.mark.parametrize` | `@ParameterizedTest` | 表驱动循环 | 循环 + 宏 |
| Mock | PHPUnit mock | `unittest.mock` | Mockito 等 | 手写接口替换 | trait / crate |

心智锚点：Go / Rust / Python 把测试做进标准库；PHP 与 Java 靠生态里的主流框架，Python 生态里 pytest 更常用。

来源：[PHPUnit](https://phpunit.de/documentation.html) · [Python unittest](https://docs.python.org/3/library/unittest.html) · [JUnit 5](https://junit.org/junit5/docs/current/user-guide/) · [Go 测试](https://go.dev/doc/tutorial/add-a-test) · [Rust 测试](https://doc.rust-lang.org/book/ch11-00-testing.html)

## 1. 最小测试 {#basic}

PHP 用测试类继承 `TestCase`。Java 用 JUnit 注解。Go 的测试是普通函数，收 `*testing.T`。Rust 的函数加 `#[test]`。[Go 测试](https://go.dev/doc/tutorial/add-a-test) · [Rust 测试](https://doc.rust-lang.org/book/ch11-01-writing-tests.html)

::: code-group

```php [PHP]
use PHPUnit\Framework\TestCase;

class MathTest extends TestCase
{
    public function testAdd(): void
    {
        $this->assertEquals(3, 1 + 2);
    }
}
```

```python [Python]
def test_add():
    assert 1 + 2 == 3
```

```java [Java]
import static org.junit.jupiter.api.Assertions.assertEquals;
import org.junit.jupiter.api.Test;

class MathTest {
    @Test
    void testAdd() {
        assertEquals(3, 1 + 2);
    }
}
```

```go [Go]
// math_test.go
import "testing"

func TestAdd(t *testing.T) {
    got := 1 + 2
    if got != 3 {
        t.Errorf("got %d, want 3", got)
    }
}
```

```rust [Rust]
#[cfg(test)]
mod tests {
    #[test]
    fn test_add() {
        assert_eq!(1 + 2, 3);
    }
}
```

:::

## 2. 运行方式 {#run}

五家的测试命令不同，都能筛选用例。

::: code-group

```php [PHP]
vendor/bin/phpunit
# 跑单个测试
vendor/bin/phpunit --filter testAdd
```

```python [Python]
pytest
# 跑单个测试
pytest test_math.py::test_add

# 标准库
python -m unittest discover
```

```java [Java]
mvn test
# 或 Gradle
gradle test
# 跑单个类
mvn -Dtest=MathTest test
```

```go [Go]
go test ./...
# 跑单个包
go test ./math
# 详细输出
go test -v ./...
```

```rust [Rust]
cargo test
# 跑名字匹配的测试
cargo test test_add
# 显示输出
cargo test -- --nocapture
```

:::

## 3. 表格驱动 {#table}

同一逻辑用多组输入验证。Go 的表格驱动是惯用写法，PHP / Java / Rust 也有对应机制。[Go 表格驱动](https://go.dev/doc/tutorial/add-a-test)

::: code-group

```php [PHP]
/** @dataProvider addProvider */
public function testAdd(int $a, int $b, int $expected): void
{
    $this->assertEquals($expected, $a + $b);
}

public static function addProvider(): array
{
    return [[1, 2, 3], [0, 0, 0], [-1, 1, 0]];
}
```

```python [Python]
import pytest

@pytest.mark.parametrize('a,b,want', [(1,2,3), (0,0,0)])
def test_add(a, b, want):
    assert a + b == want
```

```java [Java]
@ParameterizedTest
@CsvSource({"1,2,3", "0,0,0", "-1,1,0"})
void testAdd(int a, int b, int expected) {
    assertEquals(expected, a + b);
}
```

```go [Go]
tests := []struct {
    a, b, want int
}{
    {1, 2, 3},
    {0, 0, 0},
    {-1, 1, 0},
}
for _, tt := range tests {
    if got := tt.a + tt.b; got != tt.want {
        t.Errorf("%d+%d = %d, want %d", tt.a, tt.b, got, tt.want)
    }
}
```

```rust [Rust]
#[test]
fn test_add() {
    let cases = [(1, 2, 3), (0, 0, 0), (-1, 1, 0)];
    for (a, b, want) in cases {
        assert_eq!(a + b, want);
    }
}
```

:::

## 4. 异常与错误断言 {#assert-error}

PHP / Java 断言抛异常。Go 断言 error 非空。Rust 断言 `Result` 为 `Err`。[Rust 测试](https://doc.rust-lang.org/book/ch11-01-writing-tests.html)

::: code-group

```php [PHP]
$this->expectException(InvalidArgumentException::class);
throw new InvalidArgumentException('bad');
```

```python [Python]
import pytest

with pytest.raises(ValueError):
    divide(1, 0)
```

```java [Java]
assertThrows(IllegalArgumentException.class, () -> {
    throw new IllegalArgumentException("bad");
});
```

```go [Go]
_, err := divide(1, 0)
if err == nil {
    t.Error("expected an error")
}
```

```rust [Rust]
let result = divide(1, 0);
assert!(result.is_err());
// 或精确到具体错误
assert_eq!(result.unwrap_err(), "division by zero");
```

:::
