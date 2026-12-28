# 全局前缀与 API 版本控制

应用开发完一版上线之后，还会不断迭代。
后续可能需要修改已有接口，但是为了兼容，之前版本的接口还要保留。
那如何同时支持多个版本的接口呢？
Nest 内置了这个功能。

## 给所有接口加统一前缀

在 `main.ts` 里调用 `setGlobalPrefix()`：

```ts
const app = await NestFactory.create(AppModule, new NodeAdapter());

app.setGlobalPrefix('api');
await app.listen(3000);
```

原来监听在 `/rooms` 的接口变成 `/api/rooms`。
全局前缀适合 API 和静态页面共用一个进程，或者网关要求所有后端接口带统一前缀的场景。
它不会改变 Controller 里的路径：

```ts
@Controller('rooms')
export class RoomsController {}
```

这里仍然写 `rooms`，`api` 只放在入口配置。
如果后续部署到网关时需要改成 `/meeting-api`，只改入口这一处，不需要修改每个控制器。

## 开启接口版本功能

假设会议室列表已经有一个版本一的接口：

```ts
@Controller('rooms')
export class RoomsController {
  @Get()
  findAll() {
    return this.roomsService.list();
  }
}
```

后面我们又开发了一版接口，但路由还是 `rooms`。
这时可以在 Controller 上标记版本一，再用 `@Version` 标记版本二的方法：

```ts
import { Controller, Get, Version } from '@nestjs/common';

@Controller({
  path: 'rooms',
  version: '1',
})
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  findAllV1() {
    return this.roomsService.list().map((room) => ({
      id: room.id,
      name: room.name,
    }));
  }

  @Version('2')
  @Get()
  findAllV2() {
    return this.roomsService.list().map((room) => ({
      id: room.id,
      name: room.name,
      capacity: room.capacity,
      status: room.status,
    }));
  }
}
```

然后在 `main.ts` 里调用 `enableVersioning` 开启接口版本功能：

```ts
import { VersioningType } from '@nestjs/common';

app.enableVersioning({
  type: VersioningType.URI,
});
```

这段入口配置打开了 URI 版本控制，版本号会出现在路由路径最前面。
每个 Controller 或 handler 再声明自己属于哪个版本。

开启后，两个接口的地址分别是：

```text
GET /v1/rooms
GET /v2/rooms
```

如果把全局前缀也一起启用，最终地址会变成 `/api/v1/rooms` 和 `/api/v2/rooms`。
版本属于路由契约，资源路径仍由 Controller 决定。

![用 @Version 区分同一个路由的两个版本](../../assets/nest-ref/5f27cc7f1e1c.png)

*图 1：Controller 可以声明默认版本，单个 handler 再用 `@Version` 覆盖。*

## URI、Header 和媒体类型

除了 URI，Nest 还支持在请求头里携带版本号。
例如使用 `HEADER`：

```ts
app.enableVersioning({
  type: VersioningType.HEADER,
  header: 'version',
});
```

这段配置把版本号改放在名为 `version` 的请求头里。
URL 不再出现 v1、v2，版本匹配发生在读取请求头的时候。

请求同一个地址时带上：

```text
version: 1
```

访问的就是版本一的接口；带上 `version: 2` 访问版本二。
也可以使用媒体类型：

```ts
app.enableVersioning({
  type: VersioningType.MEDIA_TYPE,
  key: 'vv=',
});
```

这段配置让版本号出现在 `Accept` 媒体类型中。
客户端同时声明自己接受的响应格式和接口版本。

这时版本号写在 `Accept` 请求头里，例如：

```text
Accept: application/json;vv=2
```

![通过 header 指定版本](../../assets/nest-ref/fe33fa2a93d3.png)

*图 2：Header 版本把版本号放进请求头，同一个 URL 可以对应不同实现。*

URI 版本最直观，调试和浏览器访问时能直接看到版本号。
Header 版本让 URL 更干净，但客户端必须记得设置请求头。
内部微服务之间常用 Header，公开 API 用 URI 更容易被缓存和日志系统区分。

`URI` 方式不支持 `VERSION_NEUTRAL`。
如果希望某个接口不带版本号也能访问，可以使用 Header 或媒体类型方式，并把版本标记为 `VERSION_NEUTRAL`。
这时不管带不带版本号，请求都能进入这个 handler。

![不带版本号时返回 404](../../assets/nest-ref/88defc33e939.png)

*图 3：开启版本控制后，没有提供可匹配版本的请求不会自动落到版本一接口。*

## 多版本控制器和路由顺序

如果版本二需要不同的字段、校验规则或依赖，直接把两个方法塞进同一个 Controller 会越来越乱。
这时可以单独建一个版本二控制器：

```ts
import { Controller, Get } from '@nestjs/common';

@Controller({
  path: 'rooms',
  version: '2',
})
export class RoomsV2Controller {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  findAll() {
    return this.roomsService.list();
  }
}
```

然后在 `RoomsModule` 的 `controllers` 里同时注册两个控制器。
版本一 Controller 里的版本二方法删掉，避免两处都处理同一个版本。

Controller 之间同样要注意顺序，前面的 Controller 先生效。
如果同一个路径上既有一个 `VERSION_NEUTRAL` 的处理器，又有指定版本的处理器，无版本请求会先匹配到中性版本。
把指定版本的处理器放在前面，或者拆成独立控制器并确认注册顺序，能避免“版本二被版本一覆盖”的问题。

## 常见失败与恢复

请求 `/v1/rooms` 返回 404 时，先检查三处。
第一，`main.ts` 是否调用了 `enableVersioning()`。
第二，控制器的 `version` 是否写成字符串 `'1'`，不要误写成数字后让类型检查报错。
第三，是否同时启用了全局前缀，实际地址是否需要加上 `/api`。

在 URI 模式下请求不带版本的 `/rooms` 返回 404，这是正常现象。
需要兼容旧地址时，把该接口标记为 `VERSION_NEUTRAL`，但要确认当前使用的是支持中性版本的版本控制方式。
如果版本一的字段变化影响老客户端，不要直接修改版本一的响应结构。
保留版本一的字段，给版本二增加新字段，再由客户端按版本升级。

版本控制只解决路由分发，不负责数据兼容。
数据库中的字段仍然要按真实业务迁移，不能因为接口有 v1、v2 就保留两份互相冲突的存储结构。

下一章看 RouterModule，它解决的是模块挂载路径的问题，和 API 版本控制不是同一个层次。
