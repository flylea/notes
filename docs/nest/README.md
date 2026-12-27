# NestJS 后端全栈教程

这套教程面向已经会写 Express 接口、但没有 NestJS 项目经验的前端开发者。
主线按 **9 个部分 / 122 章**组织：先用 44 章打牢 NestJS 与 HTTP 核心，再用 10 章补齐真实项目常用的外部通信、实时推送、事件、定时任务、Web 加固和工程工具，然后用 Linux 与 Docker 获得可重复的服务器环境，随后依次学习 PostgreSQL 与 SQL、Prisma 8、认证授权、Redis 与文件、容器部署和综合项目。

版本基线为 **2026-12-25**：

| 组件 | 版本或选型 |
| --- | --- |
| NestJS | 12.7.6 |
| Nest CLI | 12.1.0 |
| Node.js | 26 LTS；Prisma 8 要求 `^22.18.0`、`^24.11.0` 或 `>=26.0.0` |
| TypeScript | 6.0.x，ESM，`strict` |
| 包管理器 | pnpm 12.28.0 |
| HTTP 适配器 | `NodeAdapter`（`@nestjs/platform-node` 12.7.6） |
| 输入校验 | Zod 4 + Schema + `StandardSchemaValidationPipe` |
| 数据库 | PostgreSQL 17 |
| ORM | Prisma 8.0.1 + `@prisma/orm-postgres` 8.0.1 |
| 认证与授权 | `@nestjs/authentication` 1.1.0 + `@nestjs/authorization` 1.0.0 |
| 缓存与任务 | Redis 8 + ioredis 6 |
| 容器与部署 | Docker Engine 29、Compose v2、Nginx、Ubuntu 24.04 LTS |

主线只使用 Prisma 8 和 PostgreSQL，不用 Drizzle、MySQL 或 MongoDB 做第二套示例。
教程不写自动化测试、Express 迁移手册、独立排错手册和数据库迁移工作流。
服务器命令只使用 `<server-ip>`、`<domain>` 和环境变量占位符，不连接或索取读者的服务器。

第 1、2 部分内部用二级文件夹分组，章节号仍然连续；第 3–9 部分各占一个主题文件夹。
所有图片都放在 `assets/`，正文只使用本地相对路径，来源记录在 `assets/SOURCES.md`。
每章开头直接进入技术问题，末尾固定是 `本章小结` 和 `参考链接`。

## 目录

### 第 1 部分：NestJS 核心基础（1–44 章）

#### 起步与环境

1. [什么是 NestJS](./01-NestJS核心基础/01-起步与环境/01-什么是NestJS.md)
2. [创建第一个 NestJS 项目](./01-NestJS核心基础/01-起步与环境/02-创建第一个NestJS项目.md)
3. [读懂启动入口、CLI 与项目文件](./01-NestJS核心基础/01-起步与环境/03-读懂启动入口CLI与项目文件.md)
4. [Controller 与路由](./01-NestJS核心基础/01-起步与环境/04-Controller与路由.md)

#### HTTP 与请求

5. [请求参数：路径、查询与请求体](./01-NestJS核心基础/02-HTTP与请求/05-请求参数路径查询与请求体.md)
6. [@Req、@Res、响应模式与完整路由](./01-NestJS核心基础/02-HTTP与请求/06-ReqRes响应模式与完整路由.md)
7. [HTTP 方法：动作与幂等语义](./01-NestJS核心基础/02-HTTP与请求/07-HTTP方法动作与幂等语义.md)
8. [状态码与响应控制](./01-NestJS核心基础/02-HTTP与请求/08-状态码与响应控制.md)
9. [幂等、ETag 与条件请求](./01-NestJS核心基础/02-HTTP与请求/09-幂等ETag与条件请求.md)
10. [路由前缀、API 版本与内容协商](./01-NestJS核心基础/02-HTTP与请求/10-路由前缀API版本与内容协商.md)

#### Service、模块与依赖注入

