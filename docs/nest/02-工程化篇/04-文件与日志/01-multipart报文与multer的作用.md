# 04.01 multipart 报文与 multer 的作用

会议室项目需要一个上传会议附件的接口。先看最终效果：

```bash
$ curl -i -X POST http://localhost:3000/uploads \
  -F "file=@notes.txt" \
  -F "caption=周会纪要"
```

【预期输出】

```json
{
  "id": "file_01",
  "name": "notes.txt",
  "size": 128,
  "caption": "周会纪要"
}
```

请求里同时有文件和一个普通字段。浏览器不会把文件塞进 JSON，而是用 `multipart/form-data` 把多个部分打包。

![图 04.01-1 一次上传请求经过解析、限额、类型检查、落盘和内容校验](../../assets/0401-1-upload-pipeline.svg)

> **图 04.01-1** body parser 不处理 `multipart/form-data`，multer 边读边切出文件和普通字段，再交给后续校验与业务代码。

## 为什么不能直接用 JSON

JSON 只适合文本和可序列化的值。文件是二进制字节，直接转成 Base64 会让体积变大，还要在服务端再解码。

`multipart/form-data` 把每个字段和文件分成独立的段，每段有自己的头部和内容：

```text
--boundary
Content-Disposition: form-data; name="file"; filename="notes.txt"
Content-Type: text/plain

...文件字节...
--boundary
Content-Disposition: form-data; name="caption"

周会纪要
--boundary--
```

`boundary` 是分隔符。服务端按它拆段，再从 `Content-Disposition` 里读字段名和文件名。

## Nest 怎么接住文件

Nest 的 `FileInterceptor` 把 multer 包成拦截器，在 handler 之前解析 multipart：


```ts
@Post('uploads')
@UseInterceptors(FileInterceptor('file'))
upload(
  @UploadedFile() file: UploadedFile,
  @Body('caption') caption: string,
) {
  return this.uploads.save(file, caption);
}
```

`FileInterceptor('file')` 只接收字段名 `file` 的那一段。前端如果把字段名写成 `avatar`，`@UploadedFile()` 会是 `undefined`。

`@Body('caption')` 取普通文本字段。文件和文本字段在同一次 multipart 请求里，但由不同装饰器取。

## 文件不是普通对象

上传文件至少有三层信息：

1. 文件内容：字节
2. 文件元数据：原始文件名、MIME、大小
3. 业务字段：这份文件属于哪个预订、谁上传的、用途是什么

只存文件内容，后面无法按业务查询；只存元数据，文件本身丢了。数据库存元数据和路径，文件内容存磁盘或对象存储。

文件名不要直接信任。客户端可以传 `../../etc/passwd`，也可以传一个伪装成图片的可执行文件。最终文件名由服务端生成，扩展名按允许的类型白名单决定。

## 用 curl 看一次请求

不带文件时：

```bash
$ curl -i -X POST http://localhost:3000/uploads \
  -F "caption=周会纪要"
```

【预期输出】

```text
HTTP/1.1 422 Unprocessable Entity
```

`FileInterceptor` 没有收到 `file` 字段，`@UploadedFile()` 是 `undefined`。这是 multipart 里缺少指定字段，和 JSON 解析无关。

字段名写错时也是一样：

```bash
$ curl -i -X POST http://localhost:3000/uploads \
  -F "avatar=@notes.txt"
```

【预期输出】同样拿不到文件。先核对前端字段名和 `FileInterceptor` 的参数，不要先改存储逻辑。

## 顺序和边界

`FileInterceptor` 在管道之前执行。它先把 multipart 解开，`@UploadedFile()` 上的 `ParseFilePipe` 才有文件可校验。

大文件不要一次读进内存。小文件可以用内存存储，大文件直接写临时文件，再按分片或流式上传处理。

生产环境还要限制大小、类型和数量。只检查扩展名不够，MIME 声明也只是客户端提供的线索。真正的类型判断要读文件头，或者交给对象存储的安全扫描。

## 你现在能做什么

- 用 `curl -F` 发出一个 multipart 请求
- 说清文件字段和普通字段的区别
- 用 `FileInterceptor` 和 `@UploadedFile()` 接住文件
- 知道文件名、类型和大小都要在服务端校验

下一节把这段最小上传接到 Nest 模块里，处理存储位置和失败恢复。

<!-- chapter-nav:start -->
---

← [03.13 业务错误码](../../01-入门篇/03-请求链路/13-业务错误码.md) · [返回教程目录](../../README.md) · [04.02 Nest 如何使用 multer 实现文件上传](02-Nest如何使用multer实现文件上传.md) →
<!-- chapter-nav:end -->
