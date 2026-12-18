# 字符串（Strings）

## 0. 一句话结论

五家都有字符串，差别在可变性、插值写法和拼接成本。

- PHP 双引号插值，Java 用 `+` / `formatted`，Go 用 `fmt`，Rust 用 `format!` 宏
- Python 用 f-string 插值，字符串不可变
- Java / Go / Rust 字符串不可变，PHP 字符串可按字节改
- Rust 区分 `String` 与 `&str`，是所有权差异

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 类型 | `string` 字节序列 | `str` 不可变 | `String` 不可变对象 | `string` 不可变 | `String` 可增长 / `&str` 借用 |
| 字面量 | 单 / 双引号，heredoc | 单 / 双引号，三引号多行 | 双引号，文本块 `"""` | 双引号，反引号 raw | 双引号，raw `r#""#` |
| 插值 | 双引号内直接写变量 | f-string `f'{name}'` | `formatted()` / `+` | 无，`fmt.Sprintf` | `format!` 宏内嵌变量 |
| 拼接 | `.` 运算符 | `+` / `join` / f-string | `+` / `StringBuilder` | `+` / `strings.Join` | `+` / `push_str` / `format!` |
| 长度 | `strlen` 按字节 | `len()` 按字符计 | `length()` 按 UTF-16 单元 | `len` 按字节 | `len()` 按字节，`chars()` 计数 |

心智锚点：PHP 与 Python 把插值做进字符串字面量；Java / Go 靠外部方法；Rust 用编译期宏，同时用 `&str` 避免不必要的分配。

来源：[PHP string](https://www.php.net/manual/en/language.types.string.php) · [Python str](https://docs.python.org/3/library/stdtypes.html#text-sequence-type-str) · [Java String](https://docs.oracle.com/javase/tutorial/java/data/strings.html) · [Go strings](https://pkg.go.dev/strings) · [Rust String](https://doc.rust-lang.org/book/ch08-02-strings.html)

## 1. 字面量与插值 {#literal}

PHP 双引号解析变量，单引号不解析。[PHP string](https://www.php.net/manual/en/language.types.string.php)
Java 用 `formatted()` 或 `+` 拼接，文本块从 Java 15 起可用。[Java String](https://docs.oracle.com/javase/tutorial/java/data/strings.html)
Go 字符串不解析变量，要格式化得用 `fmt` 包。
Rust 用 `format!` 宏，变量名可直接内嵌。[Rust String](https://doc.rust-lang.org/book/ch08-02-strings.html)

::: code-group

```php [PHP]
$name = 'Alice';
$double = "Hello $name";     // 解析变量
$single = 'Hello $name';     // 字面输出 $name
$concat = 'Hello ' . $name;  // 拼接
```

```python [Python]
name = 'Alice'
msg = f'Hello {name}'       # f-string
concat = 'Hello ' + name
raw = r'Hello Alice'        # raw string
block = '''Hello
Alice'''
```

```java [Java]
String name = "Alice";
String msg = "Hello %s".formatted(name);  // Java 15+
String concat = "Hello " + name;
String block = """
    Hello
    Alice
    """;
```

```go [Go]
name := "Alice"
msg := fmt.Sprintf("Hello %s", name)
concat := "Hello " + name
raw := `Hello Alice`  // raw string，不转义
```

```rust [Rust]
let name = "Alice";
let msg = format!("Hello {name}");  // 变量内嵌
let concat = format!("Hello {}", name);
let raw = r"Hello Alice";  // raw string
```

:::

## 2. 可变性与借用 {#mutability}

Java / Go 的字符串创建后不可变。Rust 的 `String` 可变，但需 `mut`；`&str` 是借用，只读。[Rust String](https://doc.rust-lang.org/book/ch08-02-strings.html)
PHP 字符串可按偏移修改。

::: code-group

```php [PHP]
$s = 'Hello';
$s[0] = 'J';  // 按字节修改，结果 Jello
```

```python [Python]
s = 'Hello'
# s[0] = 'J'  # TypeError，str 不可变
t = 'J' + s[1:]  # 新建字符串
```

```java [Java]
String s = "Hello";
// s.setCharAt(0, 'J');  // String 无此方法
String t = "J" + s.substring(1);  // 新建对象
```

```go [Go]
s := "Hello"
// s[0] = 'J'  // 编译报错，string 不可变
t := "J" + s[1:]
```

```rust [Rust]
let mut s = String::from("Hello");
s.replace_range(0..1, "J");  // String 可变

let borrowed: &str = &s;  // 借用，只读
```

:::

## 3. 切分与连接 {#split-join}

五家都提供按分隔符切分和连接，函数名不同。

::: code-group

```php [PHP]
$parts = explode(',', 'a,b,c');  // ['a', 'b', 'c']
$joined = implode('-', $parts);  // 'a-b-c'
```

```python [Python]
parts = 'a,b,c'.split(',')
joined = '-'.join(parts)
```

```java [Java]
String[] parts = "a,b,c".split(",");
String joined = String.join("-", parts);
```

```go [Go]
parts := strings.Split("a,b,c", ",")
joined := strings.Join(parts, "-")
```

```rust [Rust]
let parts: Vec<&str> = "a,b,c".split(',').collect();
let joined = parts.join("-");
```

:::

## 4. 长度与编码 {#length}

`strlen` 与 Go 的 `len` 都按字节算，中文等 UTF-8 字符会占多个字节。Java 按 UTF-16 单元算，Rust 的 `len()` 按字节，`chars().count()` 才是字符数。[Rust String](https://doc.rust-lang.org/book/ch08-02-strings.html)

::: code-group

```php [PHP]
echo strlen('世界');  // 6，UTF-8 三字节一个字
// 需 mb_strlen('世界') 得到 2
```

```python [Python]
s = '世界'
len(s)  # 2，按字符计
# UTF-8 字节数需 len(s.encode('utf-8'))  # 6
```

```java [Java]
"世界".length();  // 2，多为 BMP 字符
// 补充字符按 UTF-16 代理对计 2
```

```go [Go]
len("世界")                // 6，字节数
utf8.RuneCountInString("世界")  // 2，字符数
```

```rust [Rust]
let s = "世界";
s.len();           // 6，字节数
s.chars().count(); // 2，字符数
```

:::
