# OpenAPI 安全认证、装饰器与 CLI 插件

文档里的 Authorize 按钮让联调人员输入令牌后试调接口。

这个按钮只是生成请求头的便利功能，不会替接口执行身份验证。

接口的保护仍来自认证 Guard、授权策略和参数校验。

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

## 参考拆解：认证标注与文档导出

下面保留参考教程的步骤、代码和截图，用来对照理解概念。示例里出现的 Express、`@nestjs/platform-express`、`@nestjs/swagger`、`class-validator`、cookie-parser 或 Redis 依赖属于参考项目背景；当前主线按 NestJS 12、NodeAdapter、Zod 4、Prisma 8 与官方认证包编写，新项目不要直接照抄这些依赖组合。

此外，很多接口是需要登录才能访问的，那如何限制呢？

swagger 也提供了这方面的支持。

常用的认证方式就是 jwt、cookie。

分别在 aaa、bbb、ccc 接口添加 @ApiBearerAuth、@ApiCookieAuth、@ApiBasicAuth

![图 3](../../assets/nest-ref/47604dda73e4.png)

*图 3：参考教程中与“分别在 aaa、bbb、ccc 接口添加 @ApiBearerAuth、@A…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0ea1c748586649e19a7a9c20b3c8980e~tplv-k3u1fbpfcp-watermark.image?)。*

![图 4](../../assets/nest-ref/e30b49668601.png)

*图 4：参考教程中与“分别在 aaa、bbb、ccc 接口添加 @ApiBearerAuth、@A…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c475ca8e76c24cb68986e4197acd116e~tplv-k3u1fbpfcp-watermark.image?)。*

![图 5](../../assets/nest-ref/8d30aabff953.png)

*图 5：参考教程中与“分别在 aaa、bbb、ccc 接口添加 @ApiBearerAuth、@A…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/60c028ddc2514f12b15fa9832da658ac~tplv-k3u1fbpfcp-watermark.image?)。*

然后在 main.ts 里添 3 种认证方式的信息：

![图 6](../../assets/nest-ref/0691aee3dfe3.png)

*图 6：参考教程中与“然后在 main.ts 里添 3 种认证方式的信息：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9db844dbb883482fbfb72c689db9e220~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
const config = new DocumentBuilder()
    .setTitle('Test example')
    .setDescription('The API description')
    .setVersion('1.0')
    .addTag('test')
    .addBasicAuth({
      type: 'http',
      name: 'basic',
      description: '用户名 + 密码'
    })
    .addCookieAuth('sid', {
      type: 'apiKey',
      name: 'cookie',
      description: '基于 cookie 的认证'
    })
    .addBearerAuth({
      type: 'http',
      description: '基于 jwt 的认证',
      name: 'bearer'
    })
    .build();
```

刷新页面就可以看到接口出现了锁的标记：

![图 7](../../assets/nest-ref/733471f9a127.png)

*图 7：参考教程中与“刷新页面就可以看到接口出现了锁的标记：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/23266a80d42f4459b1255df4979a082f~tplv-k3u1fbpfcp-watermark.image?)。*

点击 aaa 的锁：

![图 8](../../assets/nest-ref/d1278919712e.png)

*图 8：参考教程中与“点击 aaa 的锁：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0e0b0c78006746bbb39176d04e4eba17~tplv-k3u1fbpfcp-watermark.image?)。*

输入 jwt 的 token，然后点击 authorize。

![图 9](../../assets/nest-ref/b474196367ae.png)

*图 9：参考教程中与“输入 jwt 的 token，然后点击 authorize。”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f55b2d227d3f4cb49383a04acae8641b~tplv-k3u1fbpfcp-watermark.image?)。*

锁会变成锁住状态，代表授权成功了。

这时候再发一个请求：

![图 10](../../assets/nest-ref/76440f5fe71f.png)

*图 10：参考教程中与“这时候再发一个请求：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5caf31dfd8264d99ab167ee86cb7b41d~tplv-k3u1fbpfcp-watermark.image?)。*

会发现带上了 Authorization 的 header，这就是我们见过的 jwt 认证方式。

同理，下面的 cookie 会带上对应的 cookie 来认证：

![图 11](../../assets/nest-ref/8fb6e9d1e4e8.png)

*图 11：参考教程中与“同理，下面的 cookie 会带上对应的 cookie 来认证：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c021aa0737dc4b3f92329c9fb21feaaa~tplv-k3u1fbpfcp-watermark.image?)。*

![图 12](../../assets/nest-ref/1ab73ed06bdb.png)

*图 12：参考教程中与“同理，下面的 cookie 会带上对应的 cookie 来认证：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/da5b7aec500e4165804e0101c1c0e80e~tplv-k3u1fbpfcp-watermark.image?)。*

而 basic 的方式，会要求你输入用户名密码：

![图 13](../../assets/nest-ref/df26399ec249.png)

*图 13：参考教程中与“而 basic 的方式，会要求你输入用户名密码：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/09aa9509541f48208dd4a29dfc6c94f3~tplv-k3u1fbpfcp-watermark.image?)。*

请求时会带上 Authorization：Basic xxx 的 header 来访问。

![图 14](../../assets/nest-ref/e8944e2624a1.png)

*图 14：参考教程中与“请求时会带上 Authorization：Basic xxx 的 head…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5d43a6425294432fa742256fd7fae12b~tplv-k3u1fbpfcp-watermark.image?)。*

这样，这些需要授权的接口就分别添加上了不同的认证方式的标识。

其实，swagger 是一种叫做 openapi 标准的实现。

在 /doc 后加上个 -json 就可以看到对应的 json

![图 15](../../assets/nest-ref/c86f274cf8c2.png)

*图 15：参考教程中与“在 /doc 后加上个 -json 就可以看到对应的 json”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6a05e60ef45b440fbf084e33eff22f05~tplv-k3u1fbpfcp-watermark.image?)。*

装个格式化 chrome 插件格式化一下，大概是这样的：

![图 16](../../assets/nest-ref/b26ac0ca7a94.png)

*图 16：参考教程中把接口文档 JSON 放入格式化工具后的展示界面。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0da0580723d04a35899855cc57e892d6~tplv-k3u1fbpfcp-watermark.image?)。*

如果你觉得 swagger 文档比较丑，可以这个 json 导入别的平台。

一般 api 接口的平台都是支持 openapi 的。

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/swagger-test)

## 本章小结

OpenAPI 的安全标记只用于文档展示和试调，运行时认证仍由 Guard 完成。

多份文档按业务模块或对外范围拆分，生产环境默认不注册可试调页面。

CLI 插件服务于类 DTO 项目，当前 Zod 主线和它保持隔离。

下一篇转向流式响应，处理大报表和慢客户端，解释背压与断开后的清理。

## 参考链接

- [NestJS: OpenAPI Security](https://docs.nestjs.com/openapi/security)
- [NestJS: OpenAPI CLI Plugin](https://docs.nestjs.com/openapi/cli-plugin)
- [NestJS: OpenAPI Other Features](https://docs.nestjs.com/openapi/other-features)
