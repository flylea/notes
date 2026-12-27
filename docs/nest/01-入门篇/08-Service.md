# Service

第 7 章结束时，`RoomsController` 同时负责路由、字段检查、会议室数组、编号生成和增删改查。

每增加一种接口，这个类都会继续变长。

如果把一样的查询规则放进预订接口，还要再复制一遍查找和“不存在”的判断。

这一章把会议室数据和业务操作移到 `RoomsService`，控制器只保留 HTTP 入口。

![控制器与 Service 的职责边界](../assets/0108-1-service-split.svg)

*图 8-1：拆分前控制器同时处理输入输出和会议室规则；拆分后控制器负责 HTTP，Service 保存数据并返回对象或抛出异常；来源：本教程自绘。*

## Service 是什么

Service 是一个普通 TypeScript 类，由一个业务对象集中提供可复用的操作。

在我们的项目里，`RoomsService` 负责保存会议室数组、按条件查询、生成编号、更新和删除记录。

控制器拿到 HTTP 输入后，把普通值交给 Service，再把返回对象或异常交给 Nest 转成响应。

Service 不读取 `Request`，也不操作 `Response`。

它不关心请求来自 `curl`、浏览器还是另一个内部模块。

这种边界让相同业务可以被多个控制器或后台任务调用。

## 创建 RoomsService

新建 `src/rooms/rooms.service.ts`：

