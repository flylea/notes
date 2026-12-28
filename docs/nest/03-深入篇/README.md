# 深入篇：拆开 NestJS 的类型、装饰器和依赖注入

入门篇和进阶篇已经写出能运行的会议室 API，也解释了模块、守卫、管道和拦截器各自负责什么。

这一篇回答更底层的问题：`@Controller()` 写下的一段信息去了哪里，`RoomsService` 的构造器参数为什么能自动注入，请求到达时各层按什么顺序读取这些信息。

示例继续使用会议室项目里的 `RoomsController`、`RoomsService`、`RoomsModule` 和 `RequestWithId`。

这一篇不引入新的业务功能，只拆开前面已经会用的写法。

## 学习顺序

1. [TypeScript 类、接口与运行时类型擦除](./01-TypeScript类、接口与运行时类型擦除.md)
2. [TypeScript 装饰器的执行时机与签名](./02-TypeScript装饰器的执行时机与签名.md)
3. [元数据与 reflect-metadata](./03-元数据与reflect-metadata.md)
4. [emitDecoratorMetadata 与 design 类型元数据](./04-emitDecoratorMetadata与design类型元数据.md)
5. [反射：手写最小依赖注入容器](./05-反射：手写最小依赖注入容器.md)
6. [Nest 启动过程：模块扫描、路由表与依赖图](./06-Nest启动过程：模块扫描、路由表与依赖图.md)
7. [Provider 解析与 token：容器怎样选择依赖](./07-Provider解析与token：容器怎样选择依赖.md)
8. [请求处理内部：Middleware、Guard、Interceptor、Pipe 与 Filter](./08-请求处理内部：Middleware、Guard、Interceptor、Pipe与Filter.md)
9. [作用域与生命周期内部：单例缓存与请求子树](./09-作用域与生命周期内部：单例缓存与请求子树.md)
10. [循环依赖与延迟解析内部](./10-循环依赖与延迟解析内部.md)
11. [自定义装饰器与元数据设计](./11-自定义装饰器与元数据设计.md)
12. [ModuleRef、DiscoveryService 与懒加载](./12-ModuleRef、DiscoveryService与懒加载.md)
13. [平台无关、独立应用上下文与 HTTPAdapter](./13-平台无关、独立应用上下文与HTTPAdapter.md)
14. [完整追踪：从装饰器到一次 Controller 调用](./14-完整追踪：从装饰器到一次Controller调用.md)

前四章对照 TypeScript 官方手册和 5.0/5.2 发布说明，准备类型、旧版与标准装饰器、元数据的知识。

第 5 章手写最小容器，第 6 到 10 章对照 Nest 的启动、解析、管线和作用域，第 11 到 14 章看扩展点和完整调用路径。

## 这篇和后面几篇的关系

深入篇不要求顺序记忆内部类名，只要求读完能顺着一条请求解释每一步发生了什么。

排查启动失败时回到第 6 章和第 7 章，排查请求在某层被拒绝时回到第 8 章和第 14 章。

读完这一篇，回到 [进阶篇](../02-进阶篇/README.md) 对照请求处理章节，再进入 [实战篇](../04-实战篇/README.md) 用独立项目练习数据库、认证、缓存、文件、实时通信和部署。

## 常见问题

示例里的 `src/dev/` 练习文件只用于观察行为，验证完可以删除，不影响会议室应用的启动。

如果在自己的项目里遇到依赖解析错误，先按第 1 章和第 4 章检查 token 与元数据，再按第 7 章检查模块可见性。