11. [Controller 与 Service](./01-NestJS核心基础/03-Service模块与依赖注入/11-Controller与Service.md)
12. [Module 与项目结构](./01-NestJS核心基础/03-Service模块与依赖注入/12-Module与项目结构.md)
13. [共享模块、exports、再导出与 @Global](./01-NestJS核心基础/03-Service模块与依赖注入/13-共享模块exports再导出与Global.md)
14. [依赖注入：容器、token 与依赖图](./01-NestJS核心基础/03-Service模块与依赖注入/14-依赖注入容器token与依赖图.md)
15. [Provider 四种配方与异步 Provider](./01-NestJS核心基础/03-Service模块与依赖注入/15-Provider四种配方与异步Provider.md)
16. [注入作用域、单例与可选依赖](./01-NestJS核心基础/03-Service模块与依赖注入/16-注入作用域单例与可选依赖.md)
17. [动态模块](./01-NestJS核心基础/03-Service模块与依赖注入/17-动态模块.md)
18. [配置管理](./01-NestJS核心基础/03-Service模块与依赖注入/18-配置管理.md)
19. [循环依赖与模块解耦](./01-NestJS核心基础/03-Service模块与依赖注入/19-循环依赖与模块解耦.md)
20. [生命周期钩子](./01-NestJS核心基础/03-Service模块与依赖注入/20-生命周期钩子.md)
21. [ModuleRef、DiscoveryService 与懒加载](./01-NestJS核心基础/03-Service模块与依赖注入/21-ModuleRefDiscoveryService与懒加载.md)

#### AOP 与请求处理管线

22. [装饰器基础与元数据](./01-NestJS核心基础/04-AOP与请求处理管线/22-装饰器基础与元数据.md)
23. [请求处理全链路总览](./01-NestJS核心基础/04-AOP与请求处理管线/23-请求处理全链路总览.md)
24. [Middleware](./01-NestJS核心基础/04-AOP与请求处理管线/24-Middleware.md)
25. [ArgumentsHost 与 ExecutionContext](./01-NestJS核心基础/04-AOP与请求处理管线/25-ArgumentsHost与ExecutionContext.md)
26. [Metadata 与 Reflector](./01-NestJS核心基础/04-AOP与请求处理管线/26-Metadata与Reflector.md)
27. [Guard 守卫](./01-NestJS核心基础/04-AOP与请求处理管线/27-Guard守卫.md)
28. [自定义参数装饰器](./01-NestJS核心基础/04-AOP与请求处理管线/28-自定义参数装饰器.md)
29. [RxJS 与拦截器](./01-NestJS核心基础/04-AOP与请求处理管线/29-RxJS与拦截器.md)
30. [请求超时与取消](./01-NestJS核心基础/04-AOP与请求处理管线/30-请求超时与取消.md)

#### 校验、响应与错误

31. [管道基础、内置 Parse 与自定义 Pipe](./01-NestJS核心基础/05-校验响应与错误/31-管道基础内置Parse与自定义Pipe.md)
32. [为什么输入不可信](./01-NestJS核心基础/05-校验响应与错误/32-为什么输入不可信.md)
33. [Zod 与 StandardSchemaValidationPipe](./01-NestJS核心基础/05-校验响应与错误/33-Zod与StandardSchemaValidationPipe.md)
34. [请求头校验与错误消息](./01-NestJS核心基础/05-校验响应与错误/34-请求头校验与错误消息.md)
35. [Serialization 与输出 Schema](./01-NestJS核心基础/05-校验响应与错误/35-Serialization与输出Schema.md)
36. [统一成功响应](./01-NestJS核心基础/05-校验响应与错误/36-统一成功响应.md)
37. [异常与异常过滤器基础](./01-NestJS核心基础/05-校验响应与错误/37-异常与异常过滤器基础.md)
38. [异常过滤器作用域与边界](./01-NestJS核心基础/05-校验响应与错误/38-异常过滤器作用域与边界.md)
39. [业务错误码](./01-NestJS核心基础/05-校验响应与错误/39-业务错误码.md)

#### 日志、文档与平台

