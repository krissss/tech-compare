# 文件存储（Filesystem）

## 0. 一句话结论

三家都用「命名 disk 加统一 API」抽象本地目录与对象存储。
差别在四个地方：

- 配置落在哪里
- 入口是 facade 还是包函数
- 大文件流式读写的 API
- 上传文件怎么存

| 维度 | PHP | Go | Rust |
| --- | --- | --- | --- |
| 配置 | `config/filesystems.php` 的 `disks` | `bootstrap/app.go` 的 `cfg.Filesystems.Disks` | `src/config/filesystems.rs` 的 `add_disk` |
| 默认 disk | `FILESYSTEM_DISK` | `FILESYSTEM_DISK` | `FILESYSTEM_DISK` |
| 入口 | `Storage` facade | `storage` 包函数<br>首参是 context | `laravel::storage` 顶层函数<br>async |
| 指定 disk | `Storage::disk('s3')` | `storage.Use("s3")` | `storage::disk("s3")?` |
| 写文件 | `Storage::put(path, contents)` | `storage.Put(r, path, bytes)` | `storage::put(path, contents).await?` |
| 读文件 | `Storage::get(path)` | `storage.Get(r, path)` | `storage::get(path).await?` |
| 大文件 | `putFile`<br>`putFileAs` 自动流式 | `WriteStream`<br>`ReadStream` | `write_stream`<br>`read_stream` |
| 临时 URL | `Storage::temporaryUrl()` | `storage.TemporaryURL()` | `storage::temporary_url()` |
| 测试 | `Storage::fake()` | `laraveltest.FakeDisk()` | `storage::fake()` |

心智锚点：PHP 把 disk 当配置数组里的条目，用 facade 加 `disk()` 切换。
Go 与 Rust 把 disk 当配置结构体里的值，用包函数加 disk handle。
三家都要求路径相对于 disk 的 root。

