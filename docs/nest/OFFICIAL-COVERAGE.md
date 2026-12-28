# NestJS 官网覆盖台账

本文件记录四篇教程与 NestJS 官网内容的对应关系。

核对底稿为 `https://docs.nestjs.com/llms-full.txt`，下载日期是 2026-12-27。

该文件覆盖 191 个正文页面。

覆盖率按是否进入会议室 API 学习路线判断，不按页面数量凑数。

## 核心与请求处理

| 官网主题 | 对应章节 |
| --- | --- |
| Introduction、First steps | 入门篇 01、04 |
| Controllers、Routing、Request payloads | 入门篇 03、05～06 |
| Providers、Modules | 入门篇 03、07～08 |
| Dependency injection、Custom providers、Injection scopes | 入门篇 03、07～08、进阶篇 01-02、01-05、深入篇 05～07 |
| Exception filters | 入门篇 11、进阶篇 02-14～15 |
| Middleware、Guards、Interceptors、Pipes、Custom decorators | 进阶篇 02-04～10 |
| Execution context、Reflector | 进阶篇 02-02～03 |
| Dynamic modules、Configuration、Circular dependency、Lifecycle events | 进阶篇 01-03～07 |
| Module reference、Discovery service、Lazy loading | 深入篇 12 |
| Platform agnosticism、Standalone applications、HTTP adapter | 深入篇 13 |
| Validation、Serialization | 进阶篇 02-10～13 |
| Global prefix、Versioning、Content negotiation 中的 Nest 配置 | 进阶篇 01-08 |

## 鉴权、安全与 HTTP

| 官网主题 | 对应章节 |
| --- | --- |
| Authentication、Password hashing、Email verification、Password reset、Session management | 进阶篇 03-03～06、实战篇 01-07 |
| Authorization、RBAC、Policy、Resource ownership | 进阶篇 03-07、实战篇 01-08 |
| OAuth、Passkey、Magic Link、Two-factor authentication、API keys | 进阶篇 03-05 |
| Cookies、Signing cookies、Sessions | 进阶篇 03-01～02 |
| Helmet、CORS、CSRF、Rate limiting | 进阶篇 03-08～11 |
| File upload、Streaming files、Range requests | 实战篇 03-05～09 |
| Streaming responses、Server-Sent Events | 进阶篇 04-07、实战篇 03-01 |
| Compression、Serve static、SPA hosting | 实战篇 05-05 |
| HTTP client、Axios migration | 进阶篇 04-07 的流式边界与实战篇 02 的外部调用注意点 |
| Webhooks、Signing、Replay protection、Secret rotation | 实战篇 02-13 |
| MVC、Fastify 特有配置中与会议室项目相关的部分 | 进阶篇 04-11 |

## WebSocket、日志与文档

| 官网主题 | 对应章节 |
| --- | --- |
| Gateways、Rooms、Authentication、Guards、Pipes、Interceptors、Exception filters | 进阶篇 04-08～09、实战篇 03-02 |
| Adapters、Socket.IO、`ws`、Redis adapter | 进阶篇 04-10、实战篇 03-03 |
| Logger、AsyncLocalStorage、Request correlation | 进阶篇 04-01～03 |
| OpenAPI introduction、Types and parameters、Operations、Security、CLI plugin | 进阶篇 04-04～06 |
| Compression、Cache、Events、Task scheduling | 进阶篇 04、实战篇 02-04～05、05-05 |

## 应用、可靠性与运行

