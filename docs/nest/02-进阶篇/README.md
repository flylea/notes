# 进阶篇：让会议室 API 变成可维护的 NestJS 应用

入门篇的会议室接口已经能运行，也完成了内存版登录、Token 和受保护接口的最小流程。

接下来会出现新的问题：多个模块怎样共享对象，配置从哪里来，一次请求怎样经过认证和校验，错误怎样统一返回，实时连接怎样接入。

这一篇继续使用同一个 `meeting-api`。

数据仍先放在内存里，重点是理解 NestJS 的组织方式和请求处理机制。

第一次遇到 ConfigModule、Cookie、Session、JWT、Helmet、OpenAPI、WebSocket 等陌生概念时，章节会先说明它在会议室项目里的位置，再给最小示例。

## 学习顺序

### 模块与配置

1. [共享模块、exports、再导出与 Global](./01-模块与配置/01-共享模块、exports、再导出与Global.md)
2. [Provider 的四种配方与异步 Provider](./01-模块与配置/02-Provider的四种配方与异步Provider.md)
3. [动态模块](./01-模块与配置/03-动态模块.md)
4. [配置管理与启动校验](./01-模块与配置/04-配置管理与启动校验.md)
5. [注入作用域与可选依赖](./01-模块与配置/05-注入作用域与可选依赖.md)
6. [生命周期钩子](./01-模块与配置/06-生命周期钩子.md)
7. [循环依赖与模块解耦](./01-模块与配置/07-循环依赖与模块解耦.md)
8. [全局前缀与 API 版本控制](./01-模块与配置/08-全局前缀与API版本控制.md)
9. [RouterModule 与自动路由（选读）](./01-模块与配置/09-RouterModule与自动路由（选读）.md)

这一组解决“对象属于谁、谁能用、什么时候创建和销毁”。

### AOP 与请求处理管线

1. [AOP 是什么与请求生命周期总览](./02-AOP与请求处理管线/01-AOP是什么与请求生命周期总览.md)
2. [装饰器组合、元数据与 Reflector](./02-AOP与请求处理管线/02-装饰器组合、元数据与Reflector.md)
3. [ArgumentsHost 与 ExecutionContext](./02-AOP与请求处理管线/03-ArgumentsHost与ExecutionContext.md)
4. [Middleware](./02-AOP与请求处理管线/04-Middleware.md)
5. [Guard 守卫](./02-AOP与请求处理管线/05-Guard守卫.md)
6. [自定义参数装饰器](./02-AOP与请求处理管线/06-自定义参数装饰器.md)
7. [RxJS 与 Interceptor](./02-AOP与请求处理管线/07-RxJS与Interceptor.md)
8. [请求超时与取消](./02-AOP与请求处理管线/08-请求超时与取消.md)

这一组沿着一条创建预订的请求，解释每个组件在什么时候执行、能改变什么，以及失败后由谁处理。

### 输入输出与错误处理

1. [Pipe 基础与自定义 Pipe](./03-输入输出与错误处理/01-Pipe基础与自定义Pipe.md)
2. [为什么输入不可信与 Zod 校验](./03-输入输出与错误处理/02-为什么输入不可信与Zod校验.md)
3. [请求头校验与错误消息](./03-输入输出与错误处理/03-请求头校验与错误消息.md)
4. [Serialization 与输出 Schema](./03-输入输出与错误处理/04-Serialization与输出Schema.md)
5. [统一成功响应](./03-输入输出与错误处理/05-统一成功响应.md)
6. [异常与 ExceptionFilter](./03-输入输出与错误处理/06-异常与ExceptionFilter.md)
7. [异常过滤器作用域与业务错误码](./03-输入输出与错误处理/07-异常过滤器作用域与业务错误码.md)

这一组把输入校验、输出形状和错误响应放到同一条请求链上处理。

### 认证、授权与 Web 安全

1. [Cookies 与签名 Cookie](./04-认证、授权与Web安全/01-Cookies与签名Cookie.md)
2. [Session 与会话存储](./04-认证、授权与Web安全/02-Session与会话存储.md)
3. [HTTP 认证：会话、JWT 与 Bearer](./04-认证、授权与Web安全/03-HTTP认证：会话、JWT与Bearer.md)
4. [邮箱验证、重置密码与会话管理](./04-认证、授权与Web安全/04-邮箱验证、重置密码与会话管理.md)
5. [认证扩展：OAuth、Passkey、Magic Link、两步验证与 API Key](./04-认证、授权与Web安全/05-认证扩展：OAuth、Passkey、MagicLink、两步验证与APIKey.md)
6. [授权基础：角色、策略与资源归属](./04-认证、授权与Web安全/06-授权基础：角色、策略与资源归属.md)
7. [Helmet 与安全响应头](./04-认证、授权与Web安全/07-Helmet与安全响应头.md)
8. [CORS](./04-认证、授权与Web安全/08-CORS.md)
9. [CSRF 与 Cookie](./04-认证、授权与Web安全/09-CSRF与Cookie.md)
10. [限流](./04-认证、授权与Web安全/10-限流.md)

登录和令牌的第一条可运行流程已经在入门篇第 13 章完成，这一组把认证、授权和浏览器安全边界讲清楚。

### 日志、文档与实时通道

1. [日志与请求追踪](./05-日志、文档与实时通道/01-日志与请求追踪.md)
2. [AsyncLocalStorage 与请求上下文](./05-日志、文档与实时通道/02-AsyncLocalStorage与请求上下文.md)
3. [自定义 Logger 与 Winston 集成](./05-日志、文档与实时通道/03-自定义Logger与Winston集成.md)
4. [OpenAPI 基本接入与 Standard Schema](./05-日志、文档与实时通道/04-OpenAPI基本接入与StandardSchema.md)
5. [OpenAPI 类型、参数、响应与操作](./05-日志、文档与实时通道/05-OpenAPI类型、参数、响应与操作.md)
6. [OpenAPI 安全认证、装饰器与 CLI 插件](./05-日志、文档与实时通道/06-OpenAPI安全认证、装饰器与CLI插件.md)
7. [流式响应、客户端断开与背压](./05-日志、文档与实时通道/07-流式响应、客户端断开与背压.md)
8. [WebSocketGateway 基础](./05-日志、文档与实时通道/08-WebSocketGateway基础.md)
9. [WebSocket 的 Filter、Pipe、Guard 与 Interceptor](./05-日志、文档与实时通道/09-WebSocket的Filter、Pipe、Guard与Interceptor.md)
10. [WebSocketAdapter：Socket.IO、ws 与 RedisAdapter](./05-日志、文档与实时通道/10-WebSocketAdapter：Socket.IO、ws与RedisAdapter.md)
11. [MVC 与视图渲染（选读）](./05-日志、文档与实时通道/11-MVC与视图渲染（选读）.md)

这一组把已经学过的组件放进日志、文档和实时连接里，观察它们在不同通信方式里怎样复用。

读完进阶篇后，进入 [深入篇](../03-深入篇/README.md)。
