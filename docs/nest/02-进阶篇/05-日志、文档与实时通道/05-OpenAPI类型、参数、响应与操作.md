# OpenAPI 类型、参数、响应与操作

自动生成的文档如果只有路径和方法名，联调人员仍然看不懂每个接口做什么。

会议室接口还需要分组、摘要、路径参数说明、成功响应和常见失败响应。

这些信息由 OpenAPI 装饰器补在 Controller 上，同时不会改变运行时校验。

![一个 OpenAPI 操作由标签、摘要、参数、请求体和响应组成](../../assets/0345-1-openapi-operation.svg)

*图 1：文档把一个接口拆成可检索的操作，输入来自参数装饰器，输出来自响应装饰器和 Schema。*

## 按业务域分组并补摘要

`@ApiTags('rooms')` 把会议室接口放进同一组。

`@ApiOperation()` 给操作补简短摘要和说明。

```ts
@ApiTags('rooms')
@ApiBearerAuth('access-token')
@Controller('rooms')
export class RoomsController {
  @Get(':id')
  @ApiOperation({
    summary: '查询会议室详情',
    description: '按会议室编号返回名称、容量和当前状态。',
  })
  findOne(@Param('id', { schema: roomIdSchema }) id: string) {
    return this.roomsService.findOne(id);
  }
}
```

上面的 `@ApiTags()` 让文档按业务域折叠，而不是按内部类名混杂。

`summary` 显示在接口列表中，`description` 在展开后显示。

摘要写清楚“这个接口完成什么”，不要把实现细节写成一篇说明。

查询参数和路径参数来自 `@Query({ schema })`、`@Param('id', { schema })`。

文档生成器会读取这些 Schema，不需要再手写一份字段名。

请求头确实参与业务时，再用 `@ApiHeader()` 补充说明。

## 描述成功和失败响应

成功响应用 `@ApiOkResponse()`、`@ApiCreatedResponse()` 等快捷装饰器。

响应模型继续使用输出 Schema。

```ts
@Post()
@ApiCreatedResponse({
  description: '创建成功',
  standardSchema: roomResponseSchema,
})
@ApiConflictResponse({
  description: '会议室名称已存在',
})
create(@Body({ schema: createRoomSchema }) input: CreateRoomInput) {
  return this.roomsService.create(input);
}
```

这段代码把 201 成功响应和 409 冲突响应一起写进文档。

`standardSchema` 决定 201 响应体的字段结构。

409 只有描述时，响应体仍使用统一错误过滤器生成的结构。

如果前端需要根据错误码处理，错误响应也应挂上统一的错误 Schema。

常见状态码都有对应快捷装饰器，例如 `@ApiBadRequestResponse()`、`@ApiUnauthorizedResponse()` 和 `@ApiNotFoundResponse()`。

需要更复杂示例时使用 `@ApiResponse({ status, description, standardSchema })`。

`description` 说明业务条件，具体触发规则仍然写在 Service 和错误处理章节。

## 控制 Operation ID 和排除内部接口

客户端 SDK 生成器常用 `operationId` 作为方法名。

默认值会带控制器名，可以在 `createDocument()` 中用工厂函数缩短。

```ts
const documentFactory = () =>
  SwaggerModule.createDocument(app, config, {
    operationIdFactory: (_controllerKey, methodKey) => methodKey,
  });
```

上面的配置让 `RoomsController.findOne` 的 operationId 变成 `findOne`。

如果不同控制器都有 `findOne`，短名称会冲突，需要带上资源名。

内部健康检查、调试路由不在对外文档中时，使用 `@ApiExcludeEndpoint()` 或 `@ApiExcludeController()`。

需要只展示明确标记的接口时，可以打开 `onlyIncludeDecoratedEndpoints`，再给目标接口加 `@ApiIncludeEndpoint()`。

这类选项适合内部接口很多的单体应用，但规则要在团队内保持一致。

![Scalar 可以读取同一份 OpenAPI JSON，只改变文档界面的展示方式](../../assets/1102-1-scalar-ui.png)

*图 2：切换 UI 不会改变接口契约；影响字段和状态码的是 Controller 与 Schema 的文档元数据。*

## 常见失败与恢复

文档里缺少请求体模型时，检查参数是否写了 `@Body({ schema })`。

查询参数出现在错误位置时，检查使用的是 `@Query()` 还是手写的 `@ApiQuery()`。

错误响应的 Schema 和实际响应不一致时，检查全局异常过滤器与 `@ApiResponse()` 是否引用同一个标准错误结构。

operationId 重复导致客户端生成失败时，把控制器资源名加回生成规则。

内部接口出现在生产文档时，先确认文档只在需要的环境注册，再用排除装饰器补充边界。

