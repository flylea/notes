# 实战：内存版会议室 CRUD

学到这里，我们前面零散的 Nest 基础就串过一遍了。
我们学了 CLI、路由、参数、DTO、Provider、Module、依赖注入、Guard、Pipe、Interceptor 和 ExceptionFilter。
在正式引入数据库、缓存和 Docker 之前，这些东西已经足够做一个能跑起来的小项目了。

这一章就把它们放回 `meeting-api`，把会议室管理模块做成完整的创建、查询、更新和删除接口。
数据仍然保存在 Node.js 进程内存里，先不碰 MySQL、Prisma 和 Docker。

## 先把需求说清楚

我们先来分析下需求。
一个会议室预订系统通常会分成用户、会议室、预订和统计几个部分。

![](../assets/nest-ref/963758183888.webp)

*图 1：参考教程会议室预订系统的功能划分，本章先完成其中的会议室管理。*

这一章的入门项目只做会议室管理，不提前塞进审批、邮件和统计。
会议室模块包含这些功能：

- 会议室列表，可以按状态和最小容纳人数筛选
- 查看某个会议室的详情
- 新增会议室
- 修改会议室
- 删除会议室

用户模块的注册和登录放到下一章。
完整项目里的审批、邮件和统计等内容，会在后面的进阶篇和实战篇继续展开。

先看看参考教程画出来的会议室原型图：

![](../assets/nest-ref/95e2079f87c5.webp)

*图 2：用户端的会议室列表原型，列表中展示名称、容纳人数、位置和设备等信息。*

![](../assets/nest-ref/ca71228e6bd7.webp)

*图 3：管理端的会议室管理原型，可以搜索、查看和删除会议室。*

![](../assets/nest-ref/0531a016d87b.webp)

*图 4：管理端的会议室添加和修改原型。*

这一章不写前端页面，先把页面背后的 HTTP 接口做出来。
后面的实战篇会再把页面接上；现在用 `curl` 就能验证接口是不是按预期工作。

## 把接口和文件结构定下来

参考教程的会议室模块有列表、详情、创建、更新、删除五个接口。
`meeting-api` 使用 REST 风格，把会议室看成一个资源：

| 请求 | 作用 |
| --- | --- |
| `GET /rooms` | 查询会议室列表 |
| `GET /rooms/available` | 只查询可用会议室 |
| `GET /rooms/export.csv` | 导出会议室 CSV |
| `GET /rooms/:id` | 查看一个会议室 |
| `POST /rooms` | 创建会议室 |
| `PUT /rooms/:id` | 整体替换会议室 |
| `PATCH /rooms/:id` | 修改部分字段 |
| `DELETE /rooms/:id` | 删除会议室 |

这些路径都在 `/rooms` 下面，语义由 HTTP 方法区分。
创建和修改接口需要带演示身份请求头，读接口先开放。

完成后的 `src/` 目录如下：

```text
src/
  app.controller.ts
  app.module.ts
  app.service.ts
  main.ts
  common/
    http-exception.filter.ts
    logging.interceptor.ts
  rooms/
    demo-auth.guard.ts
    rooms.controller.ts
    rooms.module.ts
    rooms.service.ts
    dto/
      create-room.schema.ts
      query-rooms.schema.ts
      replace-room.schema.ts
      update-room.schema.ts
```

`main.ts` 负责创建应用和注册全局 Pipe。
`AppModule` 导入 `RoomsModule`，并通过 `APP_INTERCEPTOR` 和 `APP_FILTER` 注册全局 Interceptor 与异常过滤器。
`RoomsModule` 登记 Controller、Service、演示 Guard 和容量配置 Provider。

`RoomsController` 处理 HTTP 路由、参数装饰器和响应设置。
`RoomsService` 保存会议室数组并执行增删改查。
`dto/` 下的 Schema 负责检查请求格式。

## 先写请求 Schema

参考教程的图书模块创建了 `CreateBookDto` 和 `UpdateBookDto`，根据原型图确定字段，并在 DTO 上挂校验规则。
`meeting-api` 在前面章节已经改用 Zod 4 写规则，再由 `StandardSchemaValidationPipe` 执行校验。

新建 `src/rooms/dto/create-room.schema.ts`：

```ts
import { z } from 'zod';

export const createRoomSchema = z.object({
  name: z.string().trim().min(1),
  capacity: z.number().int().positive(),
});

export type CreateRoomDto = z.infer<typeof createRoomSchema>;
```

