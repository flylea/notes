# 03.04 内置Pipe和自定义Pipe

## 第 2 条记录，跳到了第 21 条

预约详情页的链接是 `/bookings/2`。接口把 id 原样返回，前端拿它算“下一条”：`id + 1`。本地测试一直正常，直到有人点开第 2 条，页面跳到了 `/bookings/21`。

后端打印了一下，`@Param('id') id: number` 拿到的值是 `'2'`，字符串加一自然是 `'21'`。把类型改成 number 再重启，结果不变。

原因只有一句：TypeScript 的类型标注在编译后会被整段擦掉，运行时没有“number 类型”这回事，从 URL 里进来的值永远是字符串。

同一个接口还有另一个入口：`GET /bookings?pageSize=100000` 会把整张表拖回来，没有上限，也没有类型检查。两件事指向同一个位置：外部数据进入 handler 之前，需要有人做转换和拦截。Nest 把这个位置抽出来，叫**管道（Pipe）**。

先给定义。管道是一个实现 `PipeTransform` 的类，`transform(value, metadata)` 拿到原始值和参数信息，返回处理后的值，或者抛异常把人拦下。它一次只检查一个参数，站在守卫之后、handler 之前。

守卫回答“你能不能进这个接口”，管道回答“你带来的东西对不对”。拦截器包的是 handler 和返回值，不改参数；过滤器在最后收错误。这几类组件的位置，第 2 章（02.03）那张表画过一遍。

## 类型是写给编译器看的

管道只有一个必须实现的方法：

```ts
transform(value: unknown, metadata: ArgumentMetadata): unknown
```

它一次处理一个参数。`@Param('id')`、`@Query('page')`、`@Body()` 各是一个参数，各自可以挂管道，按声明顺序从左到右执行。返回值会替换原来的参数值；抛异常则请求到此为止，handler 一行都不执行，异常交给异常过滤器。

`@Param('id') id: number` 里的 number 只是给编译器看的。Nest 确实能从参数上读到 `metatype = Number`，但没有任何内置逻辑会因为它是 Number 就自动把字符串转成数字。真正做转换的是你显式挂上去的东西：ParseIntPipe，或者参数装饰器上的 schema。

`ArgumentMetadata` 有四个字段：

| 字段 | 含义 | 容易踩的地方 |
| --- | --- | --- |
| type | body、query、param、custom | 自定义装饰器的参数是 custom，默认不参与校验 |
| metatype | 参数类型的构造函数 | 参数是 interface、泛型或没写类型时是 Object 或 undefined |
| data | 装饰器里的键名 | `@Body()` 不传键名时是 undefined |
| schema | 参数装饰器上挂的 Standard Schema | Nest 12 新增，由内置校验管道读取 |

两个后果值得记牢。

schema 是运行时值，interface 不是。`@Body() dto: CreateBookingInput` 里的类型只活在编译期，metatype 会退化成 Object；写成 `@Body({ schema: createBookingSchema })`，规则以对象形式真实存在，管道取 metadata.schema 时拿得到。

类型用 z.infer 反推，不要再手写第二份。手写 interface 再加手写规则，改一半就会漂移；从 schema 派生类型，规则和类型永远同源，下一节展开。

管道里只应该抛 HttpException 及其子类。抛一个普通 Error，Nest 会把它当成未处理的服务端错误，客户端收到 500，日志里多一条本可以避免的堆栈。

## 单个值：内置 Parse 管道

Nest 自带一组 Parse 管道，常用的是下面这些。它们至今仍是有效 API，适合一次性的单值转换；新项目里这类参数通常直接用 schema 表达，Parse 更像随手的工具，而不是校验的默认入口。

| 管道 | 输入 | 输出或行为 | 备注 |
| --- | --- | --- | --- |
| ParseIntPipe | '42' | 42 | 拒绝 '1.5'、'42abc' |
| ParseFloatPipe | '3.14' | 3.14 | 接受小数和科学计数法 |
| ParseBoolPipe | 'true' | true | 只认 'true' 和 'false' |
| ParseEnumPipe | 'PENDING' | 枚举成员 | 必须传枚举对象 |
| ParseArrayPipe | 'a,b' | ['a','b'] | 分隔符默认逗号 |
| ParseUUIDPipe | UUID 字符串 | 原字符串 | 默认接受 1 到 8、Nil、Max |
| ParseDatePipe | '2026-11-06' | Date | 无时区后缀按 UTC 解析 |
| DefaultValuePipe | undefined | 默认值 | 只补值，不校验 |
| ParseFilePipe | 上传文件 | 校验后的文件 | 文件上传单独讲 |

