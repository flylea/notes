# Pipe 基础与自定义 Pipe

客户端请求 `/api/rooms?capacity=8` 时，查询参数到达 Node.js 后是字符串 `"8"`。

路径参数 `/api/rooms/r1` 里的 `r1` 也是字符串。

即使 TypeScript 把参数声明成 `number`，HTTP 数据在运行时也不会自动变成数字。

Service 里直接比较或计算时，字符串会按 JavaScript 的规则参与运算。

管道负责在参数进入控制器方法前完成转换和校验。

Pipe 在守卫生效以后、控制器方法执行之前运行。

它接收原始值，返回转换后的值。

输入不符合规则时，管道抛出异常，方法不会执行。

## Pipe 和 Guard 的分工

守卫回答“这个请求能不能继续”。

管道回答“这个参数能不能交给方法使用”。

未登录请求同时缺少 `id` 时，认证守卫先返回 401。

这样客户端先解决登录问题，不用同时修改两类错误。

登录通过后，管道再检查参数。

管道不判断用户角色，也不查数据库判断会议室是否存在。

那是授权和业务层的职责。

## 使用内置解析管道

Nest 自带一组常用 Pipe。

路径参数是 UUID 时，可以使用 `ParseUUIDPipe`。

```ts
import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { RoomsService } from './rooms.service.js';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.roomsService.findById(id);
  }
}
```

请求 `/api/rooms/not-a-uuid` 时，管道发现格式不对，返回 400。

请求 `/api/rooms/4a63e12f-6bb2-4be7-b5a1-9b7d8eeb0a2e` 时，参数通过并进入方法。

数字参数可以使用 `ParseIntPipe`。

```ts
import {
  Controller,
  Get,
  ParseIntPipe,
  Query,
} from '@nestjs/common';

@Controller('reports')
export class ReportsController {
  @Get()
  summary(
    @Query('days', ParseIntPipe) days: number,
  ) {
    return { days };
  }
}
```

上面的 `ParseIntPipe` 接受十进制整数字符串。

`"3"` 会转换成数字 3。

`"3.5"` 和 `"abc"` 会返回 400。

解析成功只代表格式正确。

业务上的最小值、最大值仍需要另外检查。

![内部转换发生在控制器调用之前](../../assets/0311-1-pipe-transform.svg)

*图 9-1：原始参数先经过 Pipe，合法值才进入处理器，非法值转成 400。*

## 写一个只接受固定值的 Pipe

会议室状态只允许 `available` 和 `maintenance`。

这种单字段枚举可以写成一个 Pipe。

```ts
import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';

const ROOM_STATUSES = [
  'available',
  'maintenance',
] as const;

type RoomStatus = (typeof ROOM_STATUSES)[number];

@Injectable()
export class RoomStatusPipe implements PipeTransform {
  transform(value: unknown): RoomStatus {
    if (
      typeof value !== 'string' ||
      !ROOM_STATUSES.includes(value as RoomStatus)
    ) {
      throw new BadRequestException(
        'status 只能是 available 或 maintenance',
      );
    }

    return value as RoomStatus;
  }
}
```

这段代码检查字符串是否在允许列表中。

合法时返回同一个字符串，并把结果收窄为 `RoomStatus`。

非法时抛出 `BadRequestException`。

在控制器里挂到单个查询字段。

```ts
import {
  Controller,
  Get,
  Query,
} from '@nestjs/common';
import { RoomStatusPipe } from './room-status.pipe.js';

@Controller('rooms')
export class RoomsController {
  @Get()
  findAll(
    @Query('status', RoomStatusPipe) status?: string,
  ) {
    return { status };
  }
}
```

上面的请求中，客户端传 `status=broken` 时接口返回 400。

响应消息包含允许的两个值。

调用方可以根据消息修改参数。

如果 `status` 是可选字段，需要让 Pipe 接受 `undefined`。

否则客户端不传 `status` 时，同样会收到 400。

## PipeTransform 接收的并不是只有值

`transform()` 可以接收第二个参数 `metadata`。

它描述当前参数来自请求体、查询、路径还是自定义装饰器。