创建 Schema 规定名称去掉首尾空格后非空，容量是正整数。
容量上限 50 不在 Schema 里写死，它属于业务规则，由 Service 里的 `ROOM_LIMITS` 判断。
这样以后把上限改成 30，只需要改配置 Provider。

新建 `src/rooms/dto/query-rooms.schema.ts`：

```ts
import { z } from 'zod';

export const queryRoomsSchema = z.object({
  status: z.enum(['available', 'maintenance']).optional(),
  minCapacity: z.coerce.number().int().min(0).optional(),
});

export type QueryRoomsDto = z.infer<typeof queryRoomsSchema>;
```

查询参数里的值天生都是字符串。
`z.coerce.number()` 把 `?minCapacity=8` 里的 `"8"` 转成数字 8，`status` 则只接受 `available` 和 `maintenance`。

新建 `src/rooms/dto/replace-room.schema.ts`：

```ts
import { z } from 'zod';

export const replaceRoomSchema = z.object({
  name: z.string().trim().min(1),
  capacity: z.number().int().positive(),
  status: z.enum(['available', 'maintenance']),
});

export type ReplaceRoomDto = z.infer<typeof replaceRoomSchema>;
```

PUT 是整体替换，所以 `name`、`capacity` 和 `status` 都必须传。

新建 `src/rooms/dto/update-room.schema.ts`：

```ts
import { z } from 'zod';
import { replaceRoomSchema } from './replace-room.schema.js';

export const updateRoomSchema = replaceRoomSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: '至少提供一个要修改的字段',
  });

export type UpdateRoomDto = z.infer<typeof updateRoomSchema>;
```

PATCH 允许只传一部分字段，`.partial()` 让三个字段都变成可选。
`.refine()` 再拒绝空对象，避免客户端什么都没改也调用一次更新。

## 会议室 Service

参考教程的图书模块里，`BookService` 通过 `DbService` 读写 JSON 文件，再在数组里找书、改书、删书。
这个入门项目的 `RoomsService` 结构类似，只是数据先放在内存数组里。

`src/rooms/rooms.service.ts` 的完整内容：

