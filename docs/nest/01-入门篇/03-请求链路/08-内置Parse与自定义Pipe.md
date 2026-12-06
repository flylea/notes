# 03.08 内置 Parse 与自定义 Pipe

schema 能处理大多数 body 和 query 校验。还有两类情况需要管道：单个值的一次性转换，以及 schema 无法表达的联合规则。

管道是一个实现 `PipeTransform` 的类：


```ts
export interface PipeTransform<T = unknown, R = unknown> {
  transform(value: T, metadata: ArgumentMetadata): R;
}
```

它拿到原始值和参数信息，返回处理后的值，或者抛异常。

![图 03.08-1 内置 Parse 管道和自定义管道分别处理单值与联合规则](../../assets/0308-2-parse-custom-pipe.svg)

> **图 03.08-1** `ParseIntPipe` 只负责把一个字符串转成数字；需要跨字段判断或自定义错误码时，再写 `PipeTransform`。

## 单个值：内置 Parse 管道


```ts
@Get(':id')
findOne(@Param('id', ParseUUIDPipe) id: string) {
  return this.bookings.findOne(id);
}
```

这个参数管道只处理 `id` 一个值。请求 `/bookings/not-a-uuid` 时，`ParseUUIDPipe` 在进入 handler 前就返回 400；合法 UUID 则原样传给 `findOne()`。它不做数据库查询，也不判断这条预订是否存在。

`ParseUUIDPipe` 检查字符串是不是 UUID，不是就返回 400。常用管道还有：

| 管道 | 作用 |
| --- | --- |
| `ParseIntPipe` | 转成整数 |
| `ParseBoolPipe` | 转成布尔值 |
| `ParseEnumPipe` | 检查枚举成员 |
| `ParseUUIDPipe` | 检查 UUID |
| `ParseDatePipe` | 转成日期 |
| `DefaultValuePipe` | 补默认值 |

这些管道适合单点、无状态的转换。要表达一整组字段的规则时，schema 更清楚。

## 一组参数：自定义管道

分页要一起算默认值、上限和 `offset`：


```ts
@Injectable()
export class PaginationPipe implements PipeTransform {
  transform(query: Record<string, unknown>): Pagination {
    const page = this.toPositiveInt(query.page, 'page', 1);
    const size = this.toPositiveInt(query.size, 'size', 20);

    if (size > 100) {
      throw new BadRequestException('size 不能超过 100');
    }

    return { page, size, offset: (page - 1) * size };
  }

  private toPositiveInt(value: unknown, field: string, fallback: number) {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^\d+$/.test(value)) {
      throw new BadRequestException(`${field} 必须是正整数`);
    }
    return Number(value);
  }
}
```

这个管道处理的是整组查询参数。`toPositiveInt` 把字符串转成数字，缺省时补默认值；`size > 100` 直接抛 400。它没有查数据库，也没有判断当前用户能不能看这一页，那些属于服务层。管道只把“参数是否合法”这件事做完。

控制器：


```ts
@Get('page')
paginate(@Query(PaginationPipe) query: Pagination) {
  return query;
}
```

`@Query(PaginationPipe)` 把整个查询对象交给管道，而不是只处理一个字段。管道先补默认值，再检查 `page`、`size` 是不是正整数，最后算出 `offset`。控制器拿到的是已经整理好的 `Pagination`，不用再写一遍 `Number()` 和边界判断。

请求 `?page=2&size=2`，返回 `{ page: 2, size: 2, offset: 2 }`。`size=500` 返回 400。

## 挂在哪个层级

- 参数级：`@Param('id', ParseUUIDPipe)`，只影响一个参数
- 方法或控制器级：`@UsePipes(...)`，影响一组参数
- 全局级：`APP_PIPE`，影响所有参数

Nest 的执行顺序是全局、控制器、方法、参数。同一个参数有多个管道时，前一个的输出是后一个的输入。

全局管道适合 schema 校验，参数级管道适合一次性转换。不要把分页规则塞进全局管道，否则详情接口也要解析 `page`。

优先用 `APP_PIPE` 加 `useClass`，不要用 `app.useGlobalPipes(new X())`。前者能注入依赖，后者拿不到容器里的 Provider。

## 常见错误

`DefaultValuePipe` 放在 `ParseIntPipe` 后面，默认值还没生效就被 Parse 拦住了。顺序要反过来。

自定义管道抛普通 `Error`，客户端收到 500。抛 `BadRequestException`，才会变成 400。

管道里查数据库做存在性校验，会让每个参数多一次查询。跨表判断放服务层。

## 你现在能做什么

- 用内置 Parse 管道处理单个值
- 写一个自定义管道处理一组参数
- 说清管道在全局、控制器、方法和参数上的执行顺序
- 判断什么时候用 schema，什么时候用管道

下一节看请求头和错误消息怎么校验，以及错误文案应该由谁负责。

<!-- chapter-nav:start -->
---

← [03.07 用 Standard Schema 校验请求](07-StandardSchema校验.md) · [返回教程目录](../../README.md) · [03.09 请求头校验与错误消息](09-请求头校验与错误消息.md) →
<!-- chapter-nav:end -->
