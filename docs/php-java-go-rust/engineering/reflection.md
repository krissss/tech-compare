# 反射与元编程（Reflection & Metaprogramming）

## 0. 一句话结论

反射是「运行时读自己」。PHP / Python / Java / Go 都有运行时反射，Rust 没有，改用编译期宏和 trait 达到类似效果。

- PHP 用 `ReflectionClass` 读类、方法、属性、注解
- Python 用 `inspect` / `type` 做运行时反射，dataclass 属性靠 `__annotations__`
- Java 用 `java.lang.reflect` 加注解，是框架依赖注入的基础
- Go 用 `reflect` 包，能读类型和值，但要自己处理接口与指针
- Rust 没有运行时反射，靠 `derive` 宏在编译期生成代码，`Any` 只够做类型判断

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 运行时类型信息 | `ReflectionClass` | `inspect` / `type` / `dir` | `Class<?>` | `reflect.Type` | 仅 `TypeId` |
| 动态调用 | `invoke` | `getattr` + `callable` | `Method.invoke` | `Value.Call` | 无，靠 trait object |
| 注解 / 属性 | Attributes | 装饰器 / 类型注解 | Annotations | Struct tags | derive 宏 / 属性宏 |
| 修改值 | 可改属性 | `setattr` | 可改字段（需 setAccessible） | 可改可寻址值 | 无 |
| 元编程时机 | 运行时 | 运行时 + 装饰器 | 运行时 | 运行时 | 编译期 |

心智锚点：Rust 把「读结构」从运行时挪到编译期，所以序列化靠 `#[derive(Serialize)]` 而不是反射；Python / PHP / Java / Go 在运行时读结构，Python 的注解主要靠 `inspect` 与 `__annotations__`。

来源：[PHP Reflection](https://www.php.net/manual/en/book.reflection.php) · [Python inspect](https://docs.python.org/3/library/inspect.html) · [Java reflection](https://docs.oracle.com/javase/tutorial/reflect/) · [Go reflect](https://pkg.go.dev/reflect) · [Rust Any](https://doc.rust-lang.org/std/any/index.html)

## 1. 运行时类型信息 {#type-info}

读一个类型的成员列表，PHP / Python / Java / Go 直接在运行时拿，Rust 只能拿到 `TypeId` 做相等比较。[PHP ReflectionClass](https://www.php.net/manual/en/class.reflectionclass.php) · [Java Class](https://docs.oracle.com/javase/tutorial/reflect/class/classMembers.html) · [Go Type](https://pkg.go.dev/reflect#Type) · [Rust TypeId](https://doc.rust-lang.org/std/any/struct.TypeId.html)

::: code-group

```php [PHP]
$ref = new ReflectionClass(User::class);

foreach ($ref->getMethods(ReflectionMethod::IS_PUBLIC) as $method) {
    echo $method->getName(), PHP_EOL;
}
```

```python [Python]
import inspect

for name, method in inspect.getmembers(User, inspect.isfunction):
    print(name)

print(User.__annotations__)
```

```java [Java]
Class<?> clazz = User.class;

for (Method method : clazz.getDeclaredMethods()) {
    System.out.println(method.getName());
}
```

```go [Go]
t := reflect.TypeOf(User{})

for i := 0; i < t.NumField(); i++ {
    fmt.Println(t.Field(i).Name)
}
```

```rust [Rust]
use std::any::{Any, TypeId};

fn type_of<T: Any>(_: &T) -> TypeId {
    TypeId::of::<T>()
}

// 只能比较是否同一类型，无法列出字段或方法
assert_eq!(type_of(&42i32), TypeId::of::<i32>());
```

:::

## 2. 动态调用 {#invoke}

按名字调用方法 PHP / Python / Java / Go 都支持，Rust 没有对应能力，常规做法是 trait object 或函数指针。[PHP ReflectionMethod::invoke](https://www.php.net/manual/en/reflectionmethod.invoke.php) · [Java Method.invoke](https://docs.oracle.com/javase/tutorial/reflect/member/methodInvocation.html) · [Go Value.Call](https://pkg.go.dev/reflect#Value.Call)

::: code-group

```php [PHP]
$method = new ReflectionMethod(User::class, 'rename');
$method->invoke($user, 'Alice');
```

```python [Python]
method = getattr(user, 'rename')
if callable(method):
    method('Alice')
```

```java [Java]
Method method = user.getClass().getMethod("rename", String.class);
method.invoke(user, "Alice");
```

```go [Go]
v := reflect.ValueOf(&user)
method := v.MethodByName("Rename")
method.Call([]reflect.Value{reflect.ValueOf("Alice")})
```

```rust [Rust]
// 没有按名字调用的能力，改用 trait
trait Rename {
    fn rename(&mut self, name: &str);
}

fn rename<T: Rename>(target: &mut T, name: &str) {
    target.rename(name);
}
```

:::

## 3. 注解与元数据 {#metadata}

PHP 的 Attributes、Java 的 Annotations、Go 的 struct tag 都是「贴在代码上的元数据」。Rust 用属性宏在编译期消费这些信息。[PHP Attributes](https://www.php.net/manual/en/language.attributes.php) · [Java Annotations](https://docs.oracle.com/javase/tutorial/java/annotations/) · [Go struct tags](https://pkg.go.dev/reflect#StructTag) · [Rust derive](https://doc.rust-lang.org/book/ch05-01-defining-structs.html#deriving-traits)

::: code-group

```php [PHP]
#[Attribute]
class Route
{
    public function __construct(public string $path) {}
}

#[Route('/users')]
class UserController {}
```

```python [Python]
from dataclasses import dataclass, field

@dataclass
class User:
    name: str = field(metadata={'json': 'user_name'})

for f in fields(User):
    print(f.name, f.metadata)
```

```java [Java]
@Retention(RetentionPolicy.RUNTIME)
@interface Route {
    String path();
}

@Route(path = "/users")
class UserController {}
```

```go [Go]
type User struct {
    ID   int    `json:"id"`
    Name string `json:"name"`
}

tag := reflect.TypeOf(User{}).Field(0).Tag.Get("json")
```

```rust [Rust]
use serde::Serialize;

#[derive(Serialize)]
struct User {
    id: i32,
    #[serde(rename = "name")]
    full_name: String,
}
// 序列化代码在编译期生成，运行期不读字段标签
```

:::

## 4. 修改值与边界 {#mutate}

运行时改值在 PHP / Java / Go 都可行，但受可见性限制；Rust 的安全代码里没有这类入口。[Java setAccessible](https://docs.oracle.com/javase/tutorial/reflect/member/fieldValues.html) · [Go Value CanSet](https://pkg.go.dev/reflect#Value.CanSet)

::: code-group

```php [PHP]
$prop = new ReflectionProperty(User::class, 'name');
$prop->setAccessible(true);
$prop->setValue($user, 'Alice');
```

```python [Python]
setattr(user, 'name', 'Alice')
# Python 无可见性关键字，靠命名约定
```

```java [Java]
Field field = User.class.getDeclaredField("name");
field.setAccessible(true);
field.set(user, "Alice");
```

```go [Go]
v := reflect.ValueOf(&user).Elem()
name := v.FieldByName("Name")
if name.CanSet() {
    name.SetString("Alice")
}
// 必须传指针，且字段必须可导出
```

```rust [Rust]
// 安全 Rust 无反射改字段的入口
// 用所有权或 &mut 直接修改
user.name = String::from("Alice");
```

:::