```ts
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

export const ROOM_LIMITS = Symbol('ROOM_LIMITS');

export type RoomLimits = {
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
    @Inject(ROOM_LIMITS) private readonly limits: RoomLimits,
  ) {}

  private readonly rooms: Room[] = [
    { id: 'r1', name: '青松厅', capacity: 8, status: 'available' },
    { id: 'r2', name: '海风厅', capacity: 12, status: 'available' },
    { id: 'r3', name: '远山厅', capacity: 6, status: 'maintenance' },
  ];
  private nextId = 4;

  private assertCapacity(capacity: number): void {
    if (capacity > this.limits.maxCapacity) {
      throw new BadRequestException(
        `capacity 不能超过 ${this.limits.maxCapacity}`,
      );
    }
  }

  private assertUniqueName(name: string, excludeId?: string): void {
    const duplicate = this.rooms.some(
      (room) => room.id !== excludeId && room.name === name,
    );

    if (duplicate) {
      throw new ConflictException('会议室名称已存在');
    }
  }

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
    this.assertCapacity(input.capacity);
    this.assertUniqueName(input.name);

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
    const current = this.findOne(id);
    this.assertCapacity(input.capacity);
    this.assertUniqueName(input.name, id);

    const replaced: Room = { id, ...input };
    const index = this.rooms.indexOf(current);
    this.rooms[index] = replaced;
    return replaced;
  }

  update(id: string, input: UpdateRoomInput): Room {
    const current = this.findOne(id);

    if (input.capacity !== undefined) {
      this.assertCapacity(input.capacity);
    }

    if (input.name !== undefined) {
      this.assertUniqueName(input.name, id);
    }

    const updated: Room = {
      ...current,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.capacity !== undefined
        ? { capacity: input.capacity }
        : {}),
      ...(input.status !== undefined
        ? { status: input.status }
        : {}),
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

虽然代码看起来有点长，但逻辑都比较直接：读取 `rooms`，找到对应的会议室，做完增删改后再写回数组。
`assertCapacity()` 和 `assertUniqueName()` 把两个业务规则集中起来，创建、替换和部分修改共用。

`replace()` 和 `update()` 检查重名时都传入当前编号作为排除项，这样保留原名称不会被误判成重复。
异常都在真正修改数组之前抛出，失败请求不会留下更新到一半的数据。

和参考教程里用随机数生成图书编号不同，这里的 `nextId` 保证同一进程内每次创建都拿到不重复的编号。
应用重启后 `rooms` 恢复成三条初始数据，`nextId` 也会回到 4；这是因为数据没有持久化，不是创建失败。

## 控制器和模块

`src/rooms/rooms.controller.ts` 负责把 HTTP 请求交给 Service：

```ts
import {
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
  UseGuards,
} from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import { DemoAuthGuard } from './demo-auth.guard.js';
import {
  createRoomSchema,
  type CreateRoomDto,
} from './dto/create-room.schema.js';
import {
  queryRoomsSchema,
  type QueryRoomsDto,
} from './dto/query-rooms.schema.js';
import {
  replaceRoomSchema,
  type ReplaceRoomDto,
} from './dto/replace-room.schema.js';
import {
  updateRoomSchema,
  type UpdateRoomDto,
} from './dto/update-room.schema.js';
import { RoomsService } from './rooms.service.js';
import type { Room } from './rooms.service.js';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Header('cache-control', 'no-store')
  @Get()
  list(
    @Query({ schema: queryRoomsSchema })
    query: QueryRoomsDto,
  ): Room[] {
    return this.roomsService.list(query);
  }

  @Header('cache-control', 'no-store')
  @Get('available')
  available(
    @Res({ passthrough: true }) response: NodeResponse,
  ): Room[] {
    const rooms = this.roomsService.list({ status: 'available' });
    response.setHeader('x-result-count', String(rooms.length));
    return rooms;
  }

  @Get('export.csv')
  exportCsv(@Res() response: NodeResponse): void {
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

  @Get(':id')
  findOne(@Param('id') id: string): Room {
    return this.roomsService.findOne(id);
  }

  @UseGuards(DemoAuthGuard)
  @Post()
  create(
    @Body({ schema: createRoomSchema })
    dto: CreateRoomDto,
    @Res({ passthrough: true }) response: NodeResponse,
  ): Room {
    const room = this.roomsService.create(dto);
    response.setHeader('Location', `/rooms/${room.id}`);
    return room;
  }

  @UseGuards(DemoAuthGuard)
  @Put(':id')
  replace(
    @Param('id') id: string,
    @Body({ schema: replaceRoomSchema })
    dto: ReplaceRoomDto,
  ): Room {
    return this.roomsService.replace(id, dto);
  }

  @UseGuards(DemoAuthGuard)
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body({ schema: updateRoomSchema })
    dto: UpdateRoomDto,
  ): Room {
    return this.roomsService.update(id, dto);
  }

  @UseGuards(DemoAuthGuard)
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string): void {
    this.roomsService.remove(id);
  }
}
```

Controller 只负责 HTTP 相关的工作：路由装饰器、参数装饰器、状态码和响应头。
`@Query({ schema: queryRoomsSchema })` 和 `@Body({ schema: createRoomSchema })` 把校验交给全局 Pipe。
`available` 和 `export.csv` 是固定路径，排在 `:id` 前面，避免被当成编号。

`create` 用 `@Res({ passthrough: true })` 设置 `Location` 后仍让 Nest 处理返回值。
`exportCsv` 用完整响应模式自己 `end()`，所以没有返回值。

`src/rooms/rooms.module.ts` 把 Controller、Service、Guard 和容量配置登记到一起：

```ts
import { Module } from '@nestjs/common';
import { DemoAuthGuard } from './demo-auth.guard.js';
import { RoomsController } from './rooms.controller.js';
import {
  ROOM_LIMITS,
  RoomsService,
  type RoomLimits,
} from './rooms.service.js';

@Module({
  controllers: [RoomsController],
  providers: [
    RoomsService,
    DemoAuthGuard,
    {
      provide: ROOM_LIMITS,
      useValue: { maxCapacity: 50 } satisfies RoomLimits,
    },
  ],
  exports: [RoomsService],
})
export class RoomsModule {}
```

`ROOM_LIMITS` 和第 8 章的配置 Provider 对上，`DemoAuthGuard` 和第 9 章的示例 Guard 对上。
`exports: [RoomsService]` 让以后预订模块可以在自己的模块里注入会议室服务。

`src/app.module.ts` 把会议室模块和全局切面接起来：

```ts
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { LoggingInterceptor } from './common/logging.interceptor.js';
import { RoomsModule } from './rooms/rooms.module.js';

