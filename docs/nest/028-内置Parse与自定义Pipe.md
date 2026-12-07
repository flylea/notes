# 03.13 内置 Parse 与自定义 Pipe

请求一个不存在的 UUID：

```bash
curl -i http://localhost:3113/bookings/not-a-uuid
```

这里请求一个格式不合法的路径参数。

响应是：

【实测】

```text
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8
Content-Length: 89

{"message":"Validation failed (uuid is expected)","error":"Bad Request","statusCode":400}
```

handler 没有收到 `not-a-uuid`。
请求在参数处理阶段被拦下了。

这里用到的 `ParseUUIDPipe` 是 Nest 内置管道。
它只检查一个值，不做数据库查询。

管道的输入是原始参数，输出是 handler 真正拿到的值：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8ed89de3d40e498bade8a478e22f4b2f~tplv-k3u1fbpfcp-watermark.image?)

每个参数都可以单独挂管道：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/062d2f24b9874a8fbedc7a3085e62e63~tplv-k3u1fbpfcp-watermark.image?)

路径参数、查询参数和请求体，处理方式可以不同。
一个参数失败，整个请求就停在管道阶段。

字符串转整数是最常见的例子：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f168c749eb014e869d44ddc4e8b89870~tplv-k3u1fbpfcp-watermark.image?)

URL 里的值本来是字符串。
转换成功后，handler 才能拿到真正的 `number`。

## 内置管道处理单个值

`meeting-api/src/dev/parse-demo.ts`

```ts
import {
  Controller,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  NestNodeApplication,
  NodeAdapter,
} from '@nestjs/platform-node';
import { PaginationPipe, type Pagination } from './pagination.pipe.js';

@Controller('bookings')
class BookingsController {
  @Get('page')
  paginate(@Query(PaginationPipe) query: Pagination) {
    return query;
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return { id };
  }
}

@Module({ controllers: [BookingsController] })
class DemoModule {}

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(
    DemoModule,
    new NodeAdapter(),
  );
  await app.listen(3113);
}
await bootstrap();
```

这段控制器把单值校验和分页转换分开写。
`@Param('id', ParseUUIDPipe)` 只把 `id` 这个参数交给管道。
合法 UUID 会继续传给 `findOne()`。
非法 UUID 抛 400，handler 不执行。

`@Get('page')` 放在 `@Get(':id')` 前面。
否则 `page` 可能被当成 `:id` 处理。

常用内置管道：

| 管道 | 作用 |
| --- | --- |
| `ParseIntPipe` | 转成整数 |
| `ParseBoolPipe` | 转成布尔值 |
| `ParseEnumPipe` | 检查枚举成员 |
| `ParseUUIDPipe` | 检查 UUID |
| `ParseDatePipe` | 转成日期 |
| `DefaultValuePipe` | 补默认值 |

这些管道适合单值、无状态的转换。
要校验一整组字段，schema 更清楚。

![](./assets/0313-1-parse-custom-pipe.svg)

## 自定义管道处理一组 query

分页需要同时做四件事：

- `page`、`size` 缺失时补默认值
- 字符串转数字
- 检查正整数
- 算出 `offset`

`meeting-api/src/dev/pagination.pipe.ts`

```ts
import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';

export type Pagination = {
  page: number;
  size: number;
  offset: number;
};

@Injectable()
export class PaginationPipe implements PipeTransform {
  transform(value: unknown): Pagination {
    const query = (value ?? {}) as Record<string, unknown>;
    const page = this.toPositiveInt(query.page, 'page', 1);
    const size = this.toPositiveInt(query.size, 'size', 2);

    if (size > 5) {
      throw new BadRequestException('size 不能超过 5');
    }

    return {
      page,
      size,
      offset: (page - 1) * size,
    };
  }

  private toPositiveInt(
    value: unknown,
    field: string,
    fallback: number,
  ): number {
    if (value === undefined) {
      return fallback;
    }
    if (typeof value !== 'string' || !/^\d+$/.test(value)) {
      throw new BadRequestException(`${field} 必须是正整数`);
    }

    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
      throw new BadRequestException(`${field} 必须是正整数`);
    }
    return parsed;
  }
}
```

