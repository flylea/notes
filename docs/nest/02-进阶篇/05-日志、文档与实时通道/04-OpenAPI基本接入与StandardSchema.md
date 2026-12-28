# OpenAPI 基本接入与 Standard Schema

前端准备接入“新建会议室”接口时，需要知道请求方法、路径、字段约束、成功响应和失败结构。
如果这些信息靠口头同步或手写文档维护，字段改名、校验规则收紧之后很快就会对不上。
`meeting-api` 已经装了 `@nestjs/swagger@12.2.0`，并让输入校验与接口文档共用同一份 Zod Schema。
OpenAPI 是一份机器可读的接口描述规范，Swagger UI 和 Scalar 只是读取这份描述的页面。
这一章先确认文档入口在哪里打开，再解释输入、输出 Schema 与运行时行为之间的真实边界。

![Swagger UI 按标签展示同一份 OpenAPI 文档中的路径和操作](../../assets/1101-1-swagger-ui.png)

*图 1：Swagger UI 读取 OpenAPI JSON 后渲染路径、参数和响应，换一个页面样式不会改变接口契约。*

## 文档入口配置与访问地址

当前 `src/main.ts` 在创建应用之后直接生成文档，并且只在非生产环境注册页面。

```ts
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

const swaggerConfig = new DocumentBuilder()
  .setTitle('会议室预订系统 API')
  .setDescription(
    'NestJS 12 学习记录 · 会议室预订系统参考实现。\n\n' +
      '成功响应统一为 `{ data, meta? }`，错误统一为 `{ statusCode, message, error, requestId }`。',
  )
  .setVersion('1.0.0')
  .addBearerAuth(
    { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    'access-token',
  )
  .build();

if (!isProduction) {
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);
}
```

`DocumentBuilder` 只收集文档标题、版本和安全方案，`createDocument()` 才会扫描控制器、参数装饰器和响应装饰器，拼出 OpenAPI 对象。
`SwaggerModule.setup('api/docs', app, document)` 把页面挂在 `/api/docs`，同时默认提供 `/api/docs-json` 和 `/api/docs-yaml` 两份原始文档。
这里的路径参数是完整的 `api/docs`，因为 `setup()` 默认不会自动拼接全局前缀 `api`；如果写成 `setup('docs', ...)`，页面地址会变成 `/docs`。

项目选择在启动时生成一次文档对象，也可以传一个 `() => SwaggerModule.createDocument(app, swaggerConfig)` 工厂函数，把生成推迟到第一次请求，启动会快一点，但打开文档时会多一次扫描。
`app.setGlobalPrefix('api')` 要在生成文档之前调用，否则文档里的路径可能缺少前缀，或者与真实地址不一致。

## 输入 Schema 同时服务校验与文档

会议室创建接口的输入规则定义在 `createRoomSchema` 里，类型由它推导出来。

```ts
import { z } from 'zod';
import { RoomStatus } from '../../../common/enums.js';

export const createRoomSchema = z.object({
  name: z.string().min(2).max(100),
  capacity: z.coerce.number().int().min(1).max(500),
  location: z.string().min(2).max(200),
  equipment: z.array(z.string()).max(20).optional(),
  status: z.enum(RoomStatus).optional(),
});

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
```

控制器把 `createRoomSchema` 挂在 `@Body({ schema })` 上，项目全局注册的 `StandardSchemaValidationPipe` 会在进入方法前校验并转换请求体。
传入的 `capacity` 是字符串 `"20"` 时，`z.coerce.number()` 会把它转成数字，缺失或超出范围则直接返回 400。

`SwaggerModule.createDocument()` 扫描路由时读的是同一份 Schema，通过 Standard Schema 规范里的 `~standard.jsonSchema` 转成 OpenAPI 的 JSON Schema，所以文档里的字段和约束不需要再抄一遍。

```ts
import { Body, Controller, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { wrappedSchema } from '../../common/dto/pagination.schema.js';

const roomDoc = wrappedSchema(roomResponseSchema);

@ApiTags('rooms')
@Controller('rooms')
export class RoomsController {
  @Post()
  @ApiOperation({ summary: '新建会议室（ADMIN）' })
  @ApiCreatedResponse({ standardSchema: roomDoc })
  create(@Body({ schema: createRoomSchema }) dto: CreateRoomInput) {
    return this.roomsService.create(dto);
  }
}
```

`roomDoc` 由 `wrappedSchema(roomResponseSchema)` 生成，形状是 `{ data: room }`，刚好对应 `ResponseInterceptor` 给客户端的外壳。
`@ApiCreatedResponse({ standardSchema: roomDoc })` 让文档里的 201 响应显示这个外壳和字段说明。

