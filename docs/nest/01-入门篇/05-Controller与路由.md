# Controller 与路由

上一章的应用只处理根路径 `/`。

现在要让客户端访问会议室，需要新增一个 Controller，并把 URL 对应到具体处理方法。

这一章完成会议室列表、详情和可用会议室查询，同时观察 404 是怎样产生的。

先在 `meeting-api` 项目里生成会议室控制器：

```bash
pnpm exec nest g controller rooms --no-spec
```

命令会创建 `src/rooms/rooms.controller.ts`，并把 `RoomsController` 登记到 `AppModule` 的 `controllers` 数组。

生成出来的类只有 `@Controller('rooms')`，没有具体路由。

## 一条 GET 路由怎样声明

打开 `src/rooms/rooms.controller.ts`，先实现返回全部会议室的方法：

```ts
import { Controller, Get } from '@nestjs/common';

type Room = {
  id: string;
  name: string;
  capacity: number;
  status: 'available' | 'maintenance';
};

@Controller('rooms')
export class RoomsController {
  private readonly rooms: Room[] = [
    { id: 'r1', name: '青松厅', capacity: 8, status: 'available' },
    { id: 'r2', name: '海风厅', capacity: 12, status: 'available' },
    { id: 'r3', name: '远山厅', capacity: 6, status: 'maintenance' },
  ];

  @Get()
  list() {
    return this.rooms;
  }
}
```

上面的 `Room` 类型描述一条会议室记录包含哪些字段。

`rooms` 是控制器里的私有数组，当前保存三间会议室。

这些数据只存在于 Node.js 进程内存中，应用重启后会恢复成代码中的初始值。

类上的 `@Controller('rooms')` 声明统一前缀 `/rooms`。

方法上的 `@Get()` 没有补充路径，所以它匹配 `GET /rooms`。

`list()` 返回数组，Nest 把数组序列化成 JSON，并返回 200。

开发终端出现下面两条日志时，说明控制器和路由已经注册：

```text
[RoutesResolver] RoomsController {/rooms}
[RouterExplorer] Mapped {/rooms, GET} route
```

`RoutesResolver` 中的 `/rooms` 来自类装饰器。

`Mapped` 中的 `/rooms` 是类前缀与方法路径组合后的结果。

请求列表：

```bash
curl -i http://localhost:3000/rooms
```

上面的请求返回列表，响应如下：

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

[{"id":"r1","name":"青松厅","capacity":8,"status":"available"},{"id":"r2","name":"海风厅","capacity":12,"status":"available"},{"id":"r3","name":"远山厅","capacity":6,"status":"maintenance"}]
```

方括号表示响应体是数组。

数组中的每个对象与 `Room` 类型声明的字段对应。

## 用路径参数查询一条记录

列表返回全部记录以后，还需要按编号查看一间会议室。

在 `@nestjs/common` 的导入中加入 `NotFoundException` 和 `Param`，再添加详情方法：

```ts
import {
  Controller,
  Get,
  NotFoundException,
  Param,
} from '@nestjs/common';

type Room = {
  id: string;
  name: string;
  capacity: number;
  status: 'available' | 'maintenance';
};

@Controller('rooms')
export class RoomsController {
  private readonly rooms: Room[] = [
    { id: 'r1', name: '青松厅', capacity: 8, status: 'available' },
    { id: 'r2', name: '海风厅', capacity: 12, status: 'available' },
    { id: 'r3', name: '远山厅', capacity: 6, status: 'maintenance' },
  ];

  @Get()
  list() {
    return this.rooms;
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    const room = this.rooms.find((item) => item.id === id);

    if (!room) {
      throw new NotFoundException('会议室不存在');
    }

    return room;
  }
}
```

`@Get(':id')` 声明一段可变路径。

冒号开头的 `:id` 表示这里可以接收一个路径片段。

`@Param('id')` 从路径参数中取出同名的值，再传给 `findOne()`。

请求 `/rooms/r1` 时，方法收到的 `id` 是字符串 `r1`。

查找使用 `Array.find()`，找到后返回会议室对象。

请求存在的会议室：

```bash
curl -i http://localhost:3000/rooms/r1
```

上面的详情请求返回成功，响应为：

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"id":"r1","name":"青松厅","capacity":8,"status":"available"}
```

请求不存在的编号：

```bash
curl -i http://localhost:3000/rooms/r9
```

上面的请求查找不存在的编号，响应变成：

```text
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8

{"message":"会议室不存在","error":"Not Found","statusCode":404}
```

`NotFoundException` 是 Nest 内置的 HTTP 异常。

抛出它以后，Nest 把异常转换成 404，并生成包含 `message`、`error` 和 `statusCode` 的 JSON。

如果删掉 `if (!room)` 判断，直接返回 `undefined`，Nest 会发送 200 和空响应体。

200 表示查询成功，空响应体却没有告诉客户端会议室为什么不存在。

所以找不到记录时要明确抛出 404。

## 固定路径和参数路径同时存在

再增加一条固定路径，只返回当前可用的会议室：