这段管道先补默认值，再转换和检查整组 query。
`transform()` 拿到整个 query 对象。
`toPositiveInt()` 先判断类型，再转换，再检查范围。
`size > 5` 直接抛 400。

管道不认识数据库。
它只判断参数是否合法。
当前用户能不能看这一页，留给服务层。

## 请求分页接口

启动：

```bash
pnpm build
node dist/dev/parse-demo.js
```

这里先编译，再启动管道示例。

请求：

```bash
curl -i 'http://localhost:3113/bookings/page?page=2&size=2'
```

这里请求第二页，每页两条。

响应是：

【实测】

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Content-Length: 30

{"page":2,"size":2,"offset":2}
```

`offset` 是 `(2 - 1) * 2`。
控制器没有写 `Number()`，也没有写边界判断。

`size=500` 时：

```bash
curl -i 'http://localhost:3113/bookings/page?size=500'
```

这里传了一个过大的分页值。

得到：

【实测】

```text
{"message":"size 不能超过 5","error":"Bad Request","statusCode":400}
```

`page=abc` 也会停在 400：

```bash
curl -i 'http://localhost:3113/bookings/page?page=abc'
```

这里传了不能转成整数的分页值。

【实测】

```text
{"message":"page 必须是正整数","error":"Bad Request","statusCode":400}
```

## 管道挂在哪一层

管道可以挂在四个位置：

| 位置 | 写法 | 作用范围 |
| --- | --- | --- |
| 全局 | `app.useGlobalPipes()` 或 `APP_PIPE` | 所有参数 |
| 控制器 | `@UsePipes()` 放在类上 | 这个控制器的参数 |
| 方法 | `@UsePipes()` 放在方法上 | 这个方法的参数 |
| 参数 | `@Param('id', ParseUUIDPipe)` | 单个参数 |

执行顺序是全局、控制器、方法、参数。
前一个管道的输出会交给后一个管道。

全局管道适合 schema 校验。
参数管道适合一次性转换。
不要把分页规则放进全局管道，否则详情接口也要解析 `page`。

## 和前端解析参数对照

前端也要把 URL 参数从字符串转成数字：

```ts
const params = new URLSearchParams(window.location.search);
const page = Number(params.get('page') ?? '1');
```

这段前端代码只影响当前页面。
用户直接请求后端时，前端的 `Number()` 不会执行。

服务端的 `PaginationPipe` 是同一类转换。
区别是它位于所有客户端都必须经过的入口。
前端可以继续做即时提示，服务端仍然保留最终判断。

## 常见错误

把 `DefaultValuePipe` 放在 `ParseIntPipe` 后面。
默认值还没生效，Parse 管道就先看到了 `undefined`。

自定义管道抛普通 `Error`。
客户端会收到 500。
参数错误应该抛 `BadRequestException`，状态码才是 400。

在管道里查数据库判断存在性。
每个参数会多一次查询。
存在性检查放在服务层。

## 你现在能做什么

`ParseUUIDPipe` 适合单个参数，自定义 `PipeTransform` 可以处理整组 query。
管道能挂在全局、控制器、方法和参数四级。
参数错误抛 `BadRequestException`，整组字段的规则交给 schema。

下一节看请求头。
`@Headers()` 本身不接收管道参数，需要用自定义参数装饰器把它接进管道。

## 参考链接

- [Nest 管道](https://docs.nestjs.com/pipes)：内置 `Parse*Pipe` 和自定义 `PipeTransform`。

<!-- chapter-nav:start -->
---

← [03.12 用 Standard Schema 校验请求](./027-StandardSchema校验.md) · [返回教程目录](./README.md) · [03.14 请求头校验与错误消息](./029-请求头校验与错误消息.md) →
<!-- chapter-nav:end -->