Zod 4 的 Schema 原生实现 `~standard.jsonSchema`，普通对象、可选字段和枚举都能转成文档模型；如果换成只实现 `~standard.validate` 的自定义 Schema，Swagger 会打印跳过该 Schema 的警告，这时要在 `createDocument()` 的第三个参数里传 `standardSchemaConverter` 自己转换。
文档里出现一个字段，不代表请求一定会带它，也不代表响应一定会返回它，文档只描述契约的形状。

![输入 Schema 驱动校验和文档，输出 Schema 只描述文档](../../assets/0344-1-contract-source.svg)

*图 2：输入 Schema 走 Pipe 做运行时校验，也供 Swagger 生成请求模型；输出 Schema 只在生成响应文档时读取，运行时响应由拦截器和代码决定。*

## 响应 Schema 不等于运行时序列化

`ResponseInterceptor` 目前只做一件事：把控制器返回的普通对象包成 `{ data }`，把 `{ items, meta }` 包成 `{ data: items, meta }`。
它不读取 `@ApiOkResponse()` 上的 `standardSchema`，也不会因为某个字段没写进 Schema 就把它删掉。
如果 Service 多查了一个 `internalNote` 字段并原样返回，客户端仍然会收到它；`@ApiOkResponse` 不会在运行时拦截或校验任何东西。

项目现在依靠查询层的 `select(...USER_PUBLIC_FIELDS)` 控制返回字段，这是一条团队约定，不是框架强制。
要让输出 Schema 真正参与运行时，需要注册 Nest 12 的 `StandardSchemaSerializerInterceptor`，并在路由上声明 `@SerializeOptions({ schema })`，具体写法和与 `ResponseInterceptor` 的先后顺序在 [Serialization 与输出 Schema](../03-输入输出与错误处理/04-Serialization与输出Schema.md) 里已经讲过。
如果只改 Swagger 文档而没有注册序列化拦截器，文档看起来变严格了，客户端实际收到的字段没有任何变化。

## 开发环境开放，生产环境收口

当前入口用 `ConfigService` 读取 `environment`，生产环境既不注册 `/api/docs`，也不注册 `/api/docs-json`。
开发环境还要把 Helmet 的 CSP 放宽，`main.ts` 里写成 `helmet({ contentSecurityPolicy: false })`，否则 Swagger UI 的内联脚本会被浏览器拦下，页面只剩空白。
生产环境保留 Helmet 的默认 CSP，不提供可试调的文档页面，避免匿名用户读到全部接口结构和示例。

如果内部确实需要生产文档，比较稳妥的做法是在构建或发布流程里导出 OpenAPI JSON，放到受控的内部文档门户，而不是在公网进程上打开 Swagger UI。
不要把“打开文档”做成请求头或查询参数控制，那等于给所有访问者留了开关。

## 常见故障与恢复

打开 `/api/docs` 返回 404，先确认当前 `environment` 是否为生产，再看 `SwaggerModule.setup()` 的路径有没有包含 `api` 前缀。
页面能打开但左侧没有接口，检查 `createDocument(app, ...)` 是否传入了应用实例，以及控制器是否已经注册到某个被导入的模块。

请求体在文档里是空的，检查参数是否写成 `@Body({ schema: createRoomSchema })`，只写 `@Body()` 时 Swagger 拿不到任何字段信息。
接口的路径少了 `/api`，把 `app.setGlobalPrefix('api')` 移到 `createDocument()` 之前，并确认没有把全局前缀重复写进控制器路径。

页面加载后一片空白，先看浏览器控制台的 CSP 报错；开发环境需要放宽文档路由的 CSP，生产环境不应该靠全局关闭 CSP 来解决。
文档字段和实际返回不一致，先对照 `wrappedSchema()` 或 `paginatedSchema()` 是否包对了外壳，再检查是否把响应 Schema 误当成了运行时序列化器。

接口带着额外字段返回，按上一节的流程补 `StandardSchemaSerializerInterceptor` 和 `@SerializeOptions()`，同时确认两个拦截器的注册顺序，别让白名单校验落在 `{ data }` 外壳上却按业务对象去裁剪。
生产环境还能访问 `/api/docs-json`，检查环境变量文件和 `ConfigService` 的取值，不要只给页面路径加中间件而漏掉 JSON 地址。

下一章补齐操作的标签、摘要、参数、响应和 `operationId`，让生成的文档可以直接拿来联调，也可以交给客户端生成工具。
