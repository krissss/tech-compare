# HTTP 客户端（HTTP Client）

## 0. 一句话结论

发一个 HTTP 请求五家都能做，差异在标准库覆盖多少、以及同步还是异步。

- PHP 没有统一的 HTTP 客户端接口，常用 cURL 扩展或 Guzzle
- Python 标准库 `urllib.request` 够用，生态主流是 requests / httpx
- Java 11 起 `java.net.http.HttpClient` 进入标准库，同步异步都支持
- Go 的 `net/http` 从一开始就在标准库，同步调用为主
- Rust 标准库没有 HTTP 客户端，`reqwest` 是事实标准，异步为主

| 维度 | PHP | Python | Java | Go | Rust |
| --- | --- | --- | --- | --- | --- |
| 标准库支持 | 无（cURL 扩展） | 有（`urllib.request`） | Java 11+ | 有 | 无 |
| 典型选择 | cURL / Guzzle | requests / httpx / urllib | `java.net.http` | `net/http` | `reqwest` |
| 调用风格 | 同步 | 同步为主，httpx 支持异步 | 同步 + 异步 | 同步 | 异步 |
| 超时设置 | `CURLOPT_TIMEOUT` | `timeout` 参数 | `HttpRequest.timeout` | `http.Client.Timeout` | `ClientBuilder.timeout` |
| JSON 编解码 | `json_encode` 内置 | `json` 标准库 | 第三方库 | `encoding/json` 标准库 | `serde_json` |

心智锚点：Go 与 Python 把 HTTP 与 JSON 都放进标准库；Java 后来补齐；PHP 靠扩展；Rust 靠生态 crate。

