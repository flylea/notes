# Pipe 基础与自定义 Pipe

URL 里的 `capacity=8` 到达 Node.js 时是字符串 `"8"`。

路径参数也是一样，`/rooms/12` 里的 `12` 不是数字。

直接在 Service 里做加法或比较，字符串会按 JavaScript 规则参与运算。

管道位于守卫之后、控制器之前。

它接收原始参数，完成转换或校验，再把结果交给方法。

失败时它抛出异常，方法不会执行。

## 使用内置解析管道

路径参数需要 UUID 时，使用 `ParseUUIDPipe`：

```ts
@Get(':id')
findOne(@Param('id', ParseUUIDPipe) id: string) {
  return this.rooms.findOne(id);
}
```

上面这段在方法执行前校验 UUID。

请求 `/rooms/not-a-uuid` 会得到 400，控制器不会拿到非法值。

数字参数可以使用 `ParseIntPipe`。

它只接受十进制整数，不接受带小数的字符串。

管道不会查询数据库，也不会判断会议室存在与否。

![内部转换发生在控制器调用之前](../../assets/0311-1-pipe-transform.svg)

*图 9-1：原始参数先经过 Pipe，合法值才进入处理器；非法值转为 400。来源：原教程仓库既有本地示意图。*

## 写一个只接受固定值的 Pipe

会议室状态只允许 `available` 和 `maintenance`。

写一个自定义 Pipe：

```ts
import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';

const statuses = ['available', 'maintenance'] as const;

@Injectable()
export class RoomStatusPipe implements PipeTransform {
  transform(value: unknown): 'available' | 'maintenance' {
    if (
      typeof value !== 'string' ||
      !statuses.includes(value as (typeof statuses)[number])
    ) {
      throw new BadRequestException(
        'status 只能是 available 或 maintenance',
      );
    }

    return value as 'available' | 'maintenance';
  }
}
```

这段代码只做一件事：检查字符串是否在允许列表中。

合法时返回同一个值，非法时抛出 400。

在控制器里写 `@Query('status', RoomStatusPipe)`。

没有传 `status` 时查询值是 `undefined`，会被这个 Pipe 拒绝。

如果筛选参数可选，可以让调用方不挂这个 Pipe，或让 Pipe 接受 `undefined`。

![单值参数用 Parse，多个查询字段用自定义 Pipe 或 Schema](../../assets/0313-1-parse-custom-pipe.svg)

*图 9-2：路径或单个查询字段可用 Parse 或专用 Pipe；整组查询参数交给 Schema 更整齐。来源：原教程仓库既有本地示意图。*

## 失败路径与恢复

请求 `?status=broken` 时，Pipe 抛出 400。

响应消息包含允许值，调用方可以据此修正。

如果 Pipe 只检查不返回，控制器拿到的是 `undefined`。

确保 `transform()` 返回转换后的值。

如果 Pipe 被注册为全局，它会作用于所有参数。

普通字符串字段也要被它检查，因此全局 Pipe 更适合通用校验，不适合只属于某个字段的枚举。

一个字段一个 Pipe，容易在控制器上堆很长。

一组字段共享规则时，把校验交给下一节的 Zod Schema。

## 本章小结

你现在能用内置 Parse 管道转换路径参数，也能写只接受固定值的自定义 Pipe。

Pipe 在方法前运行，失败时返回 400，方法不会收到非法值。

下一节处理整个 JSON 请求体和查询串，用一个 Schema 表达字段之间的关系。

## 参考链接

- [NestJS Pipes](https://docs.nestjs.com/pipes)
