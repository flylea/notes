# 03.11 为什么 URL 和 JSON 里的值不可信

请求 `/bookings/bk_1001`。
控制器把 `id` 声明成 `number`，再算 `next: id + 1`。
返回的结果却是：

【实测】

```text
{"id":"bk_1001","next":"bk_10011"}
```

服务端日志写着：

【实测】

```text
[input] id="bk_1001" typeof=string
```

`id` 运行时是字符串。
`"bk_1001" + 1` 不是加法，是字符串拼接。

请求体先经过 JSON 解析，再交给 `@Body()`：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/89880e17ce6c458dbbdd098a4cca78b3~tplv-k3u1fbpfcp-watermark.image?)

JSON 只描述数据的形状。
它不会自动变成某个类，也不会执行类型检查。

在 Postman 里发请求，能看到 body 原样传到了服务端：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/745b9d9702b54dde8d84ef37df47bd84~tplv-k3u1fbpfcp-watermark.image?)

前端页面发请求也一样。
浏览器只负责把 JSON 序列化，不会替后端校验字段。

## 类型标注不会留在运行时

先把这个问题跑出来。

`meeting-api/src/dev/input-trust.controller.ts`

```ts
import { Body, Controller, Get, Param, Post } from '@nestjs/common';

type CreateBookingBody = {
  roomId: string;
  remark?: string;
};

@Controller('bookings')
export class InputTrustController {
  @Get(':id')
  findOne(@Param('id') id: number) {
    console.log(`[input] id=${JSON.stringify(id)} typeof=${typeof id}`);
    return { id, next: id + 1 };
  }

  @Post()
  create(@Body() body: CreateBookingBody) {
    return { accepted: body };
  }
}
```

这段控制器把 `id` 标成 `number`。
这个标注只给 TypeScript 看。
编译成 JavaScript 后，参数上没有类型检查。

URL 里的 `bk_1001` 进入方法时，仍然是字符串。
所以 `id + 1` 得到 `"bk_10011"`。

`create()` 的 body 也一样。
`CreateBookingBody` 只约束编译期。
请求里多传一个字段，运行时不会被拦住。

`meeting-api/src/dev/input-trust-demo.ts`

```ts
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  NestNodeApplication,
  NodeAdapter,
} from '@nestjs/platform-node';
import { InputTrustController } from './input-trust.controller.js';

@Module({ controllers: [InputTrustController] })
class DemoModule {}

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(
    DemoModule,
    new NodeAdapter(),
  );
  await app.listen(3111);
}
await bootstrap();
```

这段 demo 只注册一个控制器，端口固定为 3111。

启动：

```bash
pnpm build
node dist/dev/input-trust-demo.js
```

这里先编译，再启动服务。

再请求一次：

```bash
curl -i http://localhost:3111/bookings/bk_1001
```

这里请求一个不是数字的路径参数。

这次得到开头那组结果。
`Content-Length` 和 `Date` 每次可能不同。

## 多一个字段也会原样收下

发送一个带 `isAdmin` 的 body：

```bash
curl -i -X POST http://localhost:3111/bookings \
  -H 'content-type: application/json' \
  -d '{"roomId":"a101","remark":"周会","isAdmin":true}'
```

这里在 body 里多传一个未声明字段。

响应是：

【实测】

```text
HTTP/1.1 201 Created
Content-Type: application/json; charset=utf-8
Content-Length: 63

{"accepted":{"roomId":"a101","remark":"周会","isAdmin":true}}
```

`CreateBookingBody` 没有声明 `isAdmin`。
响应里仍然有它。

原因和前一个例子相同。
类型在编译后消失了，JSON 解析器只负责把字节变成对象。
对象里有哪些键，解析器不关心。

## 管道在 handler 前接住原始值

原始值进入 handler 之前，还有一层可以处理它。
这一层叫管道（pipe）。

![](./assets/0311-1-pipe-transform.svg)

管道只做两件事：

- 把 `'2'` 转成 `2`
- 判断值是否符合规则

它不判断用户有没有登录。
也不判断预订是否存在。
登录交给守卫，数据库存在性交给服务层。

管道失败时抛 `BadRequestException`，HTTP 状态码是 400。
handler 不会执行。

## 前端也在做同样的事

浏览器里，URL 参数和表单值也经常是字符串。

| 前端写法 | 运行时拿到的值 | 后端对应 |
| --- | --- | --- |
| `useSearchParams().get('page')` | `string \| null` | `@Query('page')` |
| `event.target.value` | `string` | `@Body()` 里的表单字段 |
| `JSON.parse(text)` | 任意形状的对象 | body parser 的结果 |
| `axios.get('/items', { params })` | 参数被写进 URL | `@Query()` |

前端的 `Number(page)` 只能处理当前页面。
有人直接 `curl` 接口时，这行代码不会执行。
服务端仍要用管道或 schema 检查入口。

## 常见错误

把 `id: number` 当成运行时校验。
不会。它只是 TypeScript 标注。

把 `@Body() body: SomeInterface` 当成校验。
不会。`interface` 编译后不留下规则。

在每个 service 里手写 `Number()`。
规则会分散到多处，不同入口很快不一致。

## 你现在能做什么

TypeScript 类型只存在于编译期，运行时的 JSON 仍然可能是任意形状。
`"bk_1001" + 1` 会得到字符串拼接，`@Param('id') id: number` 也拦不住。
URL 和 body 里的值都要在运行时转换和校验。

下一节用一份 schema 同时约束 body 和 query。
规则写在 schema 里，类型从 schema 推导出来。

## 参考链接

- [Nest 管道](https://docs.nestjs.com/pipes)：管道在 handler 之前转换和校验参数。
- [Nest 校验](https://docs.nestjs.com/application/validation)：官方校验管道的接入方式。
- [OWASP 输入校验](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html)：把输入校验当安全边界检查。

<!-- chapter-nav:start -->
---

← [03.10 统一成功响应](./025-统一成功响应.md) · [返回教程目录](./README.md) · [03.12 用 Standard Schema 校验请求](./027-StandardSchema校验.md) →
<!-- chapter-nav:end -->