## 参考拆解：DTO、响应模型与接口分组

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

然后再来写 ccc 接口的文档：

ccc 接收的是请求体的参数，我们创建个 CccDto。

![图 3](../../assets/nest-ref/c11594ab6426.png)

*图 3：参考教程中与“ccc 接收的是请求体的参数，我们创建个 CccDto。”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/185022403c7a4b05bcb40432470b2e50~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
export class CccDto {
    aaa: string;
    bbb: number;
    ccc: Array<string>;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

接收参数通过 dto 来接收，而返回值放在 vo 里：

```ts
@Post('ccc')
ccc(@Body('ccc') ccc: CccDto) {
    console.log(ccc);
    return {
      aaa: 111,
      bbb: 222
    };
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

创建个 vo 的 class：

![图 4](../../assets/nest-ref/a0fac10a3416.png)

*图 4：参考教程中与“创建个 vo 的 class：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d057b89a9f934284bdc503a5ab75cb63~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
export class CccVo {
    aaa: number;
    bbb: number;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

返回值就可以改成这样了：

```ts
@Post('ccc')
ccc(@Body('ccc') ccc: CccDto) {
    console.log(ccc);

    const vo = new CccVo();
    vo.aaa = 111;
    vo.bbb = 222;
    return vo;
}
```

这里的 dto、vo 随便搜一下就能查到解释：

![图 5](../../assets/nest-ref/9881a7e14c17.png)

*图 5：参考教程中与“这里的 dto、vo 随便搜一下就能查到解释：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7b8dc9e339e846f19a8129d2836abd43~tplv-k3u1fbpfcp-watermark.image?)。*

在 Nest 里要能清楚的区分 dto、vo、entity 的区别：

![图 6](../../assets/nest-ref/78517e7ae44e.png)

*图 6：参考教程中与“在 Nest 里要能清楚的区分 dto、vo、entity 的区别：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/edaa8bcb7b60410381818bb437fc9e9e~tplv-k3u1fbpfcp-watermark.image?)。*

dto 是 data transfer object，用于参数的接收。

vo 是 view object，用于返回给视图的数据的封装。

而 entity 是和数据库表对应的实体类。

然后我们继续来写 ccc 接口的 swagger 文档。

很容易想到，body 的描述是通过 @ApiBody 的装饰器：

![图 7](../../assets/nest-ref/555a595b40ab.png)

*图 7：参考教程中与“很容易想到，body 的描述是通过 @ApiBody 的装饰器：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/39542f0b140443f185e16d6284e94628~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
@ApiOperation({summary:'测试 ccc'})
@ApiResponse({
    status: HttpStatus.OK,
    description: 'ccc 成功',
    type: CccVo
})
@ApiBody({
    type: CccDto
})
@Post('ccc')
ccc(@Body('ccc') ccc: CccDto) {
    console.log(ccc);

    const vo = new CccVo();
    vo.aaa = 111;
    vo.bbb = 222;
    return vo;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

刷新页面，你会看到除了接口外，还生成了俩 schema。

![图 8](../../assets/nest-ref/54662393102d.png)

*图 8：参考教程中与“刷新页面，你会看到除了接口外，还生成了俩 schema。”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8d78231587744afbacb85f8c3c7fc3e9~tplv-k3u1fbpfcp-watermark.image?)。*

也就是说对象的响应会对应 swagger 的 schema。

只不过现在 CccDto、CccVo 的 schema 没有内容，这是因为我们还没有标注。

在 CccDto 加一下：

![图 9](../../assets/nest-ref/556210155d43.png)

*图 9：参考教程中与“在 CccDto 加一下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/abb3e22b2a6447c8a5232f2a7e57c1cb~tplv-k3u1fbpfcp-watermark.image?)。*

aaa、bbb、ccc 通过 @ApiProperty 标识下，并且 bbb 是 @ApiPropertyOptional，也就是可选，这个和 @ApiProperty({ required: false }) 等价。

aaa 可以传 enum 的值，取值范围是 a1、a2、a3。

同样，CccVo 也加一下：

```ts
import { ApiProperty } from "@nestjs/swagger";

export class CccVo {
    @ApiProperty({ name: 'aaa' })
    aaa: number;