Parse 管道默认遇到 undefined 会抛错。可选参数有两种写法，语义不同：

```ts
@Query('status', new ParseEnumPipe(BookingStatus, { optional: true }))
status?: BookingStatus
```

`optional: true` 表示没有值就放行，把 undefined 交给 handler。另一种是前置 DefaultValuePipe：

```ts
@Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number
```

它先把 undefined 补成 1，再交给 ParseIntPipe。顺序不能反。反过来 ParseIntPipe 先看到 undefined，直接 400，默认值根本没机会生效。像进门前先填一张默认登记表，再去安检；安检在前，人已经被拦下了，表还没填。

这两种写法都只处理 undefined 和 null。`?page=` 传的是空字符串，既不是 undefined 也不是 null，DefaultValuePipe 不会补值，ParseIntPipe 会报 400。空字符串要不要当“没传”，得在业务上明确。

同样的语义在 schema 里更短：`z.coerce.number().int().min(1).default(1)` 一次写完转换、范围、默认值，也不存在两个管道谁先谁后的顺序问题。Parse 管道的价值是单点、无状态、一眼看懂；要表达一整组规则时，交给 schema。

## 一组参数：自己写分页管道

单个值用内置管道就够了，分页却是一组参数的联合规则：page 默认 1、pageSize 默认 20、都必须是正整数、pageSize 有上限、offset 由前两者算出来。拆成三个 Query，controller 里会出现三行默认值和三处校验，规则还容易改漏。

分页最简单的写法其实是一份 schema。下面手写管道，是为了看清 transform 本身：算 offset、组合多个字段、拿到 ArgumentMetadata，这些超出单份 schema 职责的事情，才需要自定义管道。

先看控制器怎么用：

```ts
@Get('page')
paginate(@Query(PaginationPipe) pagination: Pagination): Pagination {
  return pagination;
}
```

`@Query(PaginationPipe)` 不传字段名，Nest 把整个 query 对象交给管道，管道返回的 Pagination 直接成为 handler 参数。controller 里不再出现 Number(query.page)，分页规则只有一份。

管道本身：

```ts
@Injectable()
export class PaginationPipe implements PipeTransform<Record<string, unknown>, Pagination> {
  transform(query: Record<string, unknown>): Pagination {
    const page = this.toPositiveInt(query.page, 'page', 1);
    const pageSize = this.toPositiveInt(query.pageSize, 'pageSize', 20);
    if (pageSize > 100) {
      throw new BadRequestException('pageSize 不能超过 100');
    }
    return { page, pageSize, offset: (page - 1) * pageSize };
  }

  private toPositiveInt(raw: unknown, field: string, fallback: number): number {
    if (raw === undefined) return fallback;
    if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
      throw new BadRequestException(`${field} 必须是正整数`);
    }
    const value = Number(raw);
    if (value < 1) throw new BadRequestException(`${field} 必须大于 0`);
    return value;
  }
}
```

创建实例并挂到模块上，示例省略其余声明：

```ts
@Module({ controllers: [DemoController], providers: [PaginationPipe] })
export class DemoModule {}
```

![图 03.04-1 查询参数从 HTTP 字符串变成 handler 参数](../../assets/0304-1-pipe-transform.svg)

> **图 03.04-1** 补默认值、转数字、上限检查，任何一步失败都停在 400。

跑三条请求：

```bash
curl -s 'http://localhost:3000/api/demo/page?page=2&pageSize=2' | jq
# 【预期输出】{"data":{"page":2,"pageSize":2,"offset":2}}

curl -s 'http://localhost:3000/api/demo/page?pageSize=500' | jq
# 【预期输出】400，message 是 "pageSize 不能超过 100"

curl -s 'http://localhost:3000/api/demo/page?page=abc' | jq
# 【预期输出】400，message 是 "page 必须是正整数"
```

