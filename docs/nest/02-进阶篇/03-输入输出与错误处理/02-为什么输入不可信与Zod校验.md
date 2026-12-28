# 为什么输入不可信与 Zod 校验

TypeScript 只在编译时检查类型。

HTTP 请求在运行时到达，内容由任何客户端决定。

方法参数写成 `input: CreateRoomInput`，不会阻止客户端发送空对象或字符串。

JSON 解析器只保证文本可以解析成 JSON。

它不保证字段存在，也不保证 `capacity` 是数字。

查询参数和请求头一开始几乎都是字符串。

因此需要在运行时重新确认数据形状。

## Zod 怎样描述运行时规则

Zod 使用一个对象描述值的规则。

这个对象叫 Schema。

Schema 在运行时可以调用校验，也能推导 TypeScript 类型。

在 `meeting-api/src/modules/rooms/dto/create-room.schema.ts` 中定义请求体。

```ts
import { z } from 'zod';

export const createRoomSchema = z.object({
  name: z.string().min(2).max(100),
  capacity: z.coerce
    .number()
    .int()
    .min(1)
    .max(500),
  location: z.string().min(2).max(200),
});

export type CreateRoomInput = z.infer<
  typeof createRoomSchema
>;
```

这段 Schema 要求请求体是一个对象。

`name` 必须是 2 到 100 个字符。

`capacity` 会先尝试转成数字，再检查整数和范围。

`location` 必须是 2 到 200 个字符。

`z.infer` 从 Schema 推导 TypeScript 类型。

请求规则和编译时类型来自同一份定义，不会出现两边字段不一致。

## 转换和校验的差别

`z.string()` 只负责确认值是字符串。

`z.coerce.number()` 会先执行转换。

字符串 `"8"` 会先变 8，再继续检查整数和范围。

字符串 `"abc"` 转换失败，Schema 返回错误。

查询参数需要 `z.coerce` 时，要明确转换规则。

把 `"1"` 转成布尔值并不符合常见直觉。

布尔查询参数最好约定成明确的字符串列表。

```ts
export const queryRoomsSchema = z.object({
  status: z
    .enum(['available', 'maintenance'])
    .optional(),
  minCapacity: z.coerce
    .number()
    .int()
    .min(0)
    .optional(),
  active: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});
```

上面的 Schema 中，`status` 只能取两个值，也可以省略。

`minCapacity` 可以省略，存在时会转换成非负整数。

`active` 只接受 `"true"` 和 `"false"`，再转换成布尔值。

这比使用通用的 `z.coerce.boolean()` 更容易预测。

因为字符串 `"false"` 在 JavaScript 里会被当成真值。

## 字段缺失和多余字段

Zod Object 默认会剥离 Schema 中没有声明的字段。

客户端发送多余的 `isAdmin` 时，校验后的对象里不会保留它。

控制器和 Service 拿到的都是允许字段。

如果希望直接拒绝多余字段，可以使用 `.strict()`。

```ts
export const strictCreateRoomSchema = z
  .object({
    name: z.string().min(2).max(100),
    capacity: z.coerce
      .number()
      .int()
      .min(1)
      .max(500),
    location: z.string().min(2).max(200),
  })
  .strict();
```

上面的 Schema 收到未知字段时直接报错。

输入边界需要明确选择“剥离”还是“拒绝”。

两者都能防止未知字段进入业务对象。

选择一种以后，写进 API 约定，不要不同接口各用一套。

## 在 Nest 12 里接入 Standard Schema

Zod 4 实现了 Standard Schema 接口。

Nest 12 提供 `StandardSchemaValidationPipe` 读取它。

在入口注册全局管道。

```ts
import {
  StandardSchemaValidationPipe,
} from '@nestjs/common';

app.useGlobalPipes(
  new StandardSchemaValidationPipe(),
);
```

这段配置中的管道只处理带有 Schema 的参数。

控制器把 Schema 放到参数装饰器上。

```ts
import {
  Body,
  Controller,
  Post,
} from '@nestjs/common';
import {
  createRoomSchema,
  type CreateRoomInput,
} from './dto/create-room.schema.js';
import { RoomsService } from './rooms.service.js';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Post()
  create(
    @Body({ schema: createRoomSchema })
    input: CreateRoomInput,
  ) {
    return this.roomsService.create(input);
  }
}
```

请求进入 `create()` 前，管道会读取 `createRoomSchema`。

合法输入被转换成 `CreateRoomInput`。

非法输入抛出 400，控制器不会收到对象。

查询对象也使用同样方式。

