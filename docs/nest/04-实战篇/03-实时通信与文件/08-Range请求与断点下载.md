# Range请求与断点下载

大文件上传可以切片，下载也可以。

上传是服务端合并分片，下载反过来：客户端告诉服务端“我要第 0 到第 1048575 个字节”，服务端只返回这一段。

这个请求头叫 `Range`。

客户端每取一段就写进文件，失败只重试当前段。
下一段从断掉的位置继续，这就是断点续传。

![](../../assets/0404-1-range-download.svg)

分片下载和流式下载不是一回事。

| 方式 | 谁决定范围 | 典型响应 | 能不能续传 |
| --- | --- | --- | --- |
| 分片下载 | 客户端发 `Range` | `206 Partial Content` | 能 |
| 流式下载 | 服务端边读边发 | `200 OK` + chunked | 不能 |

分片下载适合视频、安装包和备份文件。
流式下载适合导出文件、日志和实时生成的内容。

浏览器开始下载时，Network 面板能看到 Range 请求和 `206` 响应：

![](../../assets/69-range-01.png)

请求头里是客户端要的字节范围。
响应头里是服务端实际返回的范围，以及文件总大小。

## 先看一次 Range 请求与响应

假设服务器上有个 10 MiB 文件。
客户端只要前 1 MiB：

```http
GET /download/demo.bin HTTP/1.1
Host: localhost:3000
Range: bytes=0-1048575
```

`Range` 的写法是 `bytes=起点-终点`，单位是字节。
这里的终点也包含在返回内容里。

服务端支持时，返回 `206`：

```http
HTTP/1.1 206 Partial Content
Accept-Ranges: bytes
Content-Range: bytes 0-1048575/10485760
Content-Length: 1048576
```

`Accept-Ranges: bytes` 表示服务端接受按字节取范围。
`Content-Range` 说明这一段的起止位置和文件总大小。
`Content-Length` 只算这一段，不是整个文件。

如果服务端不支持 Range，就会返回 `200` 和完整文件。
浏览器没法只保存一段，断点续传就失效了。

请求范围超过文件大小时，服务端返回 `416 Range Not Satisfiable`。
响应里的 `Content-Range: bytes */10485760` 会告诉客户端文件总大小。

## 浏览器什么时候发 Range

普通下载不用自己写前端代码。

浏览器自带的下载管理器会自己发 Range。
用户暂停再继续，或者网络中断后恢复，浏览器都从断点接着下。

只有做自定义下载器时，才需要手动发：

`web/src/download-range.ts`

```ts
export async function downloadRange(
  url: string,
  start: number,
  end: number,
) {
  const response = await fetch(url, {
    headers: {
      Range: `bytes=${start}-${end}`,
    },
  });

  if (response.status !== 206) {
    throw new Error(`expected 206, got ${response.status}`);
  }
  return response.arrayBuffer();
}
```

这段函数只取一段。
真正的下载器还要把每段写进文件、失败重试，最后核对文件大小。

如果只是让用户下载文件，优先用浏览器自带下载器。
它已经处理了暂停、继续、并发和断点恢复。

## 在 Nest 里接住 Range

服务端只返回一段时，下载器会接着请求下一段：

![](../../assets/69-range-02.gif)

每段请求都独立。
某一段失败，只重试这一段，不用重下整个文件。

前端只需要一个接口：`GET /download/:name`。
什么时候带 Range，由浏览器或下载器决定。

先写一个只处理单段 Range 的解析函数：

`download-demo/src/download/range.ts`

```ts
export type ByteRange = {
  start: number;
  end: number;
};

export function parseRange(
  header: string,
  size: number,
): ByteRange | null {
  if (size <= 0) return null;

  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;

  const startText = match[1];
  const endText = match[2];
  if (!startText && !endText) return null;

  if (!startText) {
    const suffixLength = Number(endText);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
      return null;
    }
    return {
      start: Math.max(0, size - suffixLength),
      end: size - 1,
    };
  }

  const start = Number(startText);
  const end = endText ? Number(endText) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
    return null;
  }
  if (start < 0 || start >= size || end < start) {
    return null;
  }

  return {
    start,
    end: Math.min(end, size - 1),
  };
}
```

这个函数支持三种写法：`bytes=0-1023`、`bytes=1024-` 和 `bytes=-1024`。
最后一种表示最后 1024 字节。

多段 Range，例如 `bytes=0-99,200-299`，这里不处理。
遇到不认识的写法就返回 `null`。

然后写下载控制器：

`download-demo/src/download/download.controller.ts`