```ts
  @Get('available')
  available() {
    return this.rooms.filter((room) => room.status === 'available');
  }
```

`available` 是一段固定路径。

`@Get(':id')` 可以匹配任意一个路径片段，所以 `/rooms/available` 也能被它匹配。

把静态方法写在 `:id` 方法前面更便于阅读。

当前 `NodeAdapter` 会优先匹配更具体的静态路径，实际选择不依赖声明顺序。

控制器中现在有三个查询：

```ts
  @Get()
  list() {
    return this.rooms;
  }

  @Get('available')
  available() {
    return this.rooms.filter((room) => room.status === 'available');
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    const room = this.rooms.find((item) => item.id === id);

    if (!room) {
      throw new NotFoundException('会议室不存在');
    }

    return room;
  }
```

![Controller 前缀、方法路径与路由匹配结果](../assets/0104-1-route-match.svg)

*图 1：Controller 前缀和方法路径拼成完整 URL；固定路径比参数路径更具体，`/rooms/available` 会进入 `available()`。*

请求固定路径：

```bash
curl http://localhost:3000/rooms/available
```

上面的固定路径请求只返回两间状态为 `available` 的会议室：

```text
[{"id":"r1","name":"青松厅","capacity":8,"status":"available"},{"id":"r2","name":"海风厅","capacity":12,"status":"available"}]
```

如果忘记写 `@Get('available')`，`/rooms/available` 会进入 `findOne()`，`available` 被当作会议室编号，最后返回 404。

补上固定路径方法，等开发进程重新编译后，同一地址会进入正确的方法。

## Controller 的职责边界

请求到达时，Controller 做三件事。

它根据 Controller 前缀和方法装饰器接收请求。

它从请求中取出路径、查询或请求体数据。

它调用业务对象，再把返回对象或异常交回 NestJS。

Nest 读取装饰器元数据，把 HTTP 方法和路径写进路由表。

![入口文件、根模块与控制器之间的调用关系](../assets/0103-1-entry-module.svg)

*图 2：根模块登记 Controller，Nest 根据装饰器生成路由，请求进入对应方法。*

这一章暂时把会议室数组和查找逻辑放在 Controller 中，目的是先观察路由。

继续增加创建、修改和删除以后，字段检查、编号生成和会议室规则会让 Controller 变长。

下一组章节会把业务操作移到 Service，再由 Module 组织这些对象。

## 其他 HTTP 方法怎样声明

查询路由使用 `@Get()`，创建资源和修改资源使用不同的装饰器。

Nest 常用的路由装饰器如下：

| 装饰器 | 对应请求方法 | 常见用途 |
| --- | --- | --- |
| `@Get()` | `GET` | 查询资源 |
| `@Post()` | `POST` | 创建资源 |
| `@Put()` | `PUT` | 整体替换资源 |
| `@Patch()` | `PATCH` | 修改部分字段 |
| `@Delete()` | `DELETE` | 删除资源 |
| `@Options()` | `OPTIONS` | 查询服务器支持的方法 |
| `@Head()` | `HEAD` | 获取响应头，不返回正文 |
| `@All()` | 任意方法 | 接收同一路径的所有请求方法 |

创建会议室时，方法上会写 `@Post()`，路径仍然由 Controller 前缀和方法路径组合。

`@Post()` 写在 `RoomsController` 中，对应 `POST /rooms`。

具体请求体怎样读取、成功时返回什么状态码，在下一章处理。

路由装饰器只负责匹配方法和路径。

状态码、响应头和请求体由其他装饰器或返回结果控制。

## 路径不匹配时怎样恢复

请求单数路径：

```bash
curl -i http://localhost:3000/room
```

上面的错误路径请求返回 404，响应为：

```text
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8

{"message":"Cannot GET /room","error":"Not Found","statusCode":404}
```

`Cannot GET /room` 表示路由表里没有这个方法和路径的组合。

先检查类装饰器是否写成复数 `rooms`。

再检查方法装饰器上的路径和请求方法是否与 `curl` 命令一致。

日志里没有 `Mapped {/rooms/:id, GET} route` 时，检查 `RoomsController` 是否已登记到当前模块。

文件存在但模块没有登记，Nest 启动时不会扫描它。

请求 `/rooms/available` 却返回“会议室不存在”时，检查静态路径方法是否存在。

开发终端出现 TypeScript 错误时，先修复缺少的导入、括号或类型错误，再发送请求。

## 本章小结

现在你可以用一个 Controller 处理同一组 URL 下的多个 GET 请求。

`@Controller()` 声明统一前缀，`@Get()` 声明方法和路径。

路径参数用 `@Param()` 取出。

查询不到记录时，抛出 `NotFoundException` 返回 404。

静态路径比参数路径更具体，可以同时存在。

Controller 当前同时承担 HTTP 入口和会议室查找，下一步要分出请求参数与响应控制，再把业务逻辑移到 Service。

## 参考链接

- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [NestJS Routing](https://docs.nestjs.com/controllers#routing)
- [NestJS Route Parameters](https://docs.nestjs.com/controllers#route-parameters)