```ts
import {
  Controller,
  Get,
  Query,
} from '@nestjs/common';
import {
  queryRoomsSchema,
  type QueryRoomsInput,
} from './dto/query-rooms.schema.js';

@Controller('rooms')
export class RoomsController {
  @Get()
  findAll(
    @Query({ schema: queryRoomsSchema })
    query: QueryRoomsInput,
  ) {
    return { query };
  }
}
```

上面的控制器把整组查询字段都挂到同一个 Schema。

添加新字段时，只需要修改 Schema 和类型推导。

![原始字符串经过 Schema 转换和校验](../../assets/0312-1-validation-pipeline.svg)

*图 10-1：请求值进入校验管道，Schema 通过后才得到可用的输入对象。*

![类型声明不能阻止错误数据进入运行时](../../assets/0311-1-pipe-transform.svg)

*图 10-2：HTTP 输入经过 JSON 或 URL 解析后仍是普通运行时值。*

## 在业务代码里使用 safeParse

管道已经校验过的值可以直接使用。

业务代码接收外部文件、消息或回调数据时，可能没有经过 Pipe。

这时可以自己调用 `safeParse()`。

```ts
const parsed = createRoomSchema.safeParse(
  await request.json(),
);

if (!parsed.success) {
  throw new BadRequestException(
    parsed.error.issues,
  );
}

const input = parsed.data;
```

`safeParse()` 不抛异常，而是返回带 `success` 的结果。

成功时读取 `data`。

失败时读取 `error.issues`，每一项包含字段路径和原因。

把错误转换成业务异常，才能进入统一错误响应。

`parse()` 也可以直接抛错，但抛出的是 ZodError。

没有转换时，它可能被当成 500。

因此边界上使用 `safeParse()` 更容易控制响应。

## 校验失败时怎样恢复

请求缺少 `name` 时，接口返回 400。

错误响应会指出 `name` 字段缺失。

调用方补上字段后重试。

如果查询参数传字符串也被拒绝，检查有没有使用 `z.coerce.number()`。

如果合法请求被多余字段拦住，检查 Schema 是否加了 `.strict()`。

如果接口没有校验，先确认两件事。

入口是否注册了 `StandardSchemaValidationPipe`。

参数装饰器上是否真的传了 `{ schema: ... }`。

只写 TypeScript 类型不会执行运行时校验。

不要在控制器里再写一套相同的 `if` 判断。

同一规则写两份，以后修改 Schema 时很容易漏掉另一份。

## 组合和复用 Schema

多个接口都会用到会议室的基础字段。

可以把基础对象提取出来，再扩展。

```ts
const roomBaseSchema = z.object({
  name: z.string().min(2).max(100),
  capacity: z.coerce
    .number()
    .int()
    .min(1)
    .max(500),
  location: z.string().min(2).max(200),
});

export const createRoomSchema = roomBaseSchema;

export const updateRoomSchema =
  roomBaseSchema.partial();
```

这里的 `partial()` 会把所有字段变成可选。

PATCH 接口因此可以只发送需要修改的字段。

如果更新接口要求至少修改一个字段，可以在 Schema 上增加 `refine()`。

```ts
export const updateRoomSchema = roomBaseSchema
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    { message: '至少提供一个要修改的字段' },
  );
```

上面的更新 Schema 会拒绝空对象。

有一个字段时，校验正常通过。

## 常见失败与恢复

如果日期字段被当作普通字符串，时区可能不明确。

可以使用 `z.iso.datetime({ offset: true })` 明确要求带时区的 ISO 时间。

如果数字字段收到空字符串，检查客户端是否应该省略该字段。

`z.coerce.number()` 会把空字符串转成 0。

业务上应该接受 0 时，这没有问题。

不应该接受 0 时，可以让字段先使用预处理，拒绝空字符串。

如果错误响应里出现内部堆栈，检查全局异常过滤器是否把 `ZodError` 当作未知异常。

把 Schema 校验错误转换成 400，避免客户端得到 500。

## 参考拆解：ValidationPipe 验证请求参数（旧栈对照）

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

上节我们学了 pipe 来对参数做验证和转换，但那些都是 get 请求的参数，如果是 post 请求呢？

post 请求的数据是通过 @Body 装饰器来取，并且要有一个 dto class 来接收：

（dto 是 data transfer object，数据传输对象，用于封装请求体的数据）

![图 11](../../assets/nest-ref/1f0cd4005fe5.png)

*图 11：参考教程中与“（dto 是 data transfer object，数据传输对象，用于封…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/89880e17ce6c458dbbdd098a4cca78b3~tplv-k3u1fbpfcp-watermark.image?)。*

