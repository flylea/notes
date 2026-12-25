# 会议室预订系统 · NestJS 12 + Prisma 8 参考实现

`docs/nest/` 教程的配套后端示例。项目使用模块化单体结构，覆盖输入校验、统一错误、PostgreSQL、Prisma 8、官方认证与授权包、Redis 缓存、文件上传下载和生产健康检查。

> 本目录是独立项目，有自己的 `pnpm-workspace.yaml`。在这个目录内执行 `pnpm install`，不要从仓库根目录接管依赖。

## 技术栈

| 领域 | 选型 |
| --- | --- |
| 框架 | NestJS 12.7.6，ESM，`module: nodenext` |
| HTTP 适配器 | `@nestjs/platform-node` 12.7.6（`NodeAdapter`） |
| 运行时 | Node.js `^22.18.0`、`^24.11.0` 或 `>=26.0.0` |
| 包管理器 | pnpm 12.28.0 |
| 数据库 | PostgreSQL 17 |
| ORM | Prisma 8.0.1（`prisma` + `@prisma/orm-postgres`），contract-first |
| 认证 | `@nestjs/authentication` 1.1.0 |
| 授权 | `@nestjs/authorization` 1.0.0 |
| 缓存 | Redis 8 + ioredis 6（可选，Redis 不可用时缓存降级） |
| 文档 | `@nestjs/swagger` 12.2.0，开发环境挂载 `/api/docs` |
| 校验 | Zod 4 + `StandardSchemaValidationPipe` |
| 容器与部署 | Dockerfile、Docker Compose、Nginx 配置示例 |

示例不包含自动化测试。验收使用 `pnpm typecheck`、`pnpm build`、数据库命令和真实 HTTP 请求。

## 模块结构

```text
apps/nest_example/
├── Dockerfile
├── .dockerignore
├── .env.example
├── .env.production.example
├── docker-compose.yml             # 本机开发用 PostgreSQL 17 + Redis 8
├── prisma.config.ts
├── prisma/
│   ├── contract.prisma            # 契约：唯一事实来源
│   └── seed.ts                    # 演示数据
├── deploy/
│   ├── compose.yaml               # api + PostgreSQL + Redis
│   ├── compose.nginx.yaml         # Nginx 覆写
│   └── nginx/meeting-booking.conf
└── src/
    ├── main.ts                    # NodeAdapter、helmet、CORS、管道、Swagger、关闭钩子
    ├── app.module.ts              # 全局过滤器、拦截器、守卫与模块装配
    ├── app.controller.ts          # 服务信息与健康检查
    ├── generated/prisma8/         # contract emit 产物，不手改
    ├── config/                    # 环境变量校验与分层配置
    ├── database/                  # Prisma 8 客户端、DatabaseModule、关闭钩子
    ├── redis/                     # 可选 Redis 客户端与降级封装
    ├── common/                    # 过滤器、拦截器、分页、requestId、枚举
    └── modules/
        ├── auth/                  # 注册、登录、刷新、登出、JWT Provider、刷新令牌 Store
        ├── users/                 # 用户资料与管理、AccountPolicy
        ├── rooms/                 # 会议室管理、RoomPolicy
        ├── bookings/              # 预订创建、审批、驳回、取消、BookingPolicy
        ├── stats/                 # 总览、使用率、趋势（Redis 缓存）
        └── uploads/               # 文件上传、内容检查、Range 下载、UploadPolicy
```

## 本机启动

### 1. 准备环境变量

```bash
cd apps/nest_example
cp .env.example .env
```

`.env` 里的 `DATABASE_URL` 默认指向本机 `127.0.0.1:5432`。`REDIS_URL` 可以留空，留空时统计缓存降级为直接查库。

### 2. 启动 PostgreSQL 和 Redis

有 Docker 的机器直接启动根目录的开发编排：

```bash
docker compose up -d
docker compose ps
```

没有 Docker 时，连接本机 PostgreSQL 17，创建数据库 `meeting_booking` 和用户 `meeting`，把密码与连接串写进 `.env`。Redis 可以不安装。

### 3. 安装依赖并同步本地练习库

```bash
pnpm install
pnpm db:emit
pnpm db:init
pnpm db:update
pnpm db:seed
```

`db:init` 只用于引导空练习库，`db:update` 把当前契约同步到本地练习库。本教程不展开迁移工作流；正式环境的表结构变更交给团队批准的流程。

### 4. 启动开发服务

```bash
pnpm start:dev
```

启动后：

- API 根地址：`http://localhost:3000/api`
- 健康检查：`GET http://localhost:3000/api/health/live`、`GET /api/health/ready`
- Swagger UI（非生产）：`http://localhost:3000/api/docs`

种子数据账号：

| 角色 | 邮箱 | 密码 |
| --- | --- | --- |
| ADMIN | `admin@example.com` | `Admin123456` |
| USER | `user@example.com` | `User123456` |

## 认证、授权与数据模型

认证使用 NestJS 12 官方包：

