# Pipe 与输入校验

请求体目前由 Controller 用 `typeof` 和 `Number.isInteger()` 手工检查。

查询参数也被转换成数字并逐项判断。

这些代码能拦住错误输入，却会随着字段增加而重复。

这一章把运行时规则写进 Zod Schema，让 Pipe 在参数进入 handler 前完成转换和校验。

## TypeScript 类型为什么不能代替校验

Controller 把请求体声明为：

```ts
type CreateRoomBody = {
  name?: unknown;
  capacity?: unknown;
};
```

上面的类型声明只在 TypeScript 编译时生效。

编译成 JavaScript 后，这些字段描述会被擦除。

客户端发送下面的内容时，运行时仍然会进入 Controller：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"","capacity":-2}'
```

如果代码没有手工检查，空名称和负容量也会进入 Service。

HTTP 请求来自应用外部。

外部输入需要在边界处重新检查，不能只依赖代码里的类型声明。

## Pipe 在参数进入 handler 前工作

Pipe 负责两件事：转换和校验。

转换把原始值变成业务需要的类型，例如把字符串 `"8"` 变成数字 `8`。

校验判断值是否符合规则，不符合时抛出异常。

检查通过以后，Pipe 把结果交给 Controller。

检查失败时，handler 不会执行。

当前这条请求会先经过 Guard。

Guard 放行后，Interceptor 进入前段逻辑，再由 Pipe 处理参数。

![Pipe 在参数进入 Controller 前完成转换和校验](../assets/0311-1-pipe-transform.svg)

*图 1：Pipe 读取参数元数据和原始值，完成转换或校验，再交给 Controller。*

Pipe 只处理当前参数。

用户有没有登录交给 Guard。

会议室是否重名、容量是否超过业务上限交给 Service。

## 用 Zod Schema 描述创建请求

Zod 是一个在运行时检查和转换数据的库。

Schema 是用代码写出的数据规则；校验通过时返回转换后的值，不通过时报错。

这里的“运行时”指程序真正接收请求并执行的时刻，不是 TypeScript 编译阶段。

项目使用 Zod 4 描述请求数据。

先安装 Zod：

```bash
pnpm add zod@^4.6.7
```

新建 `src/rooms/dto/create-room.schema.ts`：

```ts
import { z } from 'zod';

export const createRoomSchema = z.object({
  name: z.string().trim().min(2).max(100),
  capacity: z.coerce.number().int().min(1),
});

export type CreateRoomDto = z.infer<typeof createRoomSchema>;
```

上面的 Schema 要求请求体是一个对象。

`name` 会先去掉首尾空格，再要求长度在 2 到 100 个字符之间。

`capacity` 会先转换成数字，再要求它是大于等于 1 的整数。

这里没有写最大容量。

容量上限 50 属于会议室配置，由 Service 根据注入的 `ROOMS_OPTIONS` 检查。

`z.infer` 从 Schema 推导 TypeScript 类型。

运行时规则和静态类型来自同一份定义。

第 2 章讲过，DTO 是接口边界上的字段约定；第 3 章也说过，类型本身不会检查运行时请求。

这里的 `createRoomSchema` 负责检查请求，`CreateRoomDto` 则是从检查规则推导出的类型，供 handler 在代码中使用。

## 用 Schema 描述查询参数

查询参数也来自 URL 字符串。

新建 `src/rooms/dto/query-rooms.schema.ts`：

```ts
import { z } from 'zod';

export const queryRoomsSchema = z.object({
  status: z.enum(['available', 'maintenance']).optional(),
  minCapacity: z.coerce.number().int().min(0).optional(),
});

