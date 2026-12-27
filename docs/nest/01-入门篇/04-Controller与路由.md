# Controller 与路由

第 3 章末尾生成的 `RoomsController` 已经登记到根模块，但类里没有任何方法。

请求 `/rooms` 仍然会得到 404，因为路径前缀本身不会自动生成接口。

这一章给控制器加入内存中的会议室数据，完成列表、详情和可用会议室查询。

## 第一条会议室查询路由

打开 `src/rooms/rooms.controller.ts`，先实现一个返回全部会议室的方法：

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

`Room` 是 TypeScript 类型，用来说明一条会议室记录包含哪些字段。

`rooms` 是控制器的私有数组，当前保存了三间会议室，进程退出后这些数据会消失。

类上的 `@Controller('rooms')` 给这个控制器声明统一前缀 `/rooms`。

方法上的 `@Get()` 没有额外路径，所以它接收 `GET /rooms`。

`list()` 直接返回数组，Nest 会把数组序列化成 JSON，并返回 200。

启动开发进程后，在另一个终端请求：

```bash
curl -i http://localhost:3000/rooms
```

上面请求的结果可以从以下响应中看到：

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

[{"id":"r1","name":"青松厅","capacity":8,"status":"available"},{"id":"r2","name":"海风厅","capacity":12,"status":"available"},{"id":"r3","name":"远山厅","capacity":6,"status":"maintenance"}]
```

`Content-Type` 表示响应体是 JSON，方括号表示返回了数组。

数组中的每个对象与 `Room` 类型声明的字段一致。

此时数据放在控制器自己的数组里，启动日志会多出控制器和路由映射：

```text
[RoutesResolver] RoomsController {/rooms}
[RouterExplorer] Mapped {/rooms, GET} route
```

`RoutesResolver` 对应的前缀来自类装饰器，`Mapped` 中的路径来自方法装饰器。

控制器前缀与方法路径拼在一起，才是客户端真正请求的地址。

## 从路径中取出会议室编号

列表能返回全部记录以后，下一步是按编号查看一间会议室。

打开同一个文件，在 `@nestjs/common` 的导入中补上 `NotFoundException` 和 `Param`，再加入详情方法：

```ts
import { Controller, Get, NotFoundException, Param } from '@nestjs/common';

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

`@Get(':id')` 在这里声明了一段可变路径，`:id` 可以接收一个路径片段。

`@Param('id')` 把冒号对应的值取出来，作为参数传给 `findOne()`。

客户端请求 `/rooms/r1` 时，方法收到的 `id` 就是字符串 `r1`。

方法随后用 `Array.find()` 在数组中查找相同编号的会议室。

找到时返回对象，Nest 将它写成 200 和 JSON。

请求一间存在的会议室：

```bash
curl -i http://localhost:3000/rooms/r1
```

这次请求的结果为：

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"id":"r1","name":"青松厅","capacity":8,"status":"available"}
```

这次路径多了 `/r1`，它被 `:id` 捕获并传给控制器方法。

请求一个不存在的编号：

```bash
curl -i http://localhost:3000/rooms/r9
```

如果编号不存在，结果变成：

```text
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8

{"message":"会议室不存在","error":"Not Found","statusCode":404}
```

`NotFoundException` 是 Nest 提供的内置异常。

控制器抛出它以后，Nest 自动把异常转成 404 响应，不需要手写 `response.writeHead()`。

响应中的 `message` 来自抛出异常时传入的文字，`statusCode` 是 404。

如果删掉 `if (!room)` 这段判断，直接返回 `undefined`，请求 `/rooms/r9` 会得到 200 和空响应体。

200 会让客户端以为查询成功，空响应体又没有提供失败原因。

所以记录不存在时，要在控制器或后续的 Service 中明确抛出 404。

## 静态路径与参数路径同时存在时

还要提供一条固定路径，只返回状态为 `available` 的会议室。

在 `RoomsController` 中，把下面的方法放在 `@Get(':id')` 前面：

```ts
  @Get('available')
  available() {
    return this.rooms.filter((room) => room.status === 'available');
  }
