# 内存与所有权（Memory & Ownership）

## 0. 一句话结论

五家里只有 Rust 不需要 GC，靠所有权在编译期管理内存；PHP / Python / Java / Go 都靠运行时自动回收。

- PHP / Java / Go 有垃圾回收，开发者不手动释放
- Python 一切皆对象，靠引用计数 + GC，无所有权标注
- Rust 用所有权 + 借用 + 生命周期，编译期决定何时释放
- Go 有指针但无指针运算；Rust 有引用但无空引用

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 回收方式 | 引用计数 + GC | 引用计数 + GC | JVM GC | GC | 所有权，离开作用域即释放 |
| 堆 / 栈 | 由引擎管理 | 由解释器管理 | 对象在堆，栈帧存引用 | 编译器逃逸分析决定 | 显式，值默认在栈 |
| 指针 | 无显式指针 | 无显式指针 | 无显式指针 | 有 `*T`，无运算 | 引用 `&T` / `&mut T`，无运算 |
| 空值 | `null` | `None` | `null` | `nil` 指针 | 无 null，用 `Option` |
| 共享 | 对象句柄共享 | 对象引用共享 | 对象引用共享 | 指针 / 接口共享 | 借用 / `Rc` / `Arc` |
| 释放时机 | 不确定，由 GC 决定 | 不确定，由 GC 决定 | 不确定，由 GC 决定 | 不确定，由 GC 决定 | 确定，作用域结束 |

心智锚点：Rust 把「谁拥有这块内存、能借用多久」写进类型系统，代价是学习成本；PHP / Java / Go / Python 把这件事交给运行时。

来源：[Java GC](https://docs.oracle.com/javase/tutorial/essential/gc.html) · [Python 数据模型](https://docs.python.org/3/reference/datamodel.html) · [Go 逃逸分析](https://go.dev/doc/faq#stack_or_heap) · [Rust 所有权](https://doc.rust-lang.org/book/ch04-00-understanding-ownership.html)

## 1. 值的传递 {#move-copy}

PHP / Java 传对象时复制句柄，指向同一对象。Go 传参默认按值复制。Rust 区分 Copy 与 move：标量类型自动复制，堆拥有者默认移动，移动后原变量不可再用。[Rust 所有权](https://doc.rust-lang.org/book/ch04-01-what-is-ownership.html)

::: code-group

```php [PHP]
$a = ['x' => 1];
$b = $a;         // 写时复制，逻辑上独立
$b['x'] = 2;
echo $a['x'];    // 1
```

```python [Python]
a = [1, 2]
b = a       # 同一对象
b.append(3)
print(a)    # [1, 2, 3]
```

```java [Java]
List<Integer> a = new ArrayList<>();
List<Integer> b = a;  // 复制引用，指向同一对象
b.add(1);
System.out.println(a.size());  // 1
```

```go [Go]
a := []int{1, 2}
b := a        // slice 头按值复制，底层数组共享
b[0] = 9
fmt.Println(a[0])  // 9
```

```rust [Rust]
let a = String::from("hi");
let b = a;  // move，a 之后不可再用
println!("{b}");
// println!("{a}");  // 编译报错：a 已移动
```

:::

## 2. 借用 {#borrow}

Rust 用 `&` 借用值而不转移所有权，默认只读，`&mut` 才可修改。同一时刻只能有一个可变借用，或多个不可变借用，二者不可共存。[Rust 借用](https://doc.rust-lang.org/book/ch04-02-references-and-borrowing.html)
其余四家没有编译期借用检查。

::: code-group

```php [PHP]
function len(array $a): int
{
    return count($a);  // 无需声明借用
}
```

```python [Python]
def length(s):
    return len(s)  # 传对象引用，无借用标注

name = 'Alice'
print(length(name), name)
```

```java [Java]
static int len(List<?> a) {
    return a.size();  // 传引用，无借用标注
}
```

```go [Go]
func length(s []int) int {
    return len(s)  // slice 头复制，无借用标注
}
```

```rust [Rust]
fn length(s: &String) -> usize {
    s.len()  // 借用，不取得所有权
}

let name = String::from("Alice");
let n = length(&name);
println!("{name}");  // 借用结束，原变量仍可用
```

:::

## 3. 共享所有权 {#shared-ownership}

Java / Go 共享对象靠引用或指针。Rust 用 `Rc<T>` 做单线程共享，`Arc<T>` 做多线程原子共享，都配合 interior mutability 修改内容。[Rust Rc](https://doc.rust-lang.org/book/ch15-04-rc.html)

::: code-group

```php [PHP]
$shared = new stdClass();
$a = $shared;
$b = $shared;  // 同一对象句柄
```

```python [Python]
shared = []
a = shared
b = shared  # 同一对象
```

```java [Java]
List<Integer> shared = new ArrayList<>();
List<Integer> a = shared;
List<Integer> b = shared;  // 同一对象
```

```go [Go]
p := &Counter{}
a := p
b := p  // 同一指针
```

```rust [Rust]
use std::rc::Rc;

let shared = Rc::new(5);
let a = Rc::clone(&shared);
let b = Rc::clone(&shared);
// 引用计数归零时才释放
```

:::

## 4. 生命周期 {#lifetime}

Rust 用生命周期标注说明引用存活范围，多数情况由编译器推断。其余四家没有等价的编译期概念。[Rust 生命周期](https://doc.rust-lang.org/book/ch10-03-lifetime-syntax.html)

::: code-group

```php [PHP]
// 无生命周期概念，引用有效性由运行时保证
function first(array $a) {
    return $a[0] ?? null;
}
```

```python [Python]
# 无生命周期标注，对象由引用计数与 GC 管理
def first(items):
    return items[0]
```

```java [Java]
// 无生命周期标注，对象由 GC 回收
static int first(int[] a) {
    return a[0];
}
```

```go [Go]
// 无生命周期标注，逃逸分析决定分配位置
func first(a []int) int {
    return a[0]
}
```

```rust [Rust]
fn first<'a>(s: &'a [i32]) -> &'a i32 {
    &s[0]
}
// 返回值借用自参数，存活期不超过 'a
```

:::
