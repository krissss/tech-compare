# 集合（Collections）

## 0. 一句话结论

五家都有「序列 + 键值映射」两类集合，差别在是否泛型、是否原生区分列表与字典、怎么遍历。

- PHP 用一种 `array` 同时表示列表和字典
- Python 用内置 `list` / `dict`，支持推导式做映射过滤
- Java 用接口族 `List` / `Set` / `Map`，需指定元素类型
- Go 用 `slice` 和 `map`，类型属于语言内置
- Rust 用 `Vec<T>` 和 `HashMap<K, V>`，由标准库提供

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 列表 | `array` | `list` | `List<E>` | `[]T` slice | `Vec<T>` |
| 字典 | `array` 字符串键 | `dict` | `Map<K,V>` | `map[K]V` | `HashMap<K,V>` |
| 元素类型 | 混合，无约束 | 混合，可标注 `list[int]` | 泛型约束 | 声明时固定 | 泛型约束 |
| 追加 | `$a[] = $x` | `list.append(x)` | `list.add(x)` | `append(s, x)` | `vec.push(x)` |
| 长度 | `count($a)` | `len(items)` | `list.size()` | `len(s)` | `vec.len()` |
| 越界 | 返回 null + 警告 | 越界抛 `IndexError` | 抛异常 | 编译期常量越界报错，运行期 panic | panic |
| 遍历 | `foreach` | `for ... in` + `items()` | for-each / stream | `range` | `for` + `IntoIterator` |

心智锚点：PHP 一个 `array` 打天下；Python 用内置 `list` / `dict` 加推导式；Java 用接口抽象；Go 把集合做进语言；Rust 用泛型 + 所有权约束集合。

来源：[PHP array](https://www.php.net/manual/en/language.types.array.php) · [Python 数据结构](https://docs.python.org/3/tutorial/datastructures.html) · [Java Collections](https://docs.oracle.com/javase/tutorial/collections/intro/index.html) · [Go slice](https://go.dev/tour/moretypes/8) · [Rust Vec](https://doc.rust-lang.org/book/ch08-01-vectors.html)

## 1. 列表 {#list}

PHP 的 `array` 既当列表又当字典。Java 用 `List` 接口，实现常用 `ArrayList`。Go 的 slice 是语言类型。Rust 的 `Vec<T>` 是可增长堆分配列表。[PHP array](https://www.php.net/manual/en/language.types.array.php) · [Rust Vec](https://doc.rust-lang.org/book/ch08-01-vectors.html)

::: code-group

```php [PHP]
$items = [1, 2, 3];
$items[] = 4;       // 追加
echo count($items); // 4
echo $items[0];     // 1
```

```python [Python]
items = [1, 2, 3]
items.append(4)
print(len(items))
print(items[0])
```

```java [Java]
List<Integer> items = new ArrayList<>();
items.add(1);
items.add(2);
System.out.println(items.size());
System.out.println(items.get(0));
```

```go [Go]
items := []int{1, 2, 3}
items = append(items, 4)
fmt.Println(len(items))
fmt.Println(items[0])
```

```rust [Rust]
let mut items = vec![1, 2, 3];
items.push(4);
println!("{}", items.len());
println!("{}", items[0]);
```

:::

## 2. 键值映射 {#map}

PHP 仍用 `array`，键为字符串或整数。Java 用 `Map` 接口。Go 的 `map[K]V` 是语言类型。Rust 用 `HashMap`，需要引入标准库模块。[Go map](https://go.dev/tour/moretypes/16)

::: code-group

```php [PHP]
$user = ['name' => 'Alice', 'age' => 30];
$user['email'] = 'a@example.com';
echo $user['name'];
// 键不存在会警告并返回 null
```

```python [Python]
user = {'name': 'Alice', 'age': 30}
user['email'] = 'a@example.com'
print(user['name'])
# 取不存在的键抛 KeyError，可用 user.get('name')
```

```java [Java]
Map<String, Object> user = new HashMap<>();
user.put("name", "Alice");
user.put("age", 30);
System.out.println(user.get("name"));
```

```go [Go]
user := map[string]int{"alice": 30, "bob": 25}
user["carol"] = 28
fmt.Println(user["alice"])
// 取不存在的键返回值类型的零值
```

```rust [Rust]
use std::collections::HashMap;

let mut user = HashMap::new();
user.insert("name", "Alice");
user.insert("age", "30");
println!("{:?}", user.get("name"));
// get 返回 Option<&V>
```

:::

## 3. 遍历 {#iterate}

PHP 用 `foreach`，Java 用 for-each 或 stream，Go 用 `range`，Rust 用 `for` 循环配合 `IntoIterator`。

::: code-group

```php [PHP]
foreach ($items as $item) {
    echo $item;
}

foreach ($user as $key => $value) {
    echo "$key: $value";
}
```

```python [Python]
for item in items:
    print(item)

for key, value in user.items():
    print(f'{key}: {value}')
```

```java [Java]
for (Integer item : items) {
    System.out.println(item);
}

user.forEach((k, v) -> System.out.println(k + ": " + v));
```

```go [Go]
for _, item := range items {
    fmt.Println(item)
}

for key, value := range user {
    fmt.Println(key, value)
}
```

```rust [Rust]
for item in &items {
    println!("{item}");
}

for (key, value) in &user {
    println!("{key}: {value}");
}
```

:::

## 4. 映射与过滤 {#map-filter}

函数式变换在五家都有对应 API，但 Go 标准库没有通用 `map` / `filter`，通常手写循环。

::: code-group

```php [PHP]
$doubled = array_map(fn (int $x) => $x * 2, $items);
$evens = array_filter($items, fn (int $x) => $x % 2 === 0);
```

```python [Python]
doubled = [x * 2 for x in items]
evens = [x for x in items if x % 2 == 0]
```

```java [Java]
List<Integer> doubled = items.stream()
    .map(x -> x * 2)
    .toList();
List<Integer> evens = items.stream()
    .filter(x -> x % 2 == 0)
    .toList();
```

```go [Go]
doubled := make([]int, 0, len(items))
for _, x := range items {
    doubled = append(doubled, x*2)
}
// 过滤同样手写循环
```

```rust [Rust]
let doubled: Vec<i32> = items.iter().map(|x| x * 2).collect();
let evens: Vec<i32> = items.iter().filter(|x| *x % 2 == 0).copied().collect();
```

:::