40. [日志与请求追踪](./01-NestJS核心基础/06-日志文档与平台/40-日志与请求追踪.md)
41. [Winston 日志与 Nest 集成](./01-NestJS核心基础/06-日志文档与平台/41-Winston日志与Nest集成.md)
42. [OpenAPI 与 Swagger 接口文档](./01-NestJS核心基础/06-日志文档与平台/42-OpenAPI与Swagger接口文档.md)
43. [平台无关、独立应用上下文与 HTTP Adapter](./01-NestJS核心基础/06-日志文档与平台/43-平台无关独立应用上下文与HTTPAdapter.md)

#### 综合走查

44. [综合走查：会议室 API 一条请求的完整路径](./01-NestJS核心基础/07-综合走查/44-综合走查会议室API一条请求的完整路径.md)

### 第 2 部分：NestJS 进阶与工程化（45–54 章）

#### 外部通信

45. [外部 HTTP 调用：HttpClientModule 与第三方接口封装](./02-NestJS进阶与工程化/01-外部通信/45-外部HTTP调用.md)
46. [SSE 服务端推送](./02-NestJS进阶与工程化/01-外部通信/46-SSE服务端推送.md)
47. [WebSocket Gateway 与实时通信](./02-NestJS进阶与工程化/01-外部通信/47-WebSocketGateway与实时通信.md)

#### 异步与后台任务

48. [事件驱动与 @nestjs/event-emitter](./02-NestJS进阶与工程化/02-异步与后台任务/48-事件驱动与EventEmitter.md)
49. [定时任务与 @nestjs/schedule](./02-NestJS进阶与工程化/02-异步与后台任务/49-定时任务与Schedule.md)

#### Web 工程与安全

50. [响应压缩、静态资源与 SPA 托管](./02-NestJS进阶与工程化/03-Web工程与安全/50-响应压缩静态资源与SPA托管.md)
51. [Helmet、CORS、CSRF 与限流接入](./02-NestJS进阶与工程化/03-Web工程与安全/51-HelmetCORS与CSRF限流接入.md)

#### 工程化与工具

52. [Nest CLI 工程化：workspace、library 与 scripts](./02-NestJS进阶与工程化/04-工程化与工具/52-NestCLI工程化.md)
53. [Compodoc 与 API 文档工具](./02-NestJS进阶与工程化/04-工程化与工具/53-Compodoc与文档工具.md)
54. [REPL 与交互式调试](./02-NestJS进阶与工程化/04-工程化与工具/54-REPL与交互式调试.md)

### 第 3 部分：服务器与 Docker（55–67 章）

55. [服务器与 Linux 是什么](./03-服务器与Docker/55-服务器与Linux是什么.md)
56. [Linux 目录、路径与文件系统](./03-服务器与Docker/56-Linux目录路径与文件系统.md)
57. [Linux 文件和目录操作](./03-服务器与Docker/57-Linux文件和目录操作.md)
58. [Linux 用户、组和权限](./03-服务器与Docker/58-Linux用户组与权限.md)
59. [Linux 软件、进程、服务和日志](./03-服务器与Docker/59-Linux软件进程服务与日志.md)
60. [SSH、域名、DNS、端口和防火墙](./03-服务器与Docker/60-SSH域名DNS端口与防火墙.md)
61. [Docker 是什么、为什么需要](./03-服务器与Docker/61-Docker是什么与为什么需要.md)
62. [在 Ubuntu 24.04 安装 Docker Engine 29 和 Compose v2](./03-服务器与Docker/62-安装DockerEngine29与Compose2.md)
63. [Docker 镜像和仓库](./03-服务器与Docker/63-Docker镜像与仓库.md)
64. [Docker 容器完整操作](./03-服务器与Docker/64-Docker容器完整操作.md)
65. [Docker 端口、卷和持久化](./03-服务器与Docker/65-Docker端口卷与持久化.md)
66. [Docker 网络与容器互联](./03-服务器与Docker/66-Docker网络与容器互联.md)
67. [Docker 日志、资源限制与清理](./03-服务器与Docker/67-Docker日志资源限制与清理.md)

### 第 4 部分：数据库与 SQL（68–84 章）

