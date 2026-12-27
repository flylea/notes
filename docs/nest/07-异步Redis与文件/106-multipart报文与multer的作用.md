# 第 106 章 multipart 报文与 multer 的作用

前端选了一张图，最直接的写法是把它塞进 JSON：

`web/src/upload-json.ts`

```ts
export async function uploadAsJson(file: File) {
  const response = await fetch('http://localhost:3000/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file }),
  });

  if (!response.ok) {
    throw new Error(`upload failed: ${response.status}`);
  }
  return response.json();
}
```

这段代码把 `File` 交给 `JSON.stringify`。
浏览器找不到文件内容的普通字段，只会序列化成一个空对象。
服务端收到 `{"file":{}}`，文件名、大小和字节都不在里面。

JSON 只能装文本、数字、布尔值、数组和对象，装不下二进制文件。

文件上传要用另一种格式，叫 `multipart/form-data`。
它把一次请求拆成多个段，普通字段放文本，文件字段放原始字节。

![](../assets/0401-1-upload-pipeline.svg)

在 DevTools 的 Network 面板里，上传请求的 body 就是多个 boundary 分开的段：

![](../assets/66-multipart-01.png)

boundary 是一串随机分隔符。
它也在请求头 `Content-Type` 里出现：

![](../assets/66-multipart-02.png)

## Nest 用一个拦截器接住文件

先创建一个 Nest 12 项目：

```bash
pnpm dlx @nestjs/cli@12 new upload-demo \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

这条命令创建一个 Nest 12 项目。
后面的验证都用命令和接口结果完成。

在 `AppController` 里加一个上传路由：

`upload-demo/src/app.controller.ts`

```ts
import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-node';

type UploadedFileInfo = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer?: Buffer;
  path?: string;
};

@Controller('upload')
export class AppController {
  @Post()
  @UseInterceptors(FileInterceptor('file', { dest: 'uploads' }))
  upload(
    @UploadedFile() file: UploadedFileInfo | undefined,
    @Body('caption') caption: string | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('file is required');
    }

    return {
      name: file.originalname,
      type: file.mimetype,
      size: file.size,
      caption,
    };
  }
}
```

这段控制器用 `FileInterceptor('file')` 解析 `file` 字段，再用 `@UploadedFile()` 把文件对象传给方法。
`caption` 是普通文本字段，仍由 `@Body()` 读取。

`file` 对象里常用的字段有：

- `originalname`：用户电脑上的文件名。
- `mimetype`：浏览器声明的文件类型。
- `size`：字节数。
- `path`：文件写到的磁盘路径。
  这里用 `dest` 指定了 `uploads` 目录。

启动服务：

```bash
cd upload-demo
pnpm start:dev
```

终端出现 `Nest application successfully started` 后，准备一个文本文件：

```bash
printf 'hello upload' > notes.txt
curl -i -X POST http://localhost:3000/upload \
  -F 'file=@notes.txt;type=text/plain' \
  -F 'caption=周会纪要'
```

接口会返回文件摘要和文本字段：

```text
HTTP/1.1 201 Created
{"name":"notes.txt","type":"text/plain","size":12,"caption":"周会纪要"}
```

`-F` 让 curl 按 `multipart/form-data` 发请求。
`file=@notes.txt` 里的 `@` 表示读取文件内容；只写 `file=notes.txt`，发过去的是普通字符串。

服务端收到文件后，`uploads` 目录里会多出一个随机命名的文件：

![](../assets/66-multipart-03.png)

不传 `dest` 时，`FileInterceptor` 默认把文件放在内存里，文件对象会多出 `buffer` 字段。
小文件可以这样用，大文件会把内存顶高。

`originalname` 和 `mimetype` 都由客户端提供。
它们可以用于展示和初步判断，不能直接作为文件真实类型、存储路径或访问控制的依据。

`FileInterceptor` 不是 Nest 自己写的一套 multipart 解析器。
它把 multer 接到路由上：multer 按 boundary 拆 part，把普通字段写进 `req.body`，把文件写进内存或磁盘，Nest 再用 `@UploadedFile()` 取出解析结果。

本书固定使用 `NodeAdapter`，所以文件拦截器和 `MulterModule` 都从 `@nestjs/platform-node` 导入。
它们和 Express 适配器中的同名接口一样，底层都是 multer。

## 前端用 FormData 发同一种请求

浏览器里不用手写 boundary。
把文件放进 `FormData`，浏览器会自动生成请求头：

`web/src/upload-form.ts`

```ts
export async function uploadForm(file: File, caption: string) {
  const form = new FormData();
  form.append('file', file);
  form.append('caption', caption);

  const response = await fetch('http://localhost:3000/upload', {
    method: 'POST',
    body: form,
  });

  if (!response.ok) {
    throw new Error(`upload failed: ${response.status}`);
  }
  return response.json();
}
```

这段代码只设置 `body: form`，不设置 `Content-Type`。
浏览器会补上 `multipart/form-data; boundary=...`。
手写 `Content-Type` 很容易漏掉 boundary，服务端就切不开请求体。

前端和后端不在同一个端口时，还要开 CORS。
下一节把这件事接到 `main.ts`。

字段名也要前后端一致。
后端写 `FileInterceptor('file')`，前端就要 `form.append('file', file)`。
写成 `avatar`，`@UploadedFile()` 会拿到 `undefined`。

## multipart 报文长什么样

一次带文件和文本字段的请求，可以简化成下面这样：

```text
--boundary
Content-Disposition: form-data; name="file"; filename="notes.txt"
Content-Type: text/plain

