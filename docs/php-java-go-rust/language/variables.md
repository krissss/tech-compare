# 变量与常量（Variables & Constants）

## 0. 一句话结论

五家都能声明变量和常量，差别在三处：

- 变量要不要声明类型
- 变量默认能不能重新赋值
- 常量是编译期绑定还是不可重新赋值

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 变量声明 | `$name = value`，无类型 | `name = value`，无类型声明 | `Type name = value` | `var name Type` / `name := value` | `let name = value` |
| 默认可变 | 是 | 是 | 是 | 是 | 否，需 `mut` |
| 重新赋值 | 自由 | 自由 | 自由 | 自由 | `let mut` 才可 |
| 常量 | `const` / `define()` | 无关键字，靠约定大写 | `final` | `const` | `const`，必须标注类型 |
| 常量求值 | `const` 仅标量表达式 | 无编译期常量 | 运行期绑定一次 | 编译期常量 | 编译期常量表达式 |
| 遮蔽 | 无 | 同名赋值即覆盖 | 无 | 同名需同作用域规则 | `let` 可重复遮蔽 |

心智锚点：Rust 把「不可变」设为默认，`mut` 是显式例外；PHP / Java / Go 默认可变，锁定靠 `final` / `const` 这类修饰符；Python 没有常量关键字，全靠约定。

来源：[PHP 常量](https://www.php.net/manual/en/language.constants.php) · [Python 变量](https://docs.python.org/3/tutorial/introduction.html) · [Java 基本类型](https://docs.oracle.com/javase/tutorial/java/nutsandbolts/datatypes.html) · [Go 变量](https://go.dev/tour/basics/8) · [Rust 可变性](https://doc.rust-lang.org/book/ch03-01-variables-and-mutability.html)

## 1. 变量声明 {#declare}

PHP 变量以 `$` 开头，无需提前声明类型。[PHP 变量](https://www.php.net/manual/en/language.variables.php)
Java 变量必须先写类型，局部变量无默认值，赋值后才能用。[Java 基本类型](https://docs.oracle.com/javase/tutorial/java/nutsandbolts/datatypes.html)
Go 有 `var` 与短变量声明 `:=` 两种，后者只能在函数内用。[Go 变量](https://go.dev/tour/basics/8)
Rust 用 `let`，默认不可变，要改必须加 `mut`。[Rust 可变性](https://doc.rust-lang.org/book/ch03-01-variables-and-mutability.html)

::: code-group

```php [PHP]
$name = 'Alice';
$count = 1;

// PHP 8.3 起支持类型化类常量，但局部变量仍无类型声明
echo $name;
```

```python [Python]
name = 'Alice'
count = 1

print(name, count)
```

```java [Java]
String name = "Alice";
int count = 1;

// 局部变量必须先赋值再用
// int uninitialized; // 使用时编译报错
System.out.println(name);
```

```go [Go]
var name string = "Alice"
count := 1  // 短声明，函数内可用

fmt.Println(name, count)
```

```rust [Rust]
let name = "Alice";
let mut count = 1;  // 加 mut 才能重新赋值
count += 1;

println!("{name} {count}");
```

:::

## 2. 可变性 {#mutability}

Rust 的不可变是编译期约束：对未加 `mut` 的变量二次赋值会直接编译失败。[Rust 可变性](https://doc.rust-lang.org/book/ch03-01-variables-and-mutability.html)
其余四家的变量默认都能重新赋值，要锁住得靠修饰符或约定。

::: code-group

```php [PHP]
$count = 1;
$count = 2;  // 允许

// final 只用于类成员，局部变量没有锁定语法
```

```python [Python]
count = 1
count = 2  # 允许

# Python 没有 final / const 局部变量锁定语法
```

```java [Java]
int count = 1;
count = 2;  // 允许

final int fixed = 1;
// fixed = 2;  // 编译报错
```

```go [Go]
count := 1
count = 2  // 允许

// Go 没有 final / const 局部变量锁定（const 是编译期常量）
```

```rust [Rust]
let count = 1;
// count = 2;  // 编译报错：cannot assign twice to immutable variable

let mut mutable = 1;
mutable = 2;  // 允许
```

:::

## 3. 常量 {#constants}

`const` 在 PHP 只能承载标量表达式；Java 的 `final` 是运行期一次性绑定；Go 与 Rust 的 `const` 要求编译期可求值。[PHP 常量](https://www.php.net/manual/en/language.constants.php) · [Rust 常量](https://doc.rust-lang.org/book/ch03-01-variables-and-mutability.html#declaring-constants)

::: code-group

```php [PHP]
const MAX_USERS = 100;
// define('MAX_USERS', 100);  // 旧写法

// const 只能是标量，不能是函数调用结果
```

```python [Python]
MAX_USERS = 100  # 只是约定，仍可重新赋值
# MAX_USERS = 200  # 语法允许
```

```java [Java]
static final int MAX_USERS = 100;

// final 引用不可重新指向，但对象内容仍可变
```

```go [Go]
const MaxUsers = 100

// const 可用于数组长度等编译期场景
```

```rust [Rust]
const MAX_USERS: u32 = 100;  // 必须标注类型

// const 只能是常量表达式，不能是运行时计算结果
```

:::

## 4. 遮蔽 {#shadowing}

Rust 允许用 `let` 重复声明同名变量，后一个遮蔽前一个，还能换类型。[Rust 遮蔽](https://doc.rust-lang.org/book/ch03-01-variables-and-mutability.html#shadowing)
其余四家在同一作用域重复声明同名变量会报错或覆盖，没有「换类型复用名字」的语义。

::: code-group

```php [PHP]
$spaces = '   ';
$spaces = strlen($spaces);  // 覆盖，原值丢失
```

```python [Python]
spaces = '   '
spaces = len(spaces)  # 覆盖，类型从 str 变 int
```

```java [Java]
String spaces = "   ";
// int spaces = spaces.length();  // 编译报错：重复声明
int len = spaces.length();
```

```go [Go]
spaces := "   "
// spaces := len(spaces)  // 编译报错：无新变量
count := len(spaces)  // 必须换名或用 =
```

```rust [Rust]
let spaces = "   ";
let spaces = spaces.len();  // 遮蔽，类型从 &str 变 usize
```

:::