68. [数据库、DBMS、表、行、列和关系模型](./04-数据库与SQL/68-数据库与关系模型.md)
69. [主键、外键、关系基数、ER 图与范式](./04-数据库与SQL/69-主键外键与范式.md)
70. [用 Docker 启动 PostgreSQL 17，连接 psql，创建角色、数据库和模式](./04-数据库与SQL/70-用Docker运行PostgreSQL17.md)
71. [SQL 分类、标识符、结果表与 SELECT 基础](./04-数据库与SQL/71-SQL是什么与SELECT基础.md)
72. [数据类型、默认值、建表、约束与外键删除行为](./04-数据库与SQL/72-数据类型建表与约束.md)
73. [NULL、空字符串、三值逻辑、COALESCE 与 NULLIF](./04-数据库与SQL/73-NULL与三值逻辑.md)
74. [INSERT、UPDATE、DELETE、RETURNING 与 ON CONFLICT](./04-数据库与SQL/74-增删改与RETURNING.md)
75. [函数、CASE、GROUP BY、HAVING 与聚合](./04-数据库与SQL/75-函数分组与聚合.md)
76. [各类 JOIN 与自连接](./04-数据库与SQL/76-JOIN与自连接.md)
77. [子查询、EXISTS、CTE 与集合运算](./04-数据库与SQL/77-子查询CTE与集合运算.md)
78. [窗口函数与分组排名](./04-数据库与SQL/78-窗口函数.md)
79. [视图、物化视图、函数与存储过程](./04-数据库与SQL/79-视图函数与存储过程.md)
80. [事务、ACID、提交回滚与保存点](./04-数据库与SQL/80-事务ACID与保存点.md)
81. [并发异常、隔离级别与 PostgreSQL MVCC](./04-数据库与SQL/81-隔离级别与MVCC.md)
82. [行锁、死锁与预订并发](./04-数据库与SQL/82-行锁死锁与并发.md)
83. [索引、B-tree、复合索引与写放大](./04-数据库与SQL/83-索引与B树.md)
84. [EXPLAIN、扫描方式、排序连接与分页优化](./04-数据库与SQL/84-EXPLAIN与查询优化.md)

### 第 5 部分：ORM 与 Prisma 8（85–93 章）

85. [ORM 是什么、对象与关系模型的错位、连接与连接池](./05-ORM与Prisma8/85-ORM是什么.md)
86. [Prisma 8 是什么、安装与配置](./05-ORM与Prisma8/86-Prisma8是什么与安装.md)
87. [Prisma 8 契约模型、字段与关系](./05-ORM与Prisma8/87-Prisma契约模型与关系.md)
88. [契约生成物、运行时客户端与 db.orm](./05-ORM与Prisma8/88-Prisma生成物与客户端.md)
89. [Prisma 8 基础 CRUD 与查询](./05-ORM与Prisma8/89-Prisma基础CRUD.md)
90. [关联查询、include、关系字段选择与 N+1](./05-ORM与Prisma8/90-关联查询与N加1.md)
91. [嵌套写入、connect、事务与预订冲突](./05-ORM与Prisma8/91-嵌套写入与事务.md)
92. [分页、聚合、SQL Builder、原生 SQL 与预处理语句](./05-ORM与Prisma8/92-分页聚合与原生SQL.md)
93. [在 NestJS 中集成 Prisma 8、生命周期、错误转换与 Service 边界](./05-ORM与Prisma8/93-在NestJS中集成Prisma8.md)

### 第 6 部分：认证、授权与 Web 安全（94–99 章）

94. [认证、授权、加密、哈希、盐与慢哈希](./06-认证授权与Web安全/94-认证授权与密码学基础.md)
95. [会话、Cookie、JWT 与刷新令牌](./06-认证授权与Web安全/95-会话Cookie与JWT.md)
96. [XSS、CSRF、CORS、SQL 注入、IDOR、限流与 HTTPS](./06-认证授权与Web安全/96-Web攻击与防护.md)
97. [用官方认证包实现注册、登录与刷新](./06-认证授权与Web安全/97-注册登录与刷新.md)
98. [刷新令牌族、轮换、重用检测与撤销](./06-认证授权与Web安全/98-刷新令牌轮换与重用检测.md)
99. [用官方授权包实现 @Policy()、@Can()、RBAC、资源归属与 401/403/404 边界](./06-认证授权与Web安全/99-RBAC与资源级授权.md)

### 第 7 部分：异步、Redis 与文件（100–110 章）

