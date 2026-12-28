# Pipe 与输入校验

上一章的 Guard 决定请求能不能放行。
这一章在参数传给 handler 之前加一道 Pipe，对参数做验证和转换。

## Pipe 做什么

Pipe 是在参数传给 handler 之前对参数做一些验证和转换的 class，对应的源码如下：

![](../assets/nest-ref/fedb03bf2fb1.png)

*图 1：Pipe 的 `transform` 方法在参数进入 handler 之前执行。*

对每个参数都会应用 pipe：

![](../assets/nest-ref/8dab3f0fd68e.png)

*图 2：每个参数都会经过 Pipe。*

内置的 Pipe 有这些：

- `ValidationPipe`
- `ParseIntPipe`
- `ParseBoolPipe`
- `ParseArrayPipe`
- `ParseUUIDPipe`
- `DefaultValuePipe`
- `ParseEnumPipe`
- `ParseFloatPipe`
- `ParseFilePipe`

它们都实现了 `PipeTransform` 接口。
比如 `ParseIntPipe` 的源码是这样的：

![](../assets/nest-ref/31238edb4494.png)

*图 3：`ParseIntPipe` 的源码。*

我们分别来试下内置的 Pipe 的功能吧。
创建个项目：

```bash
pnpm dlx @nestjs/cli@12.1.0 new pipe-test --package-manager pnpm
```

上面的命令创建了一个用来练习 Pipe 的项目。
在 Nest 里，路由参数默认是 string 类型：

![](../assets/nest-ref/f9429962a459.png)

*图 4：`@Param('id')` 拿到的默认是字符串。*

我们可以通过 Pipe 把它转为整数：

![](../assets/nest-ref/2ddba415edf7.png)

*图 5：`@Param('id', ParseIntPipe)` 把字符串转成数字。*

放到会议室的例子里，写法是这样：

```ts
@Get(':id')
findOne(@Param('id', ParseIntPipe) id: number) {
  return this.roomsService.findOne(id);
}
```

上面的 `ParseIntPipe` 把路径里的 `'1'` 转换成数字 `1`，handler 拿到的就是 `number`。
效果如下：

![](../assets/nest-ref/b586c3445a14.png)

*图 6：转换后拿到数字类型。*

当你传入的参数不能 parse 为 int 时，会返回这样的响应：

![](../assets/nest-ref/a3c13aa023c9.png)

*图 7：不能转成数字时返回 400。*

这个也是可以修改的，但要使用 `new XxxPipe` 的方式：

![](../assets/nest-ref/2a2c68f8385f.png)

*图 8：用 `new ParseIntPipe({ errorHttpStatusCode: 404 })` 改错误状态码。*

比如我指定错误时的状态码为 404。

![](../assets/nest-ref/228d8361d2b0.png)

*图 9：错误时的状态码变成了 404。*

此外，你还可以自己抛一个异常出来，然后让 exception filter 处理：

![](../assets/nest-ref/d027f619abc0.png)

*图 10：用 `exceptionFactory` 自己抛异常。*

可以看到，状态码和 message 都改了：

![](../assets/nest-ref/e5f0742815e5.png)

*图 11：自定义后的响应。*

剩下这些与 parse 有关的 pipe 用法都类似：`ParseFloatPipe` 把参数转换为 float；`ParseBoolPipe` 转换布尔值；`ParseArrayPipe` 解析数组；`ParseEnumPipe` 限制取值范围并转换枚举；`ParseUUIDPipe` 校验 UUID。
`DefaultValuePipe` 用来设置参数默认值：

![](../assets/nest-ref/deea25394b20.png)

*图 12：`DefaultValuePipe` 的设置方式。*

当你没传参数的时候，会使用默认值：

![](../assets/nest-ref/4a5439d87455.png)

*图 13：没传参数时拿到了默认值。*

## 为什么要校验请求体

上节我们学了 pipe 来对参数做验证和转换，但那些都是 get 请求的参数，如果是 post 请求呢？
post 请求的数据是通过 `@Body` 装饰器来取，并且要有一个 dto class 来接收：

