# 第 10 章 路由前缀、API 版本与内容协商

## 路由前缀与 API 版本

![前缀、版本与内容协商](../../assets/0110-1-version-negotiation.svg)

*图 10-1：全局前缀安排入口位置，版本隔离不兼容契约，`Accept` 决定响应格式，三者不能互相替代。*

`app.setGlobalPrefix('api')` 适合所有接口共用的入口前缀。

健康检查、第三方回调或静态文件有时不应带这个前缀。

可以在入口排除指定路径：

```ts
app.setGlobalPrefix('api', {
  exclude: ['health', { path: 'metrics', method: RequestMethod.GET }],
});
```

`exclude` 中的字符串适合简单路径。

`{ path, method }` 只排除指定 HTTP 方法，避免把另一方法也隐藏掉。

入口文件需要从 `@nestjs/common` 导入 `RequestMethod`。

全局前缀只改变 URL，不改变模块和 Provider 的依赖关系。

版本号需要兼容旧客户端时，NestJS 可以在路由层管理。

在入口启用 URI 版本：

```ts
import { VersioningType } from '@nestjs/common';

app.enableVersioning({
  type: VersioningType.URI,
  defaultVersion: '1',
});
```

控制器或单个方法再声明版本：

```ts
import { Controller, Get, Version } from '@nestjs/common';

@Controller('rooms')
export class RoomsController {
  @Get()
  @Version('1')
  listV1() {
    return this.roomsService.list();
  }

  @Get()
  @Version('2')
  listV2() {
    return this.roomsService.listWithSummary();
  }
}
```

启用 URI 版本后，默认前缀是 `v`，所以最终路径是 `/v1/rooms` 和 `/v2/rooms`。

与 `app.setGlobalPrefix('api')` 同时使用时，路径会变成 `/api/v1/rooms`。

URI 版本段一定插在全局前缀之后、控制器和路由路径之前。

版本前缀可以修改或关闭：

```ts
app.enableVersioning({
  type: VersioningType.URI,
  prefix: false,
  defaultVersion: '1',
});
```

`prefix: false` 会让路径直接成为 `/1/rooms`。

不要在没有既有客户端约束时关闭前缀，否则路径很容易和业务里的数字段混淆。

版本信息也可以放在请求头或媒体类型中：

| 类型 | 入口配置 | 版本放哪里 |
| --- | --- | --- |
| URI | `VersioningType.URI` | 路径中的 `/v1/` |
| Header | `VersioningType.HEADER` | 自定义请求头，例如 `X-API-Version` |
| Media Type | `VersioningType.MEDIA_TYPE` | `Accept` 中的版本键 |
| Custom | `VersioningType.CUSTOM` | 自定义提取函数返回的版本 |

项目只用一个版本时，不需要提前打开全部版本机制。

当旧版字段需要继续服务已发布客户端时，先保留 V1 控制器，再新增 V2 入口。

不要在一个方法里靠 `if (request.query.version === '2')` 返回两种不兼容结构。

版本属于公开 HTTP 契约，应由路由和单独的方法表达。

同一个 `RoomsService` 可以同时供两个版本调用。

字段重命名、响应结构变化和错误码变化放在各自控制器或映射层完成。

如果普通内部 API 没有外部兼容压力，不引入版本号也能保持清晰。

版本也可以写在控制器级：

```ts
@Controller({
  path: 'rooms',
  version: ['1', '2'],
})
export class RoomsController {}
```

数组表示同一套实现同时服务多个版本。

只想让某个路由不参与版本隔离时，可以使用 `VERSION_NEUTRAL`：

```ts
import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  @Version(VERSION_NEUTRAL)
  check() {
    return { status: 'ok' };
  }
}
```

URI 版本化下，中性路由不带版本前缀。

Header、Media Type 或 Custom 版本化下，中性路由会接受任何版本，或无版本请求。

使用非 URI 版本化时，所有版本共享同一路径。

在 Express 和 `NodeAdapter` 上，共享路径的版本化路由与中性路由会按注册顺序尝试。

因此中性路由要放在版本化路由之后，否则它会先接住本该进入指定版本的请求。

Custom 版本化的 `extractor` 在 Express 或 `NodeAdapter` 上应返回单个版本。

多元素数组的最高版本匹配只在 Fastify 适配器上可靠。

版本化中间件还可通过路由对象的 `version` 字段限制目标：

```ts
consumer
  .apply(RequestIdMiddleware)
  .forRoutes({ path: 'rooms', method: RequestMethod.GET, version: '2' });
```

URI 版本化下，中间件只作用于 `/v2/rooms`。

Header、Media Type 和 Custom 版本化共享路径，中间件仍会先于版本选择运行，所以不能靠它精确区分单一版本。

这类版本专属逻辑应放进对应版本的控制器、守卫或拦截器。

## 内容协商与返回格式

![两个版本的请求进入不同契约](../../assets/0110-2-version-routing.svg)

*图 10-2：版本隔离的是一组不兼容的接口约定；服务端可以暂时同时保留 v1 和 v2，却不能让同一版本的响应随意改变字段。*

同一个接口可以只返回 JSON，也可以根据 `Accept` 头返回不同格式。

本教程的 API 主线固定返回 JSON。

文件下载接口返回二进制流或 `Range` 片段。

客户端发送 `Accept: application/json` 时，服务端应返回 JSON 内容类型。

如果接口只支持 JSON，收到只接受 XML 的 `Accept` 时可以返回 406 Not Acceptable。

多数内部 API 直接约定 JSON，不必实现多格式协商。

需要返回文件时，应明确设置 `Content-Type`、`Content-Length`、`Content-Disposition` 等头。

不要在普通 JSON 接口里临时返回字符串 XML，让客户端根据内容猜格式。

`@Header()` 适合设置固定头。

文件流和条件响应需要通过响应对象设置动态头。

响应格式和头信息属于接口契约，前端联调时应一起确认。

## 本章小结

读完并跑过本章示例后，你应该能组合全局前缀、接口版本和内容协商，让客户端稳定找到接口。

需要记住的边界是：版本号不能修复已经发布接口的错误语义。


## 参考链接

- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [NestJS Routing](https://docs.nestjs.com/controllers#routing)
- [NestJS Versioning](https://docs.nestjs.com/techniques/versioning)
- [NestJS Cookies](https://docs.nestjs.com/techniques/cookies)
- [MDN HTTP response status codes](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status)
- [RFC 9110: HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110)
- [MDN HTTP request methods](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Methods)
- [RFC 9110: Idempotent Methods](https://www.rfc-editor.org/rfc/rfc9110#name-idempotent-methods)