```ts
import {
  BadRequestException,
  Injectable,
  type ArgumentMetadata,
  type PipeTransform,
} from '@nestjs/common';

@Injectable()
export class NonEmptyStringPipe
  implements PipeTransform
{
  transform(
    value: unknown,
    metadata: ArgumentMetadata,
  ): string {
    if (
      metadata.type !== 'query' &&
      metadata.type !== 'param'
    ) {
      throw new BadRequestException('参数来源无效');
    }

    if (
      typeof value !== 'string' ||
      value.trim().length === 0
    ) {
      throw new BadRequestException(
        `${metadata.data ?? '参数'} 不能为空`,
      );
    }

    return value.trim();
  }
}
```

`metadata.type` 可能是 `body`、`query`、`param` 或 `custom`。

`metadata.data` 是参数名，例如 `@Query('name')` 中的 `name`。

这段 Pipe 只接受查询参数和路径参数。

收到空字符串时，它会报出具体字段名。

## 全局 Pipe 与局部 Pipe

全局 Pipe 注册在 `main.ts`。

当前项目使用 `StandardSchemaValidationPipe`。

```ts
import {
  StandardSchemaValidationPipe,
} from '@nestjs/common';

app.useGlobalPipes(
  new StandardSchemaValidationPipe(),
);
```

这段全局配置里的管道会检查参数装饰器上的 Standard Schema。

没有挂 Schema 的参数会原样通过。

这样不会把所有字符串都当成同一种规则。

局部 Pipe 只挂在某个参数、方法或控制器上。

专用规则放在局部 Pipe，通用的 Schema 校验注册为全局。

不要把一个只接受 `available` 的 Pipe 注册成全局。

否则其他接口里的字符串字段都会被拒绝。

## 何时用自定义 Pipe

四种常见场景适合自定义 Pipe。

第一种是从协议字符串转换成业务类型。

第二种是解析某个固定格式的标识符。

第三种是执行单个值的转换和清理。

第四种是复用跨多个接口的转换规则。

一组字段之间有依赖关系时，优先使用 Zod Schema。

例如 `endAt` 必须晚于 `startAt`。

这种规则需要同时读取两个字段，单字段 Pipe 不容易表达。

把整份请求体交给 Schema，规则更容易集中。

![单值参数用 Parse，多个查询字段用自定义 Pipe 或 Schema](../../assets/0313-1-parse-custom-pipe.svg)

*图 9-2：路径或单个查询字段可用 Parse 或专用 Pipe，整组查询参数交给 Schema 更整齐。*

## 常见失败与恢复

请求返回 400，但消息很泛，先检查 Pipe 抛出的异常内容。

Pipe 返回 `undefined` 时，控制器拿到空值。

检查 `transform()` 是否写了 `return`。

如果合法请求也被拒绝，打印 `value` 和 `metadata`，确认参数来自哪里。

字符串 `"true"` 不能直接当成布尔值 `true`。

需要布尔转换时，在 Schema 里明确约定可接受的值。

全局 Pipe 千万不要重复注册多个会修改同一参数的转换器。

两个 Pipe 对同一个值反复转换，最终结果会难以预测。

## 参考拆解：内置 Pipe 与自定义 Pipe

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

Pipe 是在参数传给 handler 之前对参数做一些验证和转换的 class，

对应的源码如下：

![图 10](../../assets/nest-ref/fedb03bf2fb1.png)

*图 10：参考教程中与“对应的源码如下：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8ed89de3d40e498bade8a478e22f4b2f~tplv-k3u1fbpfcp-watermark.image?)。*

对每个参数都会应用 pipe：

![图 11](../../assets/nest-ref/8dab3f0fd68e.png)

*图 11：参考教程中与“对每个参数都会应用 pipe：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/062d2f24b9874a8fbedc7a3085e62e63~tplv-k3u1fbpfcp-watermark.image?)。*

内置的 Pipe 有这些：

*   ValidationPipe
*   ParseIntPipe
*   ParseBoolPipe
*   ParseArrayPipe
*   ParseUUIDPipe
*   DefaultValuePipe
*   ParseEnumPipe
*   ParseFloatPipe
*   ParseFilePipe

