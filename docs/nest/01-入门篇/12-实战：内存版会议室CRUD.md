# 实战：内存版会议室 CRUD

前面各章分别完成了项目启动、路由、参数、Service、依赖注入、模块、Guard、Pipe、Interceptor 和异常处理。

这一章把最终文件放在一起，用一组请求完成内存版会议室 API 的创建、读取、更新和删除。

数据仍然保存在 Node.js 进程内存中，不需要数据库、Docker 或 ORM。

![一条会议室请求经过控制器与 Service](../assets/01-request-mainline.png)

*图 1：Controller 读取 HTTP 输入并调用 Service，Service 返回对象或抛出异常，Nest 再生成响应；来源：本教程整理。*

## 最终目录和对象职责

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

`main.ts` 创建应用并注册全局 Pipe、Interceptor 和 Filter。

`AppModule` 导入会议室模块，并保留默认问候接口。

`RoomsModule` 登记 Controller、Service、示例 Guard 和配置 Provider。

`RoomsController` 负责 HTTP 路由、参数装饰器和响应控制。

`RoomsService` 负责会议室数组、增删改查和业务错误。

`dto/` 下的 Schema 负责输入转换和格式校验。

`common/` 下的对象负责耗时日志和统一错误输出。

## 入口文件与根模块

`src/main.ts` 的最终内容是：

```ts
import 'reflect-metadata';
import {
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { LoggingInterceptor } from './common/logging.interceptor.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.useGlobalPipes(new StandardSchemaValidationPipe());
app.useGlobalInterceptors(new LoggingInterceptor());
app.useGlobalFilters(new HttpExceptionFilter());
await app.listen(Number(process.env.PORT ?? 3000));
```

上面的入口文件之后，`src/app.module.ts` 导入 `RoomsModule`：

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

上面的根模块只保留应用级入口，会议室对象全部由 `RoomsModule` 管理。

## 会议室模块和 Service

`src/rooms/rooms.module.ts` 登记会议室相关对象：

```ts
import { Module } from '@nestjs/common';
import { DemoAuthGuard } from './demo-auth.guard.js';
import { RoomsController } from './rooms.controller.js';
import { ROOMS_OPTIONS, RoomsService } from './rooms.service.js';

@Module({
  controllers: [RoomsController],
  providers: [
    RoomsService,
    DemoAuthGuard,
    {
      provide: ROOMS_OPTIONS,
      useValue: { maxCapacity: 50 },
    },
  ],
  exports: [RoomsService],
})
export class RoomsModule {}
```