```ts
import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Req,
  Res,
} from '@nestjs/common';
import type {
  NodeRequest,
  NodeResponse,
} from '@nestjs/platform-node';
import { createReadStream, promises as fs } from 'node:fs';
import { basename, join } from 'node:path';
import { parseRange, type ByteRange } from './range.js';

const FILES_DIR = join(process.cwd(), 'files');

function pipeFile(
  filePath: string,
  response: NodeResponse,
  range?: ByteRange,
) {
  const stream = range
    ? createReadStream(filePath, range)
    : createReadStream(filePath);

  stream.on('error', () => {
    if (!response.headersSent) {
      response.statusCode = 500;
      response.end('Read error');
      return;
    }
    response.destroy();
  });
  stream.pipe(response);
}

@Controller('download')
export class DownloadController {
  @Get(':name')
  async download(
    @Param('name') name: string,
    @Req() request: NodeRequest,
    @Res() response: NodeResponse,
  ) {
    const filePath = join(FILES_DIR, basename(name));
    const stat = await fs.stat(filePath).catch(() => null);
    if (!stat?.isFile()) {
      throw new NotFoundException('file not found');
    }

    response.setHeader('Accept-Ranges', 'bytes');
    response.setHeader('Content-Type', 'application/octet-stream');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(name)}"`,
    );

    const rangeHeader = request.headers.range;
    if (!rangeHeader) {
      response.setHeader('Content-Length', stat.size);
      pipeFile(filePath, response);
      return;
    }

    const range = parseRange(rangeHeader, stat.size);
    if (!range) {
      response.statusCode = 416;
      response.setHeader('Content-Range', `bytes */${stat.size}`);
      response.end();
      return;
    }

    response.statusCode = 206;
    response.setHeader(
      'Content-Range',
      `bytes ${range.start}-${range.end}/${stat.size}`,
    );
    response.setHeader(
      'Content-Length',
      range.end - range.start + 1,
    );
    pipeFile(filePath, response, range);
  }
}
```

`basename()` 去掉路径里的目录，避免 `../` 跳出 `files/`。
有 Range 时返回 `206`，没有 Range 时返回完整文件，范围越界时返回 `416`。

把控制器注册到模块：

`download-demo/src/download/download.module.ts`

```ts
import { Module } from '@nestjs/common';
import { DownloadController } from './download.controller.js';

@Module({
  controllers: [DownloadController],
})
export class DownloadModule {}
```

这个模块只注册下载控制器。
再把 `DownloadModule` 加进 `AppModule` 的 `imports`，接口才会生效。

准备一个 10 MiB 文件：

```bash
mkdir -p download-demo/files
head -c 10485760 /dev/urandom > download-demo/files/demo.bin
```

`head -c` 从系统随机设备读取 10 MiB，文件名固定为 `demo.bin`。

启动服务后，先请求完整文件：

```bash
curl -sD - -o /dev/null \
  http://localhost:3000/download/demo.bin
```

完整下载返回 200 和文件总长度：

```text
HTTP/1.1 200 OK
Accept-Ranges: bytes
Content-Length: 10485760
```

再请求前 16 个字节：

```bash
curl -sD - -o /tmp/part.bin \
  -H 'Range: bytes=0-15' \
  http://localhost:3000/download/demo.bin
```

分段请求返回 206 和这一段的范围：

```text
HTTP/1.1 206 Partial Content
Accept-Ranges: bytes
Content-Range: bytes 0-15/10485760
Content-Length: 16
```

`/tmp/part.bin` 应该正好 16 字节。
可以用 `wc -c /tmp/part.bin` 检查。

再试一个超出文件大小的范围：

```bash
curl -sD - -o /dev/null \
  -H 'Range: bytes=99999999-' \
  http://localhost:3000/download/demo.bin
