# 数据库访问（Database Access）

## 0. 一句话结论

五家都有「连接 + 执行 SQL + 映射结果」这条主线，但驱动归属不同：PHP 与 Java 把接口放进标准库或官方扩展，Go 只定义接口，Rust 把异步驱动交给生态。

- PHP 用 PDO，统一接口，具体驱动以扩展形式提供
- Python 标准库自带 `sqlite3`，其他数据库靠 DB-API 驱动（如 psycopg）
- Java 用 JDBC，连接由 `DriverManager` 或连接池给出，驱动由数据库厂商提供
- Go 的 `database/sql` 只定义抽象，必须注册第三方驱动
- Rust 标准库没有数据库 API，`sqlx` 等库直接提供异步查询与编译期校验

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 标准接口 | PDO 扩展 | `sqlite3` + DB-API 驱动 | JDBC（`java.sql`） | `database/sql` | 无 |
| 驱动来源 | PHP 扩展 | 驱动各库自装 | 厂商 JAR | 第三方包 | 第三方 crate |
| 参数占位 | 命名 `:id` | `?` 占位符 | `?` | `?` / `$1` 依驱动 | `$1`（ Postgres ） |
| 结果映射 | `fetch(PDO::FETCH_ASSOC)` | 行工厂 / 手动取值 | `ResultSet` 手取列 | `Scan(&a, &b)` | `query_as` 映射到结构体 |
| 异步 | 无 | 无原生 | 无原生 | 无原生 | `sqlx` 原生 async |

心智锚点：Go 与 Rust 把「驱动」留在生态，标准库只给约定；Python 用 DB-API 统一接口、标准库自带 `sqlite3`；PHP 与 Java 的接口层更厚，替换数据库的成本更低。

