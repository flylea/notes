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

## 参考拆解：Swagger 接入与基础装饰器

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

后端开发完接口后，需要给前端一份接口文档，描述有哪些接口，是 GET 还是 POST，有哪些参数，响应是什么。

但是写完代码后再去单独写一份这样的文档还是很麻烦的，并且改动接口之后也要同步去修改接口文档。

能不能自动生成 API 接口文档呢？

是可以的，就是这节要讲的 swagger。

我们新建个项目：
```bash
nest new swagger-test -p npm
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

安装 swagger 的包：

```bash
npm install --save @nestjs/swagger
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后在 main.ts 添加这样一段代码：

![图 3](../../assets/nest-ref/5f87246c5fd6.png)

*图 3：参考教程中与“然后在 main.ts 添加这样一段代码：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6c645be06c5b4a17b5559a461ab31592~tplv-k3u1fbpfcp-watermark.image?)。*

```js
const config = new DocumentBuilder()
    .setTitle('Test example')
    .setDescription('The API description')
    .setVersion('1.0')
    .addTag('test')
    .build();
const document = SwaggerModule.createDocument(app, config);
SwaggerModule.setup('doc', app, document);
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

通过 DocumentBuilder 创建 config。

然后用 SwaggerModule.createDocument 根据 config 创建文档。

之后用 SwaggerModule.setup 指定在哪个路径可以访问文档。

跑起来试试：

```bash
npm run start:dev
```

访问 http://localhost:3000/doc 就可以看到 swagger 的 api 文档了：

![图 4](../../assets/nest-ref/334ff1c79423.png)

*图 4：参考教程中与“访问 http://localhost:3000/doc 就可以看到 swa…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e8b17204d5704ab6ad958322794bb88d~tplv-k3u1fbpfcp-watermark.image?)。*

和 DocumentBuilder 填的配置的对应关系如下：

![图 5](../../assets/nest-ref/c3838574ed82.png)

*图 5：参考教程中与“和 DocumentBuilder 填的配置的对应关系如下：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/945dc014c5984efb9736936dc06507b8~tplv-k3u1fbpfcp-watermark.image?)。*

现在只有一个接口，调用会返回 hello world：

![图 6](../../assets/nest-ref/9f216ed66007.png)

*图 6：参考教程中与“现在只有一个接口，调用会返回 hello world：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/517ff7aef95d45eb808e1de8b20bcf73~tplv-k3u1fbpfcp-watermark.image?)。*

点击 try it out，再点击 execute，就可以看到返回的响应体和 header：

![图 7](../../assets/nest-ref/19e6c40864bd.png)

*图 7：参考教程中与“点击 try it out，再点击 execute，就可以看到返回的响应体和…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4e13e86f9de74368b7453cabcb54fc95~tplv-k3u1fbpfcp-watermark.image?)。*

我们在 AppController 加几个接口试试：

```ts
@Get('aaa')
aaa(@Query('a1') a1, @Query('a2') a2) {
    console.log(a1, a2);
    return 'aaa success';
}

@Get('bbb/:id')
bbb(@Param('id') id) {
    console.log(id);
    return 'bbb success';
}

@Post('ccc')
ccc(@Body('ccc') ccc) {
    console.log(ccc);
    return 'ccc success';
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

加了一个有 query 参数、一个有 param 参数、一个有 body 参数的接口。

刷新下可以看到，这几个接口都列出来了：

![图 8](../../assets/nest-ref/6162ffd65574.png)

*图 8：参考教程中与“刷新下可以看到，这几个接口都列出来了：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cfd5095e658f45e68550100fb4ac439d~tplv-k3u1fbpfcp-watermark.image?)。*

但是都没有 param 的描述和 response 的描述：

![图 9](../../assets/nest-ref/8e2913af87d9.png)

*图 9：参考教程中与“但是都没有 param 的描述和 response 的描述：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/92a96da2278c45c5a9fb83dad8e8ad9c~tplv-k3u1fbpfcp-watermark.image?)。*

这时就需要我们手动标注了：

```ts
@ApiOperation({ summary: '测试 aaa',description: 'aaa 描述' })
@ApiResponse({
    status: HttpStatus.OK,
    description: 'aaa 成功',
    type: String
})
@Get('aaa')
aaa(@Query('a1') a1, @Query('a2') a2) {
    console.log(a1, a2);
    return 'aaa success';
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

给 aaa 接口添加 @ApiOperation 和 @ApiResponse 的装饰器。

这俩分别是指定这个接口的描述，接口的响应的。

![图 10](../../assets/nest-ref/2eb0a91858ca.png)

*图 10：参考教程中与“这俩分别是指定这个接口的描述，接口的响应的。”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dc02071eead047c9a037c29fa5d197a0~tplv-k3u1fbpfcp-watermark.image?)。*

再加上 @ApiQuery 来添加 query 参数的说明：

![图 11](../../assets/nest-ref/3b0c6b11d503.png)

*图 11：参考教程中与“再加上 @ApiQuery 来添加 query 参数的说明：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ddab64ec2ad04c35a54f79245f26786d~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
@ApiQuery({
    name: 'a1',
    type: String,
    description: 'a1 param',
    required: false,
    example: '1111',
})
@ApiQuery({
    name: 'a2',
    type: Number,
    description: 'a2 param',
    required: true,
    example: 2222,
})
```

