# Web 与 JSON（Web & JSON）

## 0. 一句话结论

五家都能处理 HTTP 和 JSON，差别在服务器是不是语言自带、JSON 是不是标准库能力。

- PHP 由 Web 服务器驱动，JSON 编解码是内置函数
- Python 的 `json` 在标准库，HTTP 服务交给框架
- Java 靠 Servlet 容器 / 框架，JSON 靠第三方库
- Go 标准库自带 HTTP 服务与 `encoding/json`
- Rust 靠第三方框架与 serde

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| HTTP 服务 | 由 FPM / 服务器托管 | WSGI / ASGI 服务器 + 框架 | Servlet 容器 / 框架 | 标准库 `net/http` | axum / actix 等框架 |
| JSON 编码 | `json_encode` | `json` 标准库 | Jackson / Gson | `encoding/json` | serde_json |
| JSON 解码 | `json_decode` | `json` 标准库 | Jackson / Gson | `encoding/json` | serde_json |
| 结构体映射 | 数组 / stdClass | dataclass + 自定义编码器 | POJO / record | struct tag | serde derive |
| 路由 | 框架提供 | FastAPI / Flask 等框架 | 框架提供 | `http.HandleFunc` / 框架 | 框架提供 |

心智锚点：Go 把 HTTP 与 JSON 都放进标准库；PHP 与 Python 把 JSON 做进标准库、HTTP 交给服务器 / 框架；Java 与 Rust 主要靠框架与生态库。

来源：[PHP json_encode](https://www.php.net/manual/en/function.json-encode.php) · [Python json](https://docs.python.org/3/library/json.html) · [Jackson](https://github.com/FasterXML/jackson-databind) · [Go encoding/json](https://pkg.go.dev/encoding/json) · [serde](https://serde.rs/)

## 1. JSON 编解码 {#json}

PHP 用内置函数，返回数组或对象。Java 用 Jackson 等库映射到对象。Go 用标准库加 struct tag。Rust 用 serde derive。[PHP json_encode](https://www.php.net/manual/en/function.json-encode.php) · [Go encoding/json](https://pkg.go.dev/encoding/json) · [serde](https://serde.rs/)

::: code-group

```php [PHP]
$user = ['name' => 'Alice', 'age' => 30];
$json = json_encode($user);
// {"name":"Alice","age":30}

$decoded = json_decode($json, true);  // true 返回关联数组
echo $decoded['name'];
```

```python [Python]
import json

user = {'name': 'Alice', 'age': 30}
s = json.dumps(user)
# {"name": "Alice", "age": 30}

decoded = json.loads(s)
print(decoded['name'])
```

```java [Java]
// 用 Jackson ObjectMapper
ObjectMapper mapper = new ObjectMapper();
String json = mapper.writeValueAsString(user);
User decoded = mapper.readValue(json, User.class);
```

```go [Go]
type User struct {
    Name string `json:"name"`
    Age  int    `json:"age"`
}

data, _ := json.Marshal(User{Name: "Alice", Age: 30})
var u User
json.Unmarshal(data, &u)
```

```rust [Rust]
use serde::{Serialize, Deserialize};

#[derive(Serialize, Deserialize)]
struct User {
    name: String,
    age: u32,
}

let json = serde_json::to_string(&user)?;
let decoded: User = serde_json::from_str(&json)?;
```

:::

## 2. 字段映射 {#field}

Go 用 struct tag 指定 JSON 字段名。Rust 用 serde 属性。Java 用注解。PHP 数组键名直接对应。

::: code-group

```php [PHP]
$data = ['user_name' => 'Alice'];
echo json_encode($data);
// {"user_name":"Alice"}
// 无字段重命名语法，需自己构造键名
```

```python [Python]
from dataclasses import dataclass, asdict

@dataclass
class User:
    user_name: str

# 字段名映射需自己转换键名
payload = {'user_name': 'Alice'}
```

```java [Java]
public class User {
    @JsonProperty("user_name")
    public String userName;
}
```

```go [Go]
type User struct {
    UserName string `json:"user_name"`
    Age      int    `json:"age,omitempty"`
}
// omitempty 表示零值时省略该字段
```

```rust [Rust]
#[derive(Serialize)]
struct User {
    #[serde(rename = "user_name")]
    user_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    age: Option<u32>,
}
```

:::

## 3. 最小 HTTP 服务 {#http}

Go 用标准库几行起服务。PHP 依赖 Web 服务器把请求交付入口文件。Java 与 Rust 常用框架。

::: code-group

```php [PHP]
<?php
// 由 Nginx + PHP-FPM 托管，入口直接读请求
header('Content-Type: application/json');
echo json_encode([
    'method' => $_SERVER['REQUEST_METHOD'],
    'path'   => parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH),
]);
```

```python [Python]
# FastAPI：框架负责路由与序列化
from fastapi import FastAPI

app = FastAPI()

@app.get('/hello')
def hello():
    return {'message': 'hi'}
```

```java [Java]
// Spring Boot
@RestController
public class HelloController {
    @GetMapping("/hello")
    public Map<String, String> hello() {
        return Map.of("message", "hi");
    }
}
```

```go [Go]
http.HandleFunc("/hello", func(w http.ResponseWriter, r *http.Request) {
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(map[string]string{"message": "hi"})
})
http.ListenAndServe(":8080", nil)
```

```rust [Rust]
// axum
async fn hello() -> Json<Value> {
    Json(json!({"message": "hi"}))
}

let app = Router::new().route("/hello", get(hello));
axum::serve(listener, app).await.unwrap();
```

:::

## 4. 错误处理约定 {#error}

PHP 的 `json_decode` 失败返回 `null`，需查 `json_last_error`。Go 的 Marshal / Unmarshal 返回 error。Rust 的 serde 返回 `Result`。Java 的 Jackson 抛受检异常。

::: code-group

```php [PHP]
$data = json_decode($badJson, true);
if (json_last_error() !== JSON_ERROR_NONE) {
    throw new RuntimeException(json_last_error_msg());
}
```

```python [Python]
import json

try:
    data = json.loads(bad_json)
except json.JSONDecodeError as e:
    raise ValueError('parse failed') from e
```

```java [Java]
try {
    User u = mapper.readValue(badJson, User.class);
} catch (JsonProcessingException e) {
    // 处理解析失败
}
```

```go [Go]
var u User
if err := json.Unmarshal(data, &u); err != nil {
    return err
}
```

```rust [Rust]
let user: User = serde_json::from_str(bad_json)
    .map_err(|e| format!("parse failed: {e}"))?;
```

:::
