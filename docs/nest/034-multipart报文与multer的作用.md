# 04.01 multipart 报文与 multer 的作用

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

这段代码把 `File` 交给 `JSON.stringify`。浏览器找不到文件内容的普通字段，只会序列化成一个空对象。服务端收到 `{"file":{}}`，文件名、大小和字节都不在里面。

JSON 只能装文本、数字、布尔值、数组和对象，装不下二进制文件。

文件上传要用另一种格式，叫 `multipart/form-data`。它把一次请求拆成多个段，普通字段放文本，文件字段放原始字节。

![](./assets/0401-1-upload-pipeline.svg)

在 DevTools 的 Network 面板里，上传请求的 body 就是多个 boundary 分开的段：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4081f20c201849e3ac9a2e27e4e461dc~tplv-k3u1fbpfcp-watermark.image?)

boundary 是一串随机分隔符。它也在请求头 `Content-Type` 里出现：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/76cefb7b228543e29e1702c2ac70044f~tplv-k3u1fbpfcp-watermark.image?)

## Nest 用一个拦截器接住文件

新建项目：

```bash
pnpm dlx @nestjs/cli@12 new upload-demo \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

这条命令创建一个 Nest 12 项目。后面的验证都用命令和接口结果完成。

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

这段控制器用 `FileInterceptor('file')` 解析 `file` 字段，再用 `@UploadedFile()` 把文件对象传给方法。`caption` 是普通文本字段，仍由 `@Body()` 读取。

`file` 对象里常用的字段有：

- `originalname`：用户电脑上的文件名。
- `mimetype`：浏览器声明的文件类型。
- `size`：字节数。
- `path`：文件写到的磁盘路径。这里用 `dest` 指定了 `uploads` 目录。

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

【预期输出】

```text
HTTP/1.1 201 Created
{"name":"notes.txt","type":"text/plain","size":12,"caption":"周会纪要"}
```

`-F` 让 curl 按 `multipart/form-data` 发请求。`file=@notes.txt` 里的 `@` 表示读取文件内容；只写 `file=notes.txt`，发过去的是普通字符串。

服务端收到文件后，`uploads` 目录里会多出一个随机命名的文件：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f7c34f46db274df6bc550055de2135ae~tplv-k3u1fbpfcp-watermark.image?)

不传 `dest` 时，`FileInterceptor` 默认把文件放在内存里，文件对象会多出 `buffer` 字段。小文件可以这样用，大文件会把内存顶高。

## 前端用 FormData 发同一种请求

浏览器里不用手写 boundary。把文件放进 `FormData`，浏览器会自动生成请求头：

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

这段代码只设置 `body: form`，不设置 `Content-Type`。浏览器会补上 `multipart/form-data; boundary=...`。手写 `Content-Type` 很容易漏掉 boundary，服务端就切不开请求体。

前端和后端不在同一个端口时，还要开 CORS。下一节把这件事接到 `main.ts`。

字段名也要前后端一致。后端写 `FileInterceptor('file')`，前端就要 `form.append('file', file)`。写成 `avatar`，`@UploadedFile()` 会拿到 `undefined`。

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

`--boundary` 是每段的开头。文件段的头后面有一个空行，空行之后才是文件字节。最后一行 `--boundary--` 表示请求结束。

## 为什么不把文件转成 Base64

把文件转成 Base64，确实能塞进 JSON。小图标偶尔这么干，大文件不合适。

Base64 会让体积增加约三分之一。浏览器编码一次，服务端解码一次，两边都要多占一份内存。文件越大，额外开销越明显。

multipart 直接把原始字节放进文件段，不需要 Base64。

## 文件名不能直接拿来拼路径

`originalname` 由客户端提供，可以写成 `../../etc/passwd`。服务端如果直接把它拼到上传目录后面，文件可能写到目录外。

生产里要由服务端生成文件名，扩展名按白名单决定。`mimetype` 也不能全信，它只是浏览器声明的值。

下一节把上传接口接到真实项目里，讲单文件、多文件、字段限制和校验，再说明文件最终应该存到哪里。

## 参考链接

- [Nest 文件上传](https://docs.nestjs.com/http/file-upload)
- [MDN FormData](https://developer.mozilla.org/zh-CN/docs/Web/API/FormData)
- [MDN multipart/form-data](https://developer.mozilla.org/zh-CN/docs/Web/HTTP/Methods/POST)

<!-- chapter-nav:start -->
---

← [03.18 业务错误码](./033-业务错误码.md) · [返回教程目录](./README.md) · [04.02 Nest 如何使用 multer 实现文件上传](./035-Nest如何使用multer实现文件上传.md) →
<!-- chapter-nav:end -->