刷新下，可以看到 swagger 文档里出现了这两个参数的说明：

![图 12](../../assets/nest-ref/d3d87ba3edd2.png)

*图 12：参考教程中与“刷新下，可以看到 swagger 文档里出现了这两个参数的说明：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0be733a2a8eb4701b4dcc4f7b4dcbf4e~tplv-k3u1fbpfcp-watermark.image?)。*

点击 try it out 和 execute，就可以看到发送了请求并返回了响应：

![图 13](../../assets/nest-ref/2d069b2db968.png)

*图 13：参考教程中与“点击 try it out 和 execute，就可以看到发送了请求并返回了…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/05da071c7fcb46b9a3da7a347735529c~tplv-k3u1fbpfcp-watermark.image?)。*

这样，一个接口就描述完了：

![图 14](../../assets/nest-ref/31d001444d0b.png)

*图 14：参考教程中与“这样，一个接口就描述完了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5427ccb8ee86457ea1059b164eff0b30~tplv-k3u1fbpfcp-watermark.image?)。*

通过 @ApiOperation 描述接口的信息，@ApiResponse 描述返回值信息，@ApiQuery 描述 query 参数信息。

就能生成对应的 swagger 文档：

![图 15](../../assets/nest-ref/34c4add17b1b.png)

*图 15：参考教程中与“就能生成对应的 swagger 文档：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4360aa09d0a446d2bfa7039ea93a2f82~tplv-k3u1fbpfcp-watermark.image?)。*

我们接着来生成 bbb 接口的 swagger 文档：

![图 16](../../assets/nest-ref/70331dd6b70d.png)

*图 16：参考教程中与“我们接着来生成 bbb 接口的 swagger 文档：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ea2eee5a5bc846a18f17590b9e88fbfe~tplv-k3u1fbpfcp-watermark.image?)。*

这里用到的是 @ApiParam 而不是 @ApiQuery，其余部分一样：
```ts
@ApiOperation({ summary: '测试 bbb',description: 'bbb 描述' })
@ApiResponse({
    status: HttpStatus.OK,
    description: 'bbb 成功',
    type: String
})
@ApiParam({
    name: 'id',
    description: 'ID',
    required: true,
    example: 222,
})
```

刷新可以看到 bbb 接口的文档：

![图 17](../../assets/nest-ref/7457bab6c753.png)

*图 17：参考教程中与“刷新可以看到 bbb 接口的文档：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/928e4e0819c64c60a839dc77b203fba8~tplv-k3u1fbpfcp-watermark.image?)。*

那如果 id 不合法的时候，我返回了一个 401 的响应呢？

那就再加一个 @ApiResponse

![图 18](../../assets/nest-ref/1ca61d9c5cb5.png)

*图 18：参考教程中与“那就再加一个 @ApiResponse”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dbebbca1221c4ff1bcb7f07bb0087faa~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
@ApiOperation({ summary: '测试 bbb',description: 'bbb 描述' })
@ApiResponse({
    status: HttpStatus.OK,
    description: 'bbb 成功',
    type: String
})
@ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'id 不合法'
})
@ApiParam({
    name: 'id',
    description: 'ID',
    required: true,
    example: 222,
})
@Get('bbb/:id')
bbb(@Param('id') id: number) {
    console.log(id);
    if(id !== 111) {
      throw new UnauthorizedException();
    }
    return 'bbb success';
}
```

刷新下，可以看到 swagger 文档标识出了这两种响应：

![图 19](../../assets/nest-ref/3b2bc03ee10b.png)

*图 19：参考教程中与“刷新下，可以看到 swagger 文档标识出了这两种响应：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d1e6369dab694daeb2afbc546cfa201b~tplv-k3u1fbpfcp-watermark.image?)。*

## 本章小结

OpenAPI 描述接口结构，Swagger UI 或 Scalar 负责把描述渲染成页面。

Zod Schema 同时承担运行时的输入校验、输出序列化和文档模型，减少重复维护。

文档页面只在需要的环境注册，生产环境不要默认暴露可试调接口。

下一篇继续补充操作摘要、分组、参数说明和错误响应，让生成的文档能直接用于联调。

## 参考链接

- [NestJS: OpenAPI Introduction](https://docs.nestjs.com/openapi/introduction)
- [NestJS: OpenAPI Types and Parameters](https://docs.nestjs.com/openapi/types-and-parameters)
- [OpenAPI Specification](https://swagger.io/specification/)