```ts
import { Injectable, NotFoundException } from '@nestjs/common';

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

export type ReplaceRoomInput = {
  name: string;
  capacity: number;
  status: RoomStatus;
};

export type UpdateRoomInput = Partial<ReplaceRoomInput>;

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
    const room: Room = {
      id: `r${this.nextId++}`,
      name: input.name,
      capacity: input.capacity,
      status: 'available',
    };
    this.rooms.push(room);
    return room;
  }

  replace(id: string, input: ReplaceRoomInput): Room {
    this.findOne(id);
    const index = this.rooms.findIndex((room) => room.id === id);
    const replaced: Room = { id, ...input };
    this.rooms[index] = replaced;
    return replaced;
  }

  update(id: string, input: UpdateRoomInput): Room {
    const current = this.findOne(id);
    const updated: Room = {
      ...current,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.capacity !== undefined
        ? { capacity: input.capacity }
        : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    };
    const index = this.rooms.indexOf(current);
    this.rooms[index] = updated;
    return updated;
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

这段代码把会议室数据、编号计数和全部操作集中到了一个类中。

`@Injectable()` 表示这个类可以由 Nest 的容器创建，并在需要它的类之间共享同一个实例。

`Room` 和输入类型都从服务文件导出，控制器不需要再维护一份重复定义。

`RoomFilter` 接收已经转换好的 `RoomStatus` 和数字，不接收原始查询字符串。

`list()` 用两个可选条件过滤数组，没有条件时返回全部记录。

`findOne()` 在找不到编号时抛出 `NotFoundException`。

`replace()` 和 `update()` 都先调用 `findOne()`，所以不存在的编号会进入同一种 404 分支。

`update()` 只覆盖输入中不等于 `undefined` 的字段，保留了 PATCH 的部分修改语义。

`remove()` 只删除记录并返回 `void`，与上一章的 204 响应一致。

## 把 Service 登记给容器

新建的类不会自动进入应用。

它必须登记到某个模块的 `providers` 中，Nest 才会创建实例，并在控制器请求它时注入。

打开 `src/app.module.ts`，把 `RoomsService` 加入 `providers`：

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

这里的 `providers` 数组告诉容器：`RoomsService` 属于当前应用可以创建的对象。

`RoomsController` 仍在 `controllers` 数组里，因为这一章还没有把它拆成独立的 `RoomsModule`。

应用启动时，Nest 先创建 `RoomsService`，再创建需要它的 `RoomsController`。

如果漏掉 `providers` 中的 `RoomsService`，应用会在启动阶段报依赖无法解析，而不是等到请求时再失败。

启动日志中的错误包含：

```text
ERROR [ExceptionHandler] UnknownDependenciesException [Error]:
Nest can't resolve dependencies of the RoomsController (?).
Please make sure that the argument RoomsService at index [0]
is available in the AppModule module.
```

上面的报错说明控制器构造器第 0 个参数需要 `RoomsService`，当前 `AppModule` 找不到对应 Provider。

把 `RoomsService` 加回 `providers`，保存文件并等待重新编译即可恢复。

## 控制器改成调用 Service

打开 `src/rooms/rooms.controller.ts`，用完整的新版本替换原来的控制器：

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
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import {
  RoomsService,
  type CreateRoomInput,
  type ReplaceRoomInput,
  type Room,
  type RoomStatus,
  type UpdateRoomInput,
} from './rooms.service.js';

type CreateRoomBody = {
  name?: unknown;
  capacity?: unknown;
};

type RoomFieldsBody = {
  name?: unknown;
  capacity?: unknown;
  status?: unknown;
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
        throw new BadRequestException('status 只能是 available 或 maintenance');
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

  @Put(':id')
  replace(
    @Param('id') id: string,
    @Body() body: RoomFieldsBody,
  ): Room {
    if (
      typeof body.name !== 'string' ||
      body.name.trim().length === 0 ||
      typeof body.capacity !== 'number' ||
      !Number.isInteger(body.capacity) ||
      body.capacity <= 0 ||
      (body.status !== 'available' && body.status !== 'maintenance')
    ) {
      throw new BadRequestException('PUT 需要完整的会议室内容');
    }

    const input: ReplaceRoomInput = {
      name: body.name.trim(),
      capacity: body.capacity,
      status: body.status,
    };
    return this.roomsService.replace(id, input);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() body: RoomFieldsBody,
  ): Room {
    if (
      body.name === undefined &&
      body.capacity === undefined &&
      body.status === undefined
    ) {
      throw new BadRequestException('至少提供一个要修改的字段');
    }

    if (
      body.name !== undefined &&
      (typeof body.name !== 'string' || body.name.trim().length === 0)
    ) {
      throw new BadRequestException('name 必须是非空字符串');
    }

    if (
      body.capacity !== undefined &&
      (typeof body.capacity !== 'number' ||
        !Number.isInteger(body.capacity) ||
        body.capacity <= 0)
    ) {
      throw new BadRequestException('capacity 必须是正整数');
    }

    if (
      body.status !== undefined &&
      body.status !== 'available' &&
      body.status !== 'maintenance'
    ) {
      throw new BadRequestException('status 不合法');
    }

    const input: UpdateRoomInput = {};
    if (typeof body.name === 'string') input.name = body.name.trim();
    if (typeof body.capacity === 'number') input.capacity = body.capacity;
    if (body.status === 'available' || body.status === 'maintenance') {
      input.status = body.status;
    }
    return this.roomsService.update(id, input);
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

这个控制器仍然负责读取 HTTP 输入、检查字段并发送响应。

它不再保存会议室数组，也不再决定编号和记录在哪里。

构造器中的 `private readonly roomsService: RoomsService` 声明了依赖，Nest 会把注册过的服务实例传给控制器。

查询方法先把查询字符串转换成 `RoomStatus` 和数字，再交给 `RoomsService.list()`。

创建、替换和部分修改方法先完成运行时字段检查，再把值整理成 Service 定义的输入类型。

详情、删除和 CSV 导出直接调用相应 Service 方法，数据始终只由 `RoomsService` 持有。

![一次请求仍然经过控制器，再进入 Service](../assets/01-request-mainline.png)

*图 8-2：把业务移到 Service 后，请求主线仍然是浏览器进入控制器并调用服务，只是控制器不再直接操作会议室数组；来源：本教程整理。*

## 输入检查与业务规则分别放在哪里

控制器当前负责“请求里的形状是否正确”。

它确认 `name` 是不是非空字符串、`capacity` 是不是正整数、`status` 是不是允许的枚举值。

Service 负责“会议室资源怎样读写”。

它生成编号、保存记录、按条件查询、更新字段，并在记录不存在时抛出 404。

`RoomsService` 仍然使用 `NotFoundException`，所以业务文件当前知道 HTTP 状态码。

这种写法在入门阶段便于理解。

后续把业务错误单独建模并交给异常过滤器转换时，Service 就可以不再直接依赖 HTTP 异常类。

服务接受普通参数也有明确边界。

如果把 `NodeRequest` 直接传进 Service，服务就会依赖请求对象、请求头和 HTTP 概念。

把 `CreateRoomInput` 传进去，其他调用方也能直接用同样的输入调用它。

## 回归验证拆分后的接口

重新启动开发进程，让 Service 重新创建初始数据。

请求带筛选条件的列表：

```bash
curl -i 'http://localhost:3000/rooms?status=available&minCapacity=8'
```

上面请求的结果仍是两间可用会议室，说明查询参数已经完成转换并传给 Service。

创建一间会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":10}'
```

返回的 `Location` 仍是 `/rooms/r4`，新对象由 Service 生成并保存。

再次请求列表时，Service 返回的数组会包含新会议室。

只修改容量：

```bash
curl -i -X PATCH http://localhost:3000/rooms/r1 \
  -H 'content-type: application/json' \
  -d '{"capacity":12}'
```

如果修改成功，结果只改变容量，名称和状态仍然来自 Service 中的原记录。

请求不存在编号的详情：

```bash
curl -i http://localhost:3000/rooms/r9
```

此时 404 从 `RoomsService.findOne()` 抛出，控制器只负责把返回调用出去。

## 本章小结

现在会议室数组、编号计数和增删改查都存放在 `RoomsService` 中。

控制器负责读取 HTTP 输入、检查字段、调用 Service 和发送响应。

`RoomsService` 已经在 `AppModule` 的 `providers` 中登记，Nest 可以把它注入 `RoomsController`。

当前所有功能仍集中登记在根模块里，会议室模块还无法单独导出服务。

下一章会建立 `RoomsModule`，把控制器和 Service 放进同一个功能边界，并说明项目目录为什么按业务划分。

## 参考链接

- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS Dependency injection](https://docs.nestjs.com/fundamentals/dependency-injection)
