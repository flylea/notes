# 为什么输入不可信与 Zod 校验

TypeScript 只在编译时检查类型。

HTTP 请求在运行时到达，内容由任何客户端决定。

声明 `input: CreateRoomInput` 不会阻止客户端发送字符串、空对象或多余字段。

JSON 解析器只保证文本能解析为 JSON，不保证它符合你的业务结构。

查询参数更明显，所有值一开始都是字符串。

因此需要在运行时重新检查输入。

## 用一个 Schema 描述输入

Zod Schema 是运行时的值描述。

`meeting-api/src/modules/rooms/dto/create-room.schema.ts`

```ts
import { z } from 'zod';

export const createRoomSchema = z.object({
  name: z.string().min(2).max(100),
  capacity: z.coerce.number().int().min(1).max(500),
  location: z.string().min(2).max(200),
});

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
```

这段 Schema 描述了名称、容量和位置。

`z.coerce.number()` 会把字符串形式的容量转成数字，再检查整数和范围。

`z.infer` 从 Schema 推导 TypeScript 类型，避免手写类型与校验规则不一致。

![原始字符串经过 Schema 转换和校验](../../assets/0312-1-validation-pipeline.svg)

*图 10-1：请求体先进入校验管道，Schema 通过后才得到强类型的输入对象。来源：原教程仓库既有本地示意图。*

## 在 Nest 12 里接入 Standard Schema

入口注册全局校验管道：

```ts
import { StandardSchemaValidationPipe } from '@nestjs/common';

app.useGlobalPipes(new StandardSchemaValidationPipe());
```

这段管道会读取参数装饰器上的 Schema。

控制器在参数中传入它：

```ts
@Post()
create(
  @Body({ schema: createRoomSchema })
  input: CreateRoomInput,
) {
  return this.rooms.create(input);
}
```

上面这段只声明输入 Shape，不写手动的 `if` 检查。

Schema 校验失败时抛出 400，控制器不会收到对象。

合法输入已经完成转换，`capacity` 是数字。

查询参数也用同一套写法：

```ts
export const queryRoomsSchema = z.object({
  status: z.enum(['available', 'maintenance']).optional(),
  minCapacity: z.coerce.number().int().min(0).optional(),
});
```

这段 Schema 允许两个查询字段都省略。

`minCapacity` 存在时会被转成数字。

![请求值来自不可信来源，类型声明不能阻止错误数据](../../assets/0311-1-pipe-transform.svg)

*图 10-2：HTTP 输入经过 JSON 或 URL 解析后仍是普通运行时值，必须在这里完成检查。来源：原教程仓库既有本地示意图。*

## 校验失败时怎样恢复

请求缺少 `name` 时，接口返回 400。

响应会指出 `name` 字段的问题，不会再进入 Service。

调用方修改请求体后重试即可。

如果响应里出现“数字收到了字符串”，检查是否漏了 `z.coerce.number()`。

如果多传字段被接受，确认使用的是 Zod Object 的默认剥离行为，还是在业务上需要 `.strict()`。

不要在控制器里再加一层相同的 `if`。

同一份规则重复实现后，修改 Schema 时很容易漏掉手动判断。

## 本章小结

你现在能用 Zod Schema 描述运行时输入，并通过 `@Body({ schema })` 让 Nest 校验。

TypeScript 类型在运行时已经消失，不能代替 Schema。

非法输入会在进入方法前变成 400，调用方可以按字段错误修正。

下一节把请求头也纳入同样的检查和错误格式。

## 参考链接

- [NestJS Validation](https://docs.nestjs.com/techniques/validation)
- [Zod Documentation](https://zod.dev/)
