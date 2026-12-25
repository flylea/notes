# 第 4 章 Controller 与路由

浏览器访问 `/rooms/42` 时，服务端至少要做三件事：确认这是 `GET` 请求，取出 `42`，决定返回会议室、空结果还是 404。路由和参数装饰器描述的就是这三步。

路由由请求方法和路径共同组成。`GET /rooms` 与 `POST /rooms` 路径相同，含义完全不同：前者读取列表，后者创建会议室。控制器用 `@Get`、`@Post`、`@Patch`、`@Delete` 和方法参数上的装饰器表达这组关系。

![请求方法与路径先匹配路由，再把路径参数、查询参数和请求体交给控制器](../../assets/06-request-pipeline.png)

*图 1：路由只负责把请求交给正确的处理器；参数装饰器再按来源取值，校验与业务规则由后面的管道和 Service 完成。*

## 路由参数从哪里来

请求里的值有三个常见位置。路径中的占位符用 `@Param` 读取，`?status=available` 这样的查询字符串用 `@Query` 读取，JSON 请求体用 `@Body` 读取。

在 `src` 下新建 `rooms.controller.ts`，先只用一个内存数组观察行为：

```ts
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';

interface Room {
  id: string;
  name: string;
  capacity: number;
  status: 'available' | 'maintenance';
}

@Controller('rooms')
export class RoomsController {
  private readonly rooms: Room[] = [
    { id: 'r1', name: '青松厅', capacity: 8, status: 'available' },
    { id: 'r2', name: '海风厅', capacity: 12, status: 'available' },
  ];

  @Get()
  list(@Query('status') status?: string): Room[] {
    return status ? this.rooms.filter((room) => room.status === status) : this.rooms;
  }

  @Get('available')
  available(): Room[] {
    return this.rooms.filter((room) => room.status === 'available');
  }

  @Get(':id')
  findOne(@Param('id') id: string): Room {
    const room = this.rooms.find((item) => item.id === id);
    if (!room) {
      throw new NotFoundException('会议室不存在');
    }
    return room;
  }

  @Post()
  create(@Body() body: Omit<Room, 'id'>): Room {
    const room: Room = { id: `r${this.rooms.length + 1}`, ...body };
    this.rooms.push(room);
    return room;
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: Partial<Omit<Room, 'id'>>): Room {
    const room = this.findOne(id);
    Object.assign(room, body);
    return room;
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string): void {
    const index = this.rooms.findIndex((room) => room.id === id);
    if (index === -1) {
      throw new NotFoundException('会议室不存在');
    }
    this.rooms.splice(index, 1);
  }
}
```

把这个控制器登记到 `AppModule` 的 `controllers` 数组，启动项目后执行：

```bash
curl http://localhost:3000/rooms?status=available
```

查询可用会议室时，接口返回 JSON 数组：

```json
[
  { "id": "r1", "name": "青松厅", "capacity": 8, "status": "available" },
  { "id": "r2", "name": "海风厅", "capacity": 12, "status": "available" }
]
```

`@Controller('rooms')` 给整个类加路径前缀。`@Get()` 对应 `/rooms`，`@Get(':id')` 对应 `/rooms/r1`。`@Query('status')` 只取一个查询字段，`@Param('id')` 取路径里的一个字段，`@Body()` 取解析后的 JSON 对象。

`NodeAdapter` 按路径的具体程度匹配路由。

固定路径 `/rooms/available` 会优先于参数路径 `/rooms/:id`，即使 `:id` 在源码中写在前面，也不会把 `available` 当成会议室 ID。

Express 适配器默认按声明顺序匹配，因此如果以后切换到 Express，固定路径仍应放在参数路径之前。

## 用 CLI 生成控制器

在项目根目录执行：

```bash
pnpm exec nest generate controller rooms --no-spec
```

命令会创建 `src/rooms/rooms.controller.ts`，并尝试把控制器登记到同级模块。

如果已经有 `RoomsModule`，CLI 会在其 `controllers` 数组中加入 `RoomsController`。

如果只有控制器文件而没有模块，需要手工导入控制器，或者先执行：

```bash
pnpm exec nest generate module rooms --no-spec
```

生成文件只是方便，不会改变 NestJS 的路由规则。

真正生效的是控制器类上的 `@Controller()` 和方法上的 `@Get()`、`@Post()` 等装饰器。

### `@Controller()` 的前缀

```ts
@Controller('rooms')
export class RoomsController {}
```

