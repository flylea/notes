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

## 2. 项目结构

主线示例使用模块化单体：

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
每篇用可以重复执行的命令检查结果：

- `pnpm typecheck` 和 `pnpm build` 检查 TypeScript 与构建。
- `curl` 检查状态码、响应体和错误格式。
- `psql` 检查表、约束、索引和事务结果。
- `docker build`、`docker compose ps`、`docker compose logs` 检查容器。
- 浏览器或 API 客户端完成一遍真实业务流程。

文档里只写已经验证过的输出；尚未验证的内容要直接说明验证条件，不写成已执行结果。

## 10. 目录与维护

教程主线按 **9 个部分 / 122 章**组织。
第 1、2 部分在部分文件夹内再用二级文件夹分组；第 3–9 部分各用一个主题文件夹。
章节文件名以全书数字编号开头：

```text
docs/nest/
  01-NestJS核心基础/              第 1–44 章（7 个二级分组）
    01-起步与环境/                第 1–4 章
    02-HTTP与请求/                第 5–10 章
    03-Service模块与依赖注入/      第 11–21 章
    04-AOP与请求处理管线/          第 22–30 章
    05-校验响应与错误/             第 31–39 章
    06-日志文档与平台/             第 40–43 章
    07-综合走查/                  第 44 章
  02-NestJS进阶与工程化/          第 45–54 章（4 个二级分组）
    01-外部通信/                  第 45–47 章
    02-异步与后台任务/             第 48–49 章
    03-Web工程与安全/              第 50–51 章
    04-工程化与工具/               第 52–54 章
  03-服务器与Docker/              第 55–67 章
  04-数据库与SQL/                 第 68–84 章
  05-ORM与Prisma8/                第 85–93 章
  06-认证授权与Web安全/           第 94–99 章
  07-异步Redis与文件/             第 100–110 章
  08-Dockerfile与上线/            第 111–117 章
  09-综合项目与生产运行/          第 118–122 章
  assets/                        所有主线图片及 SOURCES.md
```

- 文件名、H1 的“第 X 章”、`README.md` 顺序、上一章/下一章链接必须一致。
- 章内图片路径：第 1、2 部分的二级目录使用 `../../assets/...`，第 3–9 部分使用 `../assets/...`。
  教程目录链接使用 `../../README.md`（第 1、2 部分）或 `../README.md`（第 3–9 部分），相邻章节使用相对当前文件的路径。
- 新增或替换图片必须记录到 `assets/SOURCES.md`。
  公开教程页面可作为主题清单、讲解顺序参考和图片首选来源；没有合适图片时再取 Docker、Ubuntu、OpenSSH、systemd 等官方公开资料，最后才用自绘结构图补缺。
  版本敏感结论以 NestJS、Prisma、PostgreSQL、Redis、Docker、Nginx、Node.js 官方文档为准。
- 服务器主线固定为 Ubuntu 24.04 LTS，PostgreSQL 17 和 Redis 8 通过 Docker 容器运行，不在宿主机重复安装；命令只使用 `<server-ip>`、`<domain>` 和环境变量占位符，不连接读者服务器，不写真实凭据。
- 全书 122 章统一采用“逐命令、逐操作、逐机制细讲”：每章的目标篇幅不少于 20 KB、2 张不同且直接相关的本地图，并包含不少于 8 个完整的命令、SQL、配置或代码示例；第 3 部分的第 57、58、63、64、65、66 章继续满足至少 25 KB 且不少于 20 个代码块。
- 全书正文统一用短段排版：一段 1–2 句，句子之间空一行，禁止把多个要点挤成一段；正文直接讲知识和技术，不写成来源转述。
- 第 3 部分合计不少于 300,000 字节、220 个代码块、70 处图片引用和 50 张不同图片；其中至少 30 张直接来自菜鸟教程、5 张来自 Docker 官方资料。
  旧版终端截图在图注中注明“菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系，不代表本教程环境结果”。
