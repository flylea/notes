# 实战：完成内存版会议室 CRUD

前面十一章分别完成了项目启动、路由、请求参数、HTTP 方法、响应控制和对象拆分。

这一章把最终文件放在一起，再用一串请求走完整个内存版会议室 API。

数据仍然保存在 Node.js 进程内存中，不需要数据库、Docker 或 ORM。

![一条会议室请求经过控制器与 Service](../assets/01-request-mainline.png)

*图 12-1：控制器读取 HTTP 输入并调用 Service，Service 返回会议室对象或抛出异常，Nest 再把结果写成响应；来源：本教程整理。*

## 最终目录和文件职责

完成后的 `src/` 目录如下：

```text
src/
  app.controller.ts
  app.module.ts
  app.service.ts
  main.ts
  rooms/
    rooms.controller.ts
    rooms.module.ts
    rooms.service.ts
```

`main.ts` 负责创建应用并监听端口。

`app.module.ts` 负责导入会议室模块。

`rooms.module.ts` 负责登记会议室控制器、服务和配置。

`rooms.controller.ts` 负责 HTTP 路由、输入检查和响应控制。

`rooms.service.ts` 负责会议室数组、增删改查和业务失败。

## 入口文件与根模块

`src/main.ts` 的内容是：

```ts
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(Number(process.env.PORT ?? 3000));
```

上面入口创建 Nest 应用，指定 `NodeAdapter`，再监听 `PORT` 或默认的 3000 端口。

`src/app.module.ts` 的内容是：

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { RoomsModule } from './rooms/rooms.module.js';

