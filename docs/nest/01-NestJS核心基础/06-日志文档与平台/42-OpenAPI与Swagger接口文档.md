# 第 42 章 OpenAPI 与 Swagger 接口文档

前端要对接接口时，如果只有一份手写文档，接口改了两周后文档往往还停留在旧版本。字段类型、必填项、错误码和认证方式对不上，联调就要靠猜。

NestJS 可以根据 Controller 和参数装饰器自动生成一份机器可读的接口描述。这份描述遵循 OpenAPI 规范，能被 Swagger UI、Scalar、Postman、Apifox 以及客户端代码生成器读取。

本章的重点不是把文档页面做得好看，而是让接口契约、运行时校验和文档使用同一份来源，并把文档页面的访问风险控制在开发环境。

## OpenAPI、Swagger 与 `@nestjs/swagger` 的区别

三个名字经常混在一起，先分清。

| 名称 | 是什么 | 负责什么 |
| --- | --- | --- |
| OpenAPI | 一种语言无关的接口描述规范 | 描述路径、参数、请求体、响应、认证 |
| Swagger UI / Scalar | OpenAPI 文档的网页渲染器 | 把 JSON 描述渲染成可浏览、可试调的页面 |
| `@nestjs/swagger` | NestJS 的官方集成包 | 从装饰器与 Schema 生成 OpenAPI 文档，并托管 UI |

OpenAPI 文档本身是一个 JSON 或 YAML 对象。

它可以在构建时导出成文件，也可以运行时通过 `/api-json` 或 `/api-yaml` 获取。

Swagger UI 只是打开这个 JSON 后画出来的页面。

替换成 Scalar 不会改变文档内容，只改变阅读界面。

![Swagger UI 按标签分组展示路径、HTTP 方法和操作摘要](../../assets/1101-1-swagger-ui.png)

*图 01.13-1：Swagger UI 是 OpenAPI JSON 的渲染界面，公开界面截图，不是本教程项目的实际运行结果。*

![Scalar 以另一套界面展示同一类 OpenAPI 文档及请求示例](../../assets/1102-1-scalar-ui.png)

*图 01.13-2：Scalar 展示 OpenAPI 文档的另一种页面样式，公开界面截图，不是本教程项目的实际运行结果。*

## 安装与最小接入

在示例工程中安装：

```bash
pnpm add @nestjs/swagger@12.2.0
```

本项目使用 `NodeAdapter`，不需要额外安装 Fastify 的静态资源插件。

如果项目改用 `FastifyAdapter`，还需要安装 `@fastify/static`。

在 `main.ts` 中初始化：

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import {
  DocumentBuilder,
  SwaggerModule,
} from '@nestjs/swagger';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());

const config = new DocumentBuilder()
  .setTitle('会议室预订 API')
  .setDescription('会议室查询、预订、审批与统计接口')
  .setVersion('1.0')
  .addBearerAuth()
  .build();

const documentFactory = () =>
  SwaggerModule.createDocument(app, config);

if (process.env.NODE_ENV !== 'production') {
  SwaggerModule.setup('api', app, documentFactory);
}

