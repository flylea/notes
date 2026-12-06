# 11.01 用 Swagger 自动生成 API 文档

接口字段一改，手写文档就开始过期。代码里已经把 `roomName` 改成 `roomId`，文档还停在旧字段，前端按文档联调就会多一轮返工。

手写文档会腐烂。Swagger 做的事，是让文档从代码里的类型和 schema 生成，改字段时文档跟着变。这一节把 Swagger 接到 Nest 项目里，再处理两个最容易出错的地方：响应包装和上线边界。

> 环境对照 `@nestjs/swagger` 12.1.3、Nest 12.6、ESM + `nodeNext`。示例项目的接口前缀是 `/api`。

## 文档为什么会腐烂

手写 Markdown 的问题出在没人保证它和代码同时更新。字段改名、状态码新增、分页结构变化，任何一处漏改，联调时就会多一轮返工。

只写注释也一样。注释不会生成可点击的页面，前端仍然要拿 Postman 一个个试。只生成不校验也不行：文档确实跟着代码变了，但没人看 diff，破坏性变更会悄悄流到前端。

Swagger 解决前两个问题，第三个要靠 CI。先把生成链路跑通：

```mermaid
flowchart LR
    D[装饰器 + zod schema] --> S[SwaggerScanner]
    S --> O[OpenAPI 文档对象]
    O --> U[Swagger UI]
    O --> J[docs-json]
    J --> C[前端 codegen]
    J --> K[CI 契约 diff]
```

上面这张图里，装饰器回答“接口是什么”，schema 回答“数据长什么样”。扫描器把两者合成为一份 OpenAPI 文档，UI 和 JSON 都从这份文档来。前端 codegen 和 CI 只读 JSON，不读页面。

![Swagger UI 界面](../../assets/1101-1-swagger-ui.png)