它们都实现了 PipeTransform 接口：

比如 ParseIntPipe 的源码是这样的：

![图 12](../../assets/nest-ref/31238edb4494.png)

*图 12：参考教程中与“比如 ParseIntPipe 的源码是这样的：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fa9cca172621448da12d1b2fcedd7fdd~tplv-k3u1fbpfcp-watermark.image?)。*

我们分别来试下内置的 Pipe 的功能吧。

创建个项目：

```bash
nest new pipe-test -p npm
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

参数默认是 string 类型：

![图 13](../../assets/nest-ref/f9429962a459.png)

*图 13：参考教程中与“参数默认是 string 类型：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/87eb6e7c9e5042ebb71a1227578f4e66~tplv-k3u1fbpfcp-watermark.image?)。*

我们可以通过 Pipe 把它转为整数：

![图 14](../../assets/nest-ref/2ddba415edf7.png)

*图 14：参考教程中与“我们可以通过 Pipe 把它转为整数：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f168c749eb014e869d44ddc4e8b89870~tplv-k3u1fbpfcp-watermark.image?)。*

效果如下：

![图 15](../../assets/nest-ref/b586c3445a14.png)

*图 15：参考教程中与“效果如下：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/231946ac471b45d0873ff3a97651b26b~tplv-k3u1fbpfcp-watermark.image?)。*

当你传入的参数不能 parse 为 int 时，会返回这样的响应：

![图 16](../../assets/nest-ref/a3c13aa023c9.png)

*图 16：参考教程中与“当你传入的参数不能 parse 为 int 时，会返回这样的响应：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/62eee43c9237471bb5052cdc8d0806e9~tplv-k3u1fbpfcp-watermark.image?)。*

这个也是可以修改的，但要使用 new XxxPipe 的方式：

![图 17](../../assets/nest-ref/2a2c68f8385f.png)

*图 17：参考教程中与“这个也是可以修改的，但要使用 new XxxPipe 的方式：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5eef1df33b7c4c0885dd4fde73332708~tplv-k3u1fbpfcp-watermark.image?)。*

比如我指定错误时的状态码为 404。

![图 18](../../assets/nest-ref/228d8361d2b0.png)

*图 18：参考教程中与“比如我指定错误时的状态码为 404。”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0dfeac56cc0e496a86d6dc865c1c68b6~tplv-k3u1fbpfcp-watermark.image?)。*

就会返回这样的响应。

此外，你还可以自己抛一个异常出来，然后让 exception filter 处理：

![图 19](../../assets/nest-ref/d027f619abc0.png)

*图 19：参考教程中与“此外，你还可以自己抛一个异常出来，然后让 exception filter …”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/96004942abf84719a72afb80ff32acce~tplv-k3u1fbpfcp-watermark.image?)。*

可以看到，状态码和 message 都改了：

![图 20](../../assets/nest-ref/e5f0742815e5.png)

*图 20：参考教程中与“可以看到，状态码和 message 都改了：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b7e32b042f7744b988597d11f58caae5~tplv-k3u1fbpfcp-watermark.image?)。*

你也可以加个 @UseFilters 来使用自己的 exception filter 处理。

ParseFloatPipe 是把参数转换为 float 类型的。

![图 21](../../assets/nest-ref/fdb2bdcbe4e7.png)

*图 21：参考教程中与“ParseFloatPipe 是把参数转换为 float 类型的。”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bc7d6ef5f44946e593c04603f174235b~tplv-k3u1fbpfcp-watermark.image?)。*

![图 22](../../assets/nest-ref/09a37f818630.png)

*图 22：参考教程中与“ParseFloatPipe 是把参数转换为 float 类型的。”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/000c46317e7f449bb504d3b02f12466e~tplv-k3u1fbpfcp-watermark.image?)。*

它也同样可以 new ParseFloatPipe 的形式，传入 errorHttpStatusCode 和 exceptionFactory。

剩下这些与 parse 有关的 pipe 我们都试一下：

ParseBoolPipe：

![图 23](../../assets/nest-ref/de113540deaf.png)

*图 23：参考教程中与“ParseBoolPipe：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/88758a82a1b54cc69425c0086def72ea~tplv-k3u1fbpfcp-watermark.image?)。*

![图 24](../../assets/nest-ref/4385cd5e7d3f.png)

*图 24：参考教程中与“ParseBoolPipe：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4f3da13bc7cb4c6ca8380f8811c81d83~tplv-k3u1fbpfcp-watermark.image?)。*

ParseArrayPipe：

![图 25](../../assets/nest-ref/7ddee8f3ab1c.png)

*图 25：参考教程中与“ParseArrayPipe：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4b7f3fe51102479c90c9d93b6729515c~tplv-k3u1fbpfcp-watermark.image?)。*

这时会提示需要 class-validator 这个包：

![图 26](../../assets/nest-ref/61fdf60c0d21.png)

*图 26：参考教程中与“这时会提示需要 class-validator 这个包：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c24ae6a218074f2380acb4fecd420625~tplv-k3u1fbpfcp-watermark.image?)。*

这是可以用装饰器和非装饰器两种方式对 class 属性做验证的库

![图 27](../../assets/nest-ref/f86444808e44.png)

*图 27：参考教程中与“这是可以用装饰器和非装饰器两种方式对 class 属性做验证的库”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3ce5ff851375484f8927ea4b05f16c71~tplv-k3u1fbpfcp-watermark.image?)。*

还会提示需要 class-transformer 这个包：

![图 28](../../assets/nest-ref/890f5959543f.png)

*图 28：参考教程中与“还会提示需要 class-transformer 这个包：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b9950f20f7db4de895efc6c2e328c522~tplv-k3u1fbpfcp-watermark.image?)。*

它是把普通对象转换为对应的 class 实例的包：

![图 29](../../assets/nest-ref/0d35bc9668de.png)

*图 29：参考教程中与“它是把普通对象转换为对应的 class 实例的包：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d025a51956394e74a1a82ff11c590098~tplv-k3u1fbpfcp-watermark.image?)。*

![图 30](../../assets/nest-ref/e46e0c7a2f64.png)

*图 30：参考教程中与“它是把普通对象转换为对应的 class 实例的包：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/98495919df1543ff902de67745de3b3f~tplv-k3u1fbpfcp-watermark.image?)。*

后面我们也会用到这俩包。

安装这俩包：

```bash
npm install -D class-validator class-transformer
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后访问下：