await app.listen(Number(process.env.PORT ?? 3000));
```

这段代码分成四步。

`DocumentBuilder` 描述文档级信息，例如标题、版本和认证方案。

`createDocument(app, config)` 扫描应用并生成完整 OpenAPI 对象。

`documentFactory` 是一个返回文档的函数。

`SwaggerModule.setup(path, app, documentFactory)` 负责挂载 UI 和原始文档地址。

### 为什么要用工厂函数延迟生成

直接调用：

```ts
const document = SwaggerModule.createDocument(app, config);
SwaggerModule.setup('api', app, document);
```

会在应用启动时立刻扫描全部路由。

路由多时这会增加启动时间，而且每个进程启动都要做一次。

改成工厂函数后，第一次有人请求文档时才生成，之后复用同一份对象。

如果确实要同步生成文档，必须在 `app.enableVersioning()` 之后调用 `createDocument()`。

否则文档里的路径会缺少版本前缀。

工厂函数在请求时才生成，不受这个顺序影响。

### 默认暴露的三个地址

调用 `SwaggerModule.setup('api', app, documentFactory)` 后，默认有三个地址：

| 地址 | 内容 |
| --- | --- |
| `/api` | Swagger UI 页面 |
| `/api-json` | OpenAPI JSON |
| `/api-yaml` | OpenAPI YAML |

如果挂载路径是 `api/docs`，对应地址是 `/api/docs`、`/api/docs-json`、`/api/docs-yaml`。

也可以自定义文档地址：

```ts
SwaggerModule.setup('api', app, documentFactory, {
  jsonDocumentUrl: 'api/openapi.json',
  yamlDocumentUrl: 'api/openapi.yaml',
});
```

自动化工具应读取 JSON 或 YAML 地址，而不是抓取 HTML 页面。

### 生产环境不要默认公开文档

`setup()` 会把 UI 和原始文档暴露给所有能访问应用的人。

守卫不会保护这些文档路由。

全局 `AuthGuard` 对 `/api`、`/api-json`、`/api-yaml` 都不起作用。

在 Express 或 `NodeAdapter` 下，中间件只有在 `setup()` 之前注册才会作用到这些路径。

只在 `app.use('/api', middleware)` 上加保护也不够，因为 `/api-json` 和 `/api-yaml` 不在 `/api` 前缀下。

如果确实要在非生产环境对文档做额外保护，要覆盖三个路径：

```ts
app.use('/api', docsAuthMiddleware);
app.use('/api-json', docsAuthMiddleware);
app.use('/api-yaml', docsAuthMiddleware);
SwaggerModule.setup('api', app, documentFactory);
```

更简单的做法是只在开发环境挂载：

```ts
if (process.env.NODE_ENV !== 'production') {
  SwaggerModule.setup('api', app, documentFactory);
}
```

生产环境需要对外提供接口文档时，导出静态 JSON 交给内部文档门户发布，不要把可试调的页面直接暴露在公网上。

## 让 Zod Schema 出现在文档里

### `@Body({ schema })` 自动生成请求体

第 33 章的写法：

```ts
import { Body, Controller, Post } from '@nestjs/common';
import { z } from 'zod';

export const createRoomSchema = z.object({
  name: z.string().min(1).max(80),
  capacity: z.number().int().min(1).max(200),
  floor: z.number().int().min(-2).max(60),
});

export type CreateRoomDto = z.infer<typeof createRoomSchema>;

@Controller('rooms')
export class RoomsController {
  @Post()
  create(
    @Body({ schema: createRoomSchema }) dto: CreateRoomDto,
  ) {
    return this.roomsService.create(dto);
  }
}
```

文档生成器会读取参数装饰器上的 `schema`，把 `createRoomSchema` 转成 OpenAPI 的请求体结构。

`@Query({ schema })` 会出现在查询参数里。

`@Param('id', { schema: z.string().uuid() })` 会出现在路径参数里。

不需要再手写一遍字段列表。

### Zod 4.2 及以上无需转换器

Zod 4.2 及以后的 Schema 实现了 Standard JSON Schema 扩展，即 Schema 上有 `~standard.jsonSchema`。

Nest 会自己完成转换，不需要安装额外包。

转换时请求目标为 `openapi-3.0`。

请求方向使用 Schema 的输入变体，响应方向使用输出变体。

所以带 `transform()` 或 `default()` 的 Schema 也能生成符合客户端实际发送格式的文档。

如果运行的是更早的 Zod，或者使用不暴露该扩展的库，可以自己提供转换器。

### 自定义 `standardSchemaConverter`

`SwaggerDocumentOptions` 接受一个转换函数：

```ts
standardSchemaConverter?: (
  schema: unknown,
  options: { schemaType: 'input' | 'output' },
) =>
  | { schema: unknown; components?: Record<string, any> }
  | undefined;
```

它拿到原始 Schema 和当前生成方向。

返回 `undefined` 表示“不认识这个库”，Nest 会退回内置转换。

以 `zod-openapi` 为例：

```bash
pnpm add -D zod-openapi
```

```ts
import { createSchema } from 'zod-openapi';
import type { SwaggerDocumentOptions } from '@nestjs/swagger';

const documentOptions: SwaggerDocumentOptions = {
  standardSchemaConverter: (schema, { schemaType }) => {
    const converted = createSchema(schema as never, {
      io: schemaType,
      openapiVersion: '3.0.0',
    });
    return {
      schema: converted.schema,
      components: converted.components,
    };
  },
};
```

传给 `createDocument()`：

```ts
const documentFactory = () =>
  SwaggerModule.createDocument(app, config, documentOptions);