![图 12](../../assets/nest-ref/58f8a1e6e9a1.png)

*图 12：参考教程中与“（dto 是 data transfer object，数据传输对象，用于封…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fc0b0df7fa5b468f87ea5f36d3329886~tplv-k3u1fbpfcp-watermark.image?)。*

我们用 postman 来发个 post 请求。

(postman 在这里下载： <https://www.postman.com/downloads>)

![图 13](../../assets/nest-ref/387fc03587ac.png)

*图 13：参考教程中与“(postman 在这里下载： <https://www.postman.c…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/745b9d9702b54dde8d84ef37df47bd84~tplv-k3u1fbpfcp-watermark.image?)。*

content-type 指定为 json。

点击 send，就可以看到服务端接收到了数据，并且把它转为了 dto 类的对象：

![图 14](../../assets/nest-ref/00856ee712ab.png)

*图 14：参考教程中与“点击 send，就可以看到服务端接收到了数据，并且把它转为了 dto 类的对…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2cb9b7d08313499a93ccefb04e6b4b17~tplv-k3u1fbpfcp-watermark.image?)。*

但如果我们 age 传一个浮点数，服务端也能正常接收：

![图 15](../../assets/nest-ref/6b5069aae3bf.png)

*图 15：参考教程中与“但如果我们 age 传一个浮点数，服务端也能正常接收：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f33b184c864e47a19257a94d41fe9b8f~tplv-k3u1fbpfcp-watermark.image?)。*

![图 16](../../assets/nest-ref/2d8c3aa6d7d7.png)

*图 16：参考教程中与“但如果我们 age 传一个浮点数，服务端也能正常接收：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bda66123b6494113ac2e12272e5f78f2~tplv-k3u1fbpfcp-watermark.image?)。*

因为它也是 number。

而这很可能会导致后续的逻辑出错。

所以我们要对他做参数验证。

怎么做呢？

这就需要用到这节的 ValidationPipe 了。

它需要两个依赖包：
```bash
npm install class-validator class-transformer
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后在 @Body 里添加这个 pipe：

![图 17](../../assets/nest-ref/2af37710a960.png)

*图 17：参考教程中与“然后在 @Body 里添加这个 pipe：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/85882d3e4a6e424e91c032bfbfc115c5~tplv-k3u1fbpfcp-watermark.image?)。*

在 dto 这里，用 class-validator 包的 @IsInt 装饰器标记一下：

![图 18](../../assets/nest-ref/de4f0f0665e4.png)

*图 18：参考教程中与“在 dto 这里，用 class-validator 包的 @IsInt 装…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d36bfb83ca2a4257b6f506aa3b735988~tplv-k3u1fbpfcp-watermark.image?)。*

再次请求，你就会发现它检查出了参数里的错误：

![图 19](../../assets/nest-ref/587aec0eaa55.png)

*图 19：参考教程中与“再次请求，你就会发现它检查出了参数里的错误：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dfb8e96a92eb454d8240f878e6ee3637~tplv-k3u1fbpfcp-watermark.image?)。*

那它是怎么实现的呢？

[class-validator](https://www.npmjs.com/package/class-validator) 包提供了基于装饰器声明的规则对对象做校验的功能：

![图 20](../../assets/nest-ref/31f469d376c6.png)

*图 20：参考教程中与“class-validator 包提供了基于装饰器声明的规则对对象做校验的功…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5e7b7376b04c458f9e92c863cef3456a~tplv-k3u1fbpfcp-watermark.image?)。*

而 [class-transformer](https://www.npmjs.com/package/class-transformer) 则是把一个普通对象转换为某个 class 的实例对象的：

![图 21](../../assets/nest-ref/cdfebae34dc4.png)

*图 21：参考教程中与“而 class-transformer 则是把一个普通对象转换为某个 cla…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/578fadf837754284a4952e45e322fd21~tplv-k3u1fbpfcp-watermark.image?)。*

![图 22](../../assets/nest-ref/1735590e7cc4.png)

*图 22：参考教程中与“而 class-transformer 则是把一个普通对象转换为某个 cla…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b61c5f50c45b42eb87c7e9ad79704d64~tplv-k3u1fbpfcp-watermark.image?)。*

这两者一结合，那 ValidationPipe 是怎么实现的不就想明白了么：

**我们声明了参数的类型为 dto 类，pipe 里拿到这个类，把参数对象通过 class-transformer 转换为 dto 类的对象，之后再用 class-validator 包来对这个对象做验证。**

我们自己写写看：

```ts
import { PipeTransform, Injectable, ArgumentMetadata, BadRequestException } from '@nestjs/common';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';

