# 第 44 章 综合走查：会议室 API 一条请求的完整路径

这一章不再新增语法，而是把前面 43 章串成一条真实请求的完整路径。目标是从客户端发出一个“创建预订”的请求开始，逐段观察 NestJS 内部发生了什么，以及每一层失败时应该回到哪一章。

## 请求从客户端发出

客户端调用：

```http
POST /api/v1/bookings HTTP/1.1
Host: localhost:3000
Content-Type: application/json
Authorization: Bearer <access-token>
X-Request-Id: demo-request-1

{"roomId":"550e8400-e29b-41d4-a716-446655440000","startAt":"2026-12-25T09:00:00.000Z","endAt":"2026-12-25T10:00:00.000Z","remark":"周会"}
```

请求进入 Node.js 的 `http.Server`，再经 `NodeAdapter` 交给 Nest。Nest 已经完成了 `main.ts` 里的全局配置：全局前缀 `/api`、版本 `v1`、Zod 校验管道、响应拦截器、异常过滤器和日志中间件。

## 第一站：中间件

请求先进入 Middleware。这里做三件事情：为请求生成或复用 `X-Request-Id`，记录开始时间，把请求 ID 放进 `AsyncLocalStorage`。

中间件不判断登录，也不读取请求体里的业务字段。它运行在路由处理之外，适合做请求标识、日志上下文和响应头设置。

如果中间件里抛异常，后面的 Guard、Pipe、Controller 都不会执行，只有全局异常过滤器能接住它。

## 第二站：Guard

路由匹配后进入 Guard。登录守卫从 `Authorization` 头解析令牌，得到当前用户并存到请求上下文；角色守卫再读取路由上的角色元数据，判断当前用户是否有权创建预订。

没有令牌返回 401，令牌有效但角色不够返回 403。Guard 放行后才会进入参数校验；所以看到字段校验错误时，说明认证与授权已经通过。

## 第三站：Pipe

`@Body()` 上的 `StandardSchemaValidationPipe` 把原始 JSON 交给 Zod Schema：

```ts
const createBookingSchema = z.object({
  roomId: z.uuid(),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  remark: z.string().trim().max(100).optional(),
});
```

校验失败抛出 400，异常过滤器把字段路径和消息整理成统一的错误体。转换与默认值在这一层完成，Controller 收到的已经是可信的内部类型。

## 第四站：Interceptor 进入

拦截器在 Controller 之前运行。这里记录开始时间、把 requestId 写入日志上下文，并决定是否对响应做统一包装。

拦截器不负责业务规则，也不应该修改请求体。它的职责是跨多个接口的横切逻辑，例如统一响应、耗时统计和缓存。

## 第五站：Controller 与 Service

Controller 只做适配：

```ts
@Post()
create(@Body() body: CreateBookingDto, @CurrentUser() user: CurrentUser) {
  return this.bookings.create(user.id, body);
}
```

Service 执行业务规则：检查会议室是否存在、时间是否合法、同一会议室同一时段是否已有预订、是否允许并发创建。数据库的唯一约束或隔离级别负责最后一道并发保护，业务层不能只靠“先查再插”。

成功后 Service 返回预订对象，Controller 不直接拼响应外壳。

## 第六站：Interceptor 返回

正常返回时，响应拦截器如果启用统一响应，会把业务数据包装成：

```json
{ "data": { "id": "...", "roomId": "...", "status": "pending" } }
```

返回 `204`、`StreamableFile`、SSE 或已经发送的响应不会被再次包装。序列化拦截器如果在响应拦截器内侧，先按输出 Schema 裁剪字段，再生成外壳，避免泄露内部字段。

## 异常路径

任何一层抛出异常，都会沿调用链向外冒泡到异常过滤器：

- 400：Pipe 校验失败、请求体 JSON 格式错误。
- 401：没有令牌或令牌无效。
- 403：已登录但资源权限不足。
- 404：会议室或预订不存在，或按隐藏资源策略返回 404。
- 409：同一会议室同一时段重复预订，或幂等键冲突。
- 500：未预期的数据库或第三方服务异常。

异常过滤器统一输出 `statusCode`、`message`、`error`、`code`、`requestId`；生产环境不返回堆栈和数据库约束原文。

## 日志与观测

每个关键阶段都带上同一个 requestId：进入中间件、Guard 结果、Service 关键分支、异常过滤器输出。日志只记录必要元数据，不记录密码、访问令牌、身份证号等敏感信息。

当请求耗时异常时，可以沿 requestId 在日志中重建完整路径；当请求失败时，可以根据错误码定位到对应章节。

## 回到项目文件

对照会议室项目检查这些文件：

- `apps/nest_example/src/main.ts`：全局前缀、版本、管道、过滤器、拦截器、CORS。
- `src/common/middleware/request-id.middleware.ts`：请求标识与请求上下文。
- `src/common/guards/`：登录与角色守卫。
- `src/modules/bookings/`：Controller、Service、Schema 与 Policy。
- `src/common/filters/all-exceptions.filter.ts`：错误响应形状。

一条请求走完这里，你就把路由、依赖注入、Guard、Pipe、Interceptor、异常过滤器和日志连接成了一个整体。下一章进入 NestJS 进阶与工程化，处理外部服务、实时通信、事件和工程工具。

## 本章小结

NestJS 的一次请求按固定顺序经过 Adapter、中间件、Guard、Interceptor、Pipe、Controller、Service 和异常出口。每一层只负责自己的关注点：Controller 适配 HTTP，Service 承载业务，Pipe 管输入，Guard 管准入，Interceptor 管横切行为，Filter 管错误出口。能在正确的层写代码，比记住装饰器名字更重要。

## 参考链接

- [NestJS 请求生命周期](https://docs.nestjs.com/faq/request-lifecycle)
- [NestJS 控制器](https://docs.nestjs.com/controllers)
- [NestJS 模块](https://docs.nestjs.com/modules)

---

← [第 43 章 平台无关、独立应用上下文与 HTTP Adapter](../06-日志文档与平台/43-平台无关独立应用上下文与HTTPAdapter.md) · [返回教程目录](../../README.md) · [第 45 章 外部 HTTP 调用：HttpClientModule 与第三方接口封装](../../02-NestJS进阶与工程化/01-外部通信/45-外部HTTP调用.md) →