```

如果一个应用同时用了多种 Schema 库，先按 `~standard.vendor` 判断来源，再调用对应转换器。

不同库的转换函数不能混用。

把 Zod Schema 传给 Valibot 的转换器会在生成文档时直接抛错。

## 描述操作、标签与响应

### `@ApiTags()` 分组

Swagger UI 按标签折叠接口。

给控制器加标签：

```ts
import { ApiTags } from '@nestjs/swagger';

@ApiTags('rooms')
@Controller('rooms')
export class RoomsController {}
```

新版本默认会根据控制器名自动生成标签，不需要每个控制器都手写。

在 `createDocument()` 的选项里设置 `autoTagControllers: false` 可以关闭自动标签，此时必须手动写 `@ApiTags()`。

业务项目建议手动写简短的中文或英文标签，避免 UI 里出现 `RoomsController` 这类类名。

### `@ApiOperation()` 补充摘要

```ts
import { ApiOperation } from '@nestjs/swagger';

@Get(':id')
@ApiOperation({
  summary: '查询会议室详情',
  description: '返回指定会议室的基本信息与当前状态。',
})
findOne(@Param('id') id: string) {
  return this.roomsService.findOne(id);
}
```

`summary` 显示在折叠列表里。

`description` 在展开后显示，可以包含 Markdown。

### `@ApiHeader()` 描述请求头

```ts
import { ApiHeader } from '@nestjs/swagger';

@ApiHeader({
  name: 'x-request-id',
  description: '调用方传入的请求追踪标识',
  required: false,
})
@Controller('rooms')
export class RoomsController {}
```

需要一次描述多个请求头时使用 `@ApiHeaders()`。

### `@ApiResponse()` 与快捷装饰器

基础写法：

```ts
import { ApiResponse } from '@nestjs/swagger';

