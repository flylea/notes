# 03.06 为什么 URL 和 JSON 里的值不可信

预约详情页的链接是 `/bookings/2`。前端拿返回的 `id` 算“下一条”：`id + 1`。本地测试正常，直到有人点开第 2 条，页面跳到了 `/bookings/21`。

后端打印了一下：


```ts
@Get(':id')
findOne(@Param('id') id: number) {
  console.log(typeof id); // string
  return { id };
}
```

`@Param('id') id: number` 看起来是数字，运行时却是字符串 `'2'`。`'2' + 1` 得到 `'21'`。

原因只有一句：TypeScript 的类型标注在编译后会被擦掉，运行时没有“number 类型”这回事。

![图 03.06-1 查询参数从字符串转成 handler 参数](../../assets/0307-1-pipe-transform.svg)

> **图 03.06-1** 原始 URL 里的值都是字符串，管道补默认值、转数字并检查范围；失败时停在 400。

## 类型只在编译时存在

下面两段声明，编译后都只剩空壳：


```ts
type CreateBookingInput = {
  roomId: string;
  remark: string;
};

interface CreateBookingInput2 {
  roomId: string;
  remark: string;
}
```

运行时拿到 `{ roomId: 'room_101', remark: '', isAdmin: true }`，完全符合这两个声明，因为声明已经不存在了。

所以外部数据进入 handler 之前，需要有人在运行时检查。Nest 把这个位置叫管道（Pipe）。

## 管道做什么

管道只做两件事：转换和校验。

- 把 `'2'` 转成 `2`
- 确认 `remark` 至少有 2 个字符
- 剥掉未声明字段
- 检查时间格式是否合法

它在守卫之后、handler 之前执行。守卫回答“你能不能进”，管道回答“你带来的数据对不对”。

## 为什么不能把转换散在业务里

在 controller 里写 `Number(id)`，在 service 里再写一次，在定时任务里又写一次，规则很快会漂移。分页上限、时间格式、邮箱格式也会出现多个版本。

把转换和校验集中到管道或 schema，入口只有一份规则。换校验库、改错误消息、加字段，都只改一个地方。

## 常见错误

以为写了 `id: number` 就会自动转换。不会。TypeScript 类型不参与运行时。

以为 `@Body() body: SomeInterface` 会校验 JSON。不会。interface 编译后不存在。

在服务层做入口校验，定时任务和消息消费者也会绕过。入口校验放在请求边界。

## 你现在能做什么

- 说清 TypeScript 类型为什么拦不住请求数据
- 判断哪些值需要运行时转换和校验
- 知道管道在请求链路里的位置
- 不再把类型标注当成校验规则

下一节用一份 schema 校验整套 body 和 query，让规则和类型来自同一处。

<!-- chapter-nav:start -->
---

← [03.05 统一成功响应](05-统一成功响应.md) · [返回教程目录](../../README.md) · [03.07 用 Standard Schema 校验请求](07-StandardSchema校验.md) →
<!-- chapter-nav:end -->
