# 环境与工具链（Toolchain）

## 0. 一句话结论

五家都要装语言运行时、包管理器和构建工具，差别在装什么、怎么描述依赖、产物怎么跑。

- PHP 装解释器 + Composer，源码直接部署
- Python 装解释器 + pip / venv，源码直接部署
- Java 装 JDK + Maven / Gradle，产物是字节码
- Go 装 Go 工具链，模块内置，产物是原生二进制
- Rust 装 rustup + Cargo，产物是原生二进制

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 运行时 | PHP 解释器 | CPython 解释器 | JVM | 无需运行时 | 无需运行时 |
| 包管理器 | Composer | pip + venv（内置） | Maven / Gradle | Go modules（内置） | Cargo（内置） |
| 依赖描述 | `composer.json` | requirements.txt / pyproject.toml | `pom.xml` / `build.gradle` | `go.mod` | `Cargo.toml` |
| 锁文件 | `composer.lock` | 无强制锁文件，pip-tools / uv 可生成 | Maven 无默认锁 / Gradle 有 | `go.sum` | `Cargo.lock` |
| 安装命令 | `composer install` | pip install -r requirements.txt | `mvn` / `gradle` 自动解析 | `go mod download` | `cargo build` 自动解析 |
| 版本要求 | PHP 8.x | Python 3.11+ 常用 | JDK 21 LTS 常用 | Go 1.21+ | Rust 稳定版 |

心智锚点：Go 与 Rust 把包管理做进官方工具链，Python 把 `venv` 放进标准库、依赖安装交给 pip，PHP 和 Java 依赖第三方或独立工具。

来源：[Composer](https://getcomposer.org/doc/00-intro.md) · [Python venv](https://docs.python.org/3/library/venv.html) · [Maven](https://maven.apache.org/guides/getting-started/index.html) · [Go modules](https://go.dev/doc/modules/gomod-ref) · [Cargo](https://doc.rust-lang.org/book/ch01-03-hello-cargo.html)

## 1. 运行时安装 {#install}

PHP 装解释器，Web 场景通常配 FPM。Java 装 JDK，JDK 自带编译器与运行时。Go 装官方工具链，包含编译器与模块管理。Rust 用 rustup 安装，Cargo 随工具链一起装。[Cargo](https://doc.rust-lang.org/book/ch01-03-hello-cargo.html)

::: code-group

```php [PHP]
# 验证安装
php -v
composer --version

# 安装依赖
composer install
```

```python [Python]
# 验证安装
python3 --version
pip --version

# 创建虚拟环境并安装依赖
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

```java [Java]
# 验证安装
java -version
javac -version
mvn -version

# Maven 构建
mvn package
```

```go [Go]
# 验证安装
go version

# 下载依赖
go mod download
```

```rust [Rust]
# 验证安装
rustc --version
cargo --version

# 构建（自动下载依赖）
cargo build
```

:::

## 2. 依赖声明 {#dependency}

五家都用文本文件声明依赖，字段名和格式不同。[Composer](https://getcomposer.org/doc/00-intro.md) · [Go modules](https://go.dev/doc/modules/gomod-ref)

::: code-group

```php [PHP]
// composer.json
{
  "require": {
    "monolog/monolog": "^3.0"
  }
}
```

```python [Python]
# requirements.txt
monolog==3.0.0

# 或 pyproject.toml [project]
dependencies = ["requests>=2.31"]
```

```java [Java]
<!-- pom.xml -->
<dependencies>
  <dependency>
    <groupId>com.fasterxml.jackson.core</groupId>
    <artifactId>jackson-databind</artifactId>
    <version>2.17.0</version>
  </dependency>
</dependencies>
```

```go [Go]
// go.mod
module example.com/app

go 1.22

require github.com/gin-gonic/gin v1.9.1
```

```rust [Rust]
# Cargo.toml
[dependencies]
serde = { version = "1.0", features = ["derive"] }
tokio = { version = "1", features = ["full"] }
```

:::

## 3. 锁文件 {#lock}

锁文件固定依赖的具体版本，保证不同环境装到同一份依赖。[Composer](https://getcomposer.org/doc/00-intro.md)

::: code-group

```php [PHP]
# composer.lock 由 composer install 生成
# 提交锁文件，部署用 composer install
composer install --no-dev
```

```python [Python]
# requirements.txt 冻结版本
pip freeze > requirements.txt

# 按锁定的版本安装
pip install -r requirements.txt
```

```java [Java]
# Maven 无默认锁文件，靠版本固定
# Gradle 可生成 gradle.lockfile
mvn -o package  # 离线，依赖需已缓存
```

```go [Go]
# go.sum 记录校验和，随 go.mod 一起提交
go mod tidy     # 清理并补齐依赖
go mod verify   # 校验下载内容
```

```rust [Rust]
# Cargo.lock 默认生成，应用应提交
cargo update    # 更新到允许的最新版
cargo build --locked  # 严格按锁文件构建
```

:::

## 4. 项目脚手架 {#scaffold}

五家都有官方或社区脚手架，命令不同。

::: code-group

```php [PHP]
composer create-project laravel/laravel myapp
cd myapp
php artisan serve
```

```python [Python]
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install flask
flask --app app run
```

```java [Java]
mvn archetype:generate \
  -DgroupId=com.example \
  -DartifactId=myapp \
  -DarchetypeArtifactId=maven-archetype-quickstart
```

```go [Go]
mkdir myapp && cd myapp
go mod init example.com/myapp
go run .
```

```rust [Rust]
cargo new myapp
cd myapp
cargo run
```

:::