来源：[PHP cURL](https://www.php.net/manual/en/book.curl.php) · [Python urllib.request](https://docs.python.org/3/library/urllib.request.html) · [Java HttpClient](https://docs.oracle.com/en/java/javase/11/docs/api/java.net.http/java/net/http/HttpClient.html) · [Go net/http](https://pkg.go.dev/net/http) · [reqwest](https://docs.rs/reqwest/latest/reqwest/)

## 1. GET 请求 {#get}

最小 GET 请求：发请求、读响应体。[PHP curl_init](https://www.php.net/manual/en/function.curl-init.php) · [Java HttpRequest](https://docs.oracle.com/en/java/javase/11/docs/api/java.net.http/java/net/http/HttpRequest.html) · [Go http.Get](https://pkg.go.dev/net/http#Get) · [reqwest get](https://docs.rs/reqwest/latest/reqwest/struct.Client.html#method.get)

::: code-group

```php [PHP]
$ch = curl_init('https://example.com/api/users/1');
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 5,
]);

$body = curl_exec($ch);
if ($body === false) {
    throw new RuntimeException(curl_error($ch));
}
curl_close($ch);
```

```python [Python]
from urllib.request import urlopen

with urlopen('https://example.com/api/users/1', timeout=5) as resp:
    body = resp.read().decode()
```

```java [Java]
HttpClient client = HttpClient.newBuilder()
    .connectTimeout(Duration.ofSeconds(5))
    .build();

HttpRequest request = HttpRequest.newBuilder(
        URI.create("https://example.com/api/users/1"))
    .timeout(Duration.ofSeconds(5))
    .GET()
    .build();

HttpResponse<String> response = client.send(
    request, HttpResponse.BodyHandlers.ofString());
```

```go [Go]
client := &http.Client{Timeout: 5 * time.Second}

resp, err := client.Get("https://example.com/api/users/1")
if err != nil {
    return err
}
defer resp.Body.Close()

body, err := io.ReadAll(resp.Body)
```

```rust [Rust]
let client = reqwest::Client::builder()
    .timeout(Duration::from_secs(5))
    .build()?;

let body = client
    .get("https://example.com/api/users/1")
    .send()
    .await?
    .text()
    .await?;
```

:::

## 2. POST JSON {#post}

带请求头和 JSON body 的 POST。[PHP curl_setopt](https://www.php.net/manual/en/function.curl-setopt.php) · [Java BodyPublishers](https://docs.oracle.com/en/java/javase/11/docs/api/java.net.http/java/net/http/HttpRequest.BodyPublishers.html) · [Go NewRequest](https://pkg.go.dev/net/http#NewRequest) · [reqwest json](https://docs.rs/reqwest/latest/reqwest/struct.RequestBuilder.html#method.json)

::: code-group

```php [PHP]
$payload = json_encode(['name' => 'Alice']);

curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
    CURLOPT_POSTFIELDS => $payload,
]);
```

```python [Python]
import json
from urllib.request import Request, urlopen

payload = json.dumps({'name': 'Alice'}).encode()
req = Request(url, data=payload, headers={'Content-Type': 'application/json'})
with urlopen(req) as resp:
    body = resp.read()
```

```java [Java]
String json = "{\"name\":\"Alice\"}";

HttpRequest request = HttpRequest.newBuilder(uri)
    .header("Content-Type", "application/json")
    .POST(HttpRequest.BodyPublishers.ofString(json))
    .build();
```

```go [Go]
payload, err := json.Marshal(map[string]string{"name": "Alice"})
if err != nil {
    return err
}

req, err := http.NewRequest("POST", url, bytes.NewReader(payload))
if err != nil {
    return err
}
req.Header.Set("Content-Type", "application/json")

resp, err := client.Do(req)
```

```rust [Rust]
let response = client
    .post(url)
    .json(&serde_json::json!({"name": "Alice"}))
    .send()
    .await?;
```

:::

## 3. 状态码与错误 {#errors}

连接失败与 HTTP 错误状态是两类问题，处理位置不同。[Go 状态码](https://pkg.go.dev/net/http#Response) · [reqwest error_for_status](https://docs.rs/reqwest/latest/reqwest/struct.Response.html#method.error_for_status)

::: code-group

```php [PHP]
$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
if ($status >= 400) {
    throw new RuntimeException("HTTP $status");
}
// curl_exec 的 false 只表示传输失败，不代表 4xx / 5xx
```

```python [Python]
with urlopen(url, timeout=5) as resp:
    status = resp.status
if status >= 400:
    raise RuntimeError(f'HTTP {status}')
# 传输失败抛 URLError
```

```java [Java]
if (response.statusCode() >= 400) {
    throw new RuntimeException("HTTP " + response.statusCode());
}
// send 抛 IOException / InterruptedException 表示传输失败
```

```go [Go]
if resp.StatusCode >= 400 {
    return fmt.Errorf("HTTP %d", resp.StatusCode)
}
// err 非 nil 表示传输失败，状态码要单独查
```

```rust [Rust]
let response = client.get(url).send().await?;          // 传输错误
let response = response.error_for_status()?;           // 4xx / 5xx 转成错误
```

:::

## 4. 同步与异步 {#async}

Java 与 Rust 在 API 层直接给异步；Go 需要自己起 goroutine；PHP 靠并发扩展或多进程。[Java sendAsync](https://docs.oracle.com/en/java/javase/11/docs/api/java.net.http/java/net/http/HttpClient.html#sendAsync(java.net.http.HttpRequest,java.net.http.HttpResponse.BodyHandler)) · [reqwest async](https://docs.rs/reqwest/latest/reqwest/)

::: code-group

```php [PHP]
// cURL 的单个请求是同步的
// 并发需要 curl_multi_* 或并行进程
```

```python [Python]
# requests 同步、httpx 可异步
import httpx

async with httpx.AsyncClient() as client:
    resp = await client.get(url)
    text = resp.text
```

```java [Java]
client.sendAsync(request, HttpResponse.BodyHandlers.ofString())
      .thenApply(HttpResponse::body)
      .thenAccept(System.out::println);
```

```go [Go]
go func() {
    resp, err := client.Get(url)
    if err != nil {
        // 处理错误
    }
    defer resp.Body.Close()
}()
```

```rust [Rust]
// reqwest 的 async API 是默认用法
let text = client.get(url).send().await?.text().await?;
// 并发用 futures 组合多个请求
```

:::