![](../assets/nest-ref/1f0cd4005fe5.png)

*图 14：用一个 DTO class 描述请求体。*

我们用 postman 来发个 post 请求，content-type 指定为 json：

![](../assets/nest-ref/387fc03587ac.png)

*图 15：在 Postman 里发一个 JSON 请求。*

点击 send，就可以看到服务端接收到了数据，并且把它转为了 dto 类的对象：

![](../assets/nest-ref/00856ee712ab.png)

*图 16：服务端拿到了 DTO 对象。*

但如果我们 age 传一个浮点数，服务端也能正常接收：

![](../assets/nest-ref/6b5069aae3bf.png)

*图 17：浮点数也能通过。*

因为它也是 number，而这很可能会导致后续的逻辑出错。
所以我们要对它做参数验证。

通关秘籍用的是 `ValidationPipe` 加 `class-validator`。
它的思路是：声明参数的类型为 dto 类，pipe 里拿到这个类，把参数对象通过 `class-transformer` 转换为 dto 类的对象，之后再用 `class-validator` 对这个对象做验证。
本教程按 2026 基线不装这两个包，直接使用 Zod 4 加 NestJS 12 内置的 `StandardSchemaValidationPipe`。

## 用 Zod 4 写校验规则

用 Zod 4 描述创建会议室的请求体：

```ts
import { z } from 'zod';

export const createRoomSchema = z.object({
  name: z.string().trim().min(1),
  capacity: z.number().int().positive().max(50),
});

export type CreateRoomDto = z.infer<typeof createRoomSchema>;
```

上面的 Schema 规定 `name` 是去掉首尾空格后非空的字符串，`capacity` 是 1 到 50 之间的整数。
`capacity: 8.5` 会在这一层被拒绝，不会进入后来的业务逻辑。

把 Schema 交给 NestJS 12 的 `StandardSchemaValidationPipe`：

```ts
import { Body, Controller, Post } from '@nestjs/common';
import { createRoomSchema, type CreateRoomDto } from './dto/create-room.schema.js';

@Controller('rooms')
export class RoomsController {
  @Post()
  create(@Body({ schema: createRoomSchema }) dto: CreateRoomDto) {
    return dto;
  }
}
```

这段代码把 Schema 写在 `@Body({ schema: ... })` 里，全局注册的 `StandardSchemaValidationPipe` 会在进入 handler 之前校验并转换。
在 `main.ts` 里注册全局 Pipe：

```ts
import { StandardSchemaValidationPipe } from '@nestjs/common';

app.useGlobalPipes(new StandardSchemaValidationPipe());
```

上面的 `useGlobalPipes` 让所有路由上的 Schema 都生效，不用在每个 handler 上重复写 Pipe。
再次请求，你就会发现它检查出了参数里的错误：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"青松厅","capacity":8.5}'
```

服务端返回 400，响应里的错误信息说明 `capacity` 不满足要求。
把值改成整数 8 再请求，就能进入 handler。

## 校验失败时怎样恢复

请求返回 400 时，错误信息会指出哪个字段不满足规则。
先检查请求的 `Content-Type` 是不是 `application/json`，再对照 Schema 检查字段类型和范围。
如果合法请求也被拒绝，检查 `@Body({ schema })` 里挂的是不是正确的 Schema，以及 `main.ts` 有没有注册全局的 `StandardSchemaValidationPipe`。
没注册全局 Pipe 时，Schema 里的规则不会在运行时自动检查。

## 总结

Pipe 在参数传给 handler 之前对参数做验证和转换。
内置的 `ParseIntPipe`、`DefaultValuePipe` 等负责常见转换和默认值，`@UsePipes` 可以把 Pipe 挂到参数、handler、Controller 或全局。
`ValidationPipe` 是通关秘籍那一代的通用校验写法；本教程用 Zod 4 写规则、用 `StandardSchemaValidationPipe` 执行校验。
类型和 Schema 从同一处定义推导，运行时和编译时不再各说各话。

下一章用 Interceptor 在 handler 前后加逻辑，用 ExceptionFilter 把异常转换成统一的响应。