hello upload
--boundary
Content-Disposition: form-data; name="caption"

周会纪要
--boundary--
```

`--boundary` 是每段的开头。
文件段的头后面有一个空行，空行之后才是文件字节。
最后一行 `--boundary--` 表示请求结束。

## 解析 multipart 时还要处理什么

multipart 请求不是按 `boundary` 简单切两刀。
解析器要找到每条边界，解析 `Content-Disposition` 里的字段名和文件名，处理引号转义，限制 part 数量，把文件部分交给临时存储或内存，再把普通字段放进 `req.body`。

字段顺序、文件名编码和重复字段名都会影响解析。
例如同一个字段 `file` 出现两次，`FileInterceptor` 只接一个文件；需要多个文件时，要换用对应的多文件拦截器并设置数量上限。

这些步骤由 multer 完成，Nest 的文件拦截器只是把 multer 接到某个路由上。
multer 只处理 `multipart/form-data`，JSON 或普通文本请求不会产生 `file` 对象。

## 上传限制至少放在三层

只在 Controller 里写 `if (file.size > ...)` 太晚。
请求到达方法时，文件可能已经完整进入内存或磁盘，进程内存和磁盘容量已经被占用。

上传限制从外到内至少有三层。
Nginx 的 `client_max_body_size` 控制代理层请求体，Nest 的 multer `limits.fileSize` 在解析阶段终止超限文件，业务层再限制文件数、并发上传数和存储配额。

每一层的上限要协调。
`limits.fileSize` 触发的是 413，`limits.files`、`limits.parts` 等限制触发的是 400。
把最外层放在代理，内层留给应用，失败时更容易定位。

## 为什么不把文件转成 Base64

把文件转成 Base64，确实能塞进 JSON。
小图标偶尔这么干，大文件不合适。

Base64 会让体积增加约三分之一。
浏览器编码一次，服务端解码一次，两边都要多占一份内存。
文件越大，额外开销越明显。

multipart 直接把原始字节放进文件段，不需要 Base64。

## 文件名不能直接拿来拼路径

`originalname` 由客户端提供，可以写成 `../../etc/passwd`。
服务端如果直接把它拼到上传目录后面，文件可能写到目录外。

生产里要由服务端生成文件名，扩展名按白名单决定。
`mimetype` 也不能全信，它只是浏览器声明的值。

下一节把上传接口接到真实项目里，讲单文件、多文件、字段限制和校验，再说明文件最终应该存到哪里。

## 本章小结

浏览器用 `multipart/form-data` 上传文件，普通字段和文件字节按 boundary 分段传输。
Nest 通过基于 multer 的文件拦截器解析这些分段，再用 `@UploadedFile()` 取出文件对象。

`dest` 会把文件写到磁盘，不配置时文件默认进入内存。
原文件名、MIME 和大小都不能只信客户端；解析阶段先限制大小与数量，业务代码再校验内容和决定存储位置。

下一章会把单文件、多文件、多字段、`NoFilesInterceptor`、自定义存储和校验逐项跑通。

## 参考链接

- [Nest 文件上传与流式响应](https://docs.nestjs.com/http/file-upload)
- [MDN FormData](https://developer.mozilla.org/zh-CN/docs/Web/API/FormData)
- [MDN multipart/form-data](https://developer.mozilla.org/zh-CN/docs/Web/HTTP/Methods/POST)
- [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)

---

← [第 105 章 Redis Streams、消费者组与可靠任务队列](105-RedisStreams与可靠任务.md) · [返回教程目录](../README.md) · [第 107 章 Nest 如何使用 multer 实现文件上传](107-Nest如何使用multer实现文件上传.md) →
