# 11.02 用 Scalar 与 Redoc 展示 API 文档

11.01 生成的 Swagger UI 能用，但接口一多就难用：首屏要把整份文档解析完，手机上排版挤成一列，代码示例也不好复制。

问题不只在界面。同一份 `openapi.json`，人要看，前端要生成类型，CI 要比差异。这一节把它拆成三条交付路径：Scalar 给团队日常查接口，Redoc 生成对外静态页，codegen 把 JSON 变成前端的类型和请求函数。

> 环境对照：`@scalar/nestjs-api-reference` 1.2.47、`@redocly/cli` 2.87.0、`openapi-typescript` 7.13.0、`orval` 8.52.0。版本号以写作时的 registry 为准。

## 先分清谁在用文档

```mermaid
flowchart LR
    A[openapi.json] --> B[人看]
    A --> C[机器用]
    A --> D[CI]
    B --> E[Scalar / Redoc]
    C --> F[openapi-typescript<br/>类型]
    C --> G[orval<br/>hooks]
    D --> H[oasdiff<br/>破坏性变更]
```

上面这张图里，四个消费方读的是同一份 JSON。页面只是其中一种形态。先把 JSON 输出稳定下来，后面的 UI 和 codegen 才有意义。

![Scalar API Reference](../../assets/1102-1-scalar-ui.png)

