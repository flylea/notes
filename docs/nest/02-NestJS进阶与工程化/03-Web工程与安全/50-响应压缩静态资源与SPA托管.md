# 第 50 章 响应压缩、静态资源与 SPA 托管

接口返回的 JSON、前端构建出的 JavaScript 和 CSS 都是文本。

浏览器在请求头里发送 `Accept-Encoding: gzip, br`，告诉服务端它能解压哪些格式。服务端压缩正文后返回 `Content-Encoding: gzip` 或 `br`，浏览器自动解压。

文本资源压缩后往往只剩原来的三分之一左右，但压缩要消耗 CPU，而且不是所有响应都适合压缩。浏览器请求经过哪一层、由谁负责压缩和静态文件，是本章要解决的问题。

![Nginx 请求处理流程](../../assets/1008-1-nginx-request-flow.png)

*图 50-1：静态资源、响应过滤、限流和上游转发通常由反向代理统一处理（公开资料示意图）。*

## 压缩解决什么问题

压缩减少网络传输字节数，适合 JSON、HTML、CSS、JavaScript、纯文本和 SVG。

图片、视频、音频、压缩包本身已经是压缩格式，再次 gzip 可能几乎没有收益，还会浪费 CPU。响应体太小时，压缩头和字典的成本可能超过节省的字节数。

压缩协商由三个 HTTP 头完成：

| 头 | 来源 | 含义 |
| --- | --- | --- |
| `Accept-Encoding` | 客户端 | 能接受哪些编码，如 `gzip, br` |
| `Content-Encoding` | 服务端 | 实际使用的编码 |
| `Vary: Accept-Encoding` | 服务端缓存 | 不同编码的响应不能混用同一缓存 |

如果中间有缓存，没有 `Vary` 可能把 Brotli 版本交给只支持 gzip 的客户端。`compression` 中间件会处理这部分，但自己手写压缩时要记得。

## 放在 Nginx 还是应用里

生产环境的高流量服务，优先把压缩交给 Nginx：

- Nginx 更靠近客户端，静态文件也能统一压缩。
- App 实例只需要处理业务，释放 Node.js 事件循环。
- 反向代理可以统一设置 gzip、缓存和 MIME 类型。

应用层压缩适合开发环境、单机小服务，或没有可控反向代理的场景。

两边同时开启并不一定报错，但会重复判断并消耗资源。上线时确认只保留一层主要压缩。

| 位置 | 优点 | 职责边界 |
| --- | --- | --- |
| Nginx | 统一入口、适合高流量、支持静态文件 | 要正确传 `Content-Type` 和 `Vary` |
| NestJS `compression` | 开发方便、无需额外配置 | 占用 Node.js CPU，不适合大量静态文件 |
| Fastify `@fastify/compress` | Fastify 原生插件 | 本教程使用 NodeAdapter，不采用 |

![Nginx 与 NestJS 分工](../../assets/30-nginx-flow.png)

*图 50-2：浏览器访问 Nginx，Nginx 托管静态资源并把 `/api` 转发到 NestJS（本教程自绘）。*

## 在 NestJS 中启用压缩

安装中间件和类型：

```bash
pnpm add compression
pnpm add -D @types/compression
```

NodeAdapter 兼容常见 Express 中间件，`compression` 可以直接通过 `app.use()` 注册：

```ts
// src/main.ts
import compression from 'compression';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());

app.use(
  compression({
    threshold: 1024,
    level: 6,
  }),
);

await app.listen(Number(process.env.PORT ?? 3000));
```

`app.use()` 把中间件挂到应用入口。要在 `app.init()` 或 `app.listen()` 前注册，否则请求可能先进入路由，绕开压缩。

常用参数：

| 参数 | 作用 | 建议 |
| --- | --- | --- |
| `threshold` | 小于多少字节不压缩 | 默认 1 KB 左右，按资源大小调整 |
| `level` | zlib 压缩等级 | 6 是常见平衡；数值越大越慢 |
| `windowBits` | 压缩窗口大小 | 影响压缩率与内存，通常不改 |
| `strategy` | 压缩策略 | 一般保持默认 |
| `filter` | 自定义是否压缩某个响应 | 需要按 MIME 判断时使用 |
| `brotli` | Brotli 参数 | 新客户端支持 Brotli，但成本更高 |

