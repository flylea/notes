# Pipe 基础与自定义 Pipe

客户端请求 `/api/rooms?capacity=8` 时，查询参数 `capacity` 到达 Node.js 后是字符串 `"8"`。
路径参数 `/api/rooms/4a63e12f-6bb2-4be7-b5a1-9b7d8eeb0a2e` 里的编号同样以字符串形式到达。
即使 TypeScript 把参数声明成 `number`，HTTP 数据在运行时也不会自动变成数字。

如果控制器直接在 `capacity` 上做加法，`"8" + 1` 会得到 `"81"`。
后续比较范围、计算分页偏移量时，字符串会继续按 JavaScript 的规则参与运算。
Nest 把参数在进入处理器之前的转换和检查交给 Pipe，也就是中文文档常说的管道。

## 请求参数为什么需要 Pipe

先看一个没有 Pipe 的控制器。

```ts
import { Controller, Get, Query } from '@nestjs/common';

@Controller('rooms')
export class RoomsController {
  @Get()
  inspect(@Query('capacity') capacity: number) {
    return { capacity, next: capacity + 1 };
  }
}
```

这段代码能通过 TypeScript 编译。
客户端请求 `/api/rooms?capacity=8` 时，`capacity` 的实际值却是字符串 `"8"`。
接口返回的 `next` 会变成字符串 `"81"`，而不是数字 `9`。

Pipe 接收原始值，返回转换后的值。
它拿到的值不符合规则时抛出异常，控制器方法不会执行。
Nest 自带一组常用 Pipe，也允许你按照同样的接口写自己的 Pipe。

![请求参数先经过 Pipe，通过后才交给处理器](../../assets/0311-1-pipe-transform.svg)

*图 1：参数先进入 Pipe，转换和校验通过后才交给控制器方法。*

## Pipe 在请求生命周期中的位置

Nest 处理一次 HTTP 请求时，会依次经过中间件、守卫、拦截器和 Pipe。
拦截器在进入处理器之前有一段逻辑，在处理器返回之后还有一段逻辑。
Pipe 位于守卫之后、控制器方法之前。

守卫负责判断这个请求能不能继续。
Pipe 负责判断这个参数能不能交给方法使用。
未登录请求同时缺少参数时，认证守卫会先返回 401，不会让 Pipe 抢在前面报 400。

Nest 调用处理器前，会先为每个参数执行对应的 Pipe。
下面这张源码截图里的 `fnApplyPipes` 就在 `callback.apply` 之前执行。

![Nest 在调用处理器前执行 fnApplyPipes](../../assets/nest-ref/fedb03bf2fb1.png)

*图 2：处理器回调执行前，Nest 先对本次请求的参数依次应用 Pipe。*

每个参数可以挂自己的 Pipe。
源码里通过 `args[index] = ...` 把 `getParamValue` 的结果放回参数数组，再交给处理器。
所以 Pipe 的返回值就是处理器收到的参数值。

![每个参数都会应用 pipe](../../assets/nest-ref/8dab3f0fd68e.png)

*图 3：Nest 把原始值、参数元数据和该参数上的管道一起交给取值流程。*

## 内置 Parse Pipe 能处理什么

Nest 内置了多种单值解析管道。
它们适合处理一个路径参数或一个查询字段，不适合承担整份对象的业务校验。

| Pipe | 作用 | 典型参数 |
| --- | --- | --- |
| `ParseIntPipe` | 把整数形式的字符串转成 `number` | 分页页码、容量 |
| `ParseFloatPipe` | 把小数形式的字符串转成 `number` | 经纬度、比例 |
| `ParseBoolPipe` | 只接受 `true` 和 `false` | 布尔开关 |
| `ParseUUIDPipe` | 检查字符串是否符合 UUID 格式 | 资源 ID |
| `ParseEnumPipe` | 把字符串转换成枚举成员 | 状态、类型 |
| `ParseArrayPipe` | 把逗号分隔字符串拆成数组 | 多选筛选 |
| `DefaultValuePipe` | 在没有传值时补默认值 | 分页默认值 |
| `ParseFilePipe` | 检查上传文件 | 文件上传 |
| `ValidationPipe` | 使用类校验器校验 DTO | 旧项目兼容 |

路径参数是 UUID 时，可以直接把 `ParseUUIDPipe` 放在 `@Param()` 后面。

```ts
import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';

@Controller('rooms')
export class RoomsController {
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return { id };
  }
}
```

请求 `/api/rooms/not-a-uuid` 时，管道抛出 400，方法不会执行。
请求 `/api/rooms/4a63e12f-6bb2-4be7-b5a1-9b7d8eeb0a2e` 时，参数通过并进入方法。
解析成功只证明格式正确，不能证明数据库里一定存在这间会议室。

容量、页码这类数字参数可以使用 `ParseIntPipe`。

```ts
import {
  Controller,
  Get,
  ParseIntPipe,
  Query,
} from '@nestjs/common';

@Controller('rooms')
export class RoomsController {
  @Get()
  summary(
    @Query('capacity', ParseIntPipe) capacity: number,
  ) {
    return { capacity: capacity * 2 };
  }
}
```