上面的模块登记完成后，`RoomsService` 的完整内容是：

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

  private assertCapacity(capacity: number): void {
    if (capacity > this.options.maxCapacity) {
      throw new BadRequestException(
        `capacity 不能超过 ${this.options.maxCapacity}`,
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

上面的 Service 把容量上限和名称唯一性都放在私有检查方法中。

创建、替换和部分修改共用同一套业务规则。

替换和修改都传入当前编号作为排除项，因此保留原名称不会被误判为重复。

异常在写入数组前抛出，失败请求不会留下半条数据。

## 请求 Schema

`src/rooms/dto/create-room.schema.ts`：

```ts
import { z } from 'zod';

export const createRoomSchema = z.object({
  name: z.string().trim().min(2).max(100),
  capacity: z.coerce.number().int().min(1),
});

export type CreateRoomDto = z.infer<typeof createRoomSchema>;
```

上面的创建 Schema 建好后，再建 `src/rooms/dto/query-rooms.schema.ts`：

```ts
import { z } from 'zod';

export const queryRoomsSchema = z.object({
  status: z.enum(['available', 'maintenance']).optional(),
  minCapacity: z.coerce.number().int().min(0).optional(),
});

export type QueryRoomsDto = z.infer<typeof queryRoomsSchema>;
```

上面的查询 Schema 之后，新建 `src/rooms/dto/replace-room.schema.ts`：

```ts
import { z } from 'zod';

export const replaceRoomSchema = z.object({
  name: z.string().trim().min(2).max(100),
  capacity: z.coerce.number().int().min(1),
  status: z.enum(['available', 'maintenance']),
});

export type ReplaceRoomDto = z.infer<typeof replaceRoomSchema>;
```

上面的替换 Schema 之后，新建 `src/rooms/dto/update-room.schema.ts`：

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

上面的创建和替换 Schema 要求完整字段。

修改使用 `.partial()` 允许只传部分字段，再用 `.refine()` 拒绝空对象。

Schema 只检查请求格式。

容量上限和名称重复仍然由 Service 判断。

## 会议室控制器

`src/rooms/rooms.controller.ts` 的完整内容是：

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
import { RoomsService, type Room } from './rooms.service.js';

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
  available(@Res({ passthrough: true }) response: NodeResponse): Room[] {
    const rooms = this.roomsService.list({ status: 'available' });
    response.setHeader('x-result-count', String(rooms.length));
    return rooms;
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

固定路径 `available` 和 `export.csv` 放在 `:id` 前面，便于阅读。

查询、创建、替换、修改和删除只负责 HTTP 装饰器、参数装饰器和响应设置。

业务规则全部交给 `RoomsService`。

## 启动并完成创建流程

在项目根目录运行：

```bash
pnpm start:dev
```

上面的开发命令启动后，终端会打印路由映射和成功日志。

创建一间会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"星河厅","capacity":10}'
```

上面的创建请求返回成功，响应为：

```text
HTTP/1.1 201 Created
Location: /rooms/r4
Content-Type: application/json; charset=utf-8

{"id":"r4","name":"星河厅","capacity":10,"status":"available"}
```

201 表示会议室已经写入内存数组，`Location` 给出新资源地址。

查询列表并筛选：

```bash
curl -i 'http://localhost:3000/rooms?status=available&minCapacity=8'
```

上面的筛选请求结果包含 `r1`、`r2` 和刚创建的 `r4`。

维护中的 `r3` 被过滤掉。

请求新会议室详情：

```bash
curl -i http://localhost:3000/rooms/r4
```

上面的详情请求返回 200 和 `r4` 的完整对象。

## 替换、部分修改和删除

用完整内容替换 `r4`：

```bash
curl -i -X PUT http://localhost:3000/rooms/r4 \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"星河厅","capacity":20,"status":"maintenance"}'
```

上面的替换请求中，三个字段都按请求内容保存，编号仍然为 `r4`。

再只修改容量：

```bash
curl -i -X PATCH http://localhost:3000/rooms/r4 \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"capacity":24}'
```

上面的部分修改请求中，名称和状态保持不变，只有容量变成 24。

提交空对象：

```bash
curl -i -X PATCH http://localhost:3000/rooms/r4 \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{}'
```

上面的空对象请求会被 Schema 的 `.refine()` 拒绝，返回 400。

删除 `r4`：

```bash
curl -i -X DELETE http://localhost:3000/rooms/r4 \
  -H 'x-user-id: u1'
```

上面的删除请求返回 204，响应为：

```text
HTTP/1.1 204 No Content
```

再次读取同一编号：

```bash
curl -i http://localhost:3000/rooms/r4
```

上面的再次读取返回 404，消息为“会议室不存在”。

![状态码和响应体由实际处理结果决定](../assets/0104-1-status-codes.svg)

*图 2:201 表示创建成功，204 表示无正文成功，200 表示普通读取，异常由过滤器生成对应错误响应；来源：本教程整理。*

## 验证失败分支

重启开发进程，让内存数据恢复成 `r1`、`r2`、`r3`。

不带身份创建：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":10}'
```

上面的匿名请求中，Guard 在 Pipe 之前执行并返回 401。

带上身份，但名称为空：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"","capacity":10}'
```

上面的非法名称请求由 Pipe 返回 400，消息指出长度不符合 Schema。

格式合法但容量超过业务上限：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"巨幕厅","capacity":51}'
```

上面的超限请求通过 Controller 和 Pipe，再由 Service 抛出 400。

连续创建同名会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"星河厅","capacity":10}'
```

上面的同名创建请求第一次返回 201，第二次返回 409。

换成另一个名称后可以继续创建。

PUT 缺少 `status` 字段时返回 400。

PATCH 提交空对象时返回 400。

修改不存在编号时返回 404。

这些失败都不会写入新记录，也不会留下更新了一半的数据。

## 这份 API 怎样使用 HTTP 方法

CRUD、REST 以及 PUT 和 PATCH 的区别在第 2 章已经讲过。

回到会议室 API，当前实现的六条路由如下：

| 请求 | 作用 |
| --- | --- |
| `GET /rooms` | 读取会议室集合 |
| `GET /rooms/:id` | 读取其中一条 |
| `POST /rooms` | 向集合提交新资源 |
| `PUT /rooms/:id` | 整体替换资源 |
| `PATCH /rooms/:id` | 修改部分字段 |
| `DELETE /rooms/:id` | 删除指定资源 |

![五个 HTTP 方法对会议室资源的动作](../assets/0106-1-http-methods.svg)

*图 3：同一个会议室资源使用不同方法表达读取、创建、替换、部分修改和删除。*

`PUT` 要求提交完整资源，`PATCH` 只提交要修改的字段。

`PUT` 和 `DELETE` 重复执行后最终状态不变，`POST /rooms` 每执行一次会新建一条记录。

### 当前完成范围

现在你有一条完整的内存版会议室 API。

它能列出和筛选会议室、查看详情、创建、整体替换、部分修改、删除并导出 CSV。

请求会经过 Guard、Interceptor、Pipe、Controller、Service 和 ExceptionFilter。

输入校验使用 Zod Schema，业务规则放在 Service，错误由统一过滤器输出。

数据仍保存在进程内存中。

应用重启后，运行时创建、修改和删除的结果全部消失，重新回到三条初始数据。

持久化、事务和并发控制会在接入 PostgreSQL 与 Prisma 后展开。

## 常见失败与恢复

创建或修改返回 401，先检查示例身份请求头。

接入真实认证后，再检查访问令牌。

返回 400，检查请求体或查询参数是否符合对应 Schema。

消息会指出具体字段。

返回 404，检查会议室编号是否存在。

返回 409，检查名称是否已经被其他会议室使用。

返回 500，查看开发终端中 `HttpExceptionFilter` 记录的异常堆栈。

修改代码后等待重新编译，再重新发送请求。

## 本章小结

这一章把内存版会议室 API 的文件和请求流程放在了一起。

入口负责启动和全局组件注册，根模块负责组合，会议室模块负责登记，Controller 负责 HTTP，Schema 负责输入格式，Service 负责业务规则。

成功路径使用 200、201 和 204，失败路径使用 400、401、403、404 和 409。

下一章加入注册、登录和 Token，把示例身份请求头替换成真实签发的访问令牌。

## 参考链接

- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS Pipes](https://docs.nestjs.com/pipes)
- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Exception filters](https://docs.nestjs.com/exception-filters)