检查点：`page=2&pageSize=2` 返回的必须是数字，offset 必须是 2；page 为 abc、pageSize 为 0 或 500 都必须是 400，不能是 500。如果 500 被放行，检查上限判断是不是写在了 return 之后。

transform 可以返回 Promise，Nest 会 await 它。但别在热路径的管道里查数据库做存在性校验：每个参数一次查询，延迟会叠加到整个请求上，而且管道抛出的 404 会掩盖真正的业务语义。

## 管道挂在哪一层

- 参数级：`@Query('page', ParseIntPipe)`，只影响这一个参数。
- 方法或控制器级：`@UsePipes(new PaginationPipe())`，影响这一组参数。
- 全局：`{ provide: APP_PIPE, useClass: StandardSchemaValidationPipe }`，或 `app.useGlobalPipes(...)`。

Nest 的解析顺序是参数上声明的管道、方法级、控制器级、全局级。同一个参数可能被多个管道处理，前一个的输出就是后一个的输入。

这个顺序是固定的，不能靠声明位置调整。参数上写了管道，它一定先跑；方法级和控制器级只决定“没写参数管道时补哪一层”，不会插到参数管道前面。

方法级管道会把同一个实例应用到该方法的所有参数上，包括 body、query 和 param。它适合“这一组参数用同一套规则”的场景，不适合只处理某一个字段的逻辑。

所以不要在两处重复注册同一个校验管道。schema 会被解析两遍，浪费一次 parse，错误也容易出现两份。

全局管道适合所有接口都要的规则，比如 schema 校验；参数级适合一次性的转换。别把分页这种只属于列表接口的规则塞进全局管道，否则详情接口也要跟着解析一遍 page。

优先用 `APP_PIPE` 加 `useClass`，不用 `app.useGlobalPipes(new X())`。前者能注入依赖，后者拿不到容器里的 Provider。

全局注册长这样：

```ts
// src/app.module.ts
providers: [
  { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
],
```

注册完，所有带 schema 的参数都会走同一套校验；没有 schema 的参数原样通过，不会报“缺少规则”。

## 生产里会踩的坑

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| id 是 '2' 不是 2 | 没挂管道，TS 类型不参与运行时 | 加 ParseIntPipe，或 schema 转换 |
| 可选参数不传就 400 | Parse 默认拒绝 undefined | 加 optional，或前置 DefaultValuePipe |
| 默认值不生效 | DefaultValuePipe 放在了 Parse 后面 | 顺序改成 default 再 parse |
| ?page= 没走默认值 | 空字符串不是 undefined | 在管道里显式处理空串 |
| 数组元素没被校验 | 只校验了数组外壳 | 元素规则写全，如 z.array(z.uuid()) |
| UUID v7 被拒 | 写死了 version 4 | 去掉 version，或按实际版本传 |
| 自定义管道抛错返回 500 | 抛了普通 Error | 改抛 BadRequestException |
| 全局管道注入不到 ConfigService | 用了 useGlobalPipes(new X()) | 改成 APP_PIPE 加 useClass |

还有三条边界，等出问题再补成本会更高。

pageSize 上限是安全边界。没有上限的 pageSize 会让一次查询拖回几十万行，既是性能问题，也是 DoS 入口。默认值、上限、最大页码在管道里一次做完。

排序字段必须白名单。`?sort=createdAt` 如果直接拼进 ORDER BY 就是注入点。用 ParseEnumPipe 限定可选字段，再映射到真实列名。

跨字段规则不该塞进参数管道。开始时间早于结束时间、优惠券和订单金额匹配这类规则，放在 schema 的 refine 或领域服务里；管道只做单参数、单对象的格式和范围校验。

单个参数和分页对象都收口了，但 POST body 是一整个嵌套对象：字段之间有依赖，数组元素还要逐个校验。下一节把 schema 和 body 接上，处理剥键、嵌套对象和错误消息路径。


<!-- chapter-nav:start -->
---

← [03.03 RxJS和Interceptor](03-RxJS和Interceptor.md) · [本章目录](README.md) · [03.05 如何用StandardSchema校验post请求参数](05-如何用StandardSchema校验post请求参数.md) →
<!-- chapter-nav:end -->