![图 31](../../assets/nest-ref/44e3f95b9bfc.png)

*图 31：参考教程中与“然后访问下：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/52d39b2ada2747299fdc7f7fd37c9406~tplv-k3u1fbpfcp-watermark.image?)。*

你会发现它确实把每一项都提取出来了，但是没有转为 number。

这时候就需要用 new XxxPipe 的方式传入参数了：

![图 32](../../assets/nest-ref/ce70c54d77ac.png)

*图 32：参考教程中与“这时候就需要用 new XxxPipe 的方式传入参数了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/95f05794c3f94db9ad283e4930147b51~tplv-k3u1fbpfcp-watermark.image?)。*

指定 item 的类型。

这样就把数组每一项处理为 number 了。

![图 33](../../assets/nest-ref/dc862a6396f7.png)

*图 33：参考教程中与“这样就把数组每一项处理为 number 了。”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6077cce97aef47cfb6df5a0f420fb91b~tplv-k3u1fbpfcp-watermark.image?)。*

此外，你还可以指定分隔符：

![图 34](../../assets/nest-ref/832d965248e3.png)

*图 34：参考教程中与“此外，你还可以指定分隔符：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fa6c885ffc2f4eccb06442430b2b7176~tplv-k3u1fbpfcp-watermark.image?)。*

![图 35](../../assets/nest-ref/4f123eb9e228.png)

*图 35：参考教程中与“此外，你还可以指定分隔符：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0361c705bb9845da9b38c32d6c23f411~tplv-k3u1fbpfcp-watermark.image?)。*

当没有传参数的时候会报错：

![图 36](../../assets/nest-ref/90bc97211f24.png)

