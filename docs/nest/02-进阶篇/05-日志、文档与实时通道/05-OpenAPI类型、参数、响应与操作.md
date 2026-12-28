# OpenAPI 类型、参数、响应与操作

基础接入只能让文档页面打开，接口列表里仍然只有路径和方法名。
联调的人真正需要的是：这个接口做什么、参数在 query 还是 body、成功时返回什么、常见失败长什么样。
`meeting-api` 的控制器已经用标签、摘要和 Schema 响应把这些信息补上，这一章解释每个装饰器在文档里的位置，以及 DTO、VO、Entity 这些词在当前项目里对应什么。
页面用什么样式由 Swagger UI 或 Scalar 决定，影响接口理解的是控制器上的这些元数据。

![一个 OpenAPI 操作由标签、摘要、参数、请求体和响应组成](../../assets/0345-1-openapi-operation.svg)

*图 1：标签负责分组，摘要说明用途，参数装饰器提供输入，响应装饰器提供输出模型，文档生成器只读取这些元数据。*

## 标签与操作摘要

会议室控制器上的 `@ApiTags('rooms')` 把这一组接口放进“rooms”分组，`@ApiOperation()` 给每个方法补充摘要。

```ts
@ApiTags('rooms')
@Controller('rooms')
export class RoomsController {
  @Public()
  @Get()
  @ApiOperation({ summary: '会议室列表（登录前也可浏览）' })
  @ApiOkResponse({ standardSchema: roomListDoc })
  findAll(@Query({ schema: queryRoomsSchema }) query: QueryRoomsInput) {
    return this.roomsService.findAll(query);
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: '会议室详情' })
  @ApiOkResponse({ standardSchema: roomDoc })
  findOne(@Param('id', { schema: z.uuid() }) id: string) {
    return this.roomsService.findById(id);
  }
}
```

`@ApiTags()` 写在控制器上时，该控制器下的方法都归入同一组；写在方法上则只移动那一个操作，适合跨模块的辅助接口。
`summary` 显示在接口列表里，`description` 在展开后显示，摘要只回答“这个操作完成什么”，不要把实现步骤写进去。

像 `findAll` 这种返回分页载荷的方法，响应 Schema 用 `paginatedSchema(roomResponseSchema)`，形状是 `{ data: [], meta }`，与 `ResponseInterceptor` 对 `{ items, meta }` 的包装结果一致。
文档里的分组名直接用业务域（rooms、bookings、auth、uploads），查看时能按模块折叠，比按 Controller 类名分组更容易定位。

## 参数位置由参数装饰器决定

文档里的 query、path、body、header 位置来自控制器里的参数装饰器，而不是靠手写 `@ApiQuery` 猜。

```ts
@Get()
findAll(@Query({ schema: queryRoomsSchema }) query: QueryRoomsInput) {
  return this.roomsService.findAll(query);
}

@Patch(':id')
update(
  @Param('id', { schema: z.uuid() }) id: string,
  @Body({ schema: updateRoomSchema }) dto: UpdateRoomInput,
) {
  return this.roomsService.update(id, dto);
}
```

`@Query({ schema })` 告诉文档这些字段在查询字符串里，并读取 Schema 的默认值、约束和枚举；`@Param('id', { schema: z.uuid() })` 把路径参数声明成 UUID。
`@Body({ schema })` 生成 JSON 请求体模型，校验失败时由全局管道返回 400，文档里同时能看到字段约束。

只有元数据无法表达的细节才需要额外装饰器，比如给 query 参数补示例、给请求头写说明，或者像上传接口那样描述 multipart 表单。

```ts
@Post()
@ApiConsumes('multipart/form-data')
@ApiBody({
  schema: {
    type: 'object',
    properties: { file: { type: 'string', format: 'binary' } },
    required: ['file'],
  },
})
@ApiOperation({ summary: '上传 PNG、JPEG、WebP 或 PDF（最大 5 MB）' })
upload(
  @UploadedFile() file: UploadedMulterFile | undefined,
  @CurrentUser() user: AuthUser,
) {
  return this.uploadsService.create(file, user);
}
```

上传接口用 `@UploadedFile()` 接收 `FileInterceptor` 解析出来的文件，没有 Zod Schema 可以挂给 `@Body({ schema })`，所以用 `@ApiBody()` 手写一个只含 `file` 的对象模型。
`@ApiConsumes('multipart/form-data')` 让 Swagger UI 显示文件选择框，用户才能直接在页面上选文件试调。

这段描述要和 `FileInterceptor` 里的限制保持一致：项目限制单个文件 5 MB、只允许 PNG、JPEG、WebP 和 PDF，文档摘要里的状态码和限制一旦漏改，试调的人会先撞到 413 或 415。

## DTO、VO 与 Entity 在项目里对应什么

DTO 是 Data Transfer Object，指进入接口的输入形状；VO 是 View Object，指返回给调用方的视图对象；Entity 通常指与数据库表结构对应的一行数据。
这三个词描述的是数据在不同阶段的角色，Nest 并没有强制要求把它们写成三个类。

当前项目用 Zod Schema 定义输入输出，再把推断出来的类型当 DTO 和 VO 使用：`CreateRoomInput` 来自 `createRoomSchema`，`RoomResponse` 来自 `roomResponseSchema`，`RoomRow` 是 Service 从数据库查出来的记录。
文件名放在 `dto/` 目录下只是沿用后端习惯，里面装的是 `.schema.ts`，不是带装饰器的 class。

如果维护的是类 DTO 项目，文档字段来自 `@ApiProperty()` 和 `@ApiPropertyOptional()`。

```ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateRoomDto {
  @ApiProperty({ minLength: 2, maxLength: 100, example: '青松厅' })
  name!: string;

  @ApiProperty({ minimum: 1, maximum: 500, example: 20 })
  capacity!: number;

  @ApiPropertyOptional({ description: '设备列表', example: ['投影仪'] })
  equipment?: string[];
}
```

类 DTO 的每个字段都要靠 `@ApiProperty()` 把类型和约束写进元数据，`@ApiPropertyOptional()` 表示可选字段，等价于 `required: false`。
只在当前 Zod 项目里混入一套 class DTO 并不会自动生成文档，反而会多维护一套字段定义；两套规则迟早会有一边过期。

确定项目统一使用 Zod 后，DTO、VO 这些词可以继续用来讨论职责，但代码里只保留 Schema 和推导类型这一套来源。

## 成功响应和失败响应都写进文档

成功响应使用 `@ApiOkResponse()`、`@ApiCreatedResponse()` 这类快捷装饰器，配合 `standardSchema` 描述响应体。
失败响应如果只写一句描述，前端知道可能出现 409，却不知道响应体里有没有错误码，也不知道怎么把错误提示给用户。
当前全局异常过滤器 `AllExceptionsFilter` 把所有 HTTP 错误统一成下面的结构，文档里也应该复用同一个 Schema。

```ts
const errorDoc = z.object({
  statusCode: z.number().int(),
  message: z.union([z.string(), z.array(z.string())]),
  error: z.string(),
  code: z.string(),
  requestId: z.string(),
});

@Post()
@ApiCreatedResponse({ description: '创建成功', standardSchema: roomDoc })
@ApiBadRequestResponse({ description: '字段校验失败', standardSchema: errorDoc })
@ApiConflictResponse({ description: '会议室名称已存在', standardSchema: errorDoc })
@ApiUnauthorizedResponse({ description: '未登录或令牌过期', standardSchema: errorDoc })
create(@Body({ schema: createRoomSchema }) dto: CreateRoomInput) {
  return this.roomsService.create(dto);
}
```

`errorDoc` 的五个字段对应过滤器实际输出的 `statusCode`、`message`、`error`、`code` 和 `requestId`，其中 `message` 在参数校验失败时可能是字符串数组。
`@ApiBadRequestResponse`、`@ApiConflictResponse`、`@ApiUnauthorizedResponse` 都接受和 `@ApiCreatedResponse` 相同的 `standardSchema` 选项，只是预先填好了状态码。

常见状态码的说明写业务条件即可，具体触发逻辑仍然留在 Service 和错误处理章节；500 的细节不要写进公开文档，响应里的 `message` 已经被过滤器替换成通用文案。
当前项目只有部分成功响应挂了 Schema，错误响应还没逐条补齐；补的时候从会被前端单独处理的 400、401、403、404、409 开始，比把整组错误都贴一遍更有用。

## operationId、内部接口和文档界面

生成客户端 SDK 时，`operationId` 会成为方法名。
Swagger 的默认规则是 `控制器类名_方法名`，带版本时再追加版本号；当前项目没有覆盖这个默认值。

```ts
const document = SwaggerModule.createDocument(app, swaggerConfig, {
  operationIdFactory: (controllerKey, methodKey) => `${controllerKey}_${methodKey}`,
});
```

自定义 `operationIdFactory` 可以缩短或统一命名，但不要只返回 `methodKey`，否则 `RoomsController.findOne` 和 `UsersController.findOne` 会生成同一个 `findOne`，客户端生成器会冲突甚至覆盖方法。
内部健康检查、调试路由不希望出现在文档里时，用 `@ApiExcludeEndpoint()` 排除单个方法，或用 `@ApiExcludeController()` 排除整个控制器。

当项目里大多数路由都不该进入文档时，可以在 `createDocument()` 里打开 `onlyIncludeDecoratedEndpoints: true`，再给需要展示的方法加 `@ApiIncludeEndpoint()`，这样新接口默认隐藏，必须显式加入。
这两种策略选一种并写进团队约定，别一边用排除、一边用白名单，最后没人说得清某个接口为什么消失。

![Scalar 读取同一份 OpenAPI JSON，只改变文档界面的展示方式](../../assets/1102-1-scalar-ui.png)

*图 2：换成 Scalar 或别的 OpenAPI 查看器不需要改 Controller，影响字段和状态码的仍然是 Schema 与响应装饰器。*

## 文档和实际行为不一致时怎么查

请求体字段缺失，检查参数是否写成 `@Body({ schema })`；用了单独的 `@Body('field')` 时，Swagger 只能看到一个无类型的字段，补 `@ApiBody()` 或在参数上挂完整 Schema。
query 参数显示成字符串但实际接收数字，检查 Schema 是否用了 `z.coerce.number()`；文档里的类型和运行时转换规则必须来自同一份定义。

接口的 409 说明写了但响应体是空的，确认对应的 `@ApiConflictResponse()` 是否也传了 `standardSchema`，只写 `description` 时 Swagger 不会凭空生成错误结构。
生成的客户端出现重复方法名，打印文档里的 `operationId`，把控制器资源名加回生成规则，或者直接使用默认工厂。

内部接口出现在对外文档里，检查是否漏了 `@ApiExcludeEndpoint()`，以及文档是否在受控环境生成；只控制页面可见性不等于控制 JSON 文档。
上传接口试调返回 415 或 413，对照 `FileInterceptor` 的 `limits` 和 `file-type` 白名单更新摘要与说明，别让文档里的“最大 5 MB”停留在旧值。

下一章处理文档里的认证标记，并说明安全方案名称、真实 Guard 和 Swagger CLI 插件分别负责什么。
