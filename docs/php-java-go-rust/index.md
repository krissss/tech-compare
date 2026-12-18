# 总览（Overview）

## 0. 一句话结论

同一件事，五种语言的写法差异集中在四个地方：

- 类型系统：动态 / 静态，需不需要显式声明
- 可变性：默认能不能改
- 错误模型：异常还是返回值
- 并发与内存：靠 GC、靠所有权，还是靠 GIL

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 类型 | 动态、弱类型，运行时检查 | 动态、强类型，注解非强制 | 静态、强类型，8 种基本类型 | 静态、强类型，内置基本类型 | 静态、强类型，含所有权语义 |
| 可变性 | 变量默认可变 | 变量默认可变 | 变量默认可变，`final` 锁定 | 变量默认可变 | 变量默认不可变，`mut` 才可变 |
| 错误 | `Throwable` 异常，try / catch | `BaseException` 异常，try / except | checked / unchecked 异常 | `error` 接口，多返回值 | `Result<T, E>` + `?`，无异常 |
| 并发 | 无原生线程，靠扩展 / 多进程 | `threading` / `asyncio`，受 GIL 限制 | 线程 + 线程池 | goroutine + channel | `std::thread` + async runtime |
| 内存 | 引用计数 + GC | 引用计数 + GC | JVM GC | GC | 所有权 + 借用，无 GC |
| 代码组织 | 文件即作用域，命名空间可选 | 模块 + 包，目录即包 | 类必须属于包 | package + 接口隐式实现 | crate + module + trait |

心智锚点：

- PHP / Python / Java 用「对象 + 异常」组织逻辑，差异在类型何时检查。
- Go 用「组合 + 显式错误」换取简单，Rust 用「所有权 + 类型结果」换取编译期安全。
- Python 的动态类型 + 丰富标准库，让写法最接近脚本；并发受 GIL 约束，CPU 密集靠多进程。

来源：[PHP 类型](https://www.php.net/manual/en/language.types.php) · [Python 数据模型](https://docs.python.org/3/reference/datamodel.html) · [Java 基本类型](https://docs.oracle.com/javase/tutorial/java/nutsandbolts/datatypes.html) · [Go 基础类型](https://go.dev/tour/basics/11) · [Rust 数据类型](https://doc.rust-lang.org/book/ch03-02-data-types.html)

## 1. 类型与可变性 {#types-mutability}

静态类型把错误提前到编译期，动态类型把检查推迟到运行时。

PHP 与 Python 变量无需声明类型，函数调用时才做类型检查。[PHP 类型](https://www.php.net/manual/en/language.types.php) · [Python 数据模型](https://docs.python.org/3/reference/datamodel.html)
Java 变量必须先声明类型再用，这是静态类型的硬性要求。[Java 基本类型](https://docs.oracle.com/javase/tutorial/java/nutsandbolts/datatypes.html)
Rust 更进一步：变量默认不可变，要改必须显式写 `mut`。[Rust 可变性](https://doc.rust-lang.org/book/ch03-01-variables-and-mutability.html)

五家的变量与常量写法差异见[变量与常量](./language/variables.md)与[类型系统](./language/types.md)。

## 2. 错误处理分水岭 {#errors}

错误模型是五家分歧最大的地方，直接决定函数签名怎么写。

PHP / Python / Java 抛异常，调用方用 `try` / `catch` / `except` 捕获。
Go 把错误当普通返回值，惯例是最后一个返回值类型为 `error`。
Rust 没有异常，用 `Result<T, E>` 表达可恢复错误，`?` 负责向上传递。[Rust 错误处理](https://doc.rust-lang.org/book/ch09-00-error-handling.html)

详见[错误处理](./language/error-handling.md)。

## 3. 并发与内存 {#runtime}

Go 与 Rust 把并发做成语言级能力，PHP 与 Java 走运行时路线。

Go 的 goroutine 由运行时调度，通道负责通信。[Go 并发](https://go.dev/tour/concurrency/1)
Rust 的并发建立在所有权之上，编译器在编译期阻止数据竞争。[Rust 并发](https://doc.rust-lang.org/book/ch16-00-concurrency.html)
GC 与所有权的取舍见[并发模型](./concurrency/concurrency.md)与[内存与所有权](./concurrency/memory.md)。

## 4. 标准库边界 {#stdlib}

同一件事要装多少库，差异很大。这条线贯穿日期、文件、日志、数据库、HTTP、命令行与反射各篇。

- PHP：JSON、cURL、PDO 都是扩展，HTTP 客户端没有统一接口
- Python：`json`、`sqlite3`、`argparse`、`logging` 都在标准库，HTTP 客户端用 `urllib.request`，生态里 requests / httpx 更常用
- Java：`java.time` 与 HTTP 客户端分别在 Java 8 / 11 补齐，日志和数据库靠生态
- Go：HTTP、JSON、`database/sql`、`log/slog` 都在标准库，驱动和子命令框架在生态
- Rust：标准库只给计时、文件和基础并发，日历、日志、HTTP、数据库全在 crate

详见[日期与时间](./engineering/date-time.md)、[日志](./engineering/logging.md)、[HTTP 客户端](./engineering/http-client.md)与[反射与元编程](./engineering/reflection.md)。

## 5. 篇目地图 {#map}

本集合按「常用能力」分篇，每篇给五家代码并排对照。

- 入门：[环境与工具链](./getting-started/toolchain.md) · [程序入口](./getting-started/entry-point.md)
- 语言基础：[变量与常量](./language/variables.md) · [类型系统](./language/types.md) · [字符串](./language/strings.md) · [控制流](./language/control-flow.md) · [函数与闭包](./language/functions.md) · [集合](./language/collections.md) · [结构体与类](./language/structs.md) · [泛型](./language/generics.md) · [错误处理](./language/error-handling.md) · [枚举与模式匹配](./language/enums.md)
- 运行时：[并发模型](./concurrency/concurrency.md) · [内存与所有权](./concurrency/memory.md)
- 工程：[模块化](./engineering/modules.md) · [测试](./engineering/testing.md) · [Web 与 JSON](./engineering/web-json.md) · [日期与时间](./engineering/date-time.md) · [文件与 I/O](./engineering/file-io.md) · [日志](./engineering/logging.md) · [数据库访问](./engineering/database.md) · [HTTP 客户端](./engineering/http-client.md) · [反射与元编程](./engineering/reflection.md) · [命令行应用](./engineering/command-line.md) · [构建与部署](./engineering/build-deploy.md)

每篇只写会改变写法的差异，同构语法一笔带过。
