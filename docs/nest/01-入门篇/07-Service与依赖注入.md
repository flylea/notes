# Service 与依赖注入

上一章的 `RoomsController` 同时负责路由、参数检查、会议室数组和编号生成。

接口继续增加以后，这些职责会混在同一个类里。

这一章把会议室数据和业务操作移进 `RoomsService`，同时解释 Controller 为什么不自己 `new RoomsService()`。

## 把会议室逻辑移出 Controller

新建 `src/rooms/rooms.service.ts`：

```ts
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

export type RoomStatus = 'available' | 'maintenance';

export type Room = {
  id: string;
  name: string;
  capacity: number;
  status: RoomStatus;
};

export type RoomFilter = {
  status?: RoomStatus;
  minCapacity?: number;
};

export type CreateRoomInput = {
  name: string;
  capacity: number;
};

@Injectable()
export class RoomsService {
  private readonly rooms: Room[] = [
    { id: 'r1', name: '青松厅', capacity: 8, status: 'available' },
    { id: 'r2', name: '海风厅', capacity: 12, status: 'available' },
    { id: 'r3', name: '远山厅', capacity: 6, status: 'maintenance' },
  ];
  private nextId = 4;

  list(filter: RoomFilter = {}): Room[] {
    return this.rooms.filter(
      (room) =>
        (filter.status === undefined || room.status === filter.status) &&
        (filter.minCapacity === undefined ||
          room.capacity >= filter.minCapacity),
    );
  }

  findOne(id: string): Room {
    const room = this.rooms.find((item) => item.id === id);

    if (!room) {
      throw new NotFoundException('会议室不存在');
    }

    return room;
  }

  create(input: CreateRoomInput): Room {
    if (input.capacity > 50) {
      throw new BadRequestException('capacity 不能超过 50');
    }

    const room: Room = {
      id: `r${this.nextId++}`,
      name: input.name,
      capacity: input.capacity,
      status: 'available',
    };
    this.rooms.push(room);
    return room;
  }

  remove(id: string): void {
    const index = this.rooms.findIndex((room) => room.id === id);

    if (index === -1) {
      throw new NotFoundException('会议室不存在');
    }

    this.rooms.splice(index, 1);
  }
}
```

`RoomStatus`、`Room`、`RoomFilter` 和输入类型都从 Service 文件导出。

Controller 使用时直接导入，避免维护两份重复定义。

Service 保存会议室数组和编号计数，并提供列表、查询、创建和删除。

容量上限 50 暂时写在 Service 中。

下一章会把它改成可注入的配置对象。

`@Injectable()` 表示这个类可以由 NestJS 的依赖注入容器创建。

Service 不读取 `Request`，也不直接操作 `Response`。

它接收已经解析好的普通值，返回对象，或者在失败时抛出异常。

这样同一个业务操作以后还能被其他 Controller、定时任务或事件处理器调用。

![控制器与 Service 的职责边界](../assets/0108-1-service-split.svg)

*图 1：拆分前 Controller 同时处理 HTTP 输入输出和会议室规则；拆分后 Controller 负责 HTTP，Service 保存数据并返回对象或抛出异常。*

## Controller 只保留 HTTP 入口

打开 `src/rooms/rooms.controller.ts`，改成调用 `RoomsService`：

