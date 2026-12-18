# 文件与 I/O（Files & I/O）

## 0. 一句话结论

文件读写的基本动作五家都有，差异在错误怎么返回、以及标准库是否把常用操作压成一行。

- PHP 的 `file_get_contents` / `file_put_contents` 最直接，失败返回 `false` 并告警
- Python 用 `pathlib` + `open`，异常统一为 `OSError` 子类
- Java 用 `Files` 工具类，失败抛受检异常 `IOException`
- Go 用 `os.ReadFile` / `os.WriteFile`，错误作为最后一个返回值
- Rust 用 `std::fs`，结果统一装进 `io::Result<T>`

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 一次读文件 | `file_get_contents` | `Path.read_text` / `write_text` | `Files.readString` | `os.ReadFile` | `fs::read_to_string` |
| 一次写文件 | `file_put_contents` | `Path.write_text` | `Files.writeString` | `os.WriteFile` | `fs::write` |
| 错误形式 | `false` + warning | 抛 `OSError` 子类 | 受检异常 `IOException` | `error` 返回值 | `Result<T, io::Error>` |
| 逐行读 | `fgets` 循环 | `for line in f` | `Files.lines` / `BufferedReader` | `bufio.Scanner` | `BufRead::lines` |
| 路径拼接 | `__DIR__ . '/x'` | `Path(__file__).parent / 'x'` | `Path.of` / `resolve` | `filepath.Join` | `PathBuf::join` |

心智锚点：Java 把 I/O 错误写进方法签名强制处理，Go 与 Rust 把它变成返回值，Python 与 PHP 靠运行时异常或不检查。