*图 36：参考教程中与“当没有传参数的时候会报错：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/203e7685cadb41fb9b07cb05a2925af5~tplv-k3u1fbpfcp-watermark.image?)。*

可以把它设置为 optional：

![图 37](../../assets/nest-ref/f258b5278cab.png)

*图 37：参考教程中与“可以把它设置为 optional：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e389f42e0a8b4ad89511bf73b3c9a27d~tplv-k3u1fbpfcp-watermark.image?)。*

![图 38](../../assets/nest-ref/12598fe9a552.png)

*图 38：参考教程中与“可以把它设置为 optional：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2d79c376c0ae48ac9d16bcf7476f7a01~tplv-k3u1fbpfcp-watermark.image?)。*

然后是 ParseEnumPipe：

假设我们有这样一个枚举：

![图 39](../../assets/nest-ref/5d4623186c33.png)

*图 39：参考教程中与“假设我们有这样一个枚举：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b18934cd71074a1abb00e5788650c40d~tplv-k3u1fbpfcp-watermark.image?)。*

就可以用 ParseEnumPipe 来取：

![图 40](../../assets/nest-ref/0710d5204433.png)

*图 40：参考教程中与“就可以用 ParseEnumPipe 来取：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dd33fe52b7f0491d892e95462e8107e3~tplv-k3u1fbpfcp-watermark.image?)。*

![图 41](../../assets/nest-ref/4eb74d1caee4.png)

*图 41：参考教程中与“就可以用 ParseEnumPipe 来取：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8c55f4a16e454abe8c3aca59ed01111f~tplv-k3u1fbpfcp-watermark.image?)。*

有同学说，这不是多此一举么，本来 @Param 也能把它取出来呀。

ParseEnumPipe 还是有用的：

第一个是可以限制参数的取值范围：

![图 42](../../assets/nest-ref/7c8b3523cdb9.png)

*图 42：参考教程中与“第一个是可以限制参数的取值范围：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c64dc64a7f9742c083ddaae9e041ad32~tplv-k3u1fbpfcp-watermark.image?)。*

如果参数值不是枚举里的，就会报错。

这个错误自然也可以通过 errorHttpStatusCode 和 exceptionFactory 来定制。

第二个是帮你转换类型：

![图 43](../../assets/nest-ref/3f8c4e71d375.png)

*图 43：参考教程中与“第二个是帮你转换类型：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/66bbf74c69a14addae795fc398e25d1d~tplv-k3u1fbpfcp-watermark.image?)。*

这里拿到的就直接是枚举类型了，如果有个方法的参数是这样的枚举类型，就可以直接传入。

接下来是 ParseUUIDPipe：

UUID 是一种随机生成的几乎不可能重复的字符串，可以用来做 id。

它有 v3、v4、v5 3 个版本，我们用 uuid 包可以生成这种 id：

![图 44](../../assets/nest-ref/68097b5f0c83.png)

*图 44：参考教程中与“它有 v3、v4、v5 3 个版本，我们用 uuid 包可以生成这种 id：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e352ab28776a4174b0b32d89f6d59d4d~tplv-k3u1fbpfcp-watermark.image?)。*

在参数里，可以用 ParseUUIDPipe 来校验是否是 UUID：

![图 45](../../assets/nest-ref/ecef8f55e65a.png)

*图 45：参考教程中与“在参数里，可以用 ParseUUIDPipe 来校验是否是 UUID：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d046a82c4b9345daad4d4be5f19d5fbc~tplv-k3u1fbpfcp-watermark.image?)。*

如果不是 uuid 会抛异常：

![图 46](../../assets/nest-ref/62e13b9035e7.png)

*图 46：参考教程中与“如果不是 uuid 会抛异常：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3de426d3123c4e23a336d006d4ba2380~tplv-k3u1fbpfcp-watermark.image?)。*

![图 47](../../assets/nest-ref/daef30be51ac.png)

*图 47：参考教程中与“如果不是 uuid 会抛异常：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a41ef1845a9849f08e923dc8361097bf~tplv-k3u1fbpfcp-watermark.image?)。*

