# 控制流（Control Flow）

## 0. 一句话结论

五家的 `if` 和 `for` 基本同构，差别集中在多分支匹配和循环写法。

- PHP / Java / Go 用 `switch`，PHP 8 起另有严格比较的 `match`
- Python 用 `match`（3.10+）做结构匹配，循环靠 `for ... in` 加 `range`
- Rust 用 `match`，是表达式且必须穷尽所有分支
- Go 只有 `for` 一种循环关键字，Rust 用 `loop` / `while` / `for`

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 条件 | `if / elseif / else` | `if / elif / else` | `if / else if / else` | `if / else if / else` | `if / else if / else`，是表达式 |
| 多分支 | `switch` / `match`（PHP 8+） | `match` 语句（Python 3.10+） | `switch` / `switch` 表达式（Java 14+） | `switch` | `match`，必须穷尽 |
| 计数循环 | `for` / `foreach` | `for ... in` + `range` | `for` / for-each | 只有 `for` | `for` + 范围 |
| 条件循环 | `while` / `do-while` | `while`，无 do-while | `while` / `do-while` | `for` 省略子句 | `while` / `loop` |
| 穿透 | `switch` 需 `break` | 无穿透，无需 break | `switch` 需 `break` | 默认不穿透 | 无穿透概念 |
| 表达式返回值 | `match` 有 | `match` 不直接返回值 | `switch` 表达式有 | `switch` 可返回值 | `if` / `match` 都有 |

心智锚点：Rust 把控制流统一成表达式，PHP 与 Java 近年也在补表达式形式；Python 的 `match` 是语句而非表达式；Go 保持最少关键字。

来源：[PHP if](https://www.php.net/manual/en/control-structures.if.php) · [Python match](https://docs.python.org/3/reference/compound_stmts.html#the-match-statement) · [Java 分支](https://docs.oracle.com/javase/tutorial/java/nutsandbolts/branching.html) · [Go for](https://go.dev/tour/flowcontrol/4) · [Rust 控制流](https://doc.rust-lang.org/book/ch03-05-control-flow.html)

## 1. 条件分支 {#if}

五家的 `if` 写法接近。Rust 的 `if` 是表达式，可以作为值赋给变量，各分支类型必须一致。[Rust 控制流](https://doc.rust-lang.org/book/ch03-05-control-flow.html)

::: code-group

```php [PHP]
$score = 85;
if ($score >= 90) {
    $grade = 'A';
} elseif ($score >= 60) {
    $grade = 'B';
} else {
    $grade = 'C';
}
```

```python [Python]
score = 85
if score >= 90:
    grade = 'A'
elif score >= 60:
    grade = 'B'
else:
    grade = 'C'
```

```java [Java]
int score = 85;
String grade;
if (score >= 90) {
    grade = "A";
} else if (score >= 60) {
    grade = "B";
} else {
    grade = "C";
}
```

```go [Go]
score := 85
var grade string
if score >= 90 {
    grade = "A"
} else if score >= 60 {
    grade = "B"
} else {
    grade = "C"
}
```

```rust [Rust]
let score = 85;
let grade = if score >= 90 {
    "A"
} else if score >= 60 {
    "B"
} else {
    "C"
};
// if 是表达式，直接作为值
```

:::

## 2. 多分支匹配 {#match}

PHP 的 `match` 用严格比较且是表达式，无需 `break`。Java 的 `switch` 传统写法需要 `break`。Go 的 `switch` 默认不穿透。Rust 的 `match` 必须穷尽所有可能。[PHP match](https://www.php.net/manual/en/control-structures.match.php) · [Rust match](https://doc.rust-lang.org/book/ch06-00-enums.html)

::: code-group

```php [PHP]
$status = 200;
$text = match ($status) {
    200 => 'OK',
    404 => 'Not Found',
    default => 'Unknown',
};
```

```python [Python]
status = 200
match status:
    case 200:
        text = 'OK'
    case 404:
        text = 'Not Found'
    case _:
        text = 'Unknown'
```

```java [Java]
int status = 200;
String text = switch (status) {
    case 200 -> "OK";
    case 404 -> "Not Found";
    default -> "Unknown";
};  // Java 14+ switch 表达式
```

```go [Go]
status := 200
var text string
switch status {
case 200:
    text = "OK"
case 404:
    text = "Not Found"
default:
    text = "Unknown"
}
// 默认不穿透，无需 break
```

```rust [Rust]
let status = 200;
let text = match status {
    200 => "OK",
    404 => "Not Found",
    _ => "Unknown",  // 必须穷尽，_ 兜底
};
```

:::

## 3. 循环 {#loop}

PHP / Java 有 `for` 和 `foreach` 两套。Go 只有 `for`，用 `range` 遍历。Rust 用 `for ... in` 遍历，计数用范围语法。[Go for](https://go.dev/tour/flowcontrol/4) · [Rust for](https://doc.rust-lang.org/book/ch03-05-control-flow.html)

::: code-group

```php [PHP]
for ($i = 0; $i < 3; $i++) {
    echo $i;
}

foreach ([10, 20, 30] as $value) {
    echo $value;
}
```

```python [Python]
for i in range(3):
    print(i)

for value in [10, 20, 30]:
    print(value)
```

```java [Java]
for (int i = 0; i < 3; i++) {
    System.out.println(i);
}

for (int value : new int[]{10, 20, 30}) {
    System.out.println(value);
}
```

```go [Go]
for i := 0; i < 3; i++ {
    fmt.Println(i)
}

for _, value := range []int{10, 20, 30} {
    fmt.Println(value)
}
```

```rust [Rust]
for i in 0..3 {
    println!("{i}");
}

for value in [10, 20, 30] {
    println!("{value}");
}
```

:::

## 4. 提前退出 {#break-continue}

五家都有 `break` 和 `continue`。Go 与 Rust 的循环标签写法不同。Rust 的 `loop` 配合 `break value` 可以返回值。[Rust loop](https://doc.rust-lang.org/book/ch03-05-control-flow.html)

::: code-group

```php [PHP]
foreach ($items as $item) {
    if ($item === null) {
        continue;
    }
    if ($item === 'stop') {
        break;
    }
}
```

```python [Python]
for item in items:
    if item is None:
        continue
    if item == 'stop':
        break

# match 可解构
for point in [(0, 0), (1, 2)]:
    match point:
        case (0, y):
            print(f'x=0 y={y}')
```

```java [Java]
outer:
for (int i = 0; i < 3; i++) {
    for (int j = 0; j < 3; j++) {
        if (j == 1) continue outer;
        if (i == 2) break outer;
    }
}
```

```go [Go]
Outer:
for i := 0; i < 3; i++ {
    for j := 0; j < 3; j++ {
        if j == 1 { continue Outer }
        if i == 2 { break Outer }
    }
}
```

```rust [Rust]
let mut counter = 0;
let result = loop {
    counter += 1;
    if counter == 3 {
        break counter * 2;  // loop 可带返回值
    }
};
// result == 6
```

:::
