# 并发模型（Concurrency）

## 0. 一句话结论

五家的并发载体不同，取决于语言有没有原生线程、内存是否安全。

- Java 用线程 + 线程池，共享内存靠锁
- Go 用 goroutine + channel，倡导用通信共享内存
- Rust 用线程 + async runtime，靠所有权在编译期阻止数据竞争
- PHP 常规形态无并发原语，靠多进程或扩展
- Python 用 `threading` / `asyncio`，线程受 GIL 限制，CPU 密集靠多进程

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 并发载体 | 进程 / 扩展 | `multiprocessing` / 扩展 | Thread | goroutine | `std::thread` / async task |
| 调度 | 由 Web 服务器 / 扩展 | `threading` / `asyncio` / 多进程 | JVM + OS | Go runtime 用户态调度 | OS / runtime |
| 通信 | 进程间通信 | `queue.Queue` / `asyncio.Queue` | 共享内存 + 锁 | channel | channel / Arc |
| 创建成本 | 高（进程） | 中（线程）/ 低（协程） | 高（线程） | 低（几 KB 栈） | 中（线程）/ 低（task） |
| 数据竞争防护 | 无 | 靠 GIL 与锁，无编译期检查 | 靠开发者 / 锁 | 靠约定 | 编译期检查 |
| 取消 | 无统一机制 | `threading.Event` / `Task.cancel` | interrupt | context | JoinHandle / select |

心智锚点：Go 用轻量 goroutine 把并发做成默认写法；Rust 把并发安全前置到编译期；Java 依赖运行期锁；Python 的线程受 GIL 约束，CPU 密集靠多进程；PHP 把并发交给进程模型。

来源：[Java 并发](https://docs.oracle.com/javase/tutorial/essential/concurrency/index.html) · [Python 并发](https://docs.python.org/3/library/concurrent.futures.html) · [Go 并发](https://go.dev/tour/concurrency/1) · [Go channel](https://go.dev/tour/concurrency/2) · [Rust 并发](https://doc.rust-lang.org/book/ch16-00-concurrency.html)

## 1. 启动并发任务 {#spawn}

Java 用 `Thread` 或线程池。Go 在函数调用前加 `go`。Rust 用 `thread::spawn`，返回 `JoinHandle`。PHP 无原生等价物。[Go 并发](https://go.dev/tour/concurrency/1) · [Rust 线程](https://doc.rust-lang.org/book/ch16-01-threads.html)

::: code-group

```php [PHP]
// PHP 常规无原生线程
// 可用 pcntl_fork 或并行扩展，非语言内置
$pid = pcntl_fork();
if ($pid === 0) {
    // 子进程逻辑
    exit(0);
}
pcntl_wait($status);
```

```python [Python]
from concurrent.futures import ThreadPoolExecutor

with ThreadPoolExecutor() as pool:
    pool.submit(work)
# GIL 下适合 I/O 密集；CPU 密集用 ProcessPoolExecutor
```

```java [Java]
Thread t = new Thread(() -> {
    System.out.println("worker");
});
t.start();
t.join();
```

```go [Go]
go func() {
    fmt.Println("worker")
}()

// 主 goroutine 继续，需用 channel / WaitGroup 等待
```

```rust [Rust]
use std::thread;

let handle = thread::spawn(|| {
    println!("worker");
});

handle.join().unwrap();
```

:::

## 2. 通道通信 {#channel}

Go 的 channel 是语言内置类型，用于 goroutine 间传递数据。Rust 的标准库提供 `mpsc` channel。Java 常用 `BlockingQueue`。PHP 无内置 channel。[Go channel](https://go.dev/tour/concurrency/2) · [Rust channel](https://doc.rust-lang.org/book/ch16-02-message-passing.html)

::: code-group

```php [PHP]
// 无内置 channel
// 进程间需借助 Redis / 队列等外部组件
```

```python [Python]
import queue

q = queue.Queue()
q.put(42)
print(q.get())
```

```java [Java]
BlockingQueue<Integer> queue = new ArrayBlockingQueue<>(1);
new Thread(() -> {
    try { queue.put(42); } catch (InterruptedException e) {}
}).start();
int value = queue.take();
```

```go [Go]
ch := make(chan int)
go func() {
    ch <- 42  // 发送
}()
value := <-ch  // 接收
fmt.Println(value)
```

```rust [Rust]
use std::sync::mpsc;

let (tx, rx) = mpsc::channel();
thread::spawn(move || {
    tx.send(42).unwrap();
});
let value = rx.recv().unwrap();
println!("{value}");
```

:::

## 3. 共享状态 {#shared}

Java 共享对象需加锁。Rust 用 `Arc<Mutex<T>>` 显式表达共享所有权与互斥，编译器保证在使用前获取锁。Go 倾向用 channel 传递，也可配 `sync.Mutex`。[Rust 共享状态](https://doc.rust-lang.org/book/ch16-03-shared-state.html)

::: code-group

```php [PHP]
// 进程间内存不共享，无须锁
// 线程 / 协程扩展下需自行处理
```

```python [Python]
from threading import Lock

lock = Lock()
count = 0
with lock:
    count += 1
```

```java [Java]
class Counter {
    private int value = 0;
    synchronized void increment() {
        value++;
    }
}
```

```go [Go]
var mu sync.Mutex
count := 0

mu.Lock()
count++
mu.Unlock()
```

```rust [Rust]
use std::sync::{Arc, Mutex};
use std::thread;

let counter = Arc::new(Mutex::new(0));
let c = Arc::clone(&counter);
thread::spawn(move || {
    *c.lock().unwrap() += 1;
});
```

:::

## 4. 异步写法 {#async}

Java 用 CompletableFuture / 虚拟线程。Go 无需 async 关键字，goroutine 阻塞由 runtime 调度。Rust 需要 async runtime（如 Tokio），函数标 `async`，用 `.await` 等待。PHP 靠 Swoole / Amp 等扩展提供协程。[Rust async](https://doc.rust-lang.org/book/ch17-00-async-await.html)

::: code-group

```php [PHP]
// Swoole 协程示例（需扩展）
Co\run(function () {
    $client = new Coroutine\Http\Client('example.com', 80);
    $client->get('/');
    echo $client->body;
});
```

```python [Python]
import asyncio

async def load():
    return await fetch()

async def main():
    result = await asyncio.gather(load(), load())

asyncio.run(main())
```

```java [Java]
CompletableFuture<String> future =
    CompletableFuture.supplyAsync(() -> fetch());
String result = future.join();
```

```go [Go]
// 无 async / await，go + channel 即为并发
ch := make(chan string)
go func() { ch <- fetch() }()
result := <-ch
```

```rust [Rust]
// 需 Tokio 等 runtime
async fn load() -> String {
    fetch().await
}

#[tokio::main]
async fn main() {
    let result = load().await;
    println!("{result}");
}
```

:::