`@Controller('rooms')` 把类内所有路由都放到 `/rooms` 前缀下。

如果写成 `@Controller('api/rooms')`，最终路径就是 `/api/rooms`。

如果应用又调用了 `app.setGlobalPrefix('api')`，最终会把全局前缀和控制器前缀拼起来。

控制器前缀建议只写资源名，全局版本或 `/api` 放在启动入口统一控制。

否则测试、后台任务或内部调用时，很难把同一个服务挂到不同前缀下。

一个模块可以有多个控制器：

```ts
@Controller('rooms')
export class RoomsController {}

@Controller('admin/rooms')
export class AdminRoomsController {}
```

两个控制器可以共用同一个 `RoomsService`，分别处理公开查询和管理操作。

路由前缀是 HTTP 入口的区别，不需要复制一套业务逻辑。

## 路由匹配顺序

先分清适配器，再判断路由声明顺序是否会影响匹配。

`NodeAdapter` 和 Fastify 适配器会对路由排序。

字面路径优先于参数路径，参数路径优先于通配符，所以同一控制器里这两个方法不会因为源码顺序而选错：

![路由命中控制器方法后，参数由装饰器按来源读取，再由服务返回业务结果](../../assets/01-request-mainline.png)

*图 01.02-2：路由先按方法、路径和版本选中处理方法，再由参数装饰器和 Service 完成后续工作。*

```ts
@Get(':id')
findOne(@Param('id') id: string) {
  return this.roomsService.findOne(id);
}

@Get('available')
available() {
  return this.roomsService.list('available');
}
```

在 `NodeAdapter` 上，`GET /rooms/available` 仍然进入 `available()`。

Express 的默认适配器按注册顺序匹配。

同样的代码放到 Express 上，`:id` 会先接住 `available`，导致错误进入 `findOne()`。

所以教程仍建议把固定路径写在动态参数之前，这样源码在三种适配器上含义一致，也方便排查。

同一个控制器里如果出现重复路由，例如两个 `@Get(':id')`，`duplicate: 'error'` 会在启动阶段拒绝。

仅参数名不同的路径，例如 `/rooms/:id` 与 `/rooms/:roomId`，在 `NodeAdapter` 上可由 `shadow: 'warn'` 提示。

这类重叠无法靠管道修复。

路由匹配发生在管道执行之前，`ParseIntPipe` 不会先判断 `available` 不是数字，再把请求交给另一个方法。

真正消除冲突要依靠明确的路径设计。

如果多个动态段都可能命中，例如：

```ts
@Get(':roomId/bookings/pending')
pending() {}

@Get(':roomId/bookings/:bookingId')
booking() {}
```

`NodeAdapter` 会把固定段 `pending` 排在参数段之前。

Express 上仍要按具体程度排列，并为每种路径写一条实际请求检查。

如果路由仍然没有命中，检查三个位置：

1. 控制器是否登记到模块，模块是否导入根模块；
2. 控制器前缀、方法路径和全局前缀是否拼出了预期 URL；
3. 启动日志中的路由映射是否包含该方法。

路由冲突还可以交给启动策略检查。

第 3 章已经看到 `routeConflictPolicy` 和 `routeResolutionStrategy`。

`NodeAdapter` 默认已经按具体程度匹配，`routeResolutionStrategy: 'specificity'` 在这里不会产生额外效果。

在 Express 默认适配器上，这个选项才用于把具体路由提前注册。

`duplicate` 冲突策略三种适配器都会执行；`shadow` 在 `NodeAdapter` 上只检查仅参数名不同的模式。

两者一起使用，比等请求进错方法后再排查更直接。

`GET /rooms/:roomId/bookings/:bookingId` 能匹配具体格式，却不能区分参数的业务含义。

真正判断某条预订是否属于当前用户、会议室是否停用，仍然交给 Service。

## 细讲：01.02 路由：URL 怎么找到方法

上一节的项目还在跑。

浏览器打开 `http://localhost:3000`，会看到 `Hello World!`。

这一节加一个会议室列表接口。

目标很具体：访问 `/rooms`，返回两条会议室数据。

### 先加一个控制器

`meeting-api/src/rooms.controller.ts`

```ts
import { Controller, Get } from '@nestjs/common';

@Controller('rooms')
export class RoomsController {
  @Get()
  findAll() {
    return [
      { id: '1', name: 'A101', floor: 1 },
      { id: '2', name: 'B201', floor: 2 },
    ];
  }
}
```

这段代码声明了一个控制器。