@Module({
  imports: [RoomsModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

根模块只登记默认的问候接口，并导入 `RoomsModule`。

会议室控制器和服务不再直接出现在根模块中。

## 会议室模块和 Service

`src/rooms/rooms.module.ts` 的内容是：

```ts
import { Module } from '@nestjs/common';
import { RoomsController } from './rooms.controller.js';
import { ROOMS_OPTIONS, RoomsService } from './rooms.service.js';

@Module({
  controllers: [RoomsController],
  providers: [
    RoomsService,
    {
      provide: ROOMS_OPTIONS,
      useValue: { maxCapacity: 50 },
    },
  ],
  exports: [RoomsService],
})
export class RoomsModule {}
```

上面的模块登记控制器和服务，同时用 `useValue` 提供容量上限配置。

`exports` 让以后其他模块可以注入 `RoomsService`。

`src/rooms/rooms.service.ts` 的完整内容是：

```ts
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

export const ROOMS_OPTIONS = Symbol('ROOMS_OPTIONS');

export type RoomsOptions = {
  maxCapacity: number;
};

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
  constructor(
    @Inject(ROOMS_OPTIONS) private readonly options: RoomsOptions,
  ) {}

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
    if (input.capacity > this.options.maxCapacity) {
      throw new BadRequestException(
        `capacity 不能超过 ${this.options.maxCapacity}`,
      );
    }

    if (this.rooms.some((room) => room.name === input.name)) {
      throw new ConflictException('会议室名称已存在');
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

这段 Service 集中维护三间初始会议室和下一个可用编号。

查询、修改和删除都复用同一个数组，每次修改后不需要同步第二份数据。

容量超过配置上限时返回 400，名称重复时返回 409，记录不存在时返回 404。

## 会议室控制器

`src/rooms/rooms.controller.ts` 的完整内容是：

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

这段控制器只处理 HTTP 相关职责。

它读取路径、查询串和请求体，把未知字段检查成 Service 能接受的输入类型。

创建成功时补充 `Location`，可用列表补充数量头，删除成功返回 204。

所有数据读写和状态冲突判断都交给 `RoomsService`。

## 启动并完成一条创建流程

在项目根目录运行：

```bash
pnpm start:dev
```

终端会打印各条路由映射并显示应用成功启动。

新开一个终端，发送创建请求：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":10}'
```

请求结果中的状态码、关键响应头和正文为：

```text
HTTP/1.1 201 Created
Location: /rooms/r4
Content-Type: application/json; charset=utf-8

{"id":"r4","name":"星河厅","capacity":10,"status":"available"}
```

201 表示会议室已经写入内存数组，`Location` 给出新资源的读取地址。

再请求列表并按状态和容量筛选：

```bash
curl -i 'http://localhost:3000/rooms?status=available&minCapacity=8'
```

请求结果中的响应体为：

```text
[{"id":"r1","name":"青松厅","capacity":8,"status":"available"},{"id":"r2","name":"海风厅","capacity":12,"status":"available"},{"id":"r4","name":"星河厅","capacity":10,"status":"available"}]
```

刚创建的 `r4` 出现在列表里，状态为维护中的 `r3` 被过滤掉。

请求新会议室详情：

```bash
curl -i http://localhost:3000/rooms/r4
```

结果显示 200 和 `r4` 的完整对象，说明创建和详情查询读取的是同一个 Service 实例。

## 替换、部分修改和删除

用完整内容替换 `r4`：

```bash
curl -i -X PUT http://localhost:3000/rooms/r4 \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":20,"status":"maintenance"}'
```

请求结果中的响应体为：

```text
{"id":"r4","name":"星河厅","capacity":20,"status":"maintenance"}
```

这次三个字段都以请求内容为准，编号保持不变。

再只修改容量：

```bash
curl -i -X PATCH http://localhost:3000/rooms/r4 \
  -H 'content-type: application/json' \
  -d '{"capacity":24}'
```

请求结果中的响应体为：

```text
{"id":"r4","name":"星河厅","capacity":24,"status":"maintenance"}
```

名称和状态继续保留，只有容量变成 24。

删除 `r4`：

```bash
curl -i -X DELETE http://localhost:3000/rooms/r4
```

请求结果中的状态行为：

```text
HTTP/1.1 204 No Content
```

204 表示删除成功并且没有响应正文。

再读取同一个编号：

```bash
curl -i http://localhost:3000/rooms/r4
```

如果记录已经删除，结果会变成：

```text
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8

{"message":"会议室不存在","error":"Not Found","statusCode":404}
```

![状态码和响应体由实际处理结果决定](../assets/0104-1-status-codes.svg)

*图 12-2：创建成功使用 201，删除且无正文使用 204，普通读取使用 200，失败时由异常生成对应错误状态和 JSON；来源：本教程整理。*

## 验证失败分支

重启开发进程，让内存数据恢复成 `r1`、`r2`、`r3`。

提交容量超过配置上限的请求：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"巨幕厅","capacity":51}'
```

结果会返回 400 和“capacity 不能超过 50”。

把容量改成 50 或更小后重新发送，就能通过 Service 的上限检查。

连续两次创建同名会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":10}'
```

第一次得到 201。

第二次提交相同名称会得到 409：

```text
HTTP/1.1 409 Conflict
Content-Type: application/json; charset=utf-8

{"message":"会议室名称已存在","error":"Conflict","statusCode":409}
```

更换名称后再创建即可恢复。

PUT 缺少状态字段时返回 400。

PATCH 提交空对象时返回 400。

等待修改的编号不存在时返回 404。

这些失败都不会写入新记录，也不会留下更新了一半的数据。

## 当前完成范围

现在你已经有了一条完整的内存版会议室 API。

它能列出和筛选会议室、查看详情、创建、整体替换、部分修改、删除和导出 CSV。

项目已经使用 Controller、Service、Module、依赖注入、自定义 Provider、内置异常和响应控制。

输入检查目前仍由控制器中的 `if` 完成。

这些检查覆盖了当前示例需要的字段格式，但没有统一错误字段列表，也没有复用 Schema。

后续会用 Zod 和 Pipe 把运行时校验从控制器中抽出来。

数据仍保存在进程内存里。

应用重启后，运行时创建、修改和删除的结果全部消失，服务重新回到代码中的三条初始数据。

持久化、事务和并发控制会在接入 PostgreSQL 与 Prisma 后展开。

## 本章小结

这一章把内存版会议室 API 的五个文件和请求流程放在了一起。

入口负责启动，根模块负责组合，会议室模块负责登记，控制器负责 HTTP，Service 负责数据和业务规则。

成功路径使用 200、201 和 204，失败路径使用 400、404 和 409。

下一阶段进入 [进阶篇](../02-进阶篇/README.md)，继续用这个项目学习模块共享、配置、请求处理管线、认证与授权。

## 参考链接

- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS Exception filters](https://docs.nestjs.com/exception-filters)
