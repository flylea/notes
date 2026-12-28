# NestJS 会议室 API 教程

这是一套从零开始写 NestJS 后端服务的教程。

前三篇持续演进同一个项目 `meeting-api`，先让内存版会议室接口跑起来，再补模块、认证和框架内部机制。

实战篇用会议室预订、账号与认证、短链接、文件与媒体、即时聊天室、在线考试和部署运维七条项目线，把前面的能力放回完整工程里使用。

教程按“01-入门篇 → 02-进阶篇 → 03-深入篇 → 04-实战篇”组织。

入门篇先回答“什么是 NestJS”，补齐后端基础概念，再逐层写出 HTTP 接口和会议室 CRUD。

进阶篇解释模块、依赖注入、AOP、请求处理管线、认证授权、日志、文档和实时通道。

深入篇回到 TypeScript 装饰器、元数据、反射和依赖注入容器，解释框架内部怎样把这些对象连起来。

实战篇从会议室预订系统等项目出发，覆盖 PostgreSQL、Prisma、队列、邮件、文件、可观测性和上线。

## 版本基线

基线日期为 **2026-12-25**。

| 组件 | 版本或选型 |
| --- | --- |
| NestJS | 12.7.6 |
| Nest CLI | 12.1.0 |
| Node.js | 26 LTS |
| 包管理器 | pnpm 12.28.0 |
| TypeScript | 6.0.x，ESM，`strict` |
| HTTP 适配器 | `NodeAdapter`，来自 `@nestjs/platform-node` 12.7.6 |
| 输入校验 | Zod 4 + Schema + `StandardSchemaValidationPipe` |
| 数据库 | PostgreSQL 17 |
| ORM | Prisma 8.0.1 + `@prisma/orm-postgres` 8.0.1 |
| 认证与授权 | `@nestjs/authentication` 1.1.0 + `@nestjs/authorization` 1.0.0 |
| 缓存与任务 | Redis 8、ioredis 6、BullMQ |
| 容器与部署 | Docker Engine 29、Compose v2、Nginx、Ubuntu 24.04 LTS |

主线采用模块化单体。

教程不引入第二套数据库、GraphQL、微服务消息中间件或 AI 功能。

## 开始之前

开始前只需要能读懂 TypeScript 的类、接口、模块导入和基本终端命令。

不熟悉终端时，先查 [Shell 基本语法](../shell/02-基本语法.md) 和 [Shell 变量与 PATH](../shell/05-变量.md)。

遇到目录和路径时，查 [Linux 文件系统与目录结构](../linux/08-文件系统与目录结构.md)。

不熟悉 TypeScript 时，按需查 [基础类型](../typescript/03-基础类型.md)、[Class 类型](../typescript/08-Class类型.md)、[模块系统](../typescript/22-模块系统.md) 和 [TypeScript 装饰器](../typescript/24-装饰器.md)。

不需要先学完 Linux、Shell、Docker、SQL 或 ORM。

教程第一次用到这些知识时，只说明当前操作为什么需要它、命令做什么、成功后看到什么，再链接同级教程。

读完对应小节就回到 Nest，不需要先学完整门前置课程。

## 学习路线

### 入门篇

先建立 NestJS 的整体认识，再用一个内存会议室项目完成第一条可验证的业务闭环。

[进入入门篇](./01-入门篇/README.md)

读者会依次完成：

1. 认识 NestJS，补齐 HTTP、DTO、ORM、MVC 与认证等后端基础。
2. 创建项目，写出 Controller、路由和请求参数。
3. 用 Service、Module 和依赖注入整理代码。
4. 用 Guard、Pipe、Interceptor 和 ExceptionFilter 处理权限、校验、耗时与错误。
5. 完成内存会议室 CRUD，再接入注册、登录、Token 和受保护接口。

这一篇不依赖数据库、Docker 或 ORM。

### 进阶篇

同一套会议室 API 开始长出多个模块，请求也要经过认证、校验、日志和异常处理。

[进入进阶篇](./02-进阶篇/README.md)

这一篇分为五组：

1. 模块、Provider、配置、生命周期与版本控制。
2. AOP、Middleware、Guard、Interceptor 与请求取消。
3. Pipe、Zod 校验、输出 Schema 和异常过滤器。
4. Cookie、Session、Token、授权与 Web 安全。
5. 日志、请求上下文、OpenAPI、流式响应和 WebSocket。