`@Controller('rooms')` 给这个类一个 URL 前缀。

`@Get()` 把 `findAll` 方法挂到 `GET /rooms`。

`findAll` 返回数组，Nest 会把它转成 JSON。

原文里的控制器写法如下，结构和这里一样，只是路径前缀不同：

![](../../assets/p1-002-01.png)

### 把控制器注册进模块

只写类还不够。

Nest 启动时要扫描模块，才知道这个类存在。

`meeting-api/src/app.module.ts`

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { RoomsController } from './rooms.controller.js';

@Module({
  controllers: [AppController, RoomsController],
  providers: [AppService],
})
export class AppModule {}
```

这段里，`controllers` 数组就是路由入口。

写进去，Nest 才会扫描它。

保存后，终端会重新编译。

启动日志里会多两行：


```text
[Nest] LOG [RoutesResolver] RoomsController {/rooms}: +1ms
[Nest] LOG [RouterExplorer] Mapped {/rooms, GET} route +0ms
```

第一行说 `RoomsController` 的前缀是 `/rooms`。

第二行说 `GET /rooms` 已经映射到方法。

浏览器访问 `http://localhost:3000/rooms`。

路由表里能看到每条路径对应的方法：

![](../../assets/p1-002-02.png)


```json
[
  { "id": "1", "name": "A101", "floor": 1 },
  { "id": "2", "name": "B201", "floor": 2 }
]
```

这段输出说明路由已经通了。

### 三个名字：控制器、处理器、模块

刚才的文件里出现了三个名字。

先把它们对上：

| 名字 | 代码里的位置 | 做什么 |
| --- | --- | --- |
| 控制器 | `@Controller('rooms')` 修饰的类 | 把一组 URL 收在一起 |
| 处理器 | `@Get()` 修饰的 `findAll` | 接住一个具体的请求 |
| 模块 | `@Module()` 修饰的 `AppModule` | 登记控制器和服务 |

`@Controller('rooms')` 和 `@Get()` 拼起来，才是完整的 `GET /rooms`。

如果写成 `@Controller('room')`，路径就变成 `/room`。

如果写成 `@Post()`，GET 请求就会 404。

### 和前端的路由对照

前端也有“URL 找到代码”的动作。

`web/src/App.tsx`

```tsx
<Route path="/rooms" element={<RoomsPage />} />
```

这段代码把 `/rooms` 交给 `RoomsPage` 组件。

浏览器负责渲染页面。

Nest 把 `/rooms` 交给 `findAll` 方法。

服务端返回 JSON。

| 前端 | 后端 |
| --- | --- |
| `path="/rooms"` | `@Controller('rooms')` + `@Get()` |
| `RoomsPage` 组件 | `findAll` 方法 |
| 返回 JSX | 返回对象或数组 |
| 浏览器渲染 | Nest 序列化成 JSON |

两边都在做映射。

前端映射到组件，后端映射到方法。

### 404 时先看启动日志

访问 `/rooms` 返回 404，先看终端有没有 `Mapped {/rooms, GET}`。

没有这行，通常是控制器没写进 `controllers`。

补上再重启。

有这行还 404，检查请求方法。

日志里是 `GET`，你用 POST 请求，一样找不到。

还有一种常见错误：把 `RoomsController` 写进 `providers`。

控制器要放 `controllers`，不要放 `providers`。


你能在一个 Nest 项目里加一条 `GET` 路由，并从启动日志确认它注册成功。

下一节给这条路由加参数：路径参数、查询串和请求体。

## 本章小结

本章围绕“Controller 与路由”展开，依次讲清：路由参数从哪里来、用 CLI 生成控制器、路由匹配顺序。

## 参考链接

- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [NestJS Routing](https://docs.nestjs.com/controllers#routing)
- [NestJS Versioning](https://docs.nestjs.com/techniques/versioning)
- [NestJS Cookies](https://docs.nestjs.com/techniques/cookies)
- [MDN HTTP response status codes](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status)
- [RFC 9110: HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110)
- [Nest 控制器](https://docs.nestjs.com/controllers)：路由、控制器和请求方法。
- [Nest 模块](https://docs.nestjs.com/modules)：`controllers` 和 `providers` 的登记方式。

---

← [第 3 章 读懂启动入口、CLI 与项目文件](03-读懂启动入口CLI与项目文件.md) · [返回教程目录](../../README.md) · [第 5 章 请求参数：路径、查询与请求体](../02-HTTP与请求/05-请求参数路径查询与请求体.md) →