| 官网主题 | 对应章节 |
| --- | --- |
| Configuration、Environment variables、Schema validation | 进阶篇 01-04 |
| Queues、BullMQ、Workers、Retries、Queue events | 实战篇 02-01～02 |
| Mail、Templates、Attachments、Calendar invitations | 实战篇 02-03 |
| Event emitter | 实战篇 02-04 |
| Task scheduling | 实战篇 02-05 |
| Resilience、Timeout、Retry、Circuit breaker、Bulkhead、Fallback | 实战篇 02-06 |
| Idempotency keys、Receipts、Event deduplication | 实战篇 02-07 |
| Transactional outbox | 实战篇 02-08 |
| Durable workflows、Signals、Crash recovery | 实战篇 02-09 |
| Distributed locks | 实战篇 02-10 |
| Caching、Cache invalidation | 实战篇 02-11 |
| Redis Streams、Consumer groups、Reliable tasks | 实战篇 02-12 |
| File storage、Disk driver、S3-compatible storage | 实战篇 03-04、03-06 |
| Health checks、Terminus、Liveness、Readiness、Graceful shutdown | 实战篇 04-01～03 |
| NestJS Observe、Automatic instrumentation、Error monitoring、Tracing、Metrics、SLO | 实战篇 04-04～07 |
| OpenTelemetry、Trace context、Log correlation | 进阶篇 04-02、实战篇 04-05～06 |
| Nest Devtools、Dependency graph、Bootstrap analyzer、Audit、CI/CD | 实战篇 04-08 |
| Deployment、Docker、Compose、Nginx、HTTPS、Backup、Recovery | 实战篇 04-09～13 |

## CLI、工程化与项目

| 官网主题 | 对应章节 |
| --- | --- |
| CLI overview、Generate、Run、Scripts | 实战篇 05-01 |
| Workspaces、Monorepo、Libraries | 实战篇 05-02 |
| CRUD generator、Resource generator | 实战篇 05-03 |
| SWC、Hot reload | 实战篇 05-04 |
| Internationalization、Translations、Validation messages | 实战篇 05-06 |
| Nest Commander | 实战篇 05-07 |
| CQRS、Commands、Queries、Events、Sagas | 实战篇 05-08 |
| Compodoc | 实战篇 05-09 |
| REPL | 实战篇 05-10 |
| Official tutorials 中的 REST JWT、booking、background jobs、file uploads、payments webhooks | 入门篇 13、进阶篇 03-06、实战篇 01、02、03、06 |

## 明确的边界

下列官网内容不进入当前四篇主线。

原因是没有增加会议室单体应用的必需复杂度，或会重复同级教程。

| 官网内容 | 处理方式 |
| --- | --- |
| Testing、Jest、Supertest、E2E | 当前教程不写测试章节；验证依靠类型检查、构建、`curl`、浏览器和实际业务走查 |
| GraphQL、subscriptions、federation | 不引入第二套 API 风格 |
| Microservices、Kafka、RabbitMQ、NATS、MQTT、gRPC | 会议室项目保持模块化单体；队列使用 BullMQ 和 Redis |
| AI、Agents、MCP | 与后端基础主线无关 |
| TypeORM、Drizzle、MongoDB、Mongoose、Sequelize、MikroORM | 主线只使用 Prisma 8 和 PostgreSQL |
| Express、Fastify、Spring、ASP.NET、Laravel、Django、FastAPI 迁移指南 | 不写项目迁移手册 |
| Next.js、Supabase、Cloudflare Workers 等平台教程 | 不扩展到其他平台 |
| Nest vs Express/Fastify/Hono 横向基准 | 只保留 HTTP Adapter 的运行机制 |
| 企业支持、课程、招聘等官网导航内容 | 不属于技术教程 |

## 同版本新增包

以下官网专题使用第一方包，章节进入对应专题前必须先在示例工程锁定版本并核对真实导出。

- `@nestjs/bullmq`
- `@nestjs/mail`
- `@nestjs/storage`
- `@nestjs/webhooks`
- `@nestjs/resilience`
- `@nestjs/idempotency`
- `@nestjs/outbox`
- `@nestjs/workflows`
- `@nestjs/locks`
- `@nestjs/terminus`
- `@nestjs/observe`
- `@nestjs/i18n`

示例工程已经安装认证、授权、HTTP Client、事件、定时任务、WebSocket、Swagger、限流、静态资源、Prisma 和 Redis 相关依赖。

尚未安装的包不能在正文中写成已经运行的结果。