来源：[PHP PDO](https://www.php.net/manual/en/book.pdo.php) · [Python sqlite3](https://docs.python.org/3/library/sqlite3.html) · [Java JDBC](https://docs.oracle.com/javase/tutorial/jdbc/) · [Go database/sql](https://pkg.go.dev/database/sql) · [sqlx](https://docs.rs/sqlx/latest/sqlx/)

## 1. 连接与查询 {#connect}

一次最小查询：连接、执行、取一行。[PHP PDO](https://www.php.net/manual/en/class.pdo.php) · [Java JDBC](https://docs.oracle.com/javase/tutorial/jdbc/basics/connecting.html) · [Go sql.Open](https://pkg.go.dev/database/sql#Open) · [sqlx](https://docs.rs/sqlx/latest/sqlx/type.PgPool.html)

::: code-group

```php [PHP]
$pdo = new PDO(
    'mysql:host=127.0.0.1;dbname=app;charset=utf8mb4',
    'user',
    'pass',
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION],
);

$stmt = $pdo->query('SELECT id, name FROM users LIMIT 1');
$row = $stmt->fetch(PDO::FETCH_ASSOC);
```

```python [Python]
import sqlite3

conn = sqlite3.connect('app.db')
row = conn.execute('SELECT id, name FROM users LIMIT 1').fetchone()
```

```java [Java]
String url = "jdbc:postgresql://127.0.0.1:5432/app";

try (Connection conn = DriverManager.getConnection(url, "user", "pass");
     Statement stmt = conn.createStatement();
     ResultSet rs = stmt.executeQuery("SELECT id, name FROM users LIMIT 1")) {
    if (rs.next()) {
        int id = rs.getInt("id");
        String name = rs.getString("name");
    }
}
```

```go [Go]
import _ "github.com/lib/pq"

db, err := sql.Open("postgres", "postgres://user:pass@127.0.0.1/app")
if err != nil {
    return err
}
defer db.Close()

var id int
var name string
err = db.QueryRow("SELECT id, name FROM users LIMIT 1").Scan(&id, &name)
```

```rust [Rust]
use sqlx::postgres::PgPoolOptions;

let pool = PgPoolOptions::new()
    .connect("postgres://user:pass@127.0.0.1/app")
    .await?;

let row: (i32, String) = sqlx::query_as("SELECT id, name FROM users LIMIT 1")
    .fetch_one(&pool)
    .await?;
```

:::

## 2. 参数绑定 {#binding}

参数绑定防注入，占位符写法各家不同。[PHP prepare](https://www.php.net/manual/en/pdo.prepare.php) · [Java PreparedStatement](https://docs.oracle.com/javase/tutorial/jdbc/basics/prepared.html) · [Go 参数](https://pkg.go.dev/database/sql#DB.Query) · [sqlx bind](https://docs.rs/sqlx/latest/sqlx/query/struct.Query.html#method.bind)

::: code-group

```php [PHP]
$stmt = $pdo->prepare('SELECT id, name FROM users WHERE id = :id');
$stmt->execute(['id' => 42]);
$user = $stmt->fetch(PDO::FETCH_ASSOC);
```

```python [Python]
row = conn.execute('SELECT id, name FROM users WHERE id = ?', (42,)).fetchone()
```

```java [Java]
try (PreparedStatement stmt = conn.prepareStatement(
        "SELECT id, name FROM users WHERE id = ?")) {
    stmt.setInt(1, 42);
    try (ResultSet rs = stmt.executeQuery()) {
        // 处理结果
    }
}
```

```go [Go]
var id int
var name string
err := db.QueryRow("SELECT id, name FROM users WHERE id = $1", 42)
    .Scan(&id, &name)
```

```rust [Rust]
let user = sqlx::query_as::<_, (i32, String)>(
        "SELECT id, name FROM users WHERE id = $1",
    )
    .bind(42)
    .fetch_one(&pool)
    .await?;
```

:::

## 3. 结果映射 {#mapping}

PHP 拿关联数组，Java 手写列读取，Go 用 `Scan` 按列顺序填变量，Rust 直接映射到结构体（配合 derive）。[Go Scan](https://pkg.go.dev/database/sql#Row.Scan) · [sqlx FromRow](https://docs.rs/sqlx/latest/sqlx/trait.FromRow.html)

::: code-group

```php [PHP]
$user = $stmt->fetch(PDO::FETCH_ASSOC);
echo $user['name'];
```

```python [Python]
conn.row_factory = sqlite3.Row
user = conn.execute('SELECT id, name FROM users').fetchone()
print(user['name'])
```

```java [Java]
if (rs.next()) {
    User user = new User(rs.getInt("id"), rs.getString("name"));
}
```

```go [Go]
type User struct {
    ID   int
    Name string
}

var u User
err := db.QueryRow("SELECT id, name FROM users WHERE id = $1", 42)
    .Scan(&u.ID, &u.Name)
```

```rust [Rust]
#[derive(sqlx::FromRow)]
struct User {
    id: i32,
    name: String,
}

let user: User = sqlx::query_as("SELECT id, name FROM users WHERE id = $1")
    .bind(42)
    .fetch_one(&pool)
    .await?;
```

:::

## 4. 事务 {#transaction}

事务的手写流程五家一致：开始、执行、提交、失败回滚。Go 与 Rust 的回滚分别由 `defer` 和 `?` 的错误路径触发。[PHP 事务](https://www.php.net/manual/en/pdo.begintransaction.php) · [Java 事务](https://docs.oracle.com/javase/tutorial/jdbc/basics/transactions.html) · [Go Tx](https://pkg.go.dev/database/sql#Tx) · [sqlx 事务](https://docs.rs/sqlx/latest/sqlx/type.PgPool.html#method.begin)

::: code-group

```php [PHP]
$pdo->beginTransaction();
try {
    $pdo->exec('UPDATE accounts SET balance = balance - 10 WHERE id = 1');
    $pdo->exec('UPDATE accounts SET balance = balance + 10 WHERE id = 2');
    $pdo->commit();
} catch (Throwable $e) {
    $pdo->rollBack();
    throw $e;
}
```

```python [Python]
with conn:
    conn.execute('UPDATE accounts SET balance = balance - 10 WHERE id = 1')
    conn.execute('UPDATE accounts SET balance = balance + 10 WHERE id = 2')
# 离开 with 提交，异常时回滚
```

```java [Java]
conn.setAutoCommit(false);
try {
    // 执行两条 UPDATE
    conn.commit();
} catch (SQLException e) {
    conn.rollback();
    throw e;
} finally {
    conn.setAutoCommit(true);
}
```

```go [Go]
tx, err := db.Begin()
if err != nil {
    return err
}
defer tx.Rollback()

if _, err := tx.Exec("UPDATE accounts SET balance = balance - 10 WHERE id = 1"); err != nil {
    return err
}
if _, err := tx.Exec("UPDATE accounts SET balance = balance + 10 WHERE id = 2"); err != nil {
    return err
}
return tx.Commit()
```

```rust [Rust]
let mut tx = pool.begin().await?;

sqlx::query("UPDATE accounts SET balance = balance - 10 WHERE id = 1")
    .execute(&mut *tx)
    .await?;
sqlx::query("UPDATE accounts SET balance = balance + 10 WHERE id = 2")
    .execute(&mut *tx)
    .await?;

tx.commit().await?;
```

:::
