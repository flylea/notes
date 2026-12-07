# 11.02 用 Scalar 与 Redoc 展示 API 文档

上一节用 Swagger 生成了接口文档。

接口少的时候够用，接口一多，页面会变慢，手机上的排版也不好读。

先看看原来的 Swagger UI：

![](./assets/1101-1-swagger-ui.png)

能看，但搜索、代码示例和移动端体验都一般。

同一份 `openapi.json` 还能交给别的页面渲染。Nest 继续负责生成 JSON，Scalar 和 Redoc 只负责展示。

换成 Scalar 后，接口、参数和请求示例会放在同一页：

![](./assets/1102-1-scalar-ui.png)

先保证 `/api/docs-json` 能访问，再做页面。

同一份 JSON 在 Swagger 页面里已经能按标签分组：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9cb79629ae02494a8f10ee0ba0d210c3~tplv-k3u1fbpfcp-watermark.image?)

Scalar 和 Redoc 读的是同一份数据。
换页面只影响展示，不影响接口定义。

`src/main.ts` 里已经用 `SwaggerModule.setup` 挂了文档：

```ts
// src/main.ts
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.setGlobalPrefix('api');

const config = new DocumentBuilder()
  .setTitle('会议室预订系统')
  .setVersion('1.0')
  .build();

const document = SwaggerModule.createDocument(app, config);
SwaggerModule.setup('api/docs', app, document);

await app.listen(process.env.PORT ?? 3000);
```

这段代码创建 OpenAPI 文档，并把它挂在 `/api/docs`。`/api/docs-json` 是同一份数据的 JSON 地址。

启动项目：

```bash
pnpm start:dev
```

【预期输出】

```text
[Nest] LOG [NestApplication] Nest application successfully started
```

再请求 JSON：

```bash
curl -s http://localhost:3000/api/docs-json | head -c 120
```

【预期输出】

```text
{"openapi":"3.1.0","info":{"title":"会议室预订系统","version":"1.0.0"
```

看到 `openapi` 和 `info`，说明 JSON 已经生成。

接下来写一个返回 HTML 的控制器。Scalar 的页面从 CDN 加载，不需要在 Nest 里塞前端构建。

```ts
// src/docs/docs.controller.ts
import { Controller, Get, Header } from '@nestjs/common';

@Controller('docs')
export class DocsController {
  @Get('reference')
  @Header('Content-Type', 'text/html; charset=utf-8')
  reference(): string {
    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>会议室预订系统 API</title>
  </head>
  <body>
    <script id="api-reference" data-url="/api/docs-json"></script>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
  </body>
</html>`;
  }
}
```

`data-url` 指向同域的 JSON。这里不用写完整域名，换联调环境和生产环境时不用改代码。

把控制器注册进模块：

```ts
// src/docs/docs.module.ts
import { Module } from '@nestjs/common';
import { DocsController } from './docs.controller.js';

@Module({
  controllers: [DocsController],
})
export class DocsModule {}
```

这段代码只注册路由，没有 provider。文档页面不碰数据库，也不需要业务服务。

浏览器打开 `http://localhost:3000/api/docs/reference`：

```bash
curl -s -o /dev/null -w '%{http_code}\n' \
  http://localhost:3000/api/docs/reference
```

【预期输出】

```text
200
```

`200` 只说明 HTML 返回成功。页面能渲染，还要确认浏览器控制台没有 CDN 加载失败。

Scalar 适合团队日常联调。对外交付时，用 Redoc 生成静态页面更稳。

导出 OpenAPI JSON：

```bash
curl -s http://localhost:3000/api/docs-json -o docs/openapi.json
```

【预期输出】

```text
docs/openapi.json
```

这条命令把线上文档保存到 `docs/openapi.json`。后续校验和生成都读这个文件。

安装 Redocly CLI：

```bash
pnpm add -D @redocly/cli@2.20.1
```

【预期输出】