```

这段代码把方法路径固定为 `available`，只有 `GET /rooms/available` 会命中它。

`filter()` 保留状态为 `available` 的记录，最终返回包含两间会议室的数组。

此时类里同时存在 `@Get('available')` 和 `@Get(':id')`：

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

`available` 在这里是一段固定文字，`:id` 能接收任意一个路径片段，两者都能匹配 `/rooms/available`。

当前使用的 `NodeAdapter` 会优先选择更具体的静态路径，所以请求会进入 `available()`。

这个选择不依赖两个方法的书写顺序。

把静态方法放在前面仍然更便于阅读，读代码时先看到固定路径，再看到通用参数路径。

![控制器前缀、方法路径与路由匹配结果](../assets/0104-1-route-match.svg)

*图 4-1：控制器前缀与方法路径拼成完整 URL，固定路径比参数路径更具体，`/rooms/available` 会进入 `available()`；来源：本教程自绘。*

请求固定路径：

```bash
curl http://localhost:3000/rooms/available
```

请求结果中的响应体为：

```text
[{"id":"r1","name":"青松厅","capacity":8,"status":"available"},{"id":"r2","name":"海风厅","capacity":12,"status":"available"}]
```

结果中只有状态为 `available` 的两间会议室。

如果忘记写 `@Get('available')`，同一地址会匹配 `@Get(':id')`，控制器会把 `available` 当成编号查询，最后返回“会议室不存在”的 404。

恢复方法是补上静态路径方法，然后确认开发进程已经重新编译。

## 控制器当前负责了什么

现在三个方法都放在 `RoomsController` 中。

控制器接收 HTTP 输入，根据路径选择方法，再返回对象或抛出异常。

Nest 读取控制器和方法上的装饰器，把 HTTP 方法和路径对应到具体方法。

![入口文件、根模块与控制器之间的调用关系](../assets/0103-1-entry-module.svg)

*图 4-2：请求先根据方法和路径找到控制器方法，控制器负责返回结果；Service 和更完整的请求处理组件会在后续章节加入；来源：本教程自绘。*

当前数组、筛选和查找也放在控制器里，因为这一章的重点是观察路由。

增加创建和修改接口以后，“哪些字段能改”和“会议室是否可用”都属于业务规则。

把这些规则移到 Service 后，控制器只保留 HTTP 输入、调用业务和返回结果。

当前数据只存在于 Node.js 进程内存中。

重启开发进程后，刚才在数组里做的修改会恢复成代码中的三条初始数据。

## 路径不匹配时怎样恢复

请求单数路径：

```bash
curl -i http://localhost:3000/room
```

会得到：

```text
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8

{"message":"Cannot GET /room","error":"Not Found","statusCode":404}
```

`Cannot GET /room` 表示路由表里没有这个方法和路径的组合。

先核对类装饰器写的是复数 `rooms`，再核对方法上的 HTTP 方法装饰器和路径是否与请求一致。

修改后仍然 404 时，检查 `RoomsController` 是否还在 `AppModule` 的 `controllers` 数组中。

控制器文件存在但模块没有登记，Nest 启动时不会扫描它。

如果请求 `/rooms/available` 返回“会议室不存在”，检查静态方法是否存在，再查看终端日志是否出现 `/rooms/available` 的映射。

如果开发进程打印 TypeScript 错误，先修复缺少的导入、括号或类型错误，再重新发送请求。

## 本章小结

现在 `GET /rooms`、`GET /rooms/available` 和 `GET /rooms/:id` 已经能从内存数据返回结果。

控制器前缀和方法路径共同组成路由，路径参数通过 `@Param()` 读取，记录不存在时抛出 `NotFoundException`。

固定路径比参数路径更具体，当前适配器会优先匹配固定路径。

控制器暂时同时保存数据和查询逻辑，下一章会继续给它增加查询条件和创建接口，先看清 HTTP 输入怎样进入方法。

## 参考链接

- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [NestJS Routing](https://docs.nestjs.com/controllers#routing)
- [NestJS Built-in HTTP exceptions](https://docs.nestjs.com/exception-filters#built-in-http-exceptions)
- [@nestjs/platform-node](https://github.com/nestjs/nest/tree/master/packages/platform-node)
