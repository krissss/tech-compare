# 程序入口（Entry Point）

## 0. 一句话结论

五家都有唯一的启动入口，差别在入口是文件、方法还是包，以及需不需要编译。

- PHP 入口是 `.php` 文件，由 Web 服务器或 CLI 直接执行
- Python 入口是 `.py` 文件，由解释器直接执行
- Java 入口是带 `main` 方法的类，先编译成字节码
- Go 入口是 `main` 包的 `main` 函数，编译成二进制
- Rust 入口是 `src/main.rs` 的 `main` 函数，编译成二进制

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 入口形态 | PHP 文件 | `.py` 文件 | 类的 `static main` | `main` 包的 `main()` | `main.rs` 的 `main()` |
| 编译步骤 | 无，解释执行 | 无，解释执行 | 编译为 `.class` | 编译为二进制 | 编译为二进制 |
| 启动命令 | `php index.php` | `python3 app.py` / `python3 -m app` | `java Main` | `./app` / `go run .` | `./app` / `cargo run` |
| 入口签名 | 无约定 | `if __name__ == "__main__"` | `public static void main(String[])` | `func main()` | `fn main()` |
| Web 入口 | 由服务器路由到文件 | 由 ASGI / WSGI 服务器调度 | 由框架 / 容器调度 | 代码内起 HTTP 服务 | 代码内起 HTTP 服务 |

心智锚点：PHP 的入口跟着 Web 服务器走，Python 的入口是普通 `.py` 文件靠解释器执行，Java / Go / Rust 的启动时由代码或容器明确指定。

来源：[PHP CLI](https://www.php.net/manual/en/features.commandline.php) · [Python __main__](https://docs.python.org/3/library/__main__.html) · [Java main](https://docs.oracle.com/javase/tutorial/getStarted/application/index.html) · [Go 包](https://go.dev/tour/basics/1) · [Rust Hello World](https://doc.rust-lang.org/book/ch01-02-hello-world.html)

## 1. Hello World {#hello}

PHP 文件本身就是入口，无需声明函数。Java 必须有类和方法。Go 必须有 `main` 包。Rust 的 `main` 函数在 `src/main.rs`。[Java main](https://docs.oracle.com/javase/tutorial/getStarted/application/index.html) · [Rust Hello World](https://doc.rust-lang.org/book/ch01-02-hello-world.html)

::: code-group

```php [PHP]
<?php
// index.php
echo "Hello, world!\n";
```

```python [Python]
# app.py
print('Hello, world!')
```

```java [Java]
// Main.java
public class Main {
    public static void main(String[] args) {
        System.out.println("Hello, world!");
    }
}
```

```go [Go]
// main.go
package main

import "fmt"

func main() {
    fmt.Println("Hello, world!")
}
```

```rust [Rust]
// src/main.rs
fn main() {
    println!("Hello, world!");
}
```

:::

## 2. 编译与运行 {#compile}

PHP 无需编译，解释器直接执行。Java 先编译成 `.class` 再由 JVM 执行。Go 与 Rust 直接编译成平台原生二进制。

::: code-group

```php [PHP]
# 直接执行
php index.php

# CLI 下读参数
php script.php arg1 arg2
// $argv[1] 为第一个参数
```

```python [Python]
# 直接运行
python3 app.py

# 以模块方式运行
python3 -m myapp
```

```java [Java]
# 编译
javac Main.java
# 运行
java Main

# 单文件源码模式（Java 11+）
java Main.java
```

```go [Go]
# 直接运行
go run .
# 编译成二进制
go build -o app
./app
```

```rust [Rust]
# 直接运行
cargo run
# 编译发布版
cargo build --release
./target/release/myapp
```

:::

## 3. 命令行参数 {#args}

Java 的 `main` 通过 `String[] args` 收参数。Go 用 `os.Args`。Rust 用 `env::args`。PHP 用 `$argv` / `$argc`。[Java main](https://docs.oracle.com/javase/tutorial/getStarted/application/index.html)

::: code-group

```php [PHP]
<?php
// php script.php alice 30
$name = $argv[1] ?? 'guest';
$age  = $argv[2] ?? 0;
echo "$name $age\n";
```

```python [Python]
import sys

name = sys.argv[1] if len(sys.argv) > 1 else 'guest'
print(name)
```

```java [Java]
public class Main {
    public static void main(String[] args) {
        String name = args.length > 0 ? args[0] : "guest";
        System.out.println(name);
    }
}
```

```go [Go]
func main() {
    args := os.Args[1:]
    name := "guest"
    if len(args) > 0 {
        name = args[0]
    }
    fmt.Println(name)
}
```

```rust [Rust]
use std::env;

fn main() {
    let args: Vec<String> = env::args().collect();
    let name = args.get(1).map(String::as_str).unwrap_or("guest");
    println!("{name}");
}
```

:::

## 4. Web 入口差异 {#web}

PHP 通常由 Web 服务器把请求路由到 `.php` 文件，每个请求重新执行入口。Java 常由 Servlet 容器或框架接管。Go 与 Rust 在代码里直接启动 HTTP 服务，入口文件同时是服务器进程。[Go Web 服务](https://go.dev/doc/tutorial/web-service-gin)

::: code-group

```php [PHP]
<?php
// public/index.php —— 请求进来从此执行
require __DIR__ . '/../vendor/autoload.php';

echo 'Hello from PHP';
```

```python [Python]
# FastAPI：由 uvicorn 等 ASGI 服务器加载
from fastapi import FastAPI

app = FastAPI()

@app.get('/')
def root():
    return 'Hello from Python'
```

```java [Java]
// Spring Boot 入口
@SpringBootApplication
public class App {
    public static void main(String[] args) {
        SpringApplication.run(App.class, args);
    }
}
```

```go [Go]
func main() {
    http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
        fmt.Fprintln(w, "Hello from Go")
    })
    http.ListenAndServe(":8080", nil)
}
```

```rust [Rust]
// 需 axum 等框架，代码内起服务
#[tokio::main]
async fn main() {
    let app = Router::new().route("/", get(|| async { "Hello from Rust" }));
    let listener = TcpListener::bind("0.0.0.0:3000").await.unwrap();
    axum::serve(listener, app).await.unwrap();
}
```

:::
