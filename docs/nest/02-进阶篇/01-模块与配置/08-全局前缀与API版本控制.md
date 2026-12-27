# 全局前缀与 API 版本控制

入门篇里的会议室接口直接使用 `/rooms`。

前后端分离后，浏览器地址、网关规则和接口文档都需要一个统一入口。

应用里除了会议室，还可能有健康检查和静态资源。

你希望业务接口统一挂在 `/api` 下，同时让健康检查保留更短的地址。

另一个问题来自字段改名。

旧客户端仍读取 `name` 和 `capacity`，新客户端想使用 `title` 和 `seats`。

如果直接修改同一接口的响应字段，旧客户端会立即失效。

这一章依次处理两个问题：全局前缀安排入口路径，API 版本让两套字段并存。

![全局前缀和版本控制改变 URL 的不同部分](../../assets/0208-1-prefix-version.svg)

*图 8-1：全局前缀属于整个应用，版本属于接口契约，资源路径仍由控制器决定。来源：本教程自绘。*

## 给所有接口加统一入口

打开入口文件。

`meeting-api/src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());

app.setGlobalPrefix('api');

await app.listen(3000);
```

上面这段入口代码给应用增加统一前缀，然后继续监听原端口。

重启服务后，原来的列表地址变成：

```bash
curl -i http://localhost:3000/api/rooms
```

上面这条请求会命中 `/api/rooms`，返回 200 和会议室数组。

再访问不带前缀的旧地址：

```bash
curl -i http://localhost:3000/rooms
```

上面这条请求没有前缀，因此返回 404，响应体是 `Cannot GET /rooms`。

`setGlobalPrefix()` 只改 URL 前缀，不改变模块依赖，也不改变 Service 方法。

如果健康检查不需要前缀，可以使用 `exclude`。

```ts
import { RequestMethod } from '@nestjs/common';

app.setGlobalPrefix('api', {
  exclude: [
    { path: 'metrics', method: RequestMethod.GET },
  ],
});
```

`exclude` 中的字符串表示排除该路径的所有方法。

带 `method` 的对象只排除指定请求方法。

这里只排除 `GET /metrics`，不会影响业务接口。

如果写 `exclude: ['health']`，健康检查将保留为 `/health`，不会进入 `/api`。

当前项目还没有健康检查控制器，排除项要等控制器存在后才会产生对应路由。

遇到 404 时，先检查请求地址的 `/api`，再检查控制器前缀和方法路径。

不要先改控制器里的 `@Controller('rooms')`，它只描述资源本身。

## 用 URI 版本保留两套契约

全局前缀解决入口问题，不解决字段变化。

开启 URI 版本控制：

```ts
import { VersioningType } from '@nestjs/common';

app.enableVersioning({
  type: VersioningType.URI,
  defaultVersion: '1',
});
```

上面这段配置启用 URI 版本，并把默认版本设置为 `1`。

URI 版本默认使用 `v` 作为前缀。

和全局前缀组合后，路径变成 `/api/v1/...`。

现在请求 `/api/rooms` 会得到 404。

正确地址是 `/api/v1/rooms`。

`defaultVersion: '1'` 的作用是让没有写 `@Version()` 的旧路由自动归入 v1。

这样不必一次给所有控制器补注解。

接下来在 `RoomsController` 中保留旧列表，并增加新列表：

```ts
import {
  Controller,
  Get,
  Version,
} from '@nestjs/common';
import { RoomsService } from './rooms.service.js';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Get()
  @Version('1')
  listV1() {
    return this.rooms.list();
  }

  @Get()
  @Version('2')
  listV2() {
    return this.rooms.list().map((room) => ({
      id: room.id,
      title: room.name,
      seats: room.capacity,
      available: room.status === 'available',
    }));
  }
}
```

这里只展示版本相关部分。

`listV1()` 保持入门篇的字段。

`listV2()` 读取同一个数组，再把字段映射成新契约。

分别请求两个版本：

```bash
curl http://localhost:3000/api/v1/rooms
curl http://localhost:3000/api/v2/rooms
```

v1 中看到 `name` 和 `capacity`，v2 中看到 `title` 和 `seats`。

两个响应来自同一份内存数据。

版本化发生在响应边界，没有复制一份会议室数据。

![v1 和 v2 对同一个资源使用不同字段契约](../../assets/0208-2-version-routing.svg)

*图 8-2：两个版本的方法分别生成字段，但都调用同一个 RoomsService。来源：本教程自绘。*

创建接口返回的 `Location` 头也要同步更新。

原来的 `/rooms/r1` 现在应写 `/api/v1/rooms/r1`。

否则客户端拿到一个看起来像新资源地址的路径，实际请求会得到 404。

## 版本是路由级属性

请求 v2 的详情地址：

```bash
curl http://localhost:3000/api/v2/rooms/r1
```

上面这条请求访问的是 v2 详情，但详情路由没有加入 v2，因此返回 404。

原因是列表方法添加了 `@Version('2')`，详情方法没有。

详情方法只属于默认版本 v1。

Nest 的版本信息挂在路由上，不是整个控制器自动升级。

如果希望两个版本都支持详情，可以给该方法传入数组：

```ts
@Get(':id')
@Version(['1', '2'])
findOne(@Param('id') id: string) {
  return this.rooms.getOrThrow(id);
}
```

如果某个路由不属于任何版本，例如健康检查，使用 `VERSION_NEUTRAL`。

```ts
import {
  Controller,
  Get,
  VERSION_NEUTRAL,
  Version,
} from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  @Version(VERSION_NEUTRAL)
  check() {
    return { status: 'ok' };
  }
}
```

如果前面的全局前缀没有排除 `health`，这个地址是 `/api/health`，不会带上 `/v1`。

把健康检查设为中性后，部署平台可以在服务尚未完成版本路由前继续探测它。

版本协议不只 URI 一种。

请求头和媒体类型也能携带版本，但内部项目通常先采用 URI，因为地址一眼能看懂，网关日志也容易筛选。

不管使用哪种方式，版本都只标记契约边界，不替代认证和权限。

## 本章小结

你现在能给整个应用加统一前缀，并用 URI 版本把旧字段和新字段分开。

版本标记按方法生效，默认版本只负责没有单独标注的路由。

请求 404 时，先核对前缀、版本和控制器路径这三段。

下一章用 `RouterModule` 把同一个模块挂到不同的入口前缀。

## 参考链接

- [NestJS Routing](https://docs.nestjs.com/controllers#routing)
- [NestJS Versioning](https://docs.nestjs.com/techniques/versioning)