```

越界范围返回 416 和文件总大小：

```text
HTTP/1.1 416 Range Not Satisfiable
Content-Range: bytes */10485760
```

客户端带着 Range 来，Nest 只读请求的这一段，这就是分片下载。

## Range 写法的边界

`Range` 支持 `bytes=起点-终点`、`bytes=起点-` 和 `bytes=-后缀长度` 三种常用形式。
终点包含在返回内容中，终点超出文件长度时按文件末尾截断。

一个请求可以写多段，例如 `bytes=0-99,200-299`。
示例解析函数只接受单段，遇到多段就返回 `null`，控制器返回 416。
真实项目如果不需要多段，应在 API 文档中写清楚只支持单段，不要悄悄返回不完整的内容。

`Accept-Ranges: bytes` 表示服务端支持字节范围。
没有 Range 头时返回 200 和完整文件；带合法范围返回 206 和这一段；范围越界、起点大于终点或语法无效时返回 416，并给出 `Content-Range: bytes */总长度`。

## If-Range 与 ETag

文件没有变化时才能续传旧范围。
客户端第一次下载会得到 ETag，续传时带 `If-Range: <etag>`；服务端比较 ETag，匹配才返回这一段，不匹配则返回 200 和完整新文件。

ETag 用文件版本或内容哈希生成，不能用修改时间秒数糊弄。
文件上传后如果被覆盖，旧 ETag 应该失效；否则客户端会把旧分片和新内容拼在一起。

若文件大小或内容在两次请求之间变化，Range 边界必须按新文件重新判断。
`Content-Range` 里的总长度也要使用当前实际大小，不能使用数据库里过期的 `size`。

## 缓存头与下载头

`Cache-Control` 控制浏览器和代理缓存。
私有附件应使用 `Cache-Control: private, no-store` 或短期 `private`，不能给公共代理缓存。
公开静态资源才使用长期缓存和内容哈希文件名。

`Content-Disposition` 决定浏览器以内联展示还是作为附件下载。
默认用 `attachment`，文件名同时提供 ASCII 回退和 UTF-8 编码。
中文文件名可写成：

```http
Content-Disposition: attachment; filename="room.png"; filename*=UTF-8''%E4%BC%9A%E8%AE%AE%E5%AE%A4.png
```

用户上传的 HTML、SVG 即使改名成图片，也可能携带脚本。
下载时设置 `X-Content-Type-Options: nosniff`，避免浏览器按同源页面解析。

## 下载之前先检查归属

下载接口不能只凭 URL 返回文件。
先按文件 ID 查附件记录，再确认当前用户是附件所有者、会议室成员或管理员，最后才打开文件流。

ID 不存在返回 404；记录存在但当前用户没有权限返回 403。
把这两个结果分开，前端才知道是链接写错还是无权访问。
文件名只用于展示，不能用客户端传入的 `:name` 直接拼磁盘路径。

私有文件的对象存储地址要在校验权限之后签名，不能因为知道对象 key 就返回下载地址。
签名 URL 有效期要短，敏感文件要能随权限变化撤销。

## 真实项目把 Range 交给对象存储

本地文件下载适合学习，也适合小文件。

视频、安装包和备份文件可能有几十 GB。
让 Nest 转发 10 GB，API 的出口带宽也会跟着传 10 GB。
下载并发一高，普通接口先变慢。

真实项目把文件字节交给对象存储或 CDN，Nest 只做鉴权和签名：

1. 浏览器请求 `GET /files/:id/download-url`。
2. Nest 查权限，确认当前用户能读这个文件。
3. Nest 生成一个 5 到 10 分钟有效的 URL。
4. 浏览器直接向对象存储或 CDN 请求文件。
5. 对象存储或 CDN 处理 Range，Nest 不转发字节。

私有文件不要公开 bucket，只开放短期签名地址。
Nest 仍然要校验权限，不能只看文件 id 就签名。

下一节换另一个方向：客户端不指定范围，服务端读一块发一块。

## 本章小结

分片下载由客户端发送 `Range` 选择字节范围。
服务端支持时返回 206、`Content-Range` 和这一段长度；完整下载返回 200，越界或格式错误返回 416。

断点续传还要配合 ETag 与 `If-Range`，避免文件更新后用旧范围拼接错内容。
下载前先校验登录和资源归属，文件名不能直接拼路径，私有文件不要公开 bucket。

对象存储或 CDN 能处理大文件 Range 时，Nest 只做鉴权并生成短期签名 URL。
下一章讲不指定 Range、由服务端边读边发的流式下载。

## 参考链接

- [MDN Range](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Range)
- [MDN 206 Partial Content](https://developer.mozilla.org/en-US/docs/Web/HTTP/Status/206)
- [MDN 416 Range Not Satisfiable](https://developer.mozilla.org/en-US/docs/Web/HTTP/Status/416)
- [MDN If-Range](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/If-Range)
- [MDN Cache-Control](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Cache-Control)
- [RFC 9110 Range Requests](https://www.rfc-editor.org/rfc/rfc9110#name-range-requests)
- [Nest 文件上传与流式响应](https://docs.nestjs.com/http/file-upload)

---

← [第 108 章 大文件分片上传](./07-大文件分片上传.md) · [返回教程目录](../../README.md) · [第 110 章 大文件流式下载](./09-流式下载、慢客户端与背压.md) →