export type QueryRoomsDto = z.infer<typeof queryRoomsSchema>;
```

上面的查询 Schema 中，两个字段都可以省略。

`status` 存在时只能是 `available` 或 `maintenance`。

`minCapacity` 存在时会变成非负整数。

查询参数中的数字最初是字符串，`z.coerce.number()` 负责完成转换。

## 注册全局校验 Pipe

只在参数装饰器上挂 Schema 还不够。

应用还需要一个能读取 Standard Schema 的管道。

打开 `src/main.ts`，改成：

```ts
import 'reflect-metadata';
import {
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.useGlobalPipes(new StandardSchemaValidationPipe());
await app.listen(Number(process.env.PORT ?? 3000));
```

`StandardSchemaValidationPipe` 注册为全局 Pipe，会处理所有带 Schema 的参数。

参数装饰器通过 `schema` 选项告诉它使用哪份规则。

没有挂 Schema 的参数不会被它检查。

![Zod Schema 经过全局管道变成可处理的请求参数](../assets/0312-1-validation-pipeline.svg)

*图 2：参数装饰器携带 Schema，全局 Pipe 执行转换和校验，再交给 handler。*

## 把 Schema 挂到 Controller 参数

打开 `src/rooms/rooms.controller.ts`，导入两个 Schema 和类型：

```ts
import {
  createRoomSchema,
  type CreateRoomDto,
} from './dto/create-room.schema.js';
import {
  queryRoomsSchema,
  type QueryRoomsDto,
} from './dto/query-rooms.schema.js';
```

上面的 Schema 导入完成后，把列表方法改成：

```ts
  @Header('cache-control', 'no-store')
  @Get()
  list(
    @Query({ schema: queryRoomsSchema })
    query: QueryRoomsDto,
  ): Room[] {
    return this.roomsService.list(query);
  }
```

Controller 不再手写 `status` 枚举检查，也不再调用 `Number()`。

`query.minCapacity` 进入方法时已经是数字或 `undefined`。

把创建方法改成：

```ts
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
```

上面的 Controller 不再手工判断 `name` 和 `capacity`。

`@Body()` 负责取出请求体，`schema` 选项告诉 Pipe 使用 `createRoomSchema`。

Pipe 校验通过后，`dto` 已经是 `CreateRoomDto` 类型。

此时 Controller 留下的工作只有接收已经校验的数据、调用 Service 和设置响应。

原来导入的 `BadRequestException` 和 `CreateRoomInput` 已经不再使用，可以删掉。

`CreateRoomDto` 和 `RoomsService.create()` 的参数结构相同，TypeScript 可以直接接受它。

## 观察合法请求和非法请求

先发送合法的创建请求：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"星河厅","capacity":"10"}'
```

上面的合法请求里，`capacity` 是字符串 `"10"`。

Pipe 使用 `z.coerce.number()` 把它转成数字 10。

Controller 收到的 `dto.capacity` 已经是数字，Service 创建成功并返回 201。

再发送空名称和负容量：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"","capacity":-2}'
```

上面的非法请求在进入 Controller 前被 Pipe 拒绝。

响应状态是 400，响应消息会指出 `name` 长度不足和 `capacity` 小于最小值。

Service 不会收到非法对象。

如果不带身份请求，Guard 会先返回 401。

需要带 `x-user-id: u1` 才能观察到 Pipe 的校验结果。

## 查询参数同样交给 Pipe

发送合法的筛选请求：

```bash
curl -i 'http://localhost:3000/rooms?status=available&minCapacity=8'
```

上面的筛选请求中，Pipe 把 `minCapacity` 转成数字 8。

Controller 直接把查询对象交给 Service，返回两间符合条件的会议室。

发送非法查询参数：

```bash
curl -i 'http://localhost:3000/rooms?status=closed'
```

响应状态是 400，消息中包含 `status` 的枚举校验结果。

再试一个不能转成数字的容量：

```bash
curl -i 'http://localhost:3000/rooms?minCapacity=many'
```

上面的无效容量查询返回 400。

非法查询参数在进入 `list()` 前被拦截。

Controller 不需要再写转换和判断分支。

## 什么时候需要自定义 Pipe

Zod Schema 适合字段类型、范围和对象结构。

如果某个参数需要特殊转换协议，可以编写自定义 Pipe。

例如下面的 `TrimStringPipe`：

```ts
import {
  BadRequestException,
  Injectable,
  PipeTransform,
} from '@nestjs/common';

@Injectable()
export class TrimStringPipe
  implements PipeTransform<string, string>
{
  transform(value: string): string {
    if (typeof value !== 'string') {
      throw new BadRequestException('参数必须是字符串');
    }

    return value.trim();
  }
}
```

上面的 `transform()` 接收参数原始值，返回转换后的值。

失败时抛出 `BadRequestException`。

它只挂在需要的参数上，不要随意注册成全局 Pipe。

当前项目已经用 Schema 处理 `name` 的去空格，因此不需要额外创建这个 Pipe。

以后遇到协议转换、自定义序列化或第三方格式时，再使用 `PipeTransform`。

## 校验失败时怎样恢复

非法请求没有返回 400，先检查 `main.ts` 有没有注册 `StandardSchemaValidationPipe`。

再检查 `@Body()` 或 `@Query()` 有没有传入 `{ schema }`。

请求带有错误身份时，先看到 401，修正身份后再看参数校验。

合法请求里的字符串容量被拒绝，检查 Schema 是否使用了 `z.coerce.number()`。

合法名称长度不足，检查规则是否设置得过严。

字段修改后重新提交即可。

启动时报错找不到 Schema，检查导入路径是否带有 `.js` 后缀。

Schema 文件创建后，确认开发进程已经重新编译。

## 本章小结

现在创建会议室的名称和容量、列表查询的条件都通过 Zod Schema 校验。

全局 `StandardSchemaValidationPipe` 读取参数装饰器上的 Schema，完成转换和校验。

非法请求在 Pipe 阶段返回 400，不会进入 Service。

Guard 判断请求有没有资格进入，Pipe 判断当前参数是否合法，Service 判断业务范围和状态。

下一章用 Interceptor 记录请求耗时，再用 ExceptionFilter 统一所有异常的输出格式。

## 参考链接

- [NestJS Pipes](https://docs.nestjs.com/pipes)
- [NestJS Validation](https://docs.nestjs.com/techniques/validation)
- [Zod Documentation](https://zod.dev/)