@Module({
  imports: [RoomsModule],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
  ],
})
export class AppModule {}
```

这里没有再在 `main.ts` 里手动 `new` Interceptor 和 Filter。
`APP_INTERCEPTOR` 和 `APP_FILTER` 让它们参与依赖注入，放在 `AppModule` 的 `providers` 中也不会漏注册。

`src/main.ts` 保留创建应用、全局 Pipe 和监听端口：

```ts
import 'reflect-metadata';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.useGlobalPipes(new StandardSchemaValidationPipe());
await app.listen(Number(process.env.PORT ?? 3000));
```

启动以后，`rooms.controller.ts` 里的路由都会经过 `LoggingInterceptor`，抛出的异常都会进入 `HttpExceptionFilter`。

## 测试一轮增删改查

参考教程的图书模块是先新增三本书，再查单本、修改、删除，每做一步就在 Postman 里看结果。
我们用 `curl` 按同样的顺序走一遍。
先在项目根目录启动开发进程：

```bash
pnpm start:dev
```

先创建两间会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"星河厅","capacity":10}'
```

创建请求返回 201，响应头里有 `Location: /rooms/r4`，响应体是新建的会议室对象。
再创建一间“云杉厅”，它拿到编号 `r5`。
现在内存数组里有初始的 `r1`、`r2`、`r3` 和刚创建的两间。

查看列表并筛选：

```bash
curl -i 'http://localhost:3000/rooms?status=available&minCapacity=8'
```

筛选结果包含 `r1`、`r2`、`r4` 和 `r5`，维护中的 `r3` 被过滤掉。
查看单间会议室：

```bash
curl -i http://localhost:3000/rooms/r4
```

详情请求返回 200 和 `r4` 的完整对象，和参考教程里查询单本书信息的效果一样。

用 PUT 整体替换 `r4`：

```bash
curl -i -X PUT http://localhost:3000/rooms/r4 \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"星河厅","capacity":20,"status":"maintenance"}'
```

替换后编号仍然是 `r4`，三个字段都按请求内容保存。
再用 PATCH 只改容量：

```bash
curl -i -X PATCH http://localhost:3000/rooms/r4 \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"capacity":24}'
```

部分修改后名称和状态不变，只有 `capacity` 变成 24。
提交空对象则会被 Schema 拒绝：

```bash
curl -i -X PATCH http://localhost:3000/rooms/r4 \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{}'
```

空对象返回 400，消息是“至少提供一个要修改的字段”。
最后删除 `r4`：

```bash
curl -i -X DELETE http://localhost:3000/rooms/r4 \
  -H 'x-user-id: u1'
```

删除成功返回 204，没有响应体。
再次读取 `r4` 返回 404，服务端日志里能看到 `RoomsController.remove` 和 `RoomsController.findOne` 各自的耗时。

## 错误分支与恢复

不带身份创建会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":10}'
```

请求在进入 Controller 前被 `DemoAuthGuard` 拦下，返回 401。
带上身份但名称为空，Pipe 返回 400，`message` 里指出 `name` 不满足 Schema。
格式合法但容量超过配置上限，Service 抛出 `BadRequestException`，返回 400：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"巨幕厅","capacity":51}'
```

连续创建同名会议室时，第一次返回 201，第二次返回 409。
PUT 缺少 `status` 字段时返回 400，因为 PUT 要求三个字段完整。
修改不存在的编号返回 404。

这些失败都不会写入新记录，也不会留下只改了一半的数据。
响应格式统一由第 11 章的 `HttpExceptionFilter` 生成。
如果返回 401，先检查 `x-user-id`；如果返回 400，先对照 Schema 和 `ROOM_LIMITS`；如果返回 409，换一个名称。
修改代码后开发进程会自动重新编译，等终端不再报错再发请求。

## 做完之后再回头看

参考教程做完图书管理的增删改查后，列了几件还需要完善的事。
放到会议室项目里，同样的问题还在：

- 登录之后怎么保存登录状态？现在写接口只靠可以伪造的 `x-user-id`，还没有真正的用户和令牌。
- 数据保存在数组里，应用重启就没了，需要换成数据库和 ORM。
- 接口怎么提供文档？需要 OpenAPI。
- 导出文件或上传附件后放在哪里？需要对象存储。
- 怎么部署到服务器？需要 Docker、Nginx 和进程管理。
- 怎么实现邮箱验证码？需要发邮件和 Redis 保存临时数据。

这一章只是把前面学到的基础知识串了一遍，真正的项目还要补齐数据库、认证、日志、文档和部署。
下一章先解决第一个问题：加入用户注册、登录和 Token，把 `x-user-id` 换成真实的访问令牌，并把会议室写接口保护起来。