100. [同步、异步、I/O 与事件循环](./07-异步Redis与文件/100-异步与事件循环.md)
101. [缓存、Cache Aside 与失效策略](./07-异步Redis与文件/101-缓存与失效策略.md)
102. [消息队列、确认重试与幂等](./07-异步Redis与文件/102-消息队列与幂等.md)
103. [Redis 是什么、容器启动、数据类型与持久化](./07-异步Redis与文件/103-Redis是什么.md)
104. [在 NestJS 中封装 Redis 与故障降级](./07-异步Redis与文件/104-在NestJS中封装Redis.md)
105. [Redis Streams、消费者组与可靠任务队列](./07-异步Redis与文件/105-RedisStreams与可靠任务.md)
106. [multipart 报文与 multer 的作用](./07-异步Redis与文件/106-multipart报文与multer的作用.md)
107. [Nest 如何使用 multer 实现文件上传](./07-异步Redis与文件/107-Nest如何使用multer实现文件上传.md)
108. [大文件分片上传](./07-异步Redis与文件/108-大文件分片上传.md)
109. [大文件分片下载](./07-异步Redis与文件/109-大文件分片下载.md)
110. [大文件流式下载](./07-异步Redis与文件/110-大文件流式下载.md)

### 第 8 部分：Dockerfile、Compose、Nginx 与上线（111–117 章）

111. [Dockerfile 是什么、构建上下文与常用指令](./08-Dockerfile与上线/111-Dockerfile是什么.md)
112. [多阶段构建、缓存与生产镜像](./08-Dockerfile与上线/112-多阶段构建与镜像优化.md)
113. [Docker Compose 是什么与基础用法](./08-Dockerfile与上线/113-DockerCompose是什么.md)
114. [Compose 编排 API、PostgreSQL、Redis 与备份](./08-Dockerfile与上线/114-Compose编排完整服务.md)
115. [Nginx 反向代理、location 与流式响应](./08-Dockerfile与上线/115-Nginx与反向代理.md)
116. [HTTPS、证书链、ACME 与自动续期](./08-Dockerfile与上线/116-HTTPS与自动续期.md)
117. [服务器上线、发布、回滚与备份](./08-Dockerfile与上线/117-服务器上线与回滚.md)

### 第 9 部分：综合项目与生产运行（118–122 章）

118. [需求分析、模块边界与数据模型](./09-综合项目与生产运行/118-需求分析与数据模型.md)
119. [综合项目完整流程走查](./09-综合项目与生产运行/119-综合项目完整走查.md)
120. [存活/就绪探针、SIGTERM 与优雅退出](./09-综合项目与生产运行/120-健康检查与优雅退出.md)
121. [结构化日志、指标、追踪与 OpenTelemetry](./09-综合项目与生产运行/121-可观测性与OpenTelemetry.md)
122. [备份恢复、密钥轮换、SLO 与告警](./09-综合项目与生产运行/122-备份恢复安全与SLO.md)

## 目录约定

- 全书 9 个部分按主题放在 9 个文件夹里；第 1、2 部分为了降低阅读跨度，再用二级文件夹分组。
- 章节文件名开头的数字就是全书章节号，H1、README 顺序和页尾“上一章 / 下一章”导航保持一致。
- 第 1、2 部分正文里的图片路径是 `../../assets/...`，第 3–9 部分是 `../assets/...`；“返回教程目录”指向根目录的 `README.md`。
- 主线的 122 章只保留教学文档与 `assets/`；写作规范和代码约定分别见 `WRITING-RULES.md` 与 `STYLE-GUIDE.md`。
- 所有图片均为本地文件，来源、原始地址和用途逐项登记在 `assets/SOURCES.md`。

## 示例工程

- 后端：`apps/nest_example/`
- 技术栈：NestJS 12.7.6、NodeAdapter、PostgreSQL 17、Prisma 8.0.1、官方认证与授权包、Redis 8、Docker Compose
- 业务：用户、会议室、预订、审批、统计、上传
- 统一约定：API 前缀 `/api`；成功响应 `{ data, meta? }`；错误响应包含 `statusCode`、`message`、`error`、`requestId`