> **图 11.02-1** Scalar 把接口、参数和代码示例放在同一页，支持搜索、深色模式和多语言示例。来源：[Scalar](https://scalar.com/products/api-references/integrations/express)

三种交付形态按场景选：

| 形态 | 适合 | 代价 |
| --- | --- | --- |
| 跟着应用走 | 开发、测试环境 | 后端挂了文档也没了 |
| 静态站 | 对外发布、内网阅读 | 要单独的发布流程 |
| 版本目录 | 合作方锁定版本 | 要保留历史文件 |

## Scalar 挂在 Nest 里

Scalar 是一个渲染 OpenAPI 的前端应用。Nest 侧只负责把 JSON 交给它：

```bash
pnpm add @scalar/nestjs-api-reference
```

```ts
// src/main.ts
import { apiReference } from '@scalar/nestjs-api-reference';

app.use(
  '/api/reference',
  apiReference({
    url: '/api/docs-json',
    theme: 'kepler',
    metaData: {
      title: '会议室预订系统 API',
      description: '内部接口契约 v1',
    },
  }),
);
```

`url` 用相对路径，别写 `http://localhost:3000/...`。相对路径在测试、预发、生产都能用，换域名不用改代码。

`app.use` 挂的是中间件，要在 `listen` 之前调用。它挂在应用根上，路径要写全；全局前缀 `api` 不会自动加到这个中间件上。

文档超过 5 MB 时，换 UI 只能缓解。更直接的办法是按模块拆成多份文档：

```ts
const publicDoc = SwaggerModule.createDocument(app, config, {
  include: [AuthModule, RoomsModule],
});

const adminDoc = SwaggerModule.createDocument(app, config, {
  include: [AdminModule],
});

SwaggerModule.setup('api/docs/public', app, publicDoc);
SwaggerModule.setup('api/docs/admin', app, adminDoc);
```

`include` 只扫描列出的模块。对外只开放 `public`，内部团队看 `admin`，既减小体积，也顺手做了权限隔离。

团队已经有后台站点时，可以用 RapiDoc 或 Stoplight Elements 把文档嵌进去。它们要求前端构建链持续维护，单人项目通常不值得。Apifox、YApi 这类平台可以导入 JSON 做协作，但代码生成的 JSON 要当唯一真相，不要让人在平台上手工改结构。

## Redoc 生成静态页

Redoc 不提供调试面板，排版更适合阅读。它适合对外文档和合同附件，不适合日常联调。

```bash
pnpm add -D @redocly/cli

curl -s http://localhost:3000/api/docs-json -o docs/openapi.json
npx @redocly/cli lint docs/openapi.json
npx @redocly/cli build-docs docs/openapi.json -o docs/api-reference.html
npx @redocly/cli preview-docs docs/openapi.json
```

第一条导出 JSON，第二条校验规范，第三条生成自包含的 HTML，第四条本地预览。`lint` 最容易被跳过，但它能发现“200 响应没有 schema”“path 参数没写 required”“operationId 重复”这类问题。文档生成阶段不会报错，只有 lint 会指出来。

生成出来的 HTML 可以直接放到 Nginx：

```nginx
location /docs/ {
    alias /srv/api-docs/;
    add_header Cache-Control "no-cache";
}
```

`alias` 指向静态目录，`no-cache` 让浏览器每次回来确认文档有没有更新。对外发布更稳的做法是版本目录：`/docs/v1.4.2/` 永不覆盖，`/docs/latest/` 用 302 跳到当前版本。合作方锁定的版本不会因为一次发布被悄悄改掉。

## codegen 把 JSON 变成类型和 hooks

`openapi-typescript` 只生成类型，体积小，配合 `openapi-fetch` 就能发请求：

```bash
pnpm add -D openapi-typescript
npx openapi-typescript http://localhost:3000/api/docs-json -o src/api/schema.d.ts
```

```ts
import createClient from 'openapi-fetch';
import type { paths } from './api/schema.js';

const client = createClient<paths>({ baseUrl: '/api' });

const { data, error } = await client.GET('/bookings/{id}', {
  params: { path: { id: bookingId } },
});
```

生成的文件是纯类型，运行时没有额外依赖。`client.GET` 的路径和参数都受类型约束，路径写错、参数漏传，TypeScript 会直接报错。

需要 TanStack Query 的 hooks 时，用 `orval`：

```ts
// orval.config.ts
import { defineConfig } from 'orval';

export default defineConfig({
  meeting: {
    input: { target: './docs/openapi.json' },
    output: {
      mode: 'tags-split',
      target: './src/api/generated',
      client: 'react-query',
      mock: false,
    },
  },
});
```

`tags-split` 按 tag 拆文件，避免一个几千行的巨型文件。`client: 'react-query'` 生成 TanStack Query 的 `useQuery` 和 `useMutation`，缓存键和失效逻辑一起生成。跑 `npx orval` 生成，跑 `npx orval --clean` 清空重建。

codegen 有几类固定坑：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 字段全变成 optional | OpenAPI 里没进 `required` | 检查 schema 的 `.optional()` 和响应包装 |
| 日期变成 `string` | OpenAPI 的 `date-time` 本来就是字符串 | 前端统一转换，或在 orval 里加 transformer |
| 对象退化成 `any` | 缺 `additionalProperties` | 在 schema 里写清 `z.record()` 的形状 |
| 枚举少了几个值 | 同名枚举被覆盖 | 用 `z.enum` 并给 `.meta({ title })` |
| 每次生成 diff 都变 | 生成器版本或排序不稳定 | 锁版本，固定排序选项 |

生成结果要提交进仓库，并在 CI 里检查它没有漂移：

```bash
npx openapi-typescript ./docs/openapi.json -o src/api/schema.d.ts
git diff --exit-code src/api/schema.d.ts
```

第二行有差异就失败。它拦的是“后端改了接口，前端忘了重新生成”这种情况。没有这一步，前端会一直拿旧类型开发。

## 契约门禁与排障

把生成、校验、diff 串成一条 CI：

```yaml
# .github/workflows/contract.yml（节选）
- run: pnpm build
- run: node dist/main.js & sleep 3 && curl -s localhost:3000/api/docs-json -o /tmp/new.json
- run: npx @redocly/cli lint /tmp/new.json
- run: npx oasdiff breaking docs/openapi.json /tmp/new.json
- run: npx openapi-typescript /tmp/new.json -o /tmp/schema.d.ts
- run: diff -q /tmp/schema.d.ts src/api/schema.d.ts
```

第一行构建，第二行起临时实例抓 JSON，第三行校验规范，第四行比较破坏性变更，最后两行检查前端类型没有漂移。

`oasdiff breaking` 的判定线要统一：删字段、改类型、新增必填参数、收紧枚举算破坏性；新增可选字段、新增接口不算。把这条写进团队规范，PR 里就不用再争“这算不算接口变更”。

最后跑 checkpoint：

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/reference
curl -s http://localhost:3000/api/reference | grep -o 'docs-json' | head -1
npx @redocly/cli build-docs docs/openapi.json -o /tmp/api-ref.html
npx @redocly/cli lint docs/openapi.json | tail -3
```

【预期输出】

```text
200
/api/docs-json
/tmp/api-ref.html: 1.2 MB
No errors.
```

第一行确认 Scalar 页面能打开，第二行确认页面引用了 JSON 地址，第三行确认静态页能生成，第四行确认规范校验没有 error。

常见问题：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| Scalar 页面空白 | `url` 写成了固定域名 | 改成相对路径 |
| Redoc 没有 Try it out | Redoc 本身不带调试面板 | 调试用 Scalar 或 Swagger UI |
| lint 报响应缺 schema | 只写了状态码，没写结构 | 补 `standardSchema` 或 `@ApiResponse` |
| 前端请求路径少 `/api` | OpenAPI 的 servers 和部署前缀不一致 | 配 `baseUrl` 或 `addServer()` |
| 文档站暴露内部接口 | 整份 JSON 都发布出去了 | 分环境挂载，按模块 `include` |
| 静态页一直显示旧内容 | CDN 或浏览器缓存 | 版本目录、内容哈希或发布后 purge |

到这里，文档的生成、展示、codegen 和 CI 就串起来了。下一节换一个对象：用 compodoc 从源码生成代码结构文档，给后来维护项目的人看模块和 Provider 的关系。

<!-- chapter-nav:start -->
---

← [11.01 用 Swagger 自动生成 API 文档](01-用Swagger自动生成api文档.md) · [返回教程目录](../../README.md) · [11.03 使用 Compodoc 生成文档](03-使用compodoc生成文档.md) →
<!-- chapter-nav:end -->
