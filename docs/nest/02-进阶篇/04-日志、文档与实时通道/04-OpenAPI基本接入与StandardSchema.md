# OpenAPI 基本接入与 Standard Schema

前端要调用“创建会议室”接口，需要知道路径、请求体、成功响应和错误结构。

手写文档在字段改名或校验规则变化后很容易过期。

NestJS 可以从 Controller 装饰器和 Zod Schema 生成 OpenAPI 文档，让接口说明跟着代码一起变化。

OpenAPI 是一份机器可读的接口描述规范，Swagger UI 和 Scalar 只是阅读这份描述的页面。

![Swagger UI 按标签展示同一份 OpenAPI 文档中的路径和操作](../../assets/1101-1-swagger-ui.png)

*图 1：Swagger UI 读取 OpenAPI JSON 后渲染路径、参数和响应，页面样式不改变接口契约。*

## 让应用生成 OpenAPI 文档

项目已安装 `@nestjs/swagger@12.2.0`，入口使用 `NodeAdapter`。

`DocumentBuilder` 描述文档标题、版本和认证方案。

`SwaggerModule.createDocument()` 扫描应用路由并生成 OpenAPI 对象。

```ts
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

const config = new DocumentBuilder()
  .setTitle('会议室预订 API')
  .setDescription('会议室、预订、审批与统计接口')
  .setVersion('1.0')
  .addBearerAuth(
    { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    'access-token',
  )
  .build();

const documentFactory = () =>
  SwaggerModule.createDocument(app, config);
```

这段配置只声明文档信息和认证方案，还没有向浏览器暴露页面。

项目在 `main.ts` 先设置全局前缀，再注册文档页面。

```ts
app.setGlobalPrefix('api');

if (configService.get<string>('environment') !== 'production') {
  SwaggerModule.setup('api/docs', app, documentFactory);
}
```

开发环境会把页面挂到 `/api/docs`，JSON 文档地址是 `/api/docs-json`。

生产环境不注册页面和 JSON 地址，避免匿名用户读取全部接口结构。

`documentFactory` 让文档在第一次访问时生成，减少启动扫描时间。

如果应用启用了 API 版本控制，也要在版本配置完成后再生成文档。

## 请求和响应共用一份 Schema

输入校验使用 `@Body({ schema })`，文档生成器可以直接读取同一个 Zod Schema。

输出序列化使用输出 Schema，响应文档也引用同一个对象。

```ts
const createRoomSchema = z.object({
  name: z.string().min(1).max(80),
  capacity: z.number().int().min(1).max(200),
});

@Post()
@ApiCreatedResponse({
  description: '会议室创建成功',
  standardSchema: roomResponseSchema,
})
create(
  @Body({ schema: createRoomSchema }) input: CreateRoomInput,
  @CurrentUser() user: AuthUser,
) {
  return this.roomsService.create(input, user.id);
}
```

上面的 `createRoomSchema` 同时决定运行时校验和请求体文档。

`roomResponseSchema` 同时决定实际返回的字段和文档中的响应模型。

修改一个字段后，校验、序列化和文档会从同一份定义更新。

如果文档用一套类 DTO，运行时校验用另一套 Zod Schema，两套规则还是会逐渐偏离。

![请求校验、响应序列化和 OpenAPI 文档都从同一份 Schema 生成](../../assets/0344-1-contract-source.svg)

*图 2：Schema 是接口契约的来源，Pipe 校验输入，Interceptor 裁剪输出，OpenAPI 只负责描述它。*

## 文档和工作环境分开

开发环境需要 Swagger 页面来查看参数和试用接口。

生产环境不一定需要公开 API 结构，尤其是内部管理接口。

文档是否创建由启动配置决定，不能由请求头临时打开。

`NODE_ENV` 或 `environment` 来自已经校验的配置，不在控制器里读取任意请求值。

如果确实需要生产文档，可以在构建时导出 JSON 交给内部文档门户。

不要把可试调的 Swagger UI 直接暴露在公网上。

## 常见失败与恢复

页面能打开但没有接口时，检查 `createDocument(app, config)` 是否传入应用实例。

如果所有路径少了一段前缀，检查 `app.setGlobalPrefix('api')` 与文档生成的顺序。

Controller 已实现但请求体为空，检查参数是否使用了 `@Body({ schema })`。

返回内容和文档不一致时，检查 `@ApiCreatedResponse()` 的 `standardSchema` 是否和序列化器相同。

生产环境还能访问 `/api/docs-json` 时，检查 `SwaggerModule.setup()` 是否被环境条件保护。

只给 `/api/docs` 加中间件不够，JSON 文档地址也要由启动条件关闭。

## 本章小结

OpenAPI 描述接口结构，Swagger UI 或 Scalar 负责把描述渲染成页面。

Zod Schema 同时承担运行时的输入校验、输出序列化和文档模型，减少重复维护。

文档页面只在需要的环境注册，生产环境不要默认暴露可试调接口。

下一篇继续补充操作摘要、分组、参数说明和错误响应，让生成的文档能直接用于联调。

## 参考链接

- [NestJS: OpenAPI Introduction](https://docs.nestjs.com/openapi/introduction)
- [NestJS: OpenAPI Types and Parameters](https://docs.nestjs.com/openapi/types-and-parameters)
- [OpenAPI Specification](https://swagger.io/specification/)
