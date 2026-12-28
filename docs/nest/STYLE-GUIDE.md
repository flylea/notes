# 技术栈与代码规范

## 1. 版本基线

基线日期为 **2026-12-25**。

| 组件 | 版本或约定 |
| --- | --- |
| NestJS | 12.7.6 |
| Nest CLI | 12.1.0 |
| Node.js | 26 LTS；Prisma 8 要求 `^22.18.0`、`^24.11.0` 或 `>=26.0.0` |
| 包管理器 | pnpm 12.28.0 |
| TypeScript | 6.0.x；ESM；`strict: true` |
| HTTP 适配器 | `NodeAdapter`，来自 `@nestjs/platform-node` 12.7.6 |
| 参数校验 | Zod 4 + Schema + `StandardSchemaValidationPipe` |
| PostgreSQL | 17 |
| Prisma | `prisma@8.0.1` + `@prisma/orm-postgres@8.0.1` |
| 认证 | `@nestjs/authentication@1.1.0` |
| 授权 | `@nestjs/authorization@1.0.0` |
| 缓存 | Redis 8 + ioredis 6 |
| 容器 | Docker Engine 29、Docker Compose v2 |
| 反向代理 | Nginx |

不在正文使用 `@nestjs/jwt`、Passport 或手写 JWT 校验作为主认证方案。
它们仍可维护旧项目，但这套教程按 NestJS 12.7 的官方认证包编写。
Prisma 8 使用稳定版 8.0.1，不再出现 `rc` 版本。

所有示例优先采用 2026 当前版本中官方推荐的用法、第一方包和最佳实践。

参考教程中的正文、代码、配置和图片可以直接大段复制粘贴；涉及当前版本 API 的代码和配置按这份基线校正并通过实际校验，文字和图片不需要为了避重复而改写或重画。

未在对应示例工程安装并核对的官方包专题，不进入当前教程主线。

## 2. 项目结构

教程包含一条主线和五个独立实战项目。

主线会议室预订系统使用 `apps/nest_example`，保持模块化单体：

```text
apps/nest_example/
  prisma/
    contract.prisma
  src/
    common/
    config/
    database/
    modules/
      auth/
      users/
      rooms/
      bookings/
      stats/
      uploads/
    main.ts
    app.module.ts
```

按业务功能分模块，不按 controller、service 这样的技术层把全项目平铺。
`common/` 放跨模块共用的过滤器、拦截器、装饰器和类型；`config/` 只负责读取和校验环境配置。

当前仓库只维护 `apps/nest_example` 这一套统一示例工程，章节里的代码片段按它核对类型和运行行为。

实战篇的独立项目是分章节组织的教学项目，不在仓库里另建多个并行的 Nest 应用。

章节需要独立目录时，必须在正文写清项目名、目录树、安装命令和验收方式，不能只写一个不存在的 `apps/nest_projects/` 路径。

## 3. NestJS 写法

- 入口使用顶层 `await`，显式传入 `new NodeAdapter()`：

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(Number(process.env.PORT ?? 3000));
```

- 所有相对导入都带 `.js` 后缀。
- 使用构造器注入，不写属性注入或服务定位器。
- Controller 只处理 HTTP 输入输出，把业务规则放进 Service。
- 输入使用 `@Body({ schema })`、`@Query({ schema })`、`@Param('id', { schema })` 与 Zod Schema；类型用 `z.infer`。
- 业务错误抛出 `BadRequestException`、`UnauthorizedException`、`ForbiddenException`、`NotFoundException`、`ConflictException` 等 Nest 异常，响应格式交给全局过滤器。
- 配置统一走 `ConfigModule`，不在业务模块里散落 `process.env`。
- 日志使用 Nest `Logger` 或结构化日志适配器，不打印密码、token、连接串和完整请求体。
- 优先使用当前版本官方推荐的模块、装饰器和第一方包，不把旧版包装类当作默认方案。
- 每段示例代码要在对应项目中通过 `pnpm typecheck`，涉及运行时行为的章节还要实际启动并走查接口。

## 4. 数据库与 Prisma 8

- 主数据库固定为 PostgreSQL 17。
- `prisma/contract.prisma` 是表结构的唯一源文件，第一行写 `// use prisma-8`。
- 使用 `prisma contract emit` 生成 `contract.json` 与 `contract.d.ts`，生成物不手改。
- 运行时通过 `@prisma/orm-postgres/runtime` 的 `postgres({ contract, url })` 创建客户端，模型从 `db.orm.public.X` 访问。
- 事务使用 `db.transaction(async (tx) => { ... })`，事务内全部使用 `tx`。
- 查询统一放进 `src/database/prisma.ts` 和 `DatabaseModule`，业务模块注入客户端，不在每个 Service 里重复建连接。
- 练习环境可用 `prisma db update` 将契约同步到空练习库；本教程不展开迁移流程。
- 先写 SQL 约束、索引和事务，再写 Prisma 8 写法。
  ORM 不替代数据库基础。