```ts
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import {
  RoomsService,
  type CreateRoomInput,
  type Room,
  type RoomStatus,
} from './rooms.service.js';

type CreateRoomBody = {
  name?: unknown;
  capacity?: unknown;
};

@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Header('cache-control', 'no-store')
  @Get()
  list(
    @Query('status') status?: string,
    @Query('minCapacity') minCapacity?: string,
  ): Room[] {
    let roomStatus: RoomStatus | undefined;

    if (status !== undefined) {
      if (status !== 'available' && status !== 'maintenance') {
        throw new BadRequestException(
          'status 只能是 available 或 maintenance',
        );
      }
      roomStatus = status;
    }

    let minimum: number | undefined;
    if (minCapacity !== undefined) {
      minimum = Number(minCapacity);

      if (!Number.isFinite(minimum) || minimum < 0) {
        throw new BadRequestException('minCapacity 必须是非负数字');
      }
    }

    return this.roomsService.list({
      status: roomStatus,
      minCapacity: minimum,
    });
  }

  @Header('cache-control', 'no-store')
  @Get('available')
  available(@Res({ passthrough: true }) response: NodeResponse): Room[] {
    const rooms = this.roomsService.list({ status: 'available' });
    response.setHeader('x-result-count', String(rooms.length));
    return rooms;
  }

  @Get(':id')
  findOne(@Param('id') id: string): Room {
    return this.roomsService.findOne(id);
  }

  @Post()
  create(
    @Body() body: CreateRoomBody,
    @Res({ passthrough: true }) response: NodeResponse,
  ): Room {
    if (
      typeof body.name !== 'string' ||
      body.name.trim().length === 0 ||
      typeof body.capacity !== 'number' ||
      !Number.isInteger(body.capacity) ||
      body.capacity <= 0
    ) {
      throw new BadRequestException('name 和 capacity 不合法');
    }

    const input: CreateRoomInput = {
      name: body.name.trim(),
      capacity: body.capacity,
    };
    const room = this.roomsService.create(input);

    response.setHeader('Location', `/rooms/${room.id}`);
    return room;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string): void {
    this.roomsService.remove(id);
  }

  @Get('export.csv')
  exportCsv(@Res() response: NodeResponse) {
    const rows = this.roomsService
      .list()
      .map((room) => `${room.id},${room.name}`);

    response.setHeader('content-type', 'text/csv; charset=utf-8');
    response.setHeader(
      'content-disposition',
      'attachment; filename="rooms.csv"',
    );
    response.end(`id,name\n${rows.join('\n')}`);
  }
}
```

上面的 Controller 继续处理 HTTP 相关的工作。

它从查询参数读取字符串，检查格式，组装普通输入值，再调用 Service。

Service 返回结果或抛出异常，Controller 不需要知道数据保存在数组还是数据库中。

`NotFoundException` 现在主要从 Service 抛出。

Controller 仍然负责把查询参数转换成公开的输入类型。

后面的 Pipe 章节会用 Schema 接管这些校验。

## 不自己 new，而是声明依赖

注意 Controller 中的构造器：

```ts
constructor(private readonly roomsService: RoomsService) {}
```

上面的构造器没有写 `new RoomsService()`。

构造器只声明：`RoomsController` 需要一个 `RoomsService`。

应用启动时，NestJS 的依赖注入容器创建 Service，再把实例传进构造器。

这个过程叫依赖注入。

依赖注入的英文是 Dependency Injection，简称 DI。

对象只声明需要什么，创建、查找和传递由容器完成。

把对象创建的控制权交给容器，也叫控制反转。

控制反转的英文是 Inversion of Control，简称 IoC。

如果写成 `private readonly roomsService = new RoomsService()`，会有几个后果。

Controller 需要自己知道怎样创建 Service。

Service 以后依赖配置对象或数据库客户端时，Controller 也要跟着准备这些参数。

容器无法缓存和共享这个实例，更换实现也更困难。

构造器注入让依赖关系写在类签名上，容器统一负责装配。

![模块登记、容器创建并注入 RoomsService](../assets/0201-1-provider-map.svg)

*图 2：模块登记 Provider，容器创建并缓存实例，再把 `RoomsService` 注入 `RoomsController`。*

## 把 Service 登记到模块

新建的类不会自动进入容器。

它必须先登记到模块的 `providers` 数组。

打开 `src/app.module.ts`，加入 `RoomsService`：

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { RoomsController } from './rooms/rooms.controller.js';
import { RoomsService } from './rooms/rooms.service.js';