    @ApiProperty({ name: 'bbb' })
    bbb: number;
}
```

刷新下，现在就可以看到 CccDto、CccVo 的 schema 有属性了：

![图 10](../../assets/nest-ref/002e15756ef5.png)

*图 10：参考教程中与“刷新下，现在就可以看到 CccDto、CccVo 的 schema 有属性了…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/433d58322cd84bbf964323d28a4e7b74~tplv-k3u1fbpfcp-watermark.image?)。*

其中 bbb 是没有 * 的，代表可不传。

上面的接口部分也有了请求和响应的示例：

![图 11](../../assets/nest-ref/b625e35f5caf.png)

*图 11：参考教程中与“上面的接口部分也有了请求和响应的示例：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cee6fce3f6d34449a210dbf71fe613f0~tplv-k3u1fbpfcp-watermark.image?)。*

点下 try it out，可以自己编辑请求体：

![图 12](../../assets/nest-ref/a64eb645599a.png)

*图 12：参考教程中与“点下 try it out，可以自己编辑请求体：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f08047115ad04ef9a5f8fabeec948dfa~tplv-k3u1fbpfcp-watermark.image?)。*

然后点击 execute 就可以看到响应的内容和 header：

![图 13](../../assets/nest-ref/f68b33515c1a.png)

*图 13：参考教程中与“然后点击 execute 就可以看到响应的内容和 header：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d831fe310e9a41128c3c5f6e01bdbd24~tplv-k3u1fbpfcp-watermark.image?)。*

服务端也确实接收到了这个请求：

![图 14](../../assets/nest-ref/da4ced86d0ab.png)

*图 14：参考教程中与“服务端也确实接收到了这个请求：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/89aa180b109e45688f5db458e6188dc9~tplv-k3u1fbpfcp-watermark.image?)。*

可以用 swagger 来方便的测试接口。

此外，还可以通过 @ApiTags 来给接口分组：

![图 15](../../assets/nest-ref/6aacac777490.png)

*图 15：参考教程中与“此外，还可以通过 @ApiTags 来给接口分组：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d963555e47bc4ac7979999931a7bfeea~tplv-k3u1fbpfcp-watermark.image?)。*

比如 controller 是 xxx 开头的，那可以用 @ApiTags 来分组到 xxx。

显示的时候，就会把这个 controller 的接口分到一个组下：

![图 16](../../assets/nest-ref/9fe519fd8e56.png)

*图 16：参考教程中与“显示的时候，就会把这个 controller 的接口分到一个组下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f4d6cc0150aa4f8d962ea13af2eec87f~tplv-k3u1fbpfcp-watermark.image?)。*

也可以添加在 handler 上：

![图 17](../../assets/nest-ref/5ea6e44ff91f.png)

*图 17：参考教程中与“也可以添加在 handler 上：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e1c1e08988874b2d912f7cf5f48fb4b6~tplv-k3u1fbpfcp-watermark.image?)。*

![图 18](../../assets/nest-ref/e784f8bd02f2.png)

*图 18：参考教程中与“也可以添加在 handler 上：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9c16f33a37034a33b31c882438507b38~tplv-k3u1fbpfcp-watermark.image?)。*

比如把 aaa、bbb 接口分到 xxx-get 的组。

那显示的时候就会把这俩接口分出来：

![图 19](../../assets/nest-ref/e6123f8be381.png)

*图 19：参考教程中与“那显示的时候就会把这俩接口分出来：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/901666caeb6240dc88e1ab6cd0777bc4~tplv-k3u1fbpfcp-watermark.image?)。*

当接口多了之后，分组还是很有必要的。

回过头来，再讲下 @ApiProperty，其实它还有很多属性：

```ts
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CccDto {
    @ApiProperty({ name: 'aaa', enum: ['a1', 'a2', 'a3'], maxLength: 30, minLength: 2, required: true})
    aaa: string;

    @ApiPropertyOptional({ name: 'bbb', maximum: 60, minimum: 40, default: 50, example: 55})
    bbb: number;

    @ApiProperty({ name: 'ccc' })
    ccc: Array<string>;
}
```

比如 required、minium、maximum、default、maxLength 等。

![图 20](../../assets/nest-ref/e7690227c3cf.png)

*图 20：参考教程中与“比如 required、minium、maximum、default、max…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/94fb118bab6d4056acce8341bedcddb0~tplv-k3u1fbpfcp-watermark.image?)。*

## 本章小结

接口文档用标签分组，用摘要说明用途，用请求和响应 Schema 描述数据结构。

成功响应和常见失败响应都要进入文档，但不能替代运行时校验和异常处理。

operationId 和内部接口排除规则要在生成客户端或发布文档前统一检查。

下一篇处理文档里的认证标记、多份文档和安全边界，说明“文档标记”和“运行时守卫”为什么是两件事。

## 参考链接

- [NestJS: OpenAPI Operations](https://docs.nestjs.com/openapi/operations)
- [NestJS: OpenAPI Decorators](https://docs.nestjs.com/openapi/decorators)
- [OpenAPI: Paths and Operations](https://spec.openapis.org/oas/latest.html#paths-object)