`"8"` 会转换成数字 `8`。
`"8.5"` 和 `"abc"` 会返回 400。
业务上的最小容量、最大容量仍然要另外约束，例如 `capacity >= 1` 不能靠 `ParseIntPipe` 解决。

多个 Pipe 可以按顺序排列，前一个的结果交给后一个。
分页参数经常先补默认值，再解析成整数。

```ts
@Get()
list(
  @Query('page', new DefaultValuePipe(1), ParseIntPipe)
  page: number,
) {
  return { page };
}
```

不传 `page` 时，`DefaultValuePipe` 先给出 `1`，`ParseIntPipe` 再确认它是整数。
如果顺序反过来，`ParseIntPipe` 先看到 `undefined`，请求会在默认值补上之前失败。

`ParseBoolPipe` 只接受布尔值或字符串 `"true"`、`"false"`。
`"1"`、`"0"` 和 `"yes"` 都不算布尔值。
查询参数需要更宽松的开关时，把允许的字符串写进 Schema 更清楚。

`ParseEnumPipe` 需要把枚举类型传进去。
在 `meeting-api` 的会议室状态场景里，可以这样使用。

```ts
import { Controller, Get, ParseEnumPipe, Query } from '@nestjs/common';

enum RoomStatus {
  Available = 'available',
  Maintenance = 'maintenance',
}

@Controller('rooms')
export class RoomsController {
  @Get()
  findAll(
    @Query('status', new ParseEnumPipe(RoomStatus, { optional: true }))
    status?: RoomStatus,
  ) {
    return { status: status ?? RoomStatus.Available };
  }
}
```

客户端传 `status=broken` 时接口返回 400。
不传 `status` 时，`optional: true` 让管道放行 `undefined`。
如果把 `optional` 当成默认行为，缺少查询参数时就会得到意外的 400。

`ParseArrayPipe` 在 Nest 12 内部仍会用到 `ValidationPipe`。
传 `items` 指定 class 时，它依赖 `class-validator` 和 `class-transformer`。
当前项目以 Zod 4 为准，数组元素校验交给 `z.array()`，避免同时维护两套校验栈。

`meeting-api` 的路径参数现在使用另一种写法。

```ts
@Get(':id')
findOne(@Param('id', { schema: z.uuid() }) id: string) {
  return this.roomsService.findById(id);
}
```

这里的 `@Param()` 把 Zod Schema 交给全局 `StandardSchemaValidationPipe`。
它和 `ParseUUIDPipe` 都能在格式不对时返回 400。
区别在于规则写在一个 Schema 对象里，还是写在管道实例的构造参数里。

![单个参数适合 Parse Pipe，整组对象适合 Schema](../../assets/0313-1-parse-custom-pipe.svg)

*图 4：路径和单个查询字段可以用 Parse Pipe，多个字段的关系交给 Schema。*

## 写一个自定义 Pipe

内置 Pipe 不够用时，实现 `PipeTransform` 接口即可。
会议室状态只允许 `available` 和 `maintenance`，下面写一个专用管道。

```ts
import {
  BadRequestException,
  Injectable,
  type ArgumentMetadata,
  type PipeTransform,
} from '@nestjs/common';

export const ROOM_STATUSES = [
  'available',
  'maintenance',
] as const;

export type RoomStatus = (typeof ROOM_STATUSES)[number];

export interface RoomStatusPipeOptions {
  optional?: boolean;
}

@Injectable()
export class RoomStatusPipe
  implements PipeTransform<unknown, RoomStatus | undefined>
{
  constructor(
    private readonly options: RoomStatusPipeOptions = {},
  ) {}

  transform(
    value: unknown,
    metadata: ArgumentMetadata,
  ): RoomStatus | undefined {
    if (metadata.type !== 'query') {
      throw new BadRequestException(
        `${metadata.data ?? 'status'} 只能从查询参数传入`,
      );
    }

    if (
      (value === undefined || value === null) &&
      this.options.optional
    ) {
      return undefined;
    }

    if (
      typeof value !== 'string' ||
      !ROOM_STATUSES.includes(value as RoomStatus)
    ) {
      throw new BadRequestException(
        `${metadata.data ?? 'status'} 只能是 ${ROOM_STATUSES.join(' 或 ')}`,
      );
    }

    return value as RoomStatus;
  }
}
```

这段管道先确认参数来自查询字符串，再处理可选值。
合法字符串被收窄成 `RoomStatus` 类型并返回。
非法输入抛出 `BadRequestException`，响应状态码是 400。
错误消息带上字段名，客户端不需要反复猜是哪个参数不符合规则。

在控制器里把实例挂到具体参数上。

```ts
import { Controller, Get, Query } from '@nestjs/common';
import {
  RoomStatusPipe,
  type RoomStatus,
} from './room-status.pipe.js';

@Controller('rooms')
export class RoomsController {
  @Get()
  findAll(
    @Query('status', new RoomStatusPipe({ optional: true }))
    status?: RoomStatus,
  ) {
    return { status: status ?? 'all' };
  }
}
```