@Injectable()
export class MyValidationPipe implements PipeTransform<any> {
  async transform(value: any, { metatype }: ArgumentMetadata) {
    if (!metatype) {
      return value;
    }
    const object = plainToInstance(metatype, value);
    const errors = await validate(object);
    if (errors.length > 0) {
      throw new BadRequestException('参数验证失败');
    }
    return value;
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

pipe 里拿到的 metatype 就是这部分：

![图 23](../../assets/nest-ref/36bd8750a916.png)

*图 23：参考教程中与“pipe 里拿到的 metatype 就是这部分：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c2d114db874a4949be4012eee67a21a0~tplv-k3u1fbpfcp-watermark.image?)。*

如果没有声明这部分，那就没法转换和验证，直接返回 value。

否则，通过 class-transformer 包的 plainToInstance 把普通对象转换为 dto class 的实例对象。

之后调用 class-validator 包的 validate api 对它做验证。

如果验证不通过，就抛一个异常。

我们来用下看：

![图 24](../../assets/nest-ref/8d6ee5ba0d76.png)

*图 24：参考教程中与“我们来用下看：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e74db89b6afa4d0ebdf966c630fa62b7~tplv-k3u1fbpfcp-watermark.image?)。*

替换为我们自己实现的 MyValidationPipe。

再次请求下：

![图 25](../../assets/nest-ref/17a4969b6405.png)

*图 25：参考教程中与“再次请求下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bd4ec80f4d8744e89d0e3b81967575bd~tplv-k3u1fbpfcp-watermark.image?)。*

确实检查出了错误。

当然，我们做的并不够完善，还是直接用内置的 ValidationPipe 好了。

pipe 里也是可以注入依赖的：

![图 26](../../assets/nest-ref/8076093434d3.png)

*图 26：参考教程中与“pipe 里也是可以注入依赖的：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9fc1687121fc474caf84258dc728cb59~tplv-k3u1fbpfcp-watermark.image?)。*

比如，我们指定 @Inject 注入 token 为 validation\_options 的对象。

因为标记了 @Optional，没找到对应的 provider 也不会报错：

![图 27](../../assets/nest-ref/0c025f77a67e.png)

*图 27：参考教程中与“因为标记了 @Optional，没找到对应的 provider 也不会报错：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e22faba38c894ef395105bf900e70a1e~tplv-k3u1fbpfcp-watermark.image?)。*

但当我们在 module 里添加了这个 provider：

![图 28](../../assets/nest-ref/179150b4c305.png)

*图 28：参考教程中与“但当我们在 module 里添加了这个 provider：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/10128118e6a443649ceab27b41a18338~tplv-k3u1fbpfcp-watermark.image?)。*

就可以正常注入了：

![图 29](../../assets/nest-ref/90c3de8cd215.png)

*图 29：参考教程中与“就可以正常注入了：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/66ae19e0796f4ece8745eb08634c2687~tplv-k3u1fbpfcp-watermark.image?)。*

当然，这种方式就不能用 new 的方式了：

![图 30](../../assets/nest-ref/6a71333058f8.png)

*图 30：参考教程中与“当然，这种方式就不能用 new 的方式了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e48818e0378a4a32a831e4b677ad1c2e~tplv-k3u1fbpfcp-watermark.image?)。*

直接指定 class，让 Nest 去创建对象放到 ioc 容器里。

如果是全局的 pipe，要通过这种方式来创建才能注入依赖：

![图 31](../../assets/nest-ref/de5d62d4fafc.png)

*图 31：参考教程中与“如果是全局的 pipe，要通过这种方式来创建才能注入依赖：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9d0bc8f8372d40edb3d86f5458e97686~tplv-k3u1fbpfcp-watermark.image?)。*

这就和我们之前创建全局 interceptor 一样。

同理，其余的 filter、guard 也可以通过这种方式声明为全局生效的：

![图 32](../../assets/nest-ref/1414c1c760d7.png)

*图 32：参考教程中与“同理，其余的 filter、guard 也可以通过这种方式声明为全局生效的：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7b0073fb99ec44b1a56554eb7144d6dc~tplv-k3u1fbpfcp-watermark.image?)。*

现在我们就可以把 handler 里的 ValidationPipe 去掉了

![图 33](../../assets/nest-ref/7d11635ff72e.png)

*图 33：参考教程中与“现在我们就可以把 handler 里的 ValidationPipe 去掉了”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8f4e2c0a00084bc79776572aefd228ef~tplv-k3u1fbpfcp-watermark.image?)。*

