# Serialization 与输出 Schema

会议室记录里可能有内部状态、创建时间和维护人员。

列表接口只需要返回名称、容量和状态。

直接把数据库对象交给控制器，字段会随着模型增加自动暴露。

输入校验管“允许传什么”。

输出序列化管“允许返回什么”。

两者都通过一份明确的 Schema 在边界上过滤字段。

## 先写响应 Schema

`meeting-api/src/modules/rooms/dto/room-response.schema.ts`

```ts
import { z } from 'zod';

export const roomResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  capacity: z.number(),
  status: z.enum(['available', 'maintenance']),
});
```

这段 Schema 只保留四个对外字段。

Zod Object 默认会剥离不在 Schema 里的键，因此内部字段不会出现在响应里。

## 在 Nest 12 里启用输出校验

在入口注册 `StandardSchemaSerializerInterceptor`：

```ts
import {
  StandardSchemaSerializerInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

app.useGlobalInterceptors(
  new StandardSchemaSerializerInterceptor(app.get(Reflector)),
);
```

这段拦截器会读取每个路由上的输出 Schema。

控制器用 `@SerializeOptions()` 指定它：

```ts
@Get(':id')
@SerializeOptions({ schema: roomResponseSchema })
findOne(@Param('id') id: string) {
  return this.rooms.findOne(id);
}
```

上面的返回对象会先按 Schema 检查，再写入响应。

如果 Service 返回了 `internalNote`，它不会出现在客户端看到的结果里。

![输出拦截器位于响应离开控制器之后的路径上](../../assets/0309-1-interceptor-onion.svg)

*图 12-1：输出序列化是拦截器后半段的工作，输入校验发生在相反方向。来源：原教程仓库既有本地示意图。*

![统一外壳与字段白名单分别处理包装和内容](../../assets/0310-1-response-envelope.svg)

*图 12-2：响应 Schema 决定字段，响应拦截器决定是否把数据放进 `data`。来源：原教程仓库既有本地示意图。*

## 出错时不要让内部细节泄漏

Schema 中某个必填字段缺失时，序列化会失败。

这时不应把完整内部对象返回给客户端。

开启全局异常过滤器后，客户端收到 500，服务端日志保留具体错误。

恢复方法是修正 Service 返回值或 Schema，不要在错误响应里附上原始对象。

序列化 Schema 也不必每次重新写一遍。

把它放在 DTO 文件，列表和详情共用同一个字段白名单。

## 本章小结

你现在能用输出 Schema 限制响应字段。

输入 Schema 和输出 Schema 分别控制请求与响应的边界。

下一节把普通成功响应统一包装成 `{ data }`。

## 参考链接

- [NestJS Serialization](https://docs.nestjs.com/techniques/serialization)
- [Zod Documentation](https://zod.dev/)