接下来是 DefaultValuePipe：

这个是设置参数默认值的：

![图 48](../../assets/nest-ref/deea25394b20.png)

*图 48：参考教程中与“这个是设置参数默认值的：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c8077504a0f1404482d6f3be7b17ac5c~tplv-k3u1fbpfcp-watermark.image?)。*

当你没传参数的时候，会使用默认值：

![图 49](../../assets/nest-ref/4a5439d87455.png)

*图 49：参考教程中与“当你没传参数的时候，会使用默认值：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3026296b87344451b8dfc929c741307b~tplv-k3u1fbpfcp-watermark.image?)。*

![图 50](../../assets/nest-ref/671ea8786339.png)

*图 50：参考教程中与“当你没传参数的时候，会使用默认值：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8d732443f95d4ee0aa23248436497b56~tplv-k3u1fbpfcp-watermark.image?)。*

它的源码也很简单：

![图 51](../../assets/nest-ref/01a030cb2867.png)

*图 51：参考教程中与“它的源码也很简单：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/44835473f29b4304a78850642c238437~tplv-k3u1fbpfcp-watermark.image?)。*

还剩下 ValidationPipe 和 ParseFilePipe，这个我们之后再讲。

接下来我们自己实现个 Pipe 试一下：

```bash
nest g pipe aaa --flat --no-spec
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

生成一个 pipe，打印下参数值，返回 aaa：

![图 52](../../assets/nest-ref/63beee38ba60.png)

*图 52：参考教程中与“生成一个 pipe，打印下参数值，返回 aaa：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c3ba624bacce466da270a118eb856fe3~tplv-k3u1fbpfcp-watermark.image?)。*

在 handler 里用下：

![图 53](../../assets/nest-ref/e55b8cc9e3f5.png)

*图 53：参考教程中与“在 handler 里用下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4cfb11c44b6648328d1890e1c3154884~tplv-k3u1fbpfcp-watermark.image?)。*

浏览器访问这个接口：

![图 54](../../assets/nest-ref/0f9d9ccb5504.png)

*图 54：参考教程中与“浏览器访问这个接口：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/00cde610b641471eb9f5c520654a6c44~tplv-k3u1fbpfcp-watermark.image?)。*

返回的值是 aaaaaa，也就是说 pipe 的返回值就是传给 handler 的参数值。

打印的 value 就是 query、param 的值，而 metadata 里包含 type、metatype、data：

![图 55](../../assets/nest-ref/c6c23f70f14b.png)

*图 55：参考教程中与“打印的 value 就是 query、param 的值，而 metadata…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/db98d9dc787040c2b2db96ce7c3e54c2~tplv-k3u1fbpfcp-watermark.image?)。*

type 就是 @Query、@Param、@Body 装饰器，或者自定义装饰器：

![图 56](../../assets/nest-ref/5ad019846468.png)

*图 56：参考教程中与“type 就是 @Query、@Param、@Body 装饰器，或者自定义装…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8f784ab236374d5c89645c9a707002d7~tplv-k3u1fbpfcp-watermark.image?)。*

而 metatype 是参数的 ts 类型：

![图 57](../../assets/nest-ref/e8c022faff32.png)

*图 57：参考教程中与“而 metatype 是参数的 ts 类型：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/835ef7054764499b8fbfb6c821801568~tplv-k3u1fbpfcp-watermark.image?)。*

data 是传给 @Query、@Param、@Body 等装饰器的参数。

有了这些东西，做一下验证，抛出异常给 exception filter 处理，或者对 value 做些转换再传给 handler 就都是很简单的事情了。

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/pipe-test)。

## 本章小结

你现在能用内置 Parse Pipe 转换 UUID 和整数，也能写只接受固定值的自定义 Pipe。

Pipe 在守卫之后、控制器之前运行，失败时返回 400。

单字段规则留在 Pipe，多个字段的关系交给 Schema。

下一节用 Zod 描述整个请求体和查询对象。

## 参考链接

- [NestJS Pipes](https://docs.nestjs.com/pipes)
- [Standard Schema](https://standardschema.dev/)