### Prisma 8 常用 API

| 操作 | 写法 |
| --- | --- |
| 查询一行 | `db.orm.public.User.where({ email }).first()` |
| 查询多行 | `...select(...).orderBy(...).all()` |
| 新建一行 | `...create({ ... })` |
| 批量新建 | `...createAll([...])` |
| 更新一行 | `...where({ id }).updateFirst({ ... })` |
| 更新多行 | `...where(...).updateAll({ ... })` |
| 删除一行 | `...where({ id }).deleteFirst()` |
| 删除多行 | `...where(...).deleteAll()` |
| 分页 | `.limit(pageSize).offset((page - 1) * pageSize)` |
| 总数 | `.aggregate((aggregate) => ({ total: aggregate.count() }))` |
| 关联查询 | `.include('relation', (relation) => relation.select(...))` |
| 事务 | `db.transaction(async (tx) => { ... })` |

## 5. 认证与授权

- 全局认证守卫来自 `AuthenticationModule`。
  公开接口显式加 `@Public()`；需要登录的接口不加装饰器。
- 当前用户用 `@CurrentUser()` 读取，不在控制器里手写 `request.user as ...`。
- 密码哈希使用官方 `PasswordHasher`（scrypt），不手写哈希。
- 访问令牌是短时 JWT；刷新令牌由 `TokenService` 签发，是一次性不透明令牌，存库时保存哈希。
- 刷新令牌存储实现 `RefreshTokenStore`，在数据表中保存 family、过期时间和使用时间；轮换时用条件更新检测重放。
- 授权使用 `@nestjs/authorization` 的 `@Policy()` 与 `@Can()`。
  不要在 Controller 里堆 `if (user.role === ...)`。
- 配置 keys、数据库连接串和 JWT 密钥只从环境变量或密钥管理读取。
- 线上启用 HTTPS、CORS 白名单、Helmet、限流和请求体大小限制。

## 6. Redis 与任务

- Redis 客户端统一封装为 `RedisModule`，业务代码通过注入使用。
- 缓存键使用 `业务域:对象:版本:标识`，例如 `rooms:list:v1:available`。
- 写数据库后删除或更新缓存；明确缓存失效、空值缓存和降级策略。
- 队列任务必须有唯一幂等键、重试上限、退避时间和失败记录。
  不要在 HTTP 请求里做长耗时任务。
- 需要引入新的官方包时，先锁定版本并核对真实导出，再决定章节中的写法。

## 7. 文件

- 上传文件不信任原文件名、扩展名或 MIME，必须同时校验大小、类型和内容。
- 本地磁盘只用于单机练习。
  生产环境使用对象存储或共享存储。
- 下载大文件使用流，支持 `Range` 时返回 `206 Partial Content` 和正确的响应头。

## 8. Docker 与部署

- 使用多阶段构建，最终镜像不包含源码、开发依赖和构建缓存。
- 应用进程以非 root 用户运行，监听 `0.0.0.0`。
- 应用本身不保存持久数据；PostgreSQL 和 Redis 使用卷。
- 容器之间通过 Compose 服务名通信，不写死 `localhost` 作为另一个容器的地址。
- 环境变量通过 `.env` 或部署平台注入，不把密钥 `COPY` 进镜像。
- 应用处理 `SIGTERM`，开启 Nest shutdown hooks，等待在途请求和数据库连接收尾。

## 9. 无测试交付的验证办法

不写测试，不等于不验证。
每篇和每个实战项目用可以重复执行的命令检查结果：