这个请求传入 `status=broken` 时，接口返回 400，方法不会执行。
不传 `status` 时，可选分支返回 `undefined`，控制器自己决定默认值。
管道实例在路由定义阶段创建，不会在每个请求里重新 `new`。

## PipeTransform 的 metadata 参数

`transform()` 的第二个参数是 `ArgumentMetadata`。
它描述当前参数来自哪里、声明的 TypeScript 类型是什么，以及装饰器里传了什么名字。

| 字段 | 含义 | 示例 |
| --- | --- | --- |
| `type` | 参数来源 | `body`、`query`、`param`、`custom` |
| `metatype` | 参数声明的运行时类型 | `Number`、`String`、自定义 class |
| `data` | 传给参数装饰器的字段名 | `@Query('status')` 里的 `status` |
| `schema` | Nest 12 参数上的 Standard Schema | `@Body({ schema })` |

前面那段 `RoomStatusPipe` 用 `metadata.type` 判断来源，用 `metadata.data` 生成错误消息。
如果你忘了传字段名，代码会退回到 `'status'`，避免消息变成 `undefined 只能是……`。

![自定义 Pipe 打印 value 和 metadata](../../assets/nest-ref/c6c23f70f14b.png)

*图 5：参考教程打印参数时，`type`、`metatype` 和 `data` 能帮助定位参数来自哪里。*

`metatype` 对字符串、数字这类原始类型通常没有转换作用。
它只记录声明类型，不会把 `"8"` 自动变成数字。
需要根据参数类型做转换时，仍然要读取具体值并返回转换结果。

## 全局 Pipe、局部 Pipe 与分工

全局 Pipe 在入口注册，对所有路由生效。
当前项目在 `main.ts` 里注册的是 `StandardSchemaValidationPipe`。

```ts
import { StandardSchemaValidationPipe } from '@nestjs/common';

app.useGlobalPipes(
  new StandardSchemaValidationPipe(),
);
```

它只处理参数装饰器上真的挂了 `schema` 的参数。
没有挂 Schema 的字符串参数不会无缘无故被拒绝。
这是它适合做全局管道的原因。

局部 Pipe 可以挂在参数、方法或控制器上。
单个字段的转换，挂在参数上最清楚。
一组参数共享同一规则时，可以用 `@UsePipes()`。
全局注册只接受需要覆盖全部路由的通用规则，不要把只接受 `available` 的管道注册成全局。

如果全局 Pipe 需要依赖注入，不能只写 `new XxxPipe()`。
`new` 创建的实例不经过 Nest 容器，构造器里的依赖不会自动注入。
在模块里用 `APP_PIPE` 注册，Nest 会创建实例并注入依赖。

```ts
import { APP_PIPE } from '@nestjs/core';
import { StandardSchemaValidationPipe } from '@nestjs/common';

@Module({
  providers: [
    {
      provide: APP_PIPE,
      useClass: StandardSchemaValidationPipe,
    },
  ],
})
export class AppModule {}
```

这段 Provider 配置让全局管道从容器里取依赖。
当前 `StandardSchemaValidationPipe` 没有额外依赖，所以放在 `main.ts` 里也能工作。
以后给它加了配置对象或日志服务，再改成 `APP_PIPE` 更稳。

管道和 Schema 的分工可以用一条简单规则判断。
单个值的解析、格式转换和取值范围，放在内置 Pipe 或很小的自定义 Pipe 里。
多个字段互相影响，或者规则还要复用在请求体上，交给 Zod Schema。

`capacity >= 1` 是业务范围，`status` 只能是两个枚举值是业务规则。
这些规则如果已经写在 `queryRoomsSchema` 里，就不要再给同一个字段叠加一套重复的 Pipe。
规则写两份以后，改 Schema 很容易忘了改 Pipe，客户端会收到互相矛盾的结果。

## 常见失败与恢复

请求返回 400，但消息只有 `Bad Request`，先看管道抛出的异常里有没有具体消息。
如果自定义 Pipe 没有写 `return`，控制器会收到 `undefined`。
先检查 `transform()` 的所有成功分支是否都返回了值。

如果合法请求也被拒绝，打印 `value` 和 `metadata`，确认参数实际来自 `query`、`param` 还是 `body`。
查询参数没有传值时收到 400，检查该 Pipe 是否设置了 `optional: true`。
如果把默认值处理写在 `ParseIntPipe` 后面，调整管道顺序，让 `DefaultValuePipe` 先执行。

全局管道注册以后所有接口都出现 400，检查是不是把业务专用 Pipe 注册成了全局。
恢复方式是把规则移回对应参数或控制器。
如果客户端传合法 UUID 仍然得到 404，说明已经通过格式校验，问题在业务层找不到对应记录。

下一章把视角从单个参数移到整份请求体。
当 `name`、`capacity`、`location` 和 `equipment` 需要一起约束时，Zod Schema 会比一串 Pipe 更容易维护。