来源：[PHP 文件存储](https://laravel.com/php/docs/filesystem) · [Go 文件存储](https://laravel.com/go/docs/filesystem) · [Rust 文件存储](https://laravel.com/rust/docs/filesystem)

## 1. disk 配置 {#fs-config}

三家默认都带 `local`、`public`、`s3` 三个 disk。
`local` 指向 `storage/app/private`。
`public` 指向 `storage/app/public`，通过 `/storage` 对外提供。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 本地 disk | `'driver' => 'local'` 加 `root` | `config.LocalDisk{Root: ...}` | `LocalDisk::new(path)` |
| 公开本地 | `public` disk 加 `storage:link` | `Mount` 加 `Public: true` | `.mount(path)` 加 `.public()` |
| S3 | `league/flysystem-aws-s3-v3` 包 | 自带，无需 SDK | `features = ["s3"]` |
| 只读迁移 | `read-through` driver | `config.ReadThroughDisk` | `ReadThroughDisk::new(..)` |
| 按需 disk | `Storage::build([...])` | `storage.Build(ctx, cfg)` | `storage::build(cfg)?` |

Rust 的 S3 支持要显式打开 Cargo feature。
Go 与 Rust 都自己签名 S3 请求，不需要装 AWS SDK。

```toml
[dependencies]
laravel-rust = { version = "0.1", features = ["s3"] }
```

::: code-group

```php [PHP]
// config/filesystems.php
return [
    'default' => env('FILESYSTEM_DISK', 'local'),

    'disks' => [
        'local' => [
            'driver' => 'local',
            'root' => storage_path('app/private'),
            'throw' => false,
        ],
        'public' => [
            'driver' => 'local',
            'root' => storage_path('app/public'),
            'url' => env('APP_URL').'/storage',
            'visibility' => 'public',
            'throw' => false,
        ],
        's3' => [
            'driver' => 's3',
            'key' => env('AWS_ACCESS_KEY_ID'),
            'secret' => env('AWS_SECRET_ACCESS_KEY'),
            'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
            'bucket' => env('AWS_BUCKET'),
            'url' => env('AWS_URL'),
            'endpoint' => env('AWS_ENDPOINT'),
            'use_path_style_endpoint' => env('AWS_USE_PATH_STYLE_ENDPOINT', false),
        ],
    ],

    'links' => [
        public_path('storage') => storage_path('app/public'),
    ],
];
```

```go [Go]
// bootstrap/app.go
func configure(cfg *config.Config, env *config.Env) {
    cfg.Filesystems.Disks["images"] = config.LocalDisk{
        Root:   "storage/app/images",
        Mount:  "/images",
        Public: true,
    }

    cfg.Filesystems.Disks["documents"] = config.LocalDisk{
        Root:  "storage/app/documents",
        Mount: "/documents",
    }

    cfg.Filesystems.Disks["uploads"] = config.ReadThroughDisk{
        Primary:  "s3",
        Fallback: "local",
    }
}
```

```rust [Rust]
// src/config/filesystems.rs
use laravel::config::filesystems::{Filesystems, LocalDisk, ReadThroughDisk};
use laravel::config::{self, Env};

#[config::section]
fn filesystems(env: &Env) -> Filesystems {
    let mut filesystems = Filesystems::from_env(env);

    filesystems.add_disk(
        "images",
        LocalDisk::new("storage/app/images").mount("/images").public(),
    );

    filesystems.add_disk(
        "documents",
        LocalDisk::new("storage/app/documents").mount("/documents"),
    );

    filesystems.add_disk("uploads", ReadThroughDisk::new("s3", "local"));

    filesystems
}

// src/config/mod.rs
mod filesystems;
```

:::

PHP 的 `public` disk 还要跑一次 `php artisan storage:link`。
没有 `Mount` 时，Go 与 Rust 的自定义本地 disk 只能发临时 URL。

来源：[PHP 文件系统配置](https://laravel.com/php/docs/filesystem#configuration) · [Go 文件系统配置](https://laravel.com/go/docs/filesystem#configuration) · [Rust 文件系统配置](https://laravel.com/rust/docs/filesystem#configuration)

## 2. 获取 disk 与路径规则 {#fs-disk}

不指定 disk 时，三家都操作 `FILESYSTEM_DISK` 选中的默认 disk。
指定 disk 时，会拿到一个带同样方法的 handle。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 默认 disk | `Storage::put(...)` | `storage.Put(r, ...)` | `storage::put(...).await?` |
| 命名 disk | `Storage::disk('s3')` | `storage.Use("s3")` | `storage::disk("s3")?` |
| 按需 disk | `Storage::build($config)` | `storage.Build(ctx, cfg)` | `storage::build(cfg)?` |
| 名字不存在 | 运行时报错 | 调用方法时 panic | 返回 `Err` |

路径都相对于 disk 的 root。
`reports/monthly.csv` 在 `local` disk 上落到 `storage/app/private/reports/monthly.csv`。
Go 与 Rust 拒绝以 `/` 开头或含 `..` 的路径。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Storage;

Storage::put('reports/monthly.csv', 'name,total\nTaylor,42\n');

Storage::disk('s3')->put('reports/monthly.csv', 'name,total\nTaylor,42\n');

$disk = Storage::build([
    'driver' => 'local',
    'root' => '/path/to/root',
]);
$disk->put('image.jpg', 'contents');
```

```go [Go]
err := storage.Put(r, "reports/monthly.csv", []byte("name,total\nTaylor,42\n"))
if err != nil {
    return web.Fail(err)
}

err = storage.Use("s3").Put(r, "reports/monthly.csv", []byte("name,total\nTaylor,42\n"))
if err != nil {
    return web.Fail(err)
}

imports, err := storage.Build(ctx, config.LocalDisk{Root: "/var/imports"})
if err != nil {
    return err
}
orders, err := imports.Get(ctx, "orders.csv")
```

```rust [Rust]
use laravel::config::filesystems::LocalDisk;
use laravel::storage;

storage::put("reports/monthly.csv", "name,total\nTaylor,42\n").await?;

storage::disk("s3")?
    .put("reports/monthly.csv", "name,total\nTaylor,42\n")
    .await?;

let imports = storage::build(LocalDisk::new("/var/imports"))?;
let orders = imports.get("orders.csv").await?;
```

:::

按需构建的本地 disk 没有 HTTP mount，也不能生成 URL。
按需构建的 S3 disk 仍可生成公开 URL 与临时 URL。

来源：[PHP 获取 disk](https://laravel.com/php/docs/filesystem#obtaining-disk-instances) · [Go 获取 disk](https://laravel.com/go/docs/filesystem#obtaining-disk-instances) · [Rust 获取 disk](https://laravel.com/rust/docs/filesystem#obtaining-disk-instances)

## 3. 读取文件与元数据 {#fs-read}

`get` 返回文件原始内容。
`json` 把文件解码成结构化数据。
三家都提供 `exists`、`missing` 与单项元数据方法。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 读内容 | `Storage::get(path)` | `storage.Get(r, path)` | `storage::get(path).await?` |
| 读 JSON | `Storage::json(path)` | `storage.JSON[T](r, path)` | `storage::json(path).await?` |
| 存在 | `Storage::exists(path)` | `storage.Exists(r, path)` | `storage::exists(path).await?` |
| 缺失 | `Storage::missing(path)` | `storage.Missing(r, path)` | `storage::missing(path).await?` |
| 大小 | `Storage::size(path)` | `storage.Size(r, path)` | `storage::size(path).await?` |
| 修改时间 | `Storage::lastModified(path)` | `storage.LastModified(r, path)` | `storage::last_modified(path).await?` |
| MIME | `Storage::mimeType(path)` | `storage.MimeType(r, path)` | `storage::mime_type(path).await?` |
| 一次取全部 | 无对应 API | `storage.Stat(r, path)` | `storage::metadata(path).await?` |
| 文件路径 | `Storage::path(path)` | 无对应 API | 无对应 API |
| 默认读取上限 | 无 | 8 MiB | 8 MiB |

Go 用 `GetWithLimit` 提高上限，Rust 用 `get_with_limit`。
MIME 类型来自文件名或存储服务，不来自文件字节，三家都不该用它做安全校验。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Storage;

$contents = Storage::get('reports/monthly.csv');
$orders = Storage::json('orders.json');

if (Storage::disk('s3')->exists('file.jpg')) {
    // 存在
}

if (Storage::disk('s3')->missing('file.jpg')) {
    // 缺失
}

$size = Storage::size('file.jpg');
$time = Storage::lastModified('file.jpg');
$mime = Storage::mimeType('file.jpg');
$path = Storage::path('file.jpg');
```

```go [Go]
type Settings struct {
    Theme         string `json:"theme"`
    Notifications bool   `json:"notifications"`
}

contents, err := storage.Get(r, "reports/monthly.csv")
settings, err := storage.JSON[Settings](r, "settings.json")

exists, err := storage.Exists(r, "reports/monthly.csv")
missing, err := storage.Missing(r, "reports/monthly.csv")

size, err := storage.Size(r, "reports/monthly.csv")
modified, err := storage.LastModified(r, "reports/monthly.csv")
mimeType, err := storage.MimeType(r, "reports/monthly.csv")
metadata, err := storage.Stat(r, "reports/monthly.csv")
_ = metadata.Size
_ = metadata.ContentType
_ = metadata.LastModified
```

```rust [Rust]
use serde::Deserialize;
use laravel::storage;

#[derive(Deserialize)]
struct Settings {
    theme: String,
    notifications: bool,
}

let contents = storage::get("reports/monthly.csv").await?;
let settings: Settings = storage::json("settings.json").await?;

if storage::exists("reports/monthly.csv").await? {
    // 存在
}

let size = storage::size("reports/monthly.csv").await?;
let modified = storage::last_modified("reports/monthly.csv").await?;
let mime_type = storage::mime_type("reports/monthly.csv").await?;

let metadata = storage::metadata("reports/monthly.csv").await?;
let content_type = metadata.content_type;
```

:::

读取不存在的文件会失败。
Go 返回匹配 `fs.ErrNotExist` 的错误，Rust 返回 `storage::NotFound`。
直接从 handler 返回这类错误会得到 `500`，因为内部文件缺失通常是程序错误。

来源：[PHP 读取文件](https://laravel.com/php/docs/filesystem#retrieving-files) · [PHP 文件元数据](https://laravel.com/php/docs/filesystem#file-metadata) · [Go 读取文件](https://laravel.com/go/docs/filesystem#retrieving-files) · [Rust 读取文件](https://laravel.com/rust/docs/filesystem#retrieving-files)

## 4. 写入、复制与删除 {#fs-write}

`put` 覆盖同路径下的已有文件。
`delete` 删除不存在的路径也会成功。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 写入 | `Storage::put(path, content)` | `storage.Put(r, path, bytes)` | `storage::put(path, content).await?` |
| 前插 | `Storage::prepend(path, text)` | 该实现暂无对应能力 | 该实现暂无对应能力 |
| 追加 | `Storage::append(path, text)` | 该实现暂无对应能力 | 该实现暂无对应能力 |
| 同盘复制 | `Storage::copy(from, to)` | `storage.Copy(r, from, to)` | `storage::copy(from, to).await?` |
| 同盘移动 | `Storage::move(from, to)` | `storage.Move(r, from, to)` | `storage::move_to(from, to).await?` |
| 跨盘复制 | `copyToDisk(disk, path)` | `local.CopyToDisk(r, path, s3, to)` | `local.copy_to_disk(&s3, path).await?` |
| 跨盘移动 | `moveToDisk(disk, path, to)` | `local.MoveToDisk(r, path, s3, to)` | `local.move_to_disk_as(&s3, path, to).await?` |
| 删除 | `Storage::delete(path)` | `storage.Delete(r, path)` | `storage::delete(path).await?` |
| 建目录 | `Storage::makeDirectory(dir)` | `storage.MakeDirectory(r, dir)` | `storage::make_directory(dir).await?` |
| 删目录 | `Storage::deleteDirectory(dir)` | `storage.DeleteDirectory(r, dir)` | `storage::delete_directory(dir).await?` |

跨盘移动先复制，只有复制成功才删除原文件。
PHP 的 `put` 失败时返回 `false`，也可配置 `throw` 让它抛异常。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Storage;

Storage::put('file.jpg', $contents);
Storage::prepend('file.log', 'Prepended Text');
Storage::append('file.log', 'Appended Text');

Storage::copy('old/file.jpg', 'new/file.jpg');
Storage::move('old/file.jpg', 'new/file.jpg');

Storage::disk('local')->copyToDisk('s3', 'reports/report.csv');
Storage::disk('local')->moveToDisk('s3', 'reports/report.csv', 'archive/report.csv');

Storage::delete('file.jpg');
Storage::delete(['file.jpg', 'file2.jpg']);

$files = Storage::files($directory);
$files = Storage::allFiles($directory);
$directories = Storage::directories($directory);
$directories = Storage::allDirectories($directory);
Storage::makeDirectory($directory);
Storage::deleteDirectory($directory);
```

```go [Go]
err := storage.Put(r, "reports/monthly.csv", []byte("name,total\nTaylor,42\n"))

err = storage.Copy(r, "reports/annual.pdf", "archive/annual.pdf")
err = storage.Move(r, "reports/annual.pdf", "archive/annual.pdf")

local := storage.Use("local")
s3 := storage.Use("s3")

err = local.CopyToDisk(r, "reports/annual.pdf", s3, "")
err = local.MoveToDisk(r, "reports/annual.pdf", s3, "archive/annual.pdf")

err = storage.Delete(r, "avatars/1.png")

for path, err := range storage.Files(r, "reports") {
    if err != nil {
        return web.Fail(err)
    }
    _ = path
}

exists, err := storage.DirectoryExists(r, "reports/2026")
err = storage.MakeDirectory(r, "reports/2026")
err = storage.DeleteDirectory(r, "reports/2025")
```

```rust [Rust]
use laravel::storage;
use laravel::stream::TryStreamExt;

storage::put("reports/monthly.csv", "name,total\nTaylor,42\n").await?;

storage::copy("reports/annual.pdf", "archive/annual.pdf").await?;
storage::move_to("reports/annual.pdf", "archive/annual.pdf").await?;

let local = storage::disk("local")?;
let s3 = storage::disk("s3")?;

local.copy_to_disk(&s3, "reports/annual.pdf").await?;
local.move_to_disk_as(&s3, "reports/annual.pdf", "archive/annual.pdf").await?;

storage::delete("avatars/1.png").await?;

let reports: Vec<String> = storage::files("reports")?.try_collect().await?;

storage::make_directory("reports/2026").await?;
storage::delete_directory("reports/2025").await?;
```

:::

来源：[PHP 写入文件](https://laravel.com/php/docs/filesystem#storing-files) · [PHP 删除文件](https://laravel.com/php/docs/filesystem#deleting-files) · [PHP 目录](https://laravel.com/php/docs/filesystem#directories) · [Go 写入文件](https://laravel.com/go/docs/filesystem#storing-files) · [Go 目录](https://laravel.com/go/docs/filesystem#directories) · [Rust 写入文件](https://laravel.com/rust/docs/filesystem#storing-files) · [Rust 目录](https://laravel.com/rust/docs/filesystem#directories)

## 5. 大文件流式处理 {#fs-stream}

`put` 会把整个文件读进内存。
视频与数据库导出这类大文件应该走流式 API。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 自动命名并流式 | `Storage::putFile(dir, file)` | 无对应 API | 无对应 API |
| 指定名字并流式 | `Storage::putFileAs(dir, file, name)` | 无对应 API | 无对应 API |
| 流式写 | 无单独 API | `WriteStream(ctx, path, reader)` | `write_stream(path, chunks).await?` |
| 流式读 | 无单独 API | `ReadStream(ctx, path)` | `read_stream(path).await?` |

PHP 的 `putFile` 接收 `File` 或 `UploadedFile`，自动生成唯一文件名。
Go 与 Rust 把 reader 或 chunk stream 交给 disk 的写方法。

::: code-group

```php [PHP]
<?php

use Illuminate\Http\File;
use Illuminate\Support\Facades\Storage;

$path = Storage::putFile('photos', new File('/path/to/photo'));
$path = Storage::putFileAs('photos', new File('/path/to/photo'), 'photo.jpg');
$path = Storage::putFile('photos', new File('/path/to/photo'), 'public');
```

```go [Go]
func importOrders(ctx context.Context) error {
    export, err := httpclient.EnsureSuccessful().
        Stream(ctx, http.MethodGet, "https://partner.example.com/exports/orders.csv")
    if err != nil {
        return err
    }
    defer export.Body.Close()

    return storage.Use("s3").WriteStream(ctx, "exports/orders.csv", export.Body)
}

file, err := storage.ReadStream(ctx, "exports/orders.csv")
if err != nil {
    return err
}
defer file.Close()

orders := csv.NewReader(file)
```

```rust [Rust]
use laravel::http::client;
use laravel::storage;

let export = client::get("https://partner.example.com/exports/orders.csv")
    .stream()
    .await?;

storage::disk("s3")?
    .write_stream("exports/orders.csv", export.chunks())
    .await?;

let mut file = storage::read_stream("exports/orders.csv").await?;
```

:::

来源：[PHP 自动流式](https://laravel.com/php/docs/filesystem#automatic-streaming) · [Go 流式大文件](https://laravel.com/go/docs/filesystem#streaming-large-files) · [Rust 流式大文件](https://laravel.com/rust/docs/filesystem#streaming-large-files)

## 6. 文件可见性与 URL {#fs-url}

三家都用「公开 URL」与「临时签名 URL」两类入口。
公开 URL 适合头像这类文件。
临时 URL 适合发票这类私有文件。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 公开 URL | `Storage::url(path)` | `disk.URL(r, path)` | `disk.url(path).await?` |
| 临时 URL | `Storage::temporaryUrl(path, expiry)` | `storage.TemporaryURL(r, path, ttl)` | `storage::temporary_url(path, ttl).await?` |
| 直传 URL | `Storage::temporaryUploadUrl(path, expiry)` | `storage.TemporaryUploadURL()` | `storage::temporary_upload_url()` |
| 下载响应 | `Storage::download(path)` | `web.DiskDownload(disk, path, name)` | `storage::download(path)?.name(..)` |
| 内联响应 | 该页未列出 | `web.DiskFile` | `storage::response(path)` |
| 读可见性 | `Storage::getVisibility(path)` | 无对应 API | 无对应 API |
| 设可见性 | `Storage::setVisibility(path, 'public')` | 无对应 API | 无对应 API |

Go 与 Rust 在配置层决定可见性。
Go 用 `Mount` 加 `Public: true`，Rust 用 `.mount()` 加 `.public()`。
私有 bucket 的文件只能走临时 URL，最长 7 天。

::: code-group

```php [PHP]
<?php

use Illuminate\Support\Facades\Storage;

echo asset('storage/file.txt');

$url = Storage::url('file.jpg');
$url = Storage::temporaryUrl('file.jpg', now()->plus(minutes: 5));

['url' => $url, 'headers' => $headers] = Storage::temporaryUploadUrl(
    'file.jpg', now()->plus(minutes: 5)
);

Storage::put('file.jpg', $contents, 'public');
$visibility = Storage::getVisibility('file.jpg');
Storage::setVisibility('file.jpg', 'public');

return Storage::download('file.jpg', 'Invoice.pdf');
```

```go [Go]
link, err := storage.Use("public").URL(r, "avatars/1.png")
if err != nil {
    return web.Fail(err)
}

link, err = storage.TemporaryURL(r, "invoices/1.pdf", 5*time.Minute)
if err != nil {
    return web.Fail(err)
}

upload, err := storage.TemporaryUploadURL(r, "incoming/video.mp4", 5*time.Minute)
if err != nil {
    return web.Fail(err)
}
_ = upload.URL
_ = upload.Method
_ = upload.Header

return web.DiskDownload(storage.From(r), "invoices/1.pdf", "Invoice.pdf")
```

```rust [Rust]
use laravel::prelude::*;
use laravel::storage::{self, FileResponse};

let url = storage::disk("public")?.url("avatars/1.png").await?;

let url = storage::temporary_url("invoices/1.pdf", 5.minutes()).await?;

let upload = storage::temporary_upload_url("incoming/video.mp4", 5.minutes()).await?;

pub async fn invoice(Params(id): Params<u64>) -> laravel::Result<FileResponse> {
    Ok(storage::download(&format!("invoices/{id}.pdf"))?.name("Invoice.pdf"))
}
```

:::

来源：[PHP 文件 URL](https://laravel.com/php/docs/filesystem#file-urls) · [PHP 临时 URL](https://laravel.com/php/docs/filesystem#temporary-urls) · [PHP 可见性](https://laravel.com/php/docs/filesystem#file-visibility) · [Go 文件 URL](https://laravel.com/go/docs/filesystem#file-urls) · [Go 临时 URL](https://laravel.com/go/docs/filesystem#temporary-urls) · [Rust 文件 URL](https://laravel.com/rust/docs/filesystem#file-urls) · [Rust 临时 URL](https://laravel.com/rust/docs/filesystem#temporary-urls)

## 7. 文件上传 {#fs-upload}

上传文件在验证后的 struct 里是一个文件字段。
三家都自动生成随机文件名，并从文件内容推导扩展名。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 上传字段 | `$request->file('avatar')` | `*web.Upload` | `UploadedFile` |
| 随机名存储 | `store(dir, disk)` | `Avatar.Store(r, disk, dir)` | `avatar.store(dir).disk(name).await?` |
| 自定义名 | `storeAs(dir, name, disk)` | `Avatar.StoreAs(r, disk, dir, name)` | `avatar.store_as(dir, name).disk(name).await?` |
| 从内容取扩展名 | `extension()` | `Extension()` | `extension()` |
| 客户端原始名 | `getClientOriginalName()` | `Name` | `client_name` |

不要拿客户端提供的名字当存储文件名。
Go 与 Rust 都指出该值由用户控制，可能覆盖别人的文件。
PHP 文档还提醒这类方法可被篡改。

::: code-group

```php [PHP]
<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;

class UserAvatarController extends Controller
{
    public function update(Request $request): string
    {
        $path = $request->file('avatar')->store('avatars', 's3');

        $path = $request->file('avatar')->storeAs(
            'avatars', $request->user()->id, 's3'
        );

        $file = $request->file('avatar');
        $name = $file->hashName();
        $extension = $file->extension();

        return $path;
    }
}
```

```go [Go]
type UpdateAvatar struct {
    Avatar *web.Upload `json:"avatar"`
}

func Update(r *web.Request) *web.Response {
    form, err := r.Validate[UpdateAvatar]()
    if err != nil {
        return web.Fail(err)
    }

    path, err := form.Avatar.Store(r, storage.Use("public"), "avatars")
    if err != nil {
        return web.Fail(err)
    }
    _ = path

    name := fmt.Sprintf("%d.%s", r.User[models.User]().ID, form.Avatar.Extension())

    if _, err := form.Avatar.StoreAs(r, storage.Use("public"), "avatars", name); err != nil {
        return web.Fail(err)
    }

    return web.Back()
}
```

```rust [Rust]
use laravel::http::UploadedFile;
use laravel::prelude::*;

#[laravel::input]
#[validate(authenticated)]
pub struct UpdateAvatar {
    #[validate(required, image, max_kilobytes(2048))]
    avatar: UploadedFile,
}

pub async fn update(Valid(form): Valid<UpdateAvatar>) -> laravel::Result<Redirect> {
    let path = form.avatar.store("avatars").disk("public").await?;
    _ = path;

    let extension = form.avatar.extension().unwrap_or("png");

    form.avatar
        .store_as("avatars", format!("123.{extension}"))
        .disk("public")
        .await?;

    Ok(Redirect::back())
}
```

:::

来源：[PHP 文件上传](https://laravel.com/php/docs/filesystem#file-uploads) · [Go 文件上传](https://laravel.com/go/docs/filesystem#file-uploads) · [Rust 文件上传](https://laravel.com/rust/docs/filesystem#file-uploads)

## 8. 测试 {#fs-testing}

三家都能把 disk 换成隔离的临时目录。
每个测试互不共享文件。

| | PHP | Go | Rust |
| --- | --- | --- | --- |
| 替换入口 | `Storage::fake('public')` | `laraveltest.FakeDisk("public")` | `storage::fake("public")?` |
| 默认 disk | `Storage::fake()` | `laraveltest.FakeDisk()` | 无对应写法 |
| 断言存在 | `Storage::assertExists(path)` | `client.Disk(name).AssertExists(path)` | `disk.assert_exists(path).await` |
| 断言缺失 | `Storage::assertMissing(path)` | `AssertMissing` | `assert_missing` |
| 断言内容 | `Storage::assertContent(path, text)` | `AssertContents` | `assert_contents` |

faked disk 保留 mount，所以 URL 仍能生成。
Go 与 Rust 的 fake 也覆盖 `s3`。

::: code-group

```php [PHP]
<?php

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

Storage::fake('public');

$file = UploadedFile::fake()->image('avatar.jpg');

$response = $this->post('/avatar', ['avatar' => $file]);

Storage::disk('public')->assertExists('avatars/avatar.jpg');
$response->assertRedirect();
```

```go [Go]
func TestUsersCanUploadAnAvatar(t *testing.T) {
    client := tests.New(t, laraveltest.FakeDisk("public"))
    user := client.Create(factories.User)

    avatar, err := os.ReadFile("testdata/avatar.png")
    if err != nil {
        t.Fatal(err)
    }

    client.ActingAs(&user).Upload("/avatar", nil, webtest.File{
        Field:   "avatar",
        Name:    "avatar.png",
        Content: avatar,
    })

    client.Disk("public").AssertExists(fmt.Sprintf("avatars/%d.png", user.ID))
}
```

```rust [Rust]
use laravel::http::client::Attachment;
use laravel::model::create;
use laravel::storage;
use laravel::testing::prelude::*;

use app::models::User;

#[laravel::test]
async fn users_can_upload_an_avatar(app: Application) -> laravel::Result<()> {
    let disk = storage::fake("public")?;

    let user = create!(User {
        name: "Taylor",
        email: "taylor@laravel.com",
        password: "password",
    })
    .await?;

    app.post("/avatar")
        .acting_as(&user)
        .attach("avatar", Attachment::from_path("tests/fixtures/avatar.png"))
        .await
        .assert_redirect();

    disk.assert_exists(&format!("avatars/{}.png", user.id)).await;

    Ok(())
}
```

:::

来源：[PHP 文件存储测试](https://laravel.com/php/docs/filesystem#testing) · [Go 文件存储测试](https://laravel.com/go/docs/filesystem#testing) · [Rust 文件存储测试](https://laravel.com/rust/docs/filesystem#testing)

## 9. 迁移要点速查 {#fs-migration}

前文已展开的要点，这里只列指针。

| 要点 | 详见 |
| --- | --- |
| 配置从数组换成结构体或 section | [§1](#fs-config) |
| facade 换成包函数加 context 或 await | [§2](#fs-disk) |
| 路径相对 root，非法路径会报错 | [§2](#fs-disk) |
| 读取上限与流式 API | [§3](#fs-read) · [§5](#fs-stream) |
| `mimeType` 不能做安全校验 | [§3](#fs-read) |
| 复制、移动与目录 API 改名 | [§4](#fs-write) |
| 可见性从方法变成配置 | [§6](#fs-url) |
| 上传文件名不要取客户端值 | [§7](#fs-upload) |
| fake disk 的三种写法 | [§8](#fs-testing) |
