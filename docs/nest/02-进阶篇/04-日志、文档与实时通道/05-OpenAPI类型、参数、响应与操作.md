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

*图 2：切换 UI 不会改变接口契约；真正影响字段和状态码的是 Controller 与 Schema 的文档元数据。*

## 常见失败与恢复

文档里缺少请求体模型时，检查参数是否写了 `@Body({ schema })`。

查询参数出现在错误位置时，检查使用的是 `@Query()` 还是手写的 `@ApiQuery()`。

错误响应的 Schema 和实际响应不一致时，检查全局异常过滤器与 `@ApiResponse()` 是否引用同一个标准错误结构。

operationId 重复导致客户端生成失败时，把控制器资源名加回生成规则。

内部接口出现在生产文档时，先确认文档只在需要的环境注册，再用排除装饰器补充边界。

## 本章小结

接口文档用标签分组，用摘要说明用途，用请求和响应 Schema 描述数据结构。

成功响应和常见失败响应都要进入文档，但不能替代运行时校验和异常处理。

operationId 和内部接口排除规则要在生成客户端或发布文档前统一检查。

下一篇处理文档里的认证标记、多份文档和安全边界，说明“文档标记”和“运行时守卫”为什么是两件事。

## 参考链接

- [NestJS: OpenAPI Operations](https://docs.nestjs.com/openapi/operations)
- [NestJS: OpenAPI Decorators](https://docs.nestjs.com/openapi/decorators)
- [OpenAPI: Paths and Operations](https://spec.openapis.org/oas/latest.html#paths-object)