来源：[PHP 文件系统](https://www.php.net/manual/en/book.filesystem.php) · [Python pathlib](https://docs.python.org/3/library/pathlib.html) · [Java Files](https://docs.oracle.com/javase/tutorial/essential/io/) · [Go os](https://pkg.go.dev/os) · [Rust std::fs](https://doc.rust-lang.org/std/fs/index.html)

## 1. 一次性读写 {#read-write}

常见的小文件读写，五家都能一行完成。[PHP file_get_contents](https://www.php.net/manual/en/function.file-get-contents.php) · [Java Files](https://docs.oracle.com/javase/tutorial/essential/io/fileio.html) · [Go os](https://pkg.go.dev/os#ReadFile) · [Rust fs](https://doc.rust-lang.org/std/fs/fn.read_to_string.html)

::: code-group

```php [PHP]
$text = file_get_contents(__DIR__ . '/data.txt');
if ($text === false) {
    throw new RuntimeException('读取失败');
}

file_put_contents(__DIR__ . '/out.txt', $text);
```

```python [Python]
from pathlib import Path

text = Path('data.txt').read_text(encoding='utf-8')
Path('out.txt').write_text(text, encoding='utf-8')
```

```java [Java]
Path in = Path.of("data.txt");
String text = Files.readString(in, StandardCharsets.UTF_8);

Path out = Path.of("out.txt");
Files.writeString(out, text, StandardCharsets.UTF_8);
```

```go [Go]
data, err := os.ReadFile("data.txt")
if err != nil {
    return err
}

if err := os.WriteFile("out.txt", data, 0644); err != nil {
    return err
}
```

```rust [Rust]
use std::fs;

let text = fs::read_to_string("data.txt")?;
fs::write("out.txt", &text)?;
```

:::

## 2. 逐行读取 {#lines}

大文件不适合一次性载入，五家都提供流式读取。[PHP fgets](https://www.php.net/manual/en/function.fgets.php) · [Java Files.lines](https://docs.oracle.com/javase/tutorial/essential/io/fileio.html) · [Go bufio.Scanner](https://pkg.go.dev/bufio#Scanner) · [Rust BufRead](https://doc.rust-lang.org/std/io/trait.BufRead.html#method.lines)

::: code-group

```php [PHP]
$handle = fopen('data.txt', 'r');
if ($handle === false) {
    throw new RuntimeException('打开失败');
}

while (($line = fgets($handle)) !== false) {
    echo trim($line), PHP_EOL;
}
fclose($handle);
```

```python [Python]
with open('data.txt', encoding='utf-8') as f:
    for line in f:
        print(line.strip())
# 离开 with 自动关闭
```

```java [Java]
try (Stream<String> lines = Files.lines(Path.of("data.txt"))) {
    lines.filter(line -> !line.isBlank())
         .forEach(System.out::println);
}
```

```go [Go]
f, err := os.Open("data.txt")
if err != nil {
    return err
}
defer f.Close()

scanner := bufio.NewScanner(f)
for scanner.Scan() {
    fmt.Println(strings.TrimSpace(scanner.Text()))
}
return scanner.Err()
```

```rust [Rust]
use std::{fs::File, io::{BufRead, BufReader}};

let file = File::open("data.txt")?;
for line in BufReader::new(file).lines() {
    let line = line?;
    println!("{}", line.trim());
}
```

:::

## 3. 错误处理 {#errors}

错误模型在这里体现得最直接：PHP 需要显式比较 `false`，Java 的受检异常逼你处理，Go 每次调用都要接 `err`，Rust 用 `?` 向上传递。[PHP 错误处理](https://www.php.net/manual/en/class.exception.php) · [Java 异常](https://docs.oracle.com/javase/tutorial/essential/exceptions/) · [Go error](https://go.dev/blog/error-handling-and-go) · [Rust io::Error](https://doc.rust-lang.org/std/io/struct.Error.html)

::: code-group

```php [PHP]
// 不检查 false 也能运行，但后续操作可能报错
$text = @file_get_contents('missing.txt');  // @ 抑制 warning
```

```python [Python]
from pathlib import Path

try:
    text = Path('missing.txt').read_text()
except FileNotFoundError:
    pass  # OSError 的子类
```

```java [Java]
// 不 catch 就无法编译（受检异常）
try {
    String text = Files.readString(Path.of("missing.txt"));
} catch (IOException e) {
    System.err.println(e.getMessage());
}
```

```go [Go]
data, err := os.ReadFile("missing.txt")
if errors.Is(err, os.ErrNotExist) {
    return nil
}
if err != nil {
    return err
}
```

```rust [Rust]
match fs::read_to_string("missing.txt") {
    Ok(text) => println!("{}", text),
    Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
    Err(e) => return Err(e),
}
```

:::

## 4. 路径与目录 {#paths}

路径拼接和目录遍历五家都有对应 API，但 PHP 的字符串拼接不做规范化。[PHP DirectoryIterator](https://www.php.net/manual/en/class.directoryiterator.php) · [Java Path](https://docs.oracle.com/javase/tutorial/essential/io/pathOps.html) · [Go filepath](https://pkg.go.dev/path/filepath) · [Rust Path](https://doc.rust-lang.org/std/path/struct.Path.html)

::: code-group

```php [PHP]
$path = __DIR__ . DIRECTORY_SEPARATOR . 'data.txt';

foreach (new DirectoryIterator(__DIR__) as $file) {
    if ($file->isFile()) {
        echo $file->getFilename(), PHP_EOL;
    }
}
```

```python [Python]
from pathlib import Path

dir_path = Path(__file__).parent
path = dir_path / 'data.txt'
for entry in dir_path.iterdir():
    print(entry.name)
```

```java [Java]
Path dir = Path.of(".").toAbsolutePath();
Path file = dir.resolve("data.txt");

try (Stream<Path> entries = Files.list(dir)) {
    entries.filter(Files::isRegularFile)
           .forEach(System.out::println);
}
```

```go [Go]
dir, err := os.Getwd()
if err != nil {
    return err
}
path := filepath.Join(dir, "data.txt")

entries, err := os.ReadDir(dir)
if err != nil {
    return err
}
```

```rust [Rust]
use std::path::{Path, PathBuf};

let dir = std::env::current_dir()?;
let path: PathBuf = dir.join("data.txt");

for entry in std::fs::read_dir(&dir)? {
    let entry = entry?;
    println!("{}", entry.path().display());
}
```

:::