- 访问令牌是短时 JWT，由 `JwtBearerProvider` 验证。
- 刷新令牌由 `TokenService` 签发，一次性和轮换，数据库保存哈希。
- `PrismaRefreshTokenStore` 保存令牌族，用条件更新检测刷新令牌重用。
- 密码由 `PasswordHasher` 使用 scrypt 校验，接口不返回密码哈希。

授权使用 `@nestjs/authorization`：

- 路由上的 `@Can()` 检查全局能力。
- 资源级操作在 Service 中调用 `AuthorizationService.authorize()`。
- `AccountPolicy`、`RoomPolicy`、`BookingPolicy`、`UploadPolicy` 分别管理用户、会议室、预订和文件的权限。

数据库契约包含 `User`、`Room`、`Booking`、`RefreshTokenFamily`、`RefreshToken`、`Attachment` 六个模型。预订使用半开区间 `[startTime, endTime)`，`PENDING` 与 `APPROVED` 占用时间，`REJECTED` 与 `CANCELLED` 不占用。创建和审批预订都在事务中锁定会议室行，避免并发超卖。

## API 一览

统一前缀 `/api`；成功响应为 `{ data, meta? }`，错误响应为 `{ statusCode, message, error, requestId }`。

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/health`、`/health/live`、`/health/ready` | 公开 | 存活与就绪检查 |
| POST | `/auth/register`、`/auth/login`、`/auth/refresh` | 公开 | 注册、登录、刷新令牌 |
| POST | `/auth/logout` | 登录 | 撤销当前刷新令牌 |
| GET / PATCH | `/users/me` | 登录 | 当前用户资料 |
| GET / PATCH | `/users`、`/users/:id` | ADMIN | 用户管理与角色修改 |
| GET | `/rooms`、`/rooms/:id` | 公开 | 会议室浏览 |
| POST / PATCH / DELETE | `/rooms`、`/rooms/:id` | ADMIN | 会议室维护；有预订时不能删除 |
| POST / GET | `/bookings` | 登录 | 创建预订、查询列表（普通用户只看自己） |
| GET | `/bookings/:id` | 本人或 ADMIN | 预订详情 |
| PATCH | `/bookings/:id/approve`、`/:id/reject` | ADMIN | 审批通过或驳回 |
| PATCH | `/bookings/:id/cancel` | 本人或 ADMIN | 取消待审批或已通过预订 |
| GET | `/stats/overview`、`/rooms/usage`、`/bookings/trend` | ADMIN | 统计与缓存查询 |
| POST | `/uploads` | 登录 | 上传 PNG、JPEG、WebP、PDF（最大 5 MB） |
| GET / DELETE | `/uploads/:id` | 本人或 ADMIN | 下载（支持单段 Range）或删除文件 |

## Prisma 8 命令

| 命令 | 作用 |
| --- | --- |
| `pnpm db:emit` | 从 `prisma/contract.prisma` 生成 `src/generated/prisma8/` |
| `pnpm db:init` | 引导空的本地练习库 |
| `pnpm db:update` | 把当前契约同步到本地练习库 |
| `pnpm db:seed` | 写入管理员、普通用户、会议室和预订演示数据 |
| `pnpm typecheck` | TypeScript 严格类型检查 |
| `pnpm build` | Nest CLI 编译到 `dist/` |
| `pnpm start:dev` | 开发监听模式 |
| `pnpm start:prod` | 运行 `node dist/main.js`（需要先 build） |

## 容器化部署示例

开发基础设施：

```bash
docker compose up -d
```

生产编排示例：

```bash
cp .env.production.example .env.production
chmod 600 .env.production

docker compose --env-file .env.production -f deploy/compose.yaml up -d postgres redis
docker compose --env-file .env.production -f deploy/compose.yaml --profile init run --rm db-init
docker compose --env-file .env.production -f deploy/compose.yaml up -d --build api
```

接入 Nginx 前，把 `deploy/nginx/meeting-booking.conf` 中的域名和证书路径改成实际值，并确保证书已挂载到 `/etc/letsencrypt`。然后追加 Nginx 覆写文件：

```bash
docker compose --env-file .env.production \
  -f deploy/compose.yaml -f deploy/compose.nginx.yaml \
  up -d nginx
```

生产环境必须替换 `.env.production` 里的数据库密码、`JWT_SECRET` 和域名。数据库卷、Redis 卷和上传卷需要分别备份；`docker compose down -v` 会删除卷，执行前先确认数据可恢复。

## 已知边界

- 房间使用率和趋势目前在应用层聚合，数据量大时应下推到 SQL `GROUP BY`。
- 上传文件当前写入本地目录，多实例部署要换成对象存储或共享卷。
- 示例未接入 HTTP 幂等表、事务 Outbox 和独立队列 Worker；第 24 章给出了扩展设计。
- 示例不包含自动化测试、迁移工作流、邮箱验证、找回密码和审批通知。
- 示例的 `main.ts` 监听 `0.0.0.0`，容器内健康检查读取 `PORT`，默认 3000。
