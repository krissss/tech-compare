# 模块化（Modules）

## 0. 一句话结论

五家都用命名空间组织代码、用导入复用符号，差别在目录与命名空间是否绑定、导入怎么写。

- PHP 命名空间与目录路径靠 PSR-4 约定关联，导入用 `use`
- Python 用模块 + 包（含 `__init__.py`），导入用 `import` / `from`
- Java 包名必须与目录结构一致，导入用 `import`
- Go 包名与目录名一致，导入按模块路径
- Rust 用 crate + module 树，导入用 `use`

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 组织单位 | namespace | module / package | package | package | crate / module |
| 目录绑定 | PSR-4 约定 | 目录即包，靠 `__init__.py` | 强制一致 | 强制一致 | 文件即模块 |
| 导入关键字 | `use` | `import` / `from ... import` | `import` | `import` | `use` |
| 根命名空间 | 全局 | 无默认包，运行时顶层即模块 | 默认包不推荐 | `main` 为入口 | crate 根为 `crate` |
| 可见性 | public/protected/private | 靠前导下划线 `_` | public/protected/private/package | 首字母大小写 | `pub` 默认私有 |
| 别名 | `use ... as` | `from x import y as z` | 无 import 别名 | `import alias "path"` | `use ... as` |

心智锚点：Java / Go 强制目录与包一致，Python 用目录即包（靠 `__init__.py` 标记），PHP 靠约定，Rust 用显式的模块声明构建树。

来源：[PHP 命名空间](https://www.php.net/manual/en/language.namespaces.php) · [Python 模块](https://docs.python.org/3/tutorial/modules.html) · [Java 包](https://docs.oracle.com/javase/tutorial/java/package/index.html) · [Go 包](https://go.dev/doc/effective_go#packages) · [Rust 模块](https://doc.rust-lang.org/book/ch07-00-managing-growing-projects-with-packages-crates-and-modules.html)

## 1. 定义命名空间 {#define}

PHP 用 `namespace` 声明，路径靠 PSR-4 自动加载约定。Java 用 `package`，必须匹配目录。Go 用 `package`，同目录文件属同一包。Rust 用 `mod` 声明子模块。[PHP 命名空间](https://www.php.net/manual/en/language.namespaces.php) · [Rust 模块](https://doc.rust-lang.org/book/ch07-00-managing-growing-projects-with-packages-crates-and-modules.html)

::: code-group

```php [PHP]
<?php
namespace App\Service;

class Mailer
{
    public function send(): void {}
}
// 文件通常位于 src/Service/Mailer.php
```

```python [Python]
# service/mailer.py
class Mailer:
    def send(self):
        pass

# 目录即包，__init__.py 标记
```

```java [Java]
// 文件位于 src/com/example/service/
package com.example.service;

public class Mailer {
    public void send() {}
}
```

```go [Go]
// 文件位于 service/
package service

func Send() {}
```

```rust [Rust]
// src/lib.rs
pub mod service;

// src/service.rs
pub fn send() {}
```

:::

## 2. 导入符号 {#import}

PHP 与 Rust 用 `use`，Java 与 Go 用 `import`。PHP 的 `use` 导入类，Rust 的 `use` 导入模块内任意项。[PHP use](https://www.php.net/manual/en/language.namespaces.importing.php) · [Rust use](https://doc.rust-lang.org/book/ch07-04-bringing-paths-into-scope-with-the-use-keyword.html)

::: code-group

```php [PHP]
<?php
namespace App\Controller;

use App\Service\Mailer;
use App\Service\Logger as AppLogger;

$mailer = new Mailer();
```

```python [Python]
from service.mailer import Mailer
from service import logger as app_logger

mailer = Mailer()
```

```java [Java]
package com.example.controller;

import com.example.service.Mailer;
import java.util.List;

Mailer mailer = new Mailer();
```

```go [Go]
package main

import (
    "example.com/app/service"
    "fmt"
)

service.Send()
fmt.Println("done")
```

```rust [Rust]
use crate::service::send;
use std::collections::HashMap;

fn main() {
    send();
    let mut map = HashMap::new();
}
```

:::

## 3. 可见性 {#visibility}

PHP / Java 用关键字控制成员可见性。Go 用标识符首字母大小写：大写导出，小写包内可见。Rust 默认私有，`pub` 开放。[Go 导出规则](https://go.dev/doc/effective_go#names)

::: code-group

```php [PHP]
class User
{
    public string $name;
    protected int $id;
    private string $token;
}
```

```python [Python]
class User:
    def __init__(self):
        self.name = 'public'
        self._id = 1      # 约定私有
        self.__token = ''  # 名称改写
```

```java [Java]
public class User {
    public String name;
    protected int id;
    private String token;
    // 无修饰为 package-private
}
```

```go [Go]
type User struct {
    Name  string  // 导出
    id    int     // 包内可见
}

func Exported() {}  // 导出
func internal() {}   // 包内可见
```

```rust [Rust]
pub struct User {
    pub name: String,  // 公开字段
    id: u32,           // 私有字段
}

pub fn exported() {}
fn internal() {}
```

:::

## 4. 依赖入口文件 {#entry}

PHP 靠 Composer 的 `vendor/autoload.php` 统一加载。Java 由构建工具管理类路径。Go 按导入路径解析模块。Rust 以 `lib.rs` / `main.rs` 为 crate 根。[Composer](https://getcomposer.org/doc/00-intro.md)

::: code-group

```php [PHP]
<?php
require __DIR__ . '/vendor/autoload.php';

use App\Service\Mailer;

(new Mailer())->send();
```

```python [Python]
# 解释器按 sys.path 搜索模块
from service.mailer import Mailer

Mailer().send()
```

```java [Java]
// Maven / Gradle 管理 classpath
// 源码按 package 分目录，无需手动引入
import com.example.service.Mailer;

public class App {
    public static void main(String[] args) {
        new Mailer().send();
    }
}
```

```go [Go]
// go.mod 定义模块路径
// import 用完整模块路径
import "example.com/app/service"

func main() { service.Send() }
```

```rust [Rust]
// src/lib.rs 为库 crate 根
pub mod service;

// 外部 crate 在 Cargo.toml 声明
// 用 use crate_name::item 导入
```

:::