@Module({
  imports: [],
  controllers: [AppController, RoomsController],
  providers: [AppService, RoomsService],
})
export class AppModule {}
```

`providers` 告诉容器：`RoomsService` 属于当前应用可以创建的对象。

`controllers` 中的 `RoomsController` 需要它，启动时就会执行依赖解析。

当前 Controller 和服务暂时直接登记在根模块。

下一章会把它们收进独立的 `RoomsModule`。

如果漏掉 `providers` 中的 `RoomsService`，应用启动时会报：

```text
ERROR [ExceptionHandler] UnknownDependenciesException [Error]:
Nest can't resolve dependencies of the RoomsController (?).
Please make sure that the argument RoomsService at index [0]
is available in the AppModule module.
```

报错指出控制器构造器第 0 个参数需要 `RoomsService`，当前模块找不到对应 Provider。

把 `RoomsService` 加回 `providers`，保存后等待重新编译即可恢复。

## 同一个实例怎样保存数据

Provider 默认在当前模块上下文中只创建一个实例。

第一次请求调用 `roomsService.create()` 后，新会议室写进这个实例的数组。

下一次请求调用 `roomsService.list()`，拿到的是同一个数组。

所以创建出来的会议室能在后续请求中查到。

实例会一直存活到应用关闭。

重启开发进程后，数组恢复成代码中的三条初始数据。

这个特性要求 Service 区分共享状态和请求状态。

会议室数组属于整个应用共享的数据，可以放在单例 Service 中。

某位用户的登录态、一次请求的临时参数和当前请求 ID 不能随便写进单例字段。

否则下一次请求会看到上一次留下的值。

请求自己的数据应通过方法参数传入。

## 验证拆分后的接口

开发进程重新编译后，先查询列表：

```bash
curl http://localhost:3000/rooms
```

返回结果与拆分前一致，说明 Controller 已经通过 Service 读取数组。

再创建一间会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":10}'
```

创建成功后再次查询 `/rooms`，返回结果中会包含新会议室。

这说明两次请求调用的是容器中的同一个 `RoomsService` 实例。

请求一个不存在的编号：

```bash
curl -i http://localhost:3000/rooms/r9
```

上面的请求返回 404，由 Service 抛出的 `NotFoundException` 产生。

编写容量为 51 的会议室时：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"巨幕厅","capacity":51}'
```

Controller 的格式检查会通过，因为 51 是正整数。

Service 再检查容量上限，抛出 `BadRequestException`，最终返回 400。

## 职责边界怎样继续收紧

当前 Controller 还负责检查请求字段。

检查字段是否符合 HTTP 接口约定，属于输入校验。

检查容量是否超过业务上限、会议室是否重名，属于业务规则。

Service 管业务规则。

输入校验会在 Pipe 章节移入 Schema，让不合法请求在进入 handler 前失败。

当前 Service 还直接保存会议室数组。

实战篇接入数据库以后，Service 会调用数据访问对象，Controller 的调用方式不需要改变。

这就是把业务从 Controller 分出去的价值。

## 漏掉依赖时怎样恢复

启动日志出现 `Nest can't resolve dependencies` 时，先看报错中的两个名字。

第一个名字是需要依赖的类，例如 `RoomsController`。

第二个名字是构造器第几个参数和需要的 token，例如 `RoomsService at index [0]`。

然后在当前模块的 `providers` 中查找 `RoomsService`。

找到后检查是否被导入到正确的模块。

修改文件后，Watch 进程会自动重启。

如果修改后仍然报同一个错误，确认保存的是当前项目中的文件，再看终端是否正在监听这个项目。

## 本章小结

现在可以用 Service 承载会议室数据、查找、创建和删除业务。

Controller 负责 HTTP 输入和响应，不再直接保存数组。

构造器声明依赖，容器创建和注入实例，业务代码不用调用 `new RoomsService()`。

Service 必须登记到 `providers`，否则应用启动阶段就会失败。

当前 Controller 和服务都放在根模块中，下一章会把会议室相关对象收进 `RoomsModule`，并用 Provider token 注入会议室配置。

## 参考链接

- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Dependency injection](https://docs.nestjs.com/fundamentals/dependency-injection)
- [NestJS Modules](https://docs.nestjs.com/modules)