> **图 11.01-1** Swagger UI 把接口按 tag 分组，每个接口可以直接展开、填参数、发请求。来源：[Swagger](https://swagger.io/open-source/swagger-ui/)

## 五分钟搭出文档页

先安装依赖：

```bash
pnpm add @nestjs/swagger
```

然后在 `main.ts` 里创建文档：

```ts
// src/main.ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.setGlobalPrefix('api');

const config = new DocumentBuilder()
  .setTitle('会议室预订系统 API')
  .setDescription('成功响应统一为 `{ data, meta? }`，错误统一为 `{ statusCode, message, error, requestId }`。')
  .setVersion('1.0.0')
  .addBearerAuth(
    { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    'access-token',
  )
  .build();

const document = SwaggerModule.createDocument(app, config);
SwaggerModule.setup('api/docs', app, document);

await app.listen(Number(process.env.PORT ?? 3000));
```

`setGlobalPrefix('api')` 要在生成文档之前执行，否则 JSON 里的路径会缺 `/api`。`createDocument` 扫描路由和 schema，`setup` 把 UI 挂到 `api/docs`。

启动后有三个地址：

- `http://localhost:3000/api/docs`：可点击的页面；
- `http://localhost:3000/api/docs-json`：OpenAPI JSON，给 codegen 和 CI 用；
- `http://localhost:3000/api/docs-yaml`：同样内容的 YAML。

`addBearerAuth` 的第二个参数是安全方案的名字。控制器上写 `@ApiBearerAuth('access-token')` 时，名字必须一致，否则页面右上角的 Authorize 按钮和接口对不上。

项目大了以后，启动时扫描全部路由会拖慢启动。可以把文档生成推迟到第一次请求：

```ts
const documentFactory = () => SwaggerModule.createDocument(app, config);
SwaggerModule.setup('api/docs', app, documentFactory);
```

工厂函数只在第一次访问文档时构建，之后缓存。它省的是启动时间，不提供热更新；改了 schema 仍然要重启进程。

## schema 就是文档

控制器上的装饰器负责分组、认证、状态码和 `operationId`：

```ts
// bookings.controller.ts
@ApiTags('bookings')
@ApiBearerAuth('access-token')
@Controller('bookings')
export class BookingsController {
  @Post()
  @ApiOperation({ summary: '创建预订', operationId: 'createBooking' })
  @ApiCreatedResponse({ standardSchema: wrappedBookingResponse })
  @ApiBadRequestResponse({ description: '时间格式错误或会议室不可用' })
  @ApiConflictResponse({ description: '时间段冲突' })
  create(
    @Body({ schema: createBookingSchema }) dto: CreateBookingInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.bookings.create(dto, user);
  }
}
```

`@ApiTags('bookings')` 决定页面上的分组。`operationId` 决定前端 codegen 出来的函数名；不写会得到 `BookingsController_create` 这类拼接名，能跑但不好用。

请求体的结构写在 zod schema 里：

```ts
// src/modules/bookings/dto/create-booking.schema.ts
import { z } from 'zod';

export const createBookingSchema = z.object({
  roomId: z.uuid().describe('会议室 ID'),
  startTime: z.iso.datetime({ offset: true }).describe('ISO 8601 开始时间'),
  remark: z.string().max(500).describe('备注').optional(),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
```

`.describe()` 里的文字会变成 OpenAPI 的 `description`。`z.uuid()` 变成 `format: uuid`，`.max(500)` 变成 `maxLength: 500`，`.optional()` 让字段不进入 `required`。校验和文档共用这一份定义，不用在控制器里再抄一遍。

示例值用 `.meta({ example })` 给：

```ts
const createBookingSchema = z.object({
  roomId: z.uuid().meta({ example: '2f1c9d8e-3b7a-4c1e-9f2a-6d5b8c7a1e03' }),
  startTime: z.iso.datetime({ offset: true }).meta({ example: '2026-12-08T10:00:00+08:00' }),
});
```

Swagger UI 的 Try it out 会拿这个值预填，联调时少打很多字。schema 和类型要分开导出：`createBookingSchema` 是运行时对象，`z.infer` 出来的是类型。只 import 类型，文档那边拿不到结构。

早几年生成文档要靠 CLI 插件读 TypeScript AST。插件只处理特定文件名，`PartialType` 要从 `@nestjs/swagger` 导入，SWC 和 Vitest 下的行为还不一样。Standard Schema 把这件事挪回运行时：扫描器直接读 schema 对象，不关心文件叫什么、放在哪个目录。

请求体用 `@Body({ schema })` 挂载，响应体用 `@ApiOkResponse({ standardSchema })` 或 `@ApiCreatedResponse({ standardSchema })` 挂载。数组和分页直接用组合 schema：

```ts
export const roomListSchema = z.array(roomSchema);

export const paginatedRoomsSchema = z.object({
  data: z.array(roomSchema),
  meta: z.object({
    page: z.number(),
    pageSize: z.number(),
    total: z.number(),
  }),
});
```

上面两个 schema 不需要额外的泛型包装类。`z.array` 对应 JSON Schema 的数组，`z.object` 里有几个字段，文档里就有几个字段。

全局校验管道和文档转换各接一次：

```ts
app.useGlobalPipes(new StandardSchemaValidationPipe());

const document = SwaggerModule.createDocument(app, config, {
  // 只有要换输出方言，或 schema 库不带 jsonSchema 时才传
  // standardSchemaConverter: (schema) => myOpenApiShape(schema),
});
```

Zod 4 自带 `~standard.jsonSchema`，Nest 12 会直接调用它转成 OpenAPI 形状。大多数项目不用写 `standardSchemaConverter`，也不需要在 `main.ts` 和测试里维护两份配置。

## 文档要和真实响应一致

示例项目的成功响应都包了一层 `{ data }`。如果装饰器只写内层 schema，文档会说返回 `{ id, roomId }`，实际返回 `{ data: { id, roomId } }`，前端按文档写一定出错。

包装 schema 要跟着包装响应：

```ts
// src/modules/bookings/dto/booking-response.schema.ts
export const wrappedBookingResponse = z.object({
  data: bookingResponseSchema,
});

export const wrappedBookingList = z.object({
  data: z.array(bookingResponseSchema),
  meta: z.object({
    page: z.number(),
    pageSize: z.number(),
    total: z.number(),
  }),
});
```

分页也写进 schema，不要让装饰器猜。页面展开能看到 `meta`，前端 codegen 出来的类型也直接可用。

同一份 OpenAPI，三种人关注点不同。前端要 `operationId`、请求函数和类型；联调要能点、要能看到 400 和 409；外部合作方要字段说明、枚举值和废弃标记。写文档时按这三类需求检查一遍，比追求页面好看有用。

`@nestjs/swagger` 默认输出 OpenAPI 3.0.0。Nest 12 可以切到 3.1：

```ts
const config = new DocumentBuilder()
  .setOpenAPIVersion('3.1.0')
  .setTitle('会议室预订系统 API')
  .build();
```

3.1 能描述 webhook，nullable 的写法也从 `nullable: true` 变成 `type: ['string', 'null']`。代价是下游工具要支持 3.1。团队里还有人用老版本 Postman 导入时，先留在 3.0.0 更稳。

自动生成的文档还要进 CI，否则字段删了也没人知道：

```yaml
# .github/workflows/openapi.yml（节选）
- run: pnpm build
- run: node dist/main.js & sleep 3 && curl -s localhost:3000/api/docs-json -o new.json
- run: npx oasdiff breaking docs/openapi.json new.json
```

第一行构建，第二行起一个临时实例并抓取 JSON，第三行比较破坏性变更。删字段、改类型、给已有接口加必填参数，都会让 CI 失败。提交 `docs/openapi.json` 快照后，PR 里还能直接看到文档 diff。

## 上线边界与排障

文档本身也是攻击面。接口路径、字段名、枚举值都能帮扫描器缩小范围。生产环境要么不挂载，要么放在内网并加一层认证：

```ts
if (config.get('environment') !== 'production' || config.get('exposeDocs')) {
  SwaggerModule.setup('api/docs', app, documentFactory);
}
```

上面的 `config` 是 `ConfigService`。默认生产不挂载，只有显式打开 `exposeDocs` 才暴露。`@ApiExcludeEndpoint()` 可以排除单个路由，`SwaggerDocumentOptions.include` 可以只扫描指定模块。

安全头也会影响 Swagger UI。项目开了 helmet 的 CSP 后，UI 里的内联脚本可能被拦住，页面直接白屏。要么给 `scriptSrc` 和 `styleSrc` 加白名单，要么只在开发环境挂载文档。不要为了看文档把 CSP 整个关掉。

最后跑一遍 checkpoint：

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/docs
curl -s http://localhost:3000/api/docs-json | jq -r '.paths | keys[]' | head -5
curl -s http://localhost:3000/api/docs-json | jq '.components.securitySchemes'
```

【预期输出】

```text
200
/api/auth/login
/api/bookings
{
  "access-token": {
    "type": "http",
    "scheme": "bearer",
    "bearerFormat": "JWT"
  }
}
```

第一行确认页面能打开，第二行确认路径带 `/api`，第三行确认安全方案名字对得上。三项都过，再去点一次 Try it out，对照真实响应有没有多包一层 `data`。

常见问题集中在下面几类：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| Authorize 填了 token 仍 401 | 两个装饰器的安全方案名不一致 | 都用 `'access-token'` |
| 文档路径缺 `/api` | `setGlobalPrefix` 在生成之后才执行 | 先设前缀，再 `createDocument` |
| 响应结构少了 `{ data }` | 装饰器用了内层 schema | 外面再包一层 `z.object({ data })` |
| 新字段没出现 | 文档已生成并缓存，进程没重启 | 重启进程；工厂函数不提供热更新 |
| Query 参数没进文档 | query 没走 schema 链路 | 补 `@ApiQuery`，或统一用 schema |
| 线上页面白屏 | CSP 拦了内联脚本 | 加白名单，或只在开发环境挂载 |
| codegen 函数名难看 | 没写 `operationId` | 显式写 `operationId` |
| 枚举名变成 `Status1` | 同名 schema 冲突 | 用 `z.enum` 并给 `.meta({ title })` |

文档能生成只是第一步。下一节换更现代的 UI，并把 `docs-json` 接到前端 codegen，让文档直接产出类型和请求函数。

<!-- chapter-nav:start -->
---

← [10.08 可直接使用的 Nginx 配置](../10-配置与部署/08-可直接使用的Nginx配置.md) · [返回教程目录](../../README.md) · [11.02 用 Scalar 与 Redoc 展示 API 文档](02-用Scalar与Redoc展示API文档.md) →
<!-- chapter-nav:end -->