到这里为止，核心业务仍可使用内存实现。

认证篇会先做内存版登录、Token 和受保护接口，再在实战篇升级密码哈希、刷新令牌和持久化。

### 深入篇

能写出功能以后，再拆开框架看它怎样把装饰器、元数据和依赖关系变成可运行应用。

[进入深入篇](./03-深入篇/README.md)

这一篇从 TypeScript 类、接口和运行时类型擦除开始。

随后解释装饰器执行顺序、`reflect-metadata`、`emitDecoratorMetadata` 和手写最小依赖注入容器。

最后追踪 Nest 的模块扫描、Provider 解析、请求管线、作用域、循环依赖和完整调用路径。

### 实战篇

会议室项目需要保存数据、处理并发、发送通知、上传附件并稳定运行。

[进入实战篇](./04-实战篇/README.md)

这一篇按七个独立项目展开：

1. **会议室预订系统**：PostgreSQL、Prisma 8、事务、会话、权限、统计、事件、SSE 和文件。
2. **账号与认证中心**：Cookie、Session、访问令牌、刷新令牌、邮箱验证、第三方登录与 Redis Session。
3. **短链接与统计服务**：短码模型、Redis Provider、缓存、计数、Stream、排行榜、GEO 和定时任务。
4. **文件与媒体服务**：分片上传、Range 下载、对象存储、图片处理、Excel、PPT 和内容采集。
5. **即时聊天室**：WebSocket 握手、Nest Gateway、房间、消息、离线补偿、文件和收藏。
6. **在线考试系统**：用户、试卷、答卷、自动判卷、排行榜和完整业务验收。
7. **部署与运维**：镜像、Compose、Nginx、日志、指标、追踪、告警、发布、回滚和备份。

每个项目从需求与数据模型讲到失败恢复和验收步骤，不再把多个主题混在一个目录里。

## 按需补课

实战篇第一次进入某项基础设施前，会先给对应入口。

| 要做的事 | 先读的同级课程 | 回到 Nest 后处理什么 |
| --- | --- | --- |
| 设计表、约束、索引和事务 | [SQL 教程](../sql/01-入门篇/01-走进数据库世界.md) | Prisma 契约、Provider、事务边界和错误转换 |
| 运行 PostgreSQL、Redis 等容器 | [Docker 教程](../docker/01-入门篇/01-docker简介.md) | Compose 服务连接、健康检查和配置注入 |
| 使用 Redis 缓存和可靠任务 | [Redis 教程](../redis/01-Redis简介.md) | Redis Provider、键设计、失效、降级和队列 |
| 部署到服务器 | [Linux 教程](../linux/README.md)、[Nginx 教程](../nginx/01-走进Nginx世界.md) | 镜像、环境变量、代理、上传限制、日志与退出 |

`docs/postgresql` 目前仍有待写章节，`docs/prisma` 主要是旧版指南。

在核对到与 PostgreSQL 17、Prisma 8 一致的章节前，这两项作为补充资料，不写成必经入口。

## 官网覆盖范围

章节与 NestJS 官网页面的对应关系记录在 [OFFICIAL-COVERAGE.md](./OFFICIAL-COVERAGE.md)。

该文件同时说明 Testing、GraphQL、微服务和迁移指南为什么不进入当前主线。

## 项目约定

参考实现位于 `apps/nest_example/`。

课程示例会保持相同项目名、目录、接口和响应格式，方便把前一章代码继续用下去。

- 项目名：`meeting-api`；示例工程包名：`meeting-booking-api`。
- API 前缀：`/api`；需要版本时使用 `/api/v1`。
- 成功响应：`{ "data": ..., "meta": ... }`，没有分页信息时省略 `meta`。
- 错误响应：`statusCode`、`message`、`error`、`code`、`requestId`。
- 主要数据模型：`User`、`Room`、`Booking`；PostgreSQL 表名使用 `snake_case`。

## 写作与维护

教程写法以 [WRITING-RULES.md](./WRITING-RULES.md) 为准。

代码、版本、目录和示例约定见 [STYLE-GUIDE.md](./STYLE-GUIDE.md)。

所有课程图片放在 `docs/nest/assets/`。

正文只使用本地相对路径，图片出处记录在 [assets/SOURCES.md](./assets/SOURCES.md)。