@Post()
@ApiResponse({
  status: 201,
  description: '会议室创建成功',
})
@ApiResponse({
  status: 409,
  description: '会议室名称已存在',
})
create(@Body({ schema: createRoomSchema }) dto: CreateRoomDto) {
  return this.roomsService.create(dto);
}
```

Nest 为常见状态码提供了快捷装饰器：

- `@ApiOkResponse()`：200
- `@ApiCreatedResponse()`：201
- `@ApiNoContentResponse()`：204
- `@ApiBadRequestResponse()`：400
- `@ApiUnauthorizedResponse()`：401
- `@ApiForbiddenResponse()`：403
- `@ApiNotFoundResponse()`：404
- `@ApiConflictResponse()`：409
- `@ApiTooManyRequestsResponse()`：429
- `@ApiInternalServerErrorResponse()`：500

完整列表与 `@ApiResponse()` 一一对应。

它们都可以写在方法或控制器上。

`@ApiResponse()` 除了 `status` 和 `description`，还接受 `type`、`isArray`、`example`、`examples` 等属性。

### 用 `standardSchema` 描述响应体

类 DTO 可以用 `type: RoomResponse` 指定响应模型。

Zod 项目直接用 `standardSchema`：

```ts
import { ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import { roomResponseSchema } from './room-response.schema.js';

@Get(':id')
@ApiOkResponse({
  description: '会议室详情',
  standardSchema: roomResponseSchema,
})
findOne(@Param('id') id: string) {
  return this.roomsService.findOne(id);
}

@Post()
@ApiCreatedResponse({
  description: '创建成功',
  standardSchema: roomResponseSchema,
})
create(@Body({ schema: createRoomSchema }) dto: CreateRoomDto) {
  return this.roomsService.create(dto);
}
```

这里的 `roomResponseSchema` 可以和第 35 章序列化器使用的 Schema 是同一个对象。

运行时输出契约与文档响应模型保持一致。

如果响应 Schema 带 `transform()`，文档会使用输出形状。

### `@ApiExtraModels()` 与 `$ref`

有些模型没有被任何 Controller 直接引用，但需要出现在文档的组件模型里。

用 `@ApiExtraModels(ExtraModel)` 登记。

也可以传给 `createDocument()`：

```ts
const documentFactory = () =>
  SwaggerModule.createDocument(app, config, {
    extraModels: [ExtraModel],
  });
```

结合 `getSchemaPath()` 可以生成 `$ref`：

```ts
import { getSchemaPath } from '@nestjs/swagger';

const schema = { $ref: getSchemaPath(ExtraModel) };
```

这条路径主要用于类 DTO 的 `oneOf`、`anyOf`、`allOf` 组合。

Zod 项目优先用 `z.union()`、`z.discriminatedUnion()`、`.and()` 等原生组合方式。

### `@ApiSchema()` 修改模型名称与说明

类 DTO 默认用类名作为 OpenAPI schema 名称。

用 `@ApiSchema({ name: 'CreateRoomRequest' })` 可以改名，`description` 可以补充说明。

`@ApiSchema()` 还接受 `deprecated`、`additionalProperties`、`example` 等整体 schema 关键字。

Zod 生成的组件名通常来自变量名或 Schema 元数据，不需要再套 `@ApiSchema()`。

### `@ApiProperty()` 与类 DTO

如果项目选择类 DTO，需要给每个属性加 `@ApiProperty()`：

```ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateRoomClassDto {
  @ApiProperty({ description: '会议室名称', maxLength: 80 })
  name!: string;

  @ApiProperty({ description: '容纳人数', minimum: 1 })
  capacity!: number;

  @ApiPropertyOptional({ description: '所在楼层', default: 1 })
  floor?: number;
}
```

没有装饰器的属性不会出现在文档里。

`@ApiPropertyOptional()` 等价于 `@ApiProperty({ required: false })`。

数组用 `{ type: [String] }` 或 `{ isArray: true }`。

枚举用 `{ enum: [...] }`；需要复用命名枚举时加 `enumName`。

循环类型用 `{ type: () => Node }` 延迟引用。

本项目使用 Zod，不维护类 DTO，因此这一节只用于读懂其他项目。

## 认证文档

接口使用 Bearer 令牌时，先在 `DocumentBuilder` 上注册认证方案：

```ts
const config = new DocumentBuilder()
  .setTitle('会议室预订 API')
  .setVersion('1.0')
  .addBearerAuth()
  .build();
```

然后在需要登录的控制器或方法上加：

```ts
import { ApiBearerAuth } from '@nestjs/swagger';

@ApiBearerAuth()
@Get('mine')
findMine() {
  return this.bookingsService.findMine();
}
```

Swagger UI 右上角会出现 Authorize 按钮。

输入令牌后，页面里的 Try it out 会自动带上 `Authorization: Bearer ...`。

这只是文档标记。

真正校验令牌的仍然是运行时守卫，漏写 `@ApiBearerAuth()` 不会导致接口失去保护。

其他内置方案：

- `@ApiBasicAuth()` 配合 `.addBasicAuth()`
- `@ApiCookieAuth()` 配合 `.addCookieAuth('sessionId')`
- `@ApiOAuth2([...])` 配合 `.addOAuth2()`
- `@ApiSecurity('scheme-name')` 配合 `.addSecurity('scheme-name', {...})`

公共接口可以显式标注不需要认证，例如使用 `@ApiSecurity({})` 或项目自定义的 `@Public()` 元数据。

文档里的认证标记不会自动同步到守卫，二者要在同一个装饰器里组合时使用 `applyDecorators()`。

## 文档生成选项

`createDocument(app, config, options)` 的第三个参数可以控制生成行为。

常用选项如下：

| 选项 | 作用 |
| --- | --- |
| `include` | 只包含指定模块的接口，用于拆多份文档 |
| `extraModels` | 额外纳入文档的模型 |
| `ignoreGlobalPrefix` | 文档路径忽略全局前缀 |
| `deepScanRoutes` | 扫描 `include` 模块继续导入的路由 |
| `operationIdFactory` | 自定义 operationId 生成规则 |
| `linkNameFactory` | 自定义响应 links 名称 |
| `autoTagControllers` | 是否自动按控制器名生成标签 |
| `onlyIncludeDecoratedEndpoints` | 只包含带 `@ApiIncludeEndpoint()` 的路由 |
| `excludeDynamicDefaults` | 排除运行时动态创建的默认值，保持文档稳定 |
| `exampleMaxDepth` | 限制示例的嵌套深度 |
| `standardSchemaConverter` | 自定义 Standard Schema 到 OpenAPI 的转换 |

常用示例：让 operationId 只使用方法名：

```ts
const documentFactory = () =>
  SwaggerModule.createDocument(app, config, {
    operationIdFactory: (_controllerKey, methodKey) => methodKey,
  });
```

默认 operationId 会带上控制器名和版本，例如 `RoomsController_findOne`。

生成客户端 SDK 时，较短的 `findOne` 更符合调用习惯。

但不同控制器有同名方法时会冲突，使用前要确认全应用的方法名唯一。

如果应用调用了 `app.setGlobalPrefix('api')`，默认文档路径也会带 `api` 前缀。

需要导出不带前缀的文档时传 `ignoreGlobalPrefix: true`。

### 全局参数与全局响应

所有接口都需要的请求头可以放到 `DocumentBuilder`：

```ts
const config = new DocumentBuilder()
  .setTitle('会议室预订 API')
  .setVersion('1.0')
  .addGlobalParameters({
    name: 'x-tenant-id',
    in: 'header',
    required: false,
  })
  .addGlobalResponse({
    status: 500,
    description: '服务器内部错误',
  })
  .build();
```

全局响应适合 401、429、500 这类每个接口都可能出现的状态。

接口自己的 404、409 仍然在方法上用 `@ApiResponse()` 描述。

不要把具体业务错误放到全局响应里。

## 多份文档与 UI 选项

一个模块化单体可以按业务域拆文档。

例如会议模块和预订模块各一份：

```ts
const roomsDocument = () =>
  SwaggerModule.createDocument(app, config, {
    include: [RoomsModule],
  });
SwaggerModule.setup('docs/rooms', app, roomsDocument);

const bookingsDocument = () =>
  SwaggerModule.createDocument(app, config, {
    include: [BookingsModule],
  });
SwaggerModule.setup('docs/bookings', app, bookingsDocument);
```

`include` 只列指定模块。

设置 `deepScanRoutes: true` 会把这些模块继续导入的模块也扫描进来。

每份文档有独立的 UI 与 JSON 地址。

需要在一个下拉框里切换多份文档时，启用 `explorer`：

```ts
SwaggerModule.setup('api', app, documentFactory, {
  explorer: true,
  swaggerOptions: {
    urls: [
      { name: 'Rooms', url: 'api/rooms-json' },
      { name: 'Bookings', url: 'api/bookings-json' },
    ],
  },
});
```

`swaggerOptions.urls` 指向的是 JSON 文档地址，不是 HTML 页面地址。

`SwaggerModule.setup()` 的第四个参数是 `SwaggerCustomOptions`。

常用字段：

| 字段 | 作用 |
| --- | --- |
| `ui` | 是否提供 Swagger UI |
| `raw` | 是否提供 JSON、YAML 原始文档，可传 `['json']` 只留 JSON |
| `jsonDocumentUrl` | 自定义 JSON 地址 |
| `yamlDocumentUrl` | 自定义 YAML 地址 |
| `useGlobalPrefix` | 文档路径是否加全局前缀 |
| `explorer` | 是否显示文档选择器 |
| `swaggerOptions` | 透传给 Swagger UI 的选项 |
| `customSiteTitle` | 页面标题 |
| `customCss`、`customJs` | 注入自定义样式或脚本 |
| `patchDocumentOnRequest` | 请求文档前修改文档对象 |

`ui` 与 `raw` 相互独立。

例如只保留 JSON 文档，不提供页面和 YAML：

```ts
SwaggerModule.setup('api', app, documentFactory, {
  ui: false,
  raw: ['json'],
});
```

此时 `/api-json` 可用，`/api` 和 `/api-yaml` 不可用。

完全关闭文档时传 `raw: false`。

## CLI 插件：类 DTO 项目的减负工具

如果项目使用类 DTO 和 `class-validator`，可以在 `nest-cli.json` 中启用 Swagger 插件：

```json
{
  "collection": "@nestjs/schematics",
  "sourceRoot": "src",
  "compilerOptions": {
    "plugins": [
      {
        "name": "@nestjs/swagger",
        "options": {
          "introspectComments": true,
          "classValidatorShim": true,
          "skipAutoHttpCode": false
        }
      }
    ]
  }
}
```

插件在编译阶段分析类 DTO 文件并自动补装饰器。

默认只分析文件名以 `.dto.ts` 或 `.entity.ts` 结尾的文件。

它会自动：

- 给 DTO 属性补 `@ApiProperty()`，除非属性使用了 `@ApiHideProperty()`
- 根据 `?` 设置 `required`
- 根据类型设置 `type` 或 `enum`
- 根据属性初始值设置 `default`
- 开启 `introspectComments` 后，从注释生成 description 与 `@example`
- 根据 `class-validator` 装饰器补充校验规则
- 给接口补响应装饰器与默认状态码

常用配置项：

| 选项 | 默认值 | 作用 |
| --- | --- | --- |
| `dtoFileNameSuffix` | `['.dto.ts', '.entity.ts']` | DTO 文件后缀 |
| `controllerFileNameSuffix` | `['.controller.ts']` | 控制器文件后缀 |
| `classValidatorShim` | `true` | 复用 class-validator 装饰器 |
| `introspectComments` | `false` | 从注释生成描述与示例 |
| `skipAutoHttpCode` | `false` | 关闭自动补 `@HttpCode()` |
| `skipDefaultValues` | `false` | 不根据初始值写 default |
| `autoFillEnumName` | `false` | 自动填写枚举名 |
| `esmCompatible` | 按文件检测 | 生成兼容 ESM 的代码 |

修改插件选项后要删除 `dist` 再重新构建。

插件只分析类 DTO。

Zod Schema 不需要它，也不会因为启用插件而自动生成额外说明。

项目主线使用 Zod，因此默认不启用这个插件，避免为了文档再维护一套类 DTO。

## 完整接入会议室项目

把以上配置放到 `main.ts` 的开发分支：

```ts
import { NestFactory, Reflector } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import {
  DocumentBuilder,
  SwaggerModule,
} from '@nestjs/swagger';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
const reflector = app.get(Reflector);

const config = new DocumentBuilder()
  .setTitle('会议室预订 API')
  .setDescription('会议室、预订、审批与统计接口')
  .setVersion('1.0')
  .addBearerAuth()
  .addGlobalResponse({
    status: 401,
    description: '未登录或令牌无效',
  })
  .build();

const documentFactory = () =>
  SwaggerModule.createDocument(app, config, {
    operationIdFactory: (_controllerKey, methodKey) => methodKey,
  });

if (process.env.NODE_ENV !== 'production') {
  SwaggerModule.setup('api', app, documentFactory);
}

await app.listen(Number(process.env.PORT ?? 3000));
```

控制器同时声明文档元数据与运行时输入输出 Schema：

```ts
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { roomResponseSchema } from './room-response.schema.js';
import { createRoomSchema } from './create-room.schema.js';

@ApiTags('rooms')
@ApiBearerAuth()
@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get(':id')
  @ApiOperation({ summary: '查询会议室详情' })
  @ApiOkResponse({
    description: '会议室详情',
    standardSchema: roomResponseSchema,
  })
  findOne(@Param('id') id: string) {
    return this.roomsService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: '创建会议室' })
  @ApiCreatedResponse({
    description: '创建成功',
    standardSchema: roomResponseSchema,
  })
  create(
    @Body({ schema: createRoomSchema }) dto: CreateRoomDto,
  ) {
    return this.roomsService.create(dto);
  }
}
```

请求体来自 `@Body({ schema })`，响应体来自 `@ApiCreatedResponse({ standardSchema })`。

序列化器用的也是同一个 `roomResponseSchema`。

这样文档、运行时输入校验、运行时输出裁剪三处共享一份契约。

修改一个字段时，三处会同时生效。

不会出现文档里有 `capacity`、实际响应里没有，或者实际响应多一个内部字段的情况。

## 文档不能代替什么

### 不能代替运行时校验

OpenAPI 文档是给人和工具读的。

HTTP 请求不会因为文档里写了 `required` 就自动被拒绝。

校验由 `StandardSchemaValidationPipe` 与参数上的 `schema` 完成。

### 不能代替权限检查

`@ApiBearerAuth()` 只是页面右上角出现一个锁图标。

没有对应守卫时，接口仍然可以被匿名访问。

文档也不应该泄露内部管理接口的完整路径。

生产环境关闭文档页面，或者只发布脱敏后的接口清单。

### 不能描述所有业务错误

OpenAPI 能描述状态码、响应结构，但无法表达“同一时间只能有一位审批人”这类业务规则。

这些规则应写在接口描述里，同时在 Service 中执行。

### 不要把内部 Schema 全部导出

只给外部接口挂文档 Schema。

内部管理、调试和健康检查接口可以用 `@ApiExcludeEndpoint()` 或 `@ApiExcludeController()` 排除。

需要显式列出时才包含时，打开 `onlyIncludeDecoratedEndpoints` 并使用 `@ApiIncludeEndpoint()`。

## 常见错误与检查顺序

### 页面能打开，但没有任何接口

检查 `SwaggerModule.setup()` 的挂载路径与访问地址是否一致。

确认 `createDocument()` 接收的是应用实例而不是模块类。

如果用了 `include`，确认模块列表没有写错。

### 请求体模型是空的

Zod 项目先检查参数是否写成 `@Body({ schema })`。

只写 `@Body()` 而不给 schema 时，文档无法知道请求体结构。

类 DTO 项目检查属性是否缺少 `@ApiProperty()`，或者文件后缀不符合 CLI 插件默认规则。

### 响应示例和实际返回不一致

检查文档里的 `standardSchema` 是否与序列化器使用的 Schema 是同一个对象。

如果文档用类 DTO、序列化器用 Zod，两套规则很容易漂移。

### 生产环境被人打开了 `/api-json`

检查 `SwaggerModule.setup()` 是否被 `NODE_ENV !== 'production'` 包住。

只给 UI 路径加中间件不够，JSON 和 YAML 地址同样会泄露完整接口结构。

### 启用了版本号，文档路径缺少 `/v1`

检查是否是同步调用 `createDocument()` 且在 `app.enableVersioning()` 之前执行。

改用工厂函数延迟生成，或者调整调用顺序。

## 本章小结

本章围绕“OpenAPI 与 Swagger 接口文档”展开，依次讲清：OpenAPI、Swagger 与 `@nestjs/swagger` 的区别、安装与最小接入、让 Zod Schema 出现在文档里、描述操作、标签与响应、认证文档、文档生成选项、多份文档与 UI 选项、CLI 插件：类 DTO 项目的减负工具、完整接入会议室项目、文档不能代替什么、常见错误与检查顺序。


OpenAPI 是接口描述规范，Swagger UI 与 Scalar 只是它的渲染界面。`@nestjs/swagger` 通过 `DocumentBuilder` 生成文档级信息，通过 `SwaggerModule.createDocument()` 扫描控制器生成接口描述，再用 `setup()` 挂载 UI 与 JSON、YAML 地址。Zod 4.2 及以上的 Schema 可以直接被转换成 OpenAPI 3.0，参数装饰器上的 `schema` 会自动生成请求体与参数，响应可以用 `standardSchema` 绑定同一份输出 Schema。文档路由不受守卫保护，必须只在非生产环境公开或自行保护全部三个地址。CLI 插件只服务类 DTO 项目，Zod 主线不需要启用。

## 参考链接

- [NestJS OpenAPI Introduction](https://docs.nestjs.com/openapi/introduction)
- [NestJS OpenAPI Types and Parameters](https://docs.nestjs.com/openapi/types-and-parameters)
- [NestJS OpenAPI Operations](https://docs.nestjs.com/openapi/operations)
- [NestJS OpenAPI Security](https://docs.nestjs.com/openapi/security)
- [NestJS OpenAPI Mapped Types](https://docs.nestjs.com/openapi/mapped-types)
- [NestJS OpenAPI Decorators](https://docs.nestjs.com/openapi/decorators)
- [NestJS OpenAPI CLI Plugin](https://docs.nestjs.com/openapi/cli-plugin)
- [NestJS OpenAPI Other Features](https://docs.nestjs.com/openapi/other-features)
- [OpenAPI Specification](https://swagger.io/specification/)
- [Zod JSON Schema](https://zod.dev/json-schema)

---

← [第 41 章 Winston 日志与 Nest 集成](41-Winston日志与Nest集成.md) · [返回教程目录](../../README.md) · [第 43 章 平台无关、独立应用上下文与 HTTP Adapter](43-平台无关独立应用上下文与HTTPAdapter.md) →