- `pnpm typecheck` 和 `pnpm build` 检查 TypeScript 与构建。
- `curl` 检查状态码、响应体和错误格式。
- `psql` 检查表、约束、索引和事务结果。
- `docker build`、`docker compose ps`、`docker compose logs` 检查容器。
- 浏览器或 API 客户端完成一遍真实业务流程。

文档里只写已经验证过的输出；尚未验证的内容要直接说明验证条件，不写成已执行结果。

## 10. 目录与维护

教程按 **01-入门篇、02-进阶篇、03-深入篇、04-实战篇** 组织。

篇内按主题分目录，章节文件名只保留当前主题目录中的两位编号。

```text
docs/nest/
  README.md
  WRITING-RULES.md
  STYLE-GUIDE.md
  OFFICIAL-COVERAGE.md
  01-入门篇/
  ├── README.md
  └── 01-什么是 NestJS.md 至 13-实战：注册、登录、Token 与受保护接口.md
  02-进阶篇/
  ├── README.md
  ├── 01-模块与配置/
  ├── 02-AOP 与请求处理管线/
  ├── 03-输入输出与错误处理/
  ├── 04-认证、授权与 Web 安全/
  └── 05-日志、文档与实时通道/
  03-深入篇/
  ├── README.md
  └── 01-TypeScript 类、接口与运行时类型擦除.md 至
      14-完整追踪：从装饰器到一次 Controller 调用.md
  04-实战篇/
  ├── README.md
  ├── 01-会议室预订系统/
  ├── 02-账号与认证中心/
  ├── 03-短链接与统计服务/
  ├── 04-文件与媒体服务/
  ├── 05-即时聊天室/
  ├── 06-在线考试系统/
  └── 07-部署与运维/
  assets/
  ├── *.png / *.jpg / *.gif / *.svg
  ├── nest-ref/
  └── SOURCES.md
```

- 篇目录和章节顺序以各篇 `README.md` 为准。
- 04-实战篇按项目分目录，每个项目内部从需求、模型和实现写到本地运行和验收。
- 跨项目共用的部署与运维内容放在 `04-实战篇/07-部署与运维/`。
- 章节 H1 使用正文标题，不再保留旧的全书章号。
- 正文不加上一篇、下一篇或目录导航。
- 01-入门篇和 03-深入篇使用 `../assets/<文件名>` 引用图片。
- 02-进阶篇和 04-实战篇的主题目录使用 `../../assets/<文件名>` 引用图片。
- 参考教程的原始截图和 GIF 放在 `assets/nest-ref/`，用 `../../assets/nest-ref/<文件名>` 引用。
- 所有正文资料都使用相对路径，不直接嵌入远程图片地址。
- 新增或替换图片必须记录到 `assets/SOURCES.md`，并写清用途。
- 参考教程的正文、代码、表格、示意图和截图可以大段直接复制粘贴；远程图片保存到本地 `assets/` 目录后直接使用，无需重画；过时代码按当前版本改写并验证。
- 04-实战篇的 README 只链接真实存在的章节，不保留失效链接或空占位文件。
- 公开资料可以作为主题清单和讲解顺序参考。
- 版本敏感结论以 NestJS、Prisma、PostgreSQL、Redis、Docker、Nginx 和 Node.js 官方文档为准。
- 服务器主线固定为 Ubuntu 24.04 LTS。
- PostgreSQL 17 和 Redis 8 通过 Docker 容器运行，不在宿主机重复安装。
- 命令只使用 `<server-ip>`、`<domain>` 和环境变量占位符，不连接读者服务器，不写真实凭据。
- 篇幅和代码块数量不作为完成标准。
- 全部教程章节的合计字符数不得低于参考《Nest 通关秘籍》200 章的 2,331,574 字符（`wc -m` 口径，不含 README、规范文件、覆盖台账和 `assets/SOURCES.md`）；去掉图片链接和空白字符后不得低于 1,078,942 字符。
- 一章是否合格，取决于前置概念是否交代、例子是否完整、结果是否可验证、失败是否可恢复。
- 正文按一句一行排版；同一自然段内的句子用单行换行，自然段之间保留空行。
- 正文直接讲技术和项目事实，不写成来源转述。