再次访问，它依然是生效的：

![图 34](../../assets/nest-ref/a07ca1c2d972.png)

*图 34：参考教程中与“再次访问，它依然是生效的：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/017851a4b31e42db8aeab3de9b20bd93~tplv-k3u1fbpfcp-watermark.image?)。*

当然，这里我们没有注入什么依赖，所以这种方式也可以：

![图 35](../../assets/nest-ref/40873fd8b13c.png)

*图 35：参考教程中与“当然，这里我们没有注入什么依赖，所以这种方式也可以：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7ad509bf38ac42489e2702ef3ac99c29~tplv-k3u1fbpfcp-watermark.image?)。*

会用 ValidationPipe 之后，我们回过头来再看看 class-validator 都支持哪些验证方式：

我们声明这样一个 dto class：

```ts
import { Contains, IsDate, IsEmail, IsFQDN, IsInt, Length, Max, Min } from 'class-validator';

export class Ppp {
    @Length(10, 20)
    title: string;

    @Contains('hello')
    text: string;

    @IsInt()
    @Min(0)
    @Max(10)
    rating: number;

    @IsEmail()
    email: string;

    @IsFQDN()
    site: string;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

其中 @IsFQDN 是是否是域名的意思。

然后添加一个 post 的 handler：

![图 36](../../assets/nest-ref/529f59f237c9.png)

*图 36：参考教程中与“然后添加一个 post 的 handler：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c48c65e0e869479b911c520d72f90368~tplv-k3u1fbpfcp-watermark.image?)。*

在 postman 里发送 post 请求。

![图 37](../../assets/nest-ref/6744864bcd8d.png)

*图 37：参考教程中与“在 postman 里发送 post 请求。”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e82040862e514a42aed15255ee438ec3~tplv-k3u1fbpfcp-watermark.image?)。*

```json
{
    "title": "aaaaaaaaaaaaaaa",
    "text": "hello aaa",
    "rating": 10,
    "email": "aaa@qq.com",
    "site": "aaa.guang.com",
    "createDate": "2023-05-28T01:45:37.803Z"
}
```

这段配置或请求示例说明了当前步骤使用的数据形状和字段含义。

参数正确的时候是不会报错的。

当参数不正确，ValidationPipe 就会返回 class-validator 的报错：

![图 38](../../assets/nest-ref/e2936d85c9b0.png)

*图 38：参考教程中与“当参数不正确，ValidationPipe 就会返回 class-valid…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/958ecb1dc38c4b4692bf9a6cc421b9bd~tplv-k3u1fbpfcp-watermark.image?)。*

这个错误消息也是可以定制的：

![图 39](../../assets/nest-ref/a3be40cd99e8.png)

*图 39：参考教程中与“这个错误消息也是可以定制的：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6e667a3fbc62485ab382767e5abea4b0~tplv-k3u1fbpfcp-watermark.image?)。*

添加一个 options 对象，传入 message 函数，打印下它的参数：

![图 40](../../assets/nest-ref/64350204441e.png)

*图 40：参考教程中与“添加一个 options 对象，传入 message 函数，打印下它的参数：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/932df50b7d144cb58b2862c07f33c41a~tplv-k3u1fbpfcp-watermark.image?)。*

可以拿到对象、属性名、属性值、class 名等各种信息，然后你可以返回自定义的 message：
```ts
@Length(10, 20, {
    message({targetName, property, value, constraints}) {
        return `${targetName} 类的 ${property} 属性的值 ${value} 不满足约束：${constraints}`
    }
})
title: string;
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

再次访问，返回的就是自定义的错误消息：

![图 41](../../assets/nest-ref/78d691c50d6d.png)

*图 41：参考教程中与“再次访问，返回的就是自定义的错误消息：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/70705e328fb44fa8a4611a53d07a838d~tplv-k3u1fbpfcp-watermark.image?)。*

更多的装饰器可以看 [class-validator 文档](https://www.npmjs.com/package/class-validator)。

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/pipe-test)。

## 本章小结

你现在能用 Zod Schema 描述请求体和查询对象的运行时规则。

`@Body({ schema })` 把规则交给 Nest 12 的校验管道。

类型推导和运行时校验来自同一份 Schema。

下一节把请求头也放进同样的校验和错误格式里。

## 参考链接

- [NestJS Validation](https://docs.nestjs.com/techniques/validation)
- [Zod Documentation](https://zod.dev/)
- [Standard Schema](https://standardschema.dev/)
