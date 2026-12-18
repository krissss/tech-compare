# 命令行应用（Command-Line Apps）

## 0. 一句话结论

读参数这件事五家都能做，差异在标准库是否提供选项解析和子命令。

- PHP 用 `$argv` 加 `getopt`，没有内建的子命令框架
- Python 标准库有 `argparse`，可声明选项与子命令并自动生成帮助
- Java 标准库没有参数解析库，项目常用 picocli 等第三方库
- Go 的 `flag` 在标准库，但只到选项级别，子命令常用 cobra
- Rust 标准库只有 `env::args`，`clap` 通过 derive 声明选项和子命令

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 原始参数 | `$argv` | `sys.argv` | `String[] args` | `os.Args` | `env::args` |
| 选项解析 | `getopt` | `argparse` 标准库 | 第三方（picocli） | `flag` | `clap` |
| 子命令 | 手写分发 | `argparse` subparsers | 第三方 | 第三方（cobra） | `clap` enum |
| 帮助文本 | 手写 | `argparse` 自动生成 | 库生成 | `flag` 自动生成 | `clap` 自动生成 |
| 退出码 | `exit($code)` | `sys.exit(code)` | `System.exit` | `os.Exit` | `process::exit` |

心智锚点：Python / Go 把选项解析做进标准库，Python 的 `argparse` 还支持子命令；Rust 靠 `clap`；PHP 与 Java 在标准库层只给原始参数。

来源：[PHP 命令行](https://www.php.net/manual/en/features.commandline.php) · [Python argparse](https://docs.python.org/3/library/argparse.html) · [Java 命令行参数](https://docs.oracle.com/javase/tutorial/essential/environment/cmdLineArgs.html) · [Go flag](https://pkg.go.dev/flag) · [clap](https://docs.rs/clap/latest/clap/)

## 1. 原始参数 {#args}

跳过程序名，拿到用户传入的参数。[PHP $argv](https://www.php.net/manual/en/reserved.variables.argv.php) · [Go os.Args](https://pkg.go.dev/os#Args) · [Rust env::args](https://doc.rust-lang.org/std/env/fn.args.html)

::: code-group

```php [PHP]
// php script.php Alice 42
[, $name, $age] = $argv;
echo "name=$name age=$age\n";
```

```python [Python]
import sys

name = sys.argv[1] if len(sys.argv) > 1 else 'guest'
print(name)
```

```java [Java]
// java App Alice 42
public static void main(String[] args) {
    String name = args[0];
    int age = Integer.parseInt(args[1]);
}
```

```go [Go]
// go run . Alice 42
args := os.Args[1:]
name := args[0]
age := args[1]
```

```rust [Rust]
// cargo run -- Alice 42
let args: Vec<String> = std::env::args().skip(1).collect();
let name = &args[0];
let age: i32 = args[1].parse()?;
```

:::

## 2. 选项解析 {#options}

带短名、长名和默认值的选项，标准库支持程度不同。[PHP getopt](https://www.php.net/manual/en/function.getopt.php) · [Go flag](https://pkg.go.dev/flag) · [clap derive](https://docs.rs/clap/latest/clap/trait.Parser.html)

::: code-group

```php [PHP]
// php script.php --name Alice --verbose
$options = getopt('', ['name:', 'verbose']);
$name = $options['name'] ?? 'world';
$verbose = isset($options['verbose']);
```

```python [Python]
import argparse

parser = argparse.ArgumentParser()
parser.add_argument('-n', '--name', default='world')
parser.add_argument('-v', '--verbose', action='store_true')
args = parser.parse_args()
```

```java [Java]
// picocli（第三方）
@Option(names = {"-n", "--name"}, defaultValue = "world")
String name;

@Option(names = {"-v", "--verbose"})
boolean verbose;
```

```go [Go]
var name = flag.String("name", "world", "name to greet")
var verbose = flag.Bool("verbose", false, "verbose output")

flag.Parse()
fmt.Printf("name=%s verbose=%t\n", *name, *verbose)
```

```rust [Rust]
use clap::Parser;

#[derive(Parser)]
struct Args {
    #[arg(short, long, default_value = "world")]
    name: String,

    #[arg(short, long)]
    verbose: bool,
}

let args = Args::parse();
```

:::

## 3. 标准输入输出 {#streams}

读 stdin 和写 stderr 的写法差异。[PHP STDIN](https://www.php.net/manual/en/features.commandline.io-streams.php) · [Java System.in](https://docs.oracle.com/javase/tutorial/essential/io/streams.html) · [Go os.Stdin](https://pkg.go.dev/os#Stdin) · [Rust stdin](https://doc.rust-lang.org/std/io/fn.stdin.html)

::: code-group

```php [PHP]
$line = fgets(STDIN);
fwrite(STDOUT, "hello\n");
fwrite(STDERR, "failed\n");
```

```python [Python]
import sys

print('hello')
print('failed', file=sys.stderr)
sys.stderr.write('failed\n')
# stdin 用 sys.stdin
```

```java [Java]
BufferedReader reader = new BufferedReader(new InputStreamReader(System.in));
String line = reader.readLine();
System.out.println("hello");
System.err.println("failed");
```

```go [Go]
scanner := bufio.NewScanner(os.Stdin)
if scanner.Scan() {
    line := scanner.Text()
}
fmt.Println("hello")
fmt.Fprintln(os.Stderr, "failed")
```

```rust [Rust]
use std::io::{self, BufRead};

let mut line = String::new();
io::stdin().lock().read_line(&mut line)?;
println!("hello");
eprintln!("failed");
```

:::

## 4. 退出与帮助 {#exit}

退出码表示成功失败，帮助文本由库生成或手写。[PHP exit](https://www.php.net/manual/en/function.exit.php) · [Java System.exit](https://docs.oracle.com/javase/tutorial/essential/environment/system.html) · [Go os.Exit](https://pkg.go.dev/os#Exit) · [clap help](https://docs.rs/clap/latest/clap/)

::: code-group

```php [PHP]
if ($fail) {
    fwrite(STDERR, "failed\n");
    exit(1);
}
exit(0);
```

```python [Python]
if fail:
    sys.exit(1)
# argparse 参数错误自动打印用法并以 2 退出
```

```java [Java]
if (fail) {
    System.err.println("failed");
    System.exit(1);
}
System.exit(0);
```

```go [Go]
if fail {
    fmt.Fprintln(os.Stderr, "failed")
    os.Exit(1)
}
// flag 自带 -h，输入错误时自动打印用法并退出 2
```

```rust [Rust]
if fail {
    eprintln!("failed");
    std::process::exit(1);
}
// clap 自动生成 --help，参数错误时退出 2
```

:::