```text
+ @redocly/cli 2.20.1
```

先检查规范：

```bash
pnpm exec redocly lint docs/openapi.json
```

【预期输出】

```text
Woohoo! Your API description is valid.
```

看到 `valid` 说明结构能通过校验。报 `operationId` 重复或响应缺少 schema 时，先改 Nest 里的文档装饰器。

生成静态 HTML：

```bash
pnpm exec redocly build-docs docs/openapi.json \
  -o docs/api-reference.html
```

【预期输出】

```text
docs/api-reference.html
```

这条命令生成一个可以单独部署的 HTML 文件。打开 `docs/api-reference.html`，不启动 Nest 也能看文档。

本地预览：

```bash
pnpm exec redocly preview-docs docs/openapi.json
```

【预期输出】

```text
Preview server running at http://localhost:8080
```

预览地址会在终端里打印。Redoc 没有“Try it out”，它更适合阅读和对外发布。

前端还需要类型。手写接口类型容易和后端漂移，用 `openapi-typescript` 直接生成：

```bash
pnpm add -D openapi-typescript@7.4.4
pnpm exec openapi-typescript docs/openapi.json \
  -o src/api/schema.d.ts
```

【预期输出】

```text
src/api/schema.d.ts
```

第一条安装生成器，第二条把 JSON 变成 TypeScript 类型。生成文件只有类型，没有运行时代码。

在 React 里用 `openapi-fetch` 发请求：

```ts
// src/api/client.ts
import createClient from 'openapi-fetch';
import type { paths } from './schema.js';

export const api = createClient<paths>({
  baseUrl: import.meta.env.VITE_API_BASE_URL ?? '/api',
});
```

这段代码创建带类型的请求客户端。`baseUrl` 用环境变量，开发环境可以指向 `http://localhost:3000/api`。

组件里调用：

```tsx
// src/pages/room-detail.tsx
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client.js';

export function RoomDetail({ roomId }: { roomId: string }) {
  return useQuery({
    queryKey: ['room', roomId],
    queryFn: async () => {
      const { data, error } = await api.GET('/rooms/{id}', {
        params: { path: { id: roomId } },
      });
      if (error) throw error;
      return data;
    },
  });
}
```

`api.GET` 的路径和 `params` 都受类型约束。路径写错或参数漏传，TypeScript 会直接报错。

后端的 JSON 地址写错时，页面会空白：

```bash
curl -s -o /dev/null -w '%{http_code}\n' \
  http://localhost:3000/api/docs-json
```

【预期输出】

```text
200
```

这里必须是 `200`。如果返回 `404`，先看 `setGlobalPrefix` 和 `SwaggerModule.setup` 的路径是否重复拼错。

CDN 被墙或公司网络拦截时，Scalar 页面也打不开。把 CDN 脚本换成本地依赖，或者改用 Redoc 静态页。

`docs/openapi.json` 要提交进仓库。前端生成类型时不用先启动后端，CI 也能直接检查差异。

重新生成后检查有没有变化：

```bash
git diff --exit-code docs/openapi.json src/api/schema.d.ts
```

【预期输出】

```text
退出码 0：生成文件与当前契约一致
```

有差异时命令退出码为 `1`。这表示后端契约变了，但生成文件还没更新。

## 参考链接

- [Nest 官方文档：OpenAPI](https://docs.nestjs.com/openapi/introduction)
- [Scalar 文档](https://scalar.com/products/api-references/integrations/nestjs)
- [Redocly CLI 文档](https://redocly.com/docs/cli/)
- [openapi-typescript](https://openapi-ts.dev/)

<!-- chapter-nav:start -->
---

← [11.01 用 Swagger 自动生成 API 文档](./112-用Swagger自动生成api文档.md) · [返回教程目录](./README.md) · [11.03 使用 Compodoc 生成文档](./114-使用compodoc生成文档.md) →
<!-- chapter-nav:end -->
