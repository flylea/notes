# OpenAPI 安全认证、装饰器与 CLI 插件

文档里的 Authorize 按钮让联调人员输入令牌后再试调接口。
这个按钮只是帮浏览器把 `Authorization` 请求头带上，不会替接口验证身份，也不会检查令牌是否过期。
`meeting-api` 的登录保护来自 `AuthenticationModule` 和 `AuthorizationModule` 注册的全局守卫，文档装饰器只负责把这些要求展示出来。
这一章把文档标记和运行时安全分开看，再补上多份文档、UI 开关和类 DTO 项目才会用到的 Swagger CLI 插件。

![文档认证标记写入 OpenAPI 安全方案，运行时守卫独立验证请求](../../assets/0346-1-docs-security.svg)

*图 1：`@ApiBearerAuth('access-token')` 只修改 OpenAPI 元数据；认证、授权和输入校验在真实请求路径里由 Guard 与 Pipe 执行。*

## 文档标记和真实守卫各管一层

需要登录的接口同时出现在授权策略和文档标记里，公开接口则用 `@Public()` 跳过认证。

```ts
@ApiTags('rooms')
@Controller('rooms')
export class RoomsController {
  @Public()
  @Get()
  @ApiOperation({ summary: '会议室列表（登录前也可浏览）' })
  findAll(@Query({ schema: queryRoomsSchema }) query: QueryRoomsInput) {
    return this.roomsService.findAll(query);
  }

  @Can(RoomPolicy, 'manage')
  @ApiBearerAuth('access-token')
  @Post()
  @ApiOperation({ summary: '新建会议室（ADMIN）' })
  create(@Body({ schema: createRoomSchema }) dto: CreateRoomInput) {
    return this.roomsService.create(dto);
  }
}
```

`@ApiBearerAuth('access-token')` 里的字符串要和 `DocumentBuilder.addBearerAuth(..., 'access-token')` 中注册的方案名完全一致，Swagger UI 才知道该把令牌挂到哪个安全方案上。
`@Can(RoomPolicy, 'manage')` 才会在运行时调用策略判断当前用户是不是管理员，`@Public()` 是 `@nestjs/authentication` 提供的跳过认证标记。
`AuthorizationModule` 默认是拒绝未声明策略的处理器，除了明确标记 `@Public()` 的公开接口，其他方法都要有 `@Can()` 或 `@Can.Anyone()`，否则守卫会拒绝请求。

漏写 `@ApiBearerAuth()` 只会让文档少一个锁图标，接口仍然受全局守卫保护；反过来，只写 `@ApiBearerAuth()` 却没有导入认证和授权模块，接口不会自动获得任何保护。
试调返回 401 表示没有通过认证，返回 403 表示已经认证但策略不允许，这两个状态码由守卫抛出，不是文档页面生成的。

## Cookie、Basic 与其他安全方案

`DocumentBuilder` 支持同时声明多种安全方案，当前项目只注册了 Bearer。

```ts
const config = new DocumentBuilder()
  .setTitle('会议室预订系统 API')
  .setVersion('1.0.0')
  .addBearerAuth(
    { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    'access-token',
  )
  .addCookieAuth('sid')
  .addBasicAuth()
  .build();
```

这段配置额外声明了名为 `sid` 的 Cookie 方案和 HTTP Basic 方案，对应控制器上的 `@ApiCookieAuth('sid')` 与 `@ApiBasicAuth()`。
`addCookieAuth()` 默认按 Cookie 里的 `sid` 传值，实际项目如果使用别的 Cookie 名或签名 Cookie，方案名和字段名要一起改，并在文档描述里写清楚作用域。

当前 `meeting-api` 的浏览器会话和 Bearer 令牌已经在认证章节分开讲，这里增加 Cookie 或 Basic 只是为了让读者知道声明方式；项目并没有启用这些方案，不要在控制器上照抄标记后期待它生效。
无论声明多少方案，认证守卫实现的逻辑必须真的接受对应的凭证，文档能做的只有描述和试调。

## 多份文档与 UI 开关

当单体应用同时有对外 API、内部管理接口和合作伙伴接口时，可以把文档拆成多份。
`include` 只扫描指定的模块，`deepScanRoutes` 决定是否继续扫描这些模块导入的子模块。