`compression` 会读取 `Accept-Encoding` 决定是否压缩，并跳过图片、视频和已压缩内容。不要在业务 Controller 里手动设置 `Content-Encoding`，否则中间件会误以为响应已经压缩。

检查是否生效时用 `curl` 看响应头：

```bash
curl -H 'Accept-Encoding: gzip' -I http://localhost:3000/api/rooms
```

观察 `Content-Encoding`、`Content-Type` 和 `Vary`。如果 `Content-Encoding` 没有出现，先检查响应体是否小于 `threshold`，以及类型是否在可压缩 MIME 列表中。

## 静态资源的两种托管方式

前端构建产物通常是 `dist/` 下的 `index.html`、带哈希的 JS/CSS 和图片。

生产环境的推荐方式是 Nginx 直接托管 `dist`：

```nginx
server {
    listen 443 ssl;
    server_name <domain>;

    root /srv/meeting-web/dist;
    index index.html;

    location /api/ {
        proxy_pass http://api:3000;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

`root` 指向构建产物，`try_files` 先找真实文件，找不到再交给 `index.html`。这解决单页应用刷新子路由时的 404，同时 `/api/` 仍然反向代理给 NestJS。

小项目或开发环境可以让 NestJS 托管前端：

```bash
pnpm add @nestjs/serve-static
```

```ts
// src/app.module.ts
import { Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'node:path';
import { ApiModule } from './api/api.module.js';

@Module({
  imports: [
    ServeStaticModule.forRoot({
      rootPath: join(import.meta.dirname, '..', 'client'),
    }),
    ApiModule,
  ],
})
export class AppModule {}
```

`rootPath` 是构建产物目录。默认情况下，`ServeStaticModule` 的 `renderPath` 匹配所有路径，未命中 Controller 的请求会回退到 `index.html`；已经声明的 Nest Controller 路由仍然优先。

需要把静态页挂在子路径时用 `serveRoot`：

```ts
ServeStaticModule.forRoot({
  rootPath: join(import.meta.dirname, '..', 'client'),
  serveRoot: '/admin',
});
```

需要排除 API 或其他路径时用 `exclude`。但 API 已经由 Controller 匹配，通常不必为了“防止冲突”添加复杂正则。正则写错可能让真正的静态资源也被排除。

## 缓存：带哈希文件与 index.html

Vite 等构建工具会给 JS/CSS 文件名加内容哈希，例如 `app.a1b2c3.js`。内容变了文件名就变，所以可以长期强缓存：

```nginx
location /assets/ {
    expires 1y;
    add_header Cache-Control "public, max-age=31536000, immutable";
    try_files $uri =404;
}
```

缓存规则的重点是：

- 带内容哈希的 `/assets/*` 可以长期缓存。
- `index.html` 不能强缓存；它决定浏览器加载哪些新文件，刷新时需要拿到最新版本。
- 带登录信息的 API 响应使用 `Cache-Control: private, no-store`，不要放进公共缓存。

Nginx 中常用：

```nginx
location = /index.html {
    add_header Cache-Control "no-cache";
}
```

`no-cache` 不是“不缓存”，而是“使用前必须向服务端验证”。配合 ETag，可以在没有变化时减少传输，在发版后及时拿到新入口。

如果使用 `ServeStaticModule`，可以通过 `serveStaticOptions.setHeaders` 设置缓存头：

```ts
ServeStaticModule.forRoot({
  rootPath: join(import.meta.dirname, '..', 'client'),
  serveStaticOptions: {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache');
        return;
      }
      if (filePath.includes('/assets/')) {
        res.setHeader(
          'Cache-Control',
          'public, max-age=31536000, immutable',
        );
      }
    },
  },
});
```

这个回调在每次返回静态文件时执行，按路径区分入口文件和带哈希资源。`res` 支持 setHeader；不要把认证 token 写进缓存键。

## 常见压缩与静态托管错误

- 压缩后依然存在 `Content-Length` 冲突：让中间件自动处理长度，禁止手动写死。
- `Content-Encoding` 出现了两次：Nginx 和 NestJS 同时压缩，或者应用重复注册中间件。
- 页面刷新 404：Nginx 缺少 `try_files`，或网关没有把所有前端路由交给 SPA 入口。
- JS 加载到旧版本：`index.html` 被强缓存，用户还在引用旧文件名。
- 接口响应被公共缓存：响应包含用户数据却没有 `private` 或 `Vary: Authorization`。
- 图片压缩后更大：图片已经是二进制压缩格式，压缩中间件不应再处理它。
- 源地图暴露源码：构建时关闭 `sourceMap`，或确认 `.map` 不会被静态目录公开。

## 静态资源和 NestJS 参数速查

| 需求 | 配置 | 说明 |
| --- | --- | --- |
| 启用压缩 | `app.use(compression(...))` | 注册在监听前 |
| 设置压缩阈值 | `threshold` | 小响应直接发送 |
| 选择静态产物目录 | `rootPath` | 指向 `dist`/`client` |
| 挂到子路径 | `serveRoot` | 例如 `/admin` |
| 排除路径 | `exclude` | 只在确有必要时使用 |
| 设置缓存头 | `serveStaticOptions.setHeaders` | 区分 `index.html` 与资源 |
| 生产反向代理 | Nginx `location` + `try_files` | 主机/容器网络章节展开 |

## 在会议室项目中的位置

生产拓扑是：浏览器访问 Nginx，Nginx 提供前端 `dist` 和压缩，`/api/*` 转发到 NestJS；NestJS 专注业务和 JSON 响应。

开发时 Vite dev server 提供热更新，API 代理到 `http://localhost:3000`。开发环境和生产环境的入口不同，接口路径要保持一致，避免把 `/api` 写死在 Service 或数据库里。

静态目录不存在时，先检查构建产物是否被复制到镜像，再检查 `rootPath` 是否相对于运行文件而不是源码文件。上线前用 `curl -I` 观察 `Content-Encoding`、`Cache-Control` 和 `Vary`，不用凭感觉判断压缩是否生效。

## 一个完整的 Nginx 静态托管配置

下面配置把静态页面、缓存和 API 转发放在同一个虚拟主机中：

```nginx
server {
    listen 80;
    server_name <domain>;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name <domain>;

    ssl_certificate /etc/letsencrypt/live/<domain>/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/<domain>/privkey.pem;

    root /srv/meeting-web/dist;
    index index.html;

    gzip on;
    gzip_comp_level 5;
    gzip_min_length 1024;
    gzip_vary on;
    gzip_types
      application/json
      application/javascript
      application/xml
      text/css
      text/javascript
      text/plain
      text/xml
      image/svg+xml;

    location /assets/ {
        try_files $uri =404;
        expires 1y;
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    location = /index.html {
        add_header Cache-Control "no-cache";
        try_files $uri =404;
    }

    location /api/ {
        proxy_pass http://api:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

`gzip_vary on` 会在可压缩响应上添加 `Vary: Accept-Encoding`，防止缓存把一种编码返回给不支持的客户端。`gzip_min_length` 避免小响应做无意义的压缩。

`/assets/` 中的文件名带哈希，缓存一年是安全的。`/index.html` 每次都要重新验证，发版后才能引用新的哈希文件。`/api/` 的 `proxy_pass` 必须带结尾斜杠，路径映射与后面 Nginx 章节的规则一致。

如果后端使用 NodeAdapter 的 `trustProxy`，Nginx 必须传递 `X-Forwarded-For` 和 `X-Forwarded-Proto`，否则限流可能把所有用户识别为代理 IP，安全中间件也可能判断错协议。

## NodeAdapter 的 `useStaticAssets`

除了 `ServeStaticModule`，NestNodeApplication 还提供 `useStaticAssets()`：

```ts
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import {
  NestNodeApplication,
  NodeAdapter,
} from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create<NestNodeApplication>(
  AppModule,
  new NodeAdapter(),
);

app.useStaticAssets(join(import.meta.dirname, '..', 'client'), {
  prefix: '/',
  index: 'index.html',
});

await app.listen(Number(process.env.PORT ?? 3000));
```

这种方式直接返回目录文件，不会自动处理 SPA 的所有路由回退。它适合静态目录确定、没有前端多级路由的服务。需要 SPA 回退时，使用 Nginx `try_files` 或 `ServeStaticModule`。

`prefix` 是静态资源挂载前缀。把 `prefix` 写成 `/assets/` 时，浏览器请求 `/assets/app.js` 才会被静态目录匹配；写成 `/` 时可能与 API 路由产生更多重叠。

## 如何观察压缩是否真正工作

先用 `curl` 发一个可压缩请求：

```bash
curl -i -H 'Accept-Encoding: gzip' http://localhost:3000/api/rooms
```

观察正文是否被压缩，重点看响应头：

```text
Content-Encoding: gzip
Vary: Accept-Encoding
Content-Type: application/json; charset=utf-8
```

再看一个不可压缩的 PNG：

```bash
curl -I -H 'Accept-Encoding: gzip' http://localhost:3000/assets/logo.png
```

图片响应通常不应出现 `Content-Encoding: gzip`。如果出现，检查 `compression` 的 MIME 过滤配置。

如果前端页面返回 404，按三层检查：

1. 文件是否真的在构建产物目录中，路径大小写是否一致；
2. Nginx 的 `root` 是否指向 `dist`，不是源码的 `public`；
3. SPA 子路由是否由 `try_files` 回退到 `index.html`。

如果 API 路径返回 HTML，先看 `try_files` 是否匹配了静态文件，再检查 `/api/` 是否排在通用 `location /` 之前。Nginx 的 location 匹配有优先级，不要只靠书写顺序判断。

## 压缩参数与响应头速查

| 配置 | 压缩阶段 | 说明 |
| --- | --- | --- |
| `gzip` | 全局 | 开启 gzip |
| `gzip_comp_level` | 全局 | 1–9，越高越慢 |
| `gzip_min_length` | 全局 | 响应正文阈值 |
| `gzip_types` | 全局 | 要压缩的 MIME 类型 |
| `gzip_vary` | 全局 | 添加 `Vary: Accept-Encoding` |
| `gzip_proxied` | 反向代理 | 是否对代理请求压缩 |
| `brotli` | 模块 | 需要支持 Brotli 的 Nginx 构建 |

| 响应头 | 作用 |
| --- | --- |
| `Content-Type` | 决定中间件是否认为可压缩 |
| `Content-Encoding` | 正文实际编码 |
| `Content-Length` | 发送的压缩后字节数，交给中间件计算 |
| `Vary` | 告诉缓存按编码区分版本 |
| `Cache-Control` | 决定浏览器和代理缓存多久 |

## 在会议室项目中的位置与边界

会议室前端发布后，用户拿到的是 `index.html` 和一组带哈希的 JS/CSS。Nginx 负责页面和资源，NestJS 的 `/api` 继续返回业务 JSON。

如果静态文件与 API 共用同一个域名，CORS 不需要为它们开启。若前端部署在另一个域名，才需要为 API 配置明确的 `enableCors()` 来源；这一步在第 51 章继续。

本项目不把 `dist` 目录放进 NestJS 源码仓库，也不把构建产物提交到 Git。部署时由流水线或镜像构建阶段生成，避免本地文件和线上文件版本不一致。

## `compression` 中间件常用选项的完整例子

如果开发环境需要一套接近生产的压缩策略，可以显式设置 MIME 过滤和 Brotli 开关：

```ts
import compression from 'compression';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());

app.use(
  compression({
    threshold: 1024,
    level: 6,
    brotli: { enabled: true, zlib: {} },
    filter: (req, res) => {
      const type = res.getHeader('Content-Type');
      const compressible =
        typeof type === 'string' &&
        /(json|javascript|css|html|text|svg)/i.test(type);

      return compressible && compression.filter(req, res);
    },
  }),
);

await app.listen(Number(process.env.PORT ?? 3000));
```

这里保留 `compression.filter(req, res)` 作为最后判断，再叠加 MIME 限制。只按自定义规则返回 `true` 可能把图片也压缩，结果适得其反。

`level` 的调优要有观察依据：响应体是否值得压缩、CPU 是否有余量、上行带宽是否是瓶颈。多数 JSON API 在默认等级就能获得主要收益，盲目升到 9 会拖慢高并发请求。

在 Nginx 与 NestJS 的边界上，常见冲突是：Nginx 已经 gzip，NestJS 又启用 `compression`，上游收到的是解压后的内容，Nginx 再压缩一次。二者通常还能工作，但会出现重复的 `Vary`、CPU 浪费和排查困难。部署后选择一层保留即可。

## `ServeStaticModule` 的完整选项

一个带路径和缓存控制的配置如下：

```ts
ServeStaticModule.forRoot({
  rootPath: join(import.meta.dirname, '..', 'client'),
  serveRoot: '/',
  serveStaticOptions: {
    index: 'index.html',
    fallthrough: true,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (filePath.includes('/assets/')) {
        res.setHeader(
          'Cache-Control',
          'public, max-age=31536000, immutable',
        );
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  },
});
```

`serveStaticOptions` 会传给底层静态中间件，接受 `index`、`fallthrough`、`etag`、`lastModified` 等选项。不要把它当成应用路由的替代品：Controller 路由优先，静态模块只处理未匹配到 Controller 的请求。

`fallthrough: false` 会让不存在的文件直接返回错误，不会继续进入后续路由。SPA 使用默认 fallthrough 更容易让所有前端路径回退到 `index.html`；如果设置错误，刷新 `/rooms/123` 会出现 404。

## 静态资源的路径和目录边界

构建产物目录建议与代码目录分离：

```text
apps/meeting-api/
  src/
  dist/
    main.js
  client/
    index.html
    assets/
      index-a1b2c3.js
      index-d4e5f6.css
```

`rootPath` 指向 `client`，不是 `src`，也不是整个仓库。NestJS 源码在编译后位于 `dist`，用 `join(import.meta.dirname, '..', 'client')` 定位到与当前模块文件相邻的 `client` 目录。

Linux 路径区分大小写，Windows 开发机可能不区分。`Logo.png` 与 `logo.png` 在 macOS/Windows 开发时都能访问，到了 Linux 容器就会 404。文件名统一小写，构建工具生成的哈希文件名也不要手动改。

静态目录不要暴露 `.env`、Git 目录、源码 `.map`、数据库备份和上传目录。上传文件应放在单独的存储目录，并由鉴权下载接口控制访问；不能直接把上传目录挂到根静态路径。

## 缓存验证与版本发布

发版后确认三件事：

```bash
curl -I https://<domain>/index.html
curl -I https://<domain>/assets/index-a1b2c3.js
curl -I -H 'Accept-Encoding: gzip' https://<domain>/api/rooms
```

第一条应看到 `index.html` 不接受长期强缓存；第二条应看到 `immutable` 和一年缓存；第三条应看到 `Content-Encoding` 与 `Vary`。如果第一条仍返回旧的 `Cache-Control`，先检查 Nginx 是否有多个 `add_header` 继承规则，或者应用层是否写入了另一套头。

多个响应头同时存在时，浏览器按最严格的缓存规则处理，但配置本身仍可能让不同 CDN 行为不一致。上线时只让一个层次负责 `Cache-Control`，不要同时在 Nginx、Nest 中间件和应用 Controller 中各写一份。

## 本章小结

压缩通过 `Accept-Encoding` 协商，适合文本资源，不适合已压缩的图片和视频。NestJS 可以用 `compression()` 中间件处理开发或小流量场景；高流量生产环境优先交给 Nginx。

前端静态资源可以由 Nginx 直接托管，也可以由 `ServeStaticModule` 托管。SPA 的刷新回退、带哈希文件的长期缓存、`index.html` 的重新验证，是三件必须同时处理的事。

## 参考链接

- [NestJS 官方文档：Compression](https://docs.nestjs.com/http/compression)
- [NestJS 官方文档：Serve Static](https://docs.nestjs.com/recipes/serve-static)
- [NestJS 官方文档：Node adapter](https://docs.nestjs.com/http/performance#node-adapter)
- [MDN：Content-Encoding](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Encoding)
- [MDN：Cache-Control](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Cache-Control)

---

← [第 49 章 定时任务与 @nestjs/schedule](../02-异步与后台任务/49-定时任务与Schedule.md) · [返回教程目录](../../README.md) · [第 51 章 Helmet、CORS、CSRF 与限流接入](51-HelmetCORS与CSRF限流接入.md) →
