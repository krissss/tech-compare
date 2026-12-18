# 构建与部署（Build & Deploy）

## 0. 一句话结论

五家的部署单元不同：PHP 部署源码，Java 部署字节码包，Go / Rust 部署原生二进制。

- PHP 无编译产物，源码 + Composer 依赖直接上线
- Python 部署源码 + 依赖环境，可用 venv 或打包成 wheel / 容器
- Java 打成 JAR / WAR，由 JVM 运行
- Go 编译成单个静态二进制
- Rust 编译成二进制，或打包/交叉编译

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 部署单元 | 源码目录 | 源码 + 依赖环境 | JAR / WAR | 单个二进制 | 二进制文件 |
| 目标环境 | PHP-FPM / Web 服务器 | Python 解释器 + venv | JVM | 无运行时依赖 | 无运行时依赖 |
| 构建命令 | `composer install` | 无编译，或 `pip wheel` | `mvn package` / `gradle build` | `go build` | `cargo build --release` |
| 产物形态 | PHP 文件 + vendor | 源码 / `.whl` | `.jar` | 可执行文件 | 可执行文件 |
| 交叉编译 | 不适用 | 不适用（字节码可跨平台） | 不适用 | `GOOS` / `GOARCH` | 需目标平台工具链 |
| 启动 | 由服务器加载 | `python3 app.py` | `java -jar app.jar` | `./app` | `./app` |

心智锚点：Go 与 Rust 的部署最简单，产物自带运行时语义；Python 与 PHP 部署源码、依赖解释器环境；Java 依赖 JVM。

来源：[Composer](https://getcomposer.org/doc/00-intro.md) · [Python venv](https://docs.python.org/3/library/venv.html) · [Maven](https://maven.apache.org/guides/getting-started/index.html) · [Go build](https://go.dev/doc/tutorial/compile-install) · [Cargo](https://doc.rust-lang.org/cargo/)

## 1. 构建产物 {#artifact}

PHP 的「构建」主要是装依赖，产物仍是源码。Java 打成 JAR。Go / Rust 产出可执行文件。[Go build](https://go.dev/doc/tutorial/compile-install)

::: code-group

```php [PHP]
# 生产环境装依赖
composer install --no-dev --optimize-autoloader

# 部署整个目录，含 vendor/
# 无编译产物
```

```python [Python]
# 准备环境
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

```java [Java]
# Maven 打包
mvn package
# 产物 target/myapp.jar
java -jar target/myapp.jar

# Spring Boot 可执行 JAR 内置服务器
```

```go [Go]
# 编译成单文件
go build -o app .

# 交叉编译为 Linux amd64
GOOS=linux GOARCH=amd64 go build -o app-linux .
```

```rust [Rust]
# 发布构建，含优化
cargo build --release
# 产物 target/release/myapp

# 用 strip 减小体积
strip target/release/myapp
```

:::

## 2. 依赖打包 {#deps}

PHP 把 `vendor/` 一起部署或在服务器执行 install。Java 的可执行 JAR 把依赖打进去。Go / Rust 默认静态链接，依赖编进二进制。[Composer](https://getcomposer.org/doc/00-intro.md)

::: code-group

```php [PHP]
# 方案一：部署时安装
composer install --no-dev

# 方案二：打包 vendor 一起发布
# 需保证 PHP 版本与扩展一致
```

```python [Python]
# 无编译产物，或打包分发
pip wheel . -w dist/
pip install dist/app-0.1.0-py3-none-any.whl
```

```java [Java]
<!-- Spring Boot 插件打 fat jar -->
<plugin>
  <groupId>org.springframework.boot</groupId>
  <artifactId>spring-boot-maven-plugin</artifactId>
</plugin>
<!-- 依赖全部打进 JAR -->
```

```go [Go]
# 默认静态链接，二进制自包含
go build -o app .

# 需要 cgo 时可能产生动态依赖
CGO_ENABLED=0 go build -o app .
```

```rust [Rust]
# 默认静态链接标准库
cargo build --release

# musl 目标可做完全静态二进制
# 需安装 target：rustup target add x86_64-unknown-linux-musl
```

:::

## 3. 运行环境 {#runtime}

PHP 需要 FPM 或 Web 服务器配合。Java 需要 JVM。Go / Rust 二进制可直接跑，通常放进容器或 systemd。

::: code-group

```php [PHP]
# Nginx 把 .php 请求交给 PHP-FPM
# FPM 进程由 systemd 管理
systemctl restart php8.3-fpm
```

```python [Python]
python3 app.py
# 或模块方式
python3 -m app
```

```java [Java]
# 需安装对应版本 JDK / JRE
java -jar app.jar

# 容器里用基础镜像
# FROM eclipse-temurin:21-jre
```

```go [Go]
# 二进制直接运行
./app

# 常驻由 systemd 或容器管理
# FROM scratch 即可，无需系统库
```

```rust [Rust]
# 二进制直接运行
./target/release/myapp

# 同理可用极小容器镜像
```

:::

## 4. 发布流程 {#release}

五家都可接入 CI，但构建与缓存策略不同。[Cargo](https://doc.rust-lang.org/cargo/)

::: code-group

```php [PHP]
# CI 中安装依赖并跑测试
composer install --no-dev
vendor/bin/phpunit

# 产出源码包发布
```

```python [Python]
# 字节码缓存自动产生，可跨平台分发源码
# __pycache__/*.pyc 按当前 Python 版本生成
```

```java [Java]
mvn -B package
# 上传 target/*.jar 到制品库
```

```go [Go]
go test ./...
go build -o app .
# 上传二进制
```

```rust [Rust]
cargo test
cargo build --release
# 上传 target/release/myapp
```

:::
