# OpenAPI 安全认证、装饰器与 CLI 插件

文档里的 Authorize 按钮让联调人员输入令牌后试调接口。

这个按钮只是生成请求头的便利功能，不会替接口执行身份验证。

接口真正的保护仍来自认证 Guard、授权策略和参数校验。

![文档认证标记写入 OpenAPI 安全方案，运行时守卫独立验证请求](../../assets/0346-1-docs-security.svg)

*图 1：`@ApiBearerAuth()` 只修改文档元数据，认证模块和授权策略仍在真实请求路径中执行。*

## 把认证方案写进文档

入口配置中已经注册名为 `access-token` 的 Bearer 方案。

需要登录的控制器或方法再标注 `@ApiBearerAuth('access-token')`。

```ts
@ApiBearerAuth('access-token')
@Get('mine')
findMine(@CurrentUser() user: AuthUser) {
  return this.bookingsService.findByUser(user.id);
}
```

上面的装饰器让文档知道这个接口需要 Bearer 令牌。

安全方案名称要和 `DocumentBuilder.addBearerAuth()` 中的名称一致。

漏写文档装饰器不会让接口失去保护，因为认证 Guard 仍在运行。

反过来，只写 `@ApiBearerAuth()` 而没有认证模块，接口也不会自动安全。

公开接口可以不标记认证，或者明确说明不需要令牌。

用 Cookie 认证时注册 `.addCookieAuth('sid')`，再在控制器上使用 `@ApiCookieAuth('sid')`。

使用 OAuth 或自定义方案时，让名称和配置集中在一个文件里，避免文档和守卫引用不同字符串。

## 多份文档与 UI 选项

会议室单体同时包含房间、预订和统计模块，可以把文档按业务域拆开。

`include` 指定一份文档只扫描哪些模块。

```ts
const roomsDocument = () =>
  SwaggerModule.createDocument(app, config, {
    include: [RoomsModule],
  });

SwaggerModule.setup('api/docs/rooms', app, roomsDocument);
```

上面的文档只包含会议室相关控制器。

每份文档有自己的 JSON 地址，客户端生成器只需读取对应模块。

设置 `deepScanRoutes: true` 会把被包含模块继续导入的模块也扫描进来。

需要只保留 JSON、不显示页面时，可以在 `setup()` 选项中设置 `ui: false` 与 `raw: ['json']`。

完全关闭原始文档时使用 `raw: false`。

文档页面要按环境控制，生产环境默认关闭。

## CLI 插件适合类 DTO 项目

当前会议室项目用 Zod，不需要 Swagger CLI 插件。

如果维护的项目用类 DTO 和 `class-validator`，可以在 `nest-cli.json` 启用插件。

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

上面的插件在编译阶段给 `.dto.ts` 和 `.entity.ts` 文件补充 Swagger 装饰器。

它会根据属性类型、可选标记和校验装饰器生成文档字段。

修改插件配置后要清理 `dist` 再构建，否则旧产物仍可能保留旧装饰器。

这只是类 DTO 项目的工具，不会让 Zod Schema 自动变成类 DTO。

在一个项目里选择一套 Schema 来源即可，不要为了文档再维护第二套字段定义。

![Swagger UI 的认证按钮和接口页面只展示文档信息](../../assets/1101-1-swagger-ui.png)

*图 2：Authorize 按钮方便试调，但接口调用仍受真实守卫保护；生产环境通常关闭这类页面。*

## 常见失败与恢复

文档里出现 Authorize 按钮，但试调返回 401 时，先确认输入的令牌未过期且前缀是 `Bearer`。

如果未登录也能调用受保护接口，检查应用是否真的注册了认证 Guard。

受保护接口没有锁标记，检查 `@ApiBearerAuth()` 的方案名是否与 `DocumentBuilder` 一致。

多份文档有路径冲突时，给每份文档设置独立地址，并确认 `include` 模块不重复。

Swagger 页面加载失败时，检查 CSP 和静态资源路径，不要把整个页面改成公开可写接口。

## 本章小结

OpenAPI 的安全标记只用于文档展示和试调，运行时认证仍由 Guard 完成。

多份文档按业务模块或对外范围拆分，生产环境默认不注册可试调页面。

CLI 插件服务于类 DTO 项目，当前 Zod 主线和它保持隔离。

下一篇转向流式响应，处理大报表和慢客户端，解释背压与断开后的清理。

## 参考链接

- [NestJS: OpenAPI Security](https://docs.nestjs.com/openapi/security)
- [NestJS: OpenAPI CLI Plugin](https://docs.nestjs.com/openapi/cli-plugin)
- [NestJS: OpenAPI Other Features](https://docs.nestjs.com/openapi/other-features)