```ts
const adminConfig = new DocumentBuilder()
  .setTitle('会议室管理后台 API')
  .setVersion('1.0.0')
  .addBearerAuth(
    { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    'access-token',
  )
  .build();

const adminDocument = SwaggerModule.createDocument(app, adminConfig, {
  include: [RoomsModule, BookingsModule],
  deepScanRoutes: true,
});

SwaggerModule.setup('api/docs/admin', app, adminDocument, {
  ui: true,
  raw: ['json'],
});
```

`include` 里必须是被 `AppModule` 实际导入过的模块类，只写控制器不会生效；默认只扫描给定模块，打开 `deepScanRoutes` 才会把子模块的控制器一起纳入。
`SwaggerModule.setup()` 的 `ui` 默认是 `true`，`raw` 默认也是 `true`，会同时提供 JSON 和 YAML 两份文档。
设置 `ui: false` 只会关掉页面，`/api/docs/admin-json` 仍然能访问；设置 `raw: false` 才完全关闭原始文档。

`raw` 也可以像上面那样传数组，只保留 `json`，这样更符合大多数客户端生成器的输入，不会额外暴露 YAML。
当前项目只有一份文档，配置写在 `main.ts`；拆分多份文档时，每份的路径和标题要能区分，并确认 `include` 之间没有重复的控制器，否则同一接口会在两个文档里以不同位置出现。

![Swagger UI 的 Authorize 按钮和接口页面只展示文档信息](../../assets/1101-1-swagger-ui.png)

*图 2：Authorize 按钮方便输入令牌后试调，真正拦截请求的是全局认证与授权守卫；生产环境通常不开放这个页面。*

## Swagger CLI 插件只服务类 DTO

当前项目使用 Zod，`nest-cli.json` 里没有配置 Swagger 插件。
插件在编译阶段给 `.dto.ts` 和 `.entity.ts` 文件补上 `@ApiProperty()` 之类的装饰器，读取的是 TypeScript 类属性和 `class-validator` 装饰器。
Zod Schema 是值，不是带类型元数据的类，插件不会把 `createRoomSchema` 自动变成文档属性。

```json
{
  "compilerOptions": {
    "plugins": [
      {
        "name": "@nestjs/swagger",
        "options": {
          "classValidatorShim": true,
          "introspectComments": true
        }
      }
    ]
  }
}
```

这段配置适用于仍在使用类 DTO 和 `class-validator` 的项目：`classValidatorShim` 把校验装饰器的约束写进文档，`introspectComments` 把注释转成说明。
启用或修改插件配置后要清理 `dist` 再重新构建，旧的编译产物里没有新补的装饰器，页面可能还是旧模型。

一个项目里只保留一套输入定义来源：已经是 Zod 的接口继续用 `@Body({ schema })` 和 `standardSchema`，旧接口如果暂时不能迁移，就先把插件范围限制在类 DTO 目录，别让两套元数据对同一字段给出不同约束。

## 常见故障与恢复

Authorize 里输入了令牌，试调仍然返回 401，先确认令牌没有过期，并且输入的是纯令牌而不是已经带了 `Bearer ` 前缀的字符串。
受保护接口在文档里没有锁图标，检查 `@ApiBearerAuth()` 的方案名是否和 `addBearerAuth(..., 'access-token')` 一致，大小写和连字符都算不同。

没有任何令牌也能调用受保护接口，先检查 `AuthenticationModule` 是否导入、全局认证守卫是否被关闭，再检查该处理器是不是被标成了 `@Public()` 或被授权策略放行。
访问受保护接口返回 403，检查 `@Can()` 的策略和角色条件，认证只证明用户是谁，能不能操作由授权策略决定。

多份文档里少了某个控制器，确认 `include` 的模块已经被 `AppModule` 导入；嵌套模块里的控制器还需要 `deepScanRoutes: true`。
Swagger 页面和静态资源在自定义 CSP 下加载失败，先看浏览器控制台报错，只放宽文档路由需要的脚本和样式来源，不要把整个应用的 CSP 长期关掉。

把 CLI 插件配置加到 Zod 项目后页面没有变化，删掉无关配置，确认字段是否已经有 `@ApiProperty()`；插件只补类元数据，不会凭空理解 Zod Schema。

下一章从 JSON 响应转向文件下载，看 `StreamableFile` 怎么按块发送、怎么处理 Range 请求，以及客户端断开后怎样停止读取。
