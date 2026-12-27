# 第 93 章 在 NestJS 中集成 Prisma 8、生命周期、错误转换与 Service 边界

Prisma 客户端已经能查询数据库，下一步是把它放进 NestJS。
一个进程应该共享一个客户端，配置从 `ConfigService` 读取，应用关闭时释放连接，业务 Service 通过依赖注入取得数据库对象。

![NestJS 与数据库、缓存和外部服务的整体边界](../assets/31-system-architecture.png)

*图 1：NestJS 模块负责业务编排，Prisma 8 是共享数据库边界，数据库连接池随应用进程一起创建和关闭。*

## 用一个全局模块提供客户端

创建 `src/database/database.constants.ts`：

```ts
export const PRISMA = Symbol('PRISMA');
```

创建 `src/database/database.module.ts`：

```ts
import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PRISMA } from './database.constants.js';
import { createDatabase, type Database } from './prisma.js';

@Injectable()
class DatabaseLifecycle implements OnApplicationShutdown {
  constructor(@Inject(PRISMA) private readonly db: Database) {}

  async onApplicationShutdown(): Promise<void> {
    await this.db.close();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: PRISMA,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        createDatabase(config.getOrThrow<string>('database.url')),
    },
    DatabaseLifecycle,
  ],
  exports: [PRISMA],
})
export class DatabaseModule {}
```

`useFactory` 只执行一次，创建的客户端被整个应用共享。
`@Global()` 让业务模块不需要在每个 `imports` 里重复导入数据库模块，适合这种基础设施。
`DatabaseLifecycle` 实现 `OnApplicationShutdown`，在应用收到关闭信号时关闭连接池。

业务 Service 通过 token 注入：

```ts
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PRISMA } from '../../database/database.constants.js';
import type { Database } from '../../database/prisma.js';

@Injectable()
export class RoomsService {
  constructor(@Inject(PRISMA) private readonly db: Database) {}

  async findOne(id: string) {
    const room = await this.db.orm.public.Room.where({ id }).first();
    if (!room) {
      throw new NotFoundException('会议室不存在');
    }
    return room;
  }
}
```

`Database` 是从 `createDatabase` 推导出的类型，Service 不需要知道底层契约路径。
测试或本地脚本可以注入另一个实现，只要它的类型满足接口；正式代码不要在每个 Service 里调用 `postgres()`。

这里统一使用 `PRISMA` token，而不是让每个 Service 自己 `new` 一个客户端。
客户端内部维护连接池，进程内共享一个实例才能复用连接；每个请求一个新客户端会把数据库连接数放大到请求数。
Service 仍然可以按业务拆成 `UsersRepository` 或 `RoomsService`，但底层注入的是同一个 `Database`。

不要通过全局变量绕过依赖注入：全局变量在测试、脚本和多进程环境下难以替换，也掩盖了模块依赖关系。
若某个模块只读或需要独立查询接口，定义一个明确的 Repository 类并注入同一个客户端；不要为了“解耦”建立一套与 Prisma 8 平行的 ORM。

## 配置和启动顺序

`AppModule` 先导入 `ConfigModule.forRoot({ isGlobal: true, load: [configuration], validate: validateEnv })`，再导入 `DatabaseModule`。
`DatabaseModule` 的工厂依赖 `ConfigService`，配置校验必须先完成。

在 `main.ts` 打开关闭钩子：

```ts
app.enableShutdownHooks();
```

没有这一行，进程收到 `SIGTERM` 时 NestJS 不会等待生命周期钩子，数据库连接可能在请求收尾前被系统终止。
打开钩子后，容器应给应用留出关闭时间，第 112 章会讲容器里的进程与信号，第 120 章会展开优雅退出。

应用启动时 `postgres()` 只创建客户端，不立即连接数据库。
因此 `pnpm build` 和 `pnpm typecheck` 在没有数据库的 CI 机器上仍能通过。
第一次查询失败时，检查 `DATABASE_URL`、数据库是否启动、角色权限和表结构是否同步。

`enableShutdownHooks()` 让 NestJS 监听进程信号并依次调用 `onModuleDestroy`、`onApplicationShutdown` 等钩子。
若容器在 `SIGTERM` 后立即被 kill，HTTP 连接还没排空，数据库客户端也没来得及关闭，事务可能停在半提交或连接被硬切断的状态。
给容器设置合理的 stop grace period，并让应用在关停期间停止接收新请求，是部署章节会接上的边界。

启动时配置校验比运行时才报错更好：用 `ConfigService.getOrThrow` 读取 `database.url`，缺少变量直接失败；密码和连接串不要出现在日志里。
数据库不可用时是否让整个应用启动失败，取决于就绪策略：进程可以启动并在 `/health/ready` 返回 503，也可以在前置检查失败时退出。
选择一种并保持一致，不要让半可用实例被负载均衡持续送流量。

## Service 负责事务边界

数据库模块只提供连接。
事务属于业务用例，应该写在 Service 中：

```ts
@Injectable()
export class RefreshTokenStore {
  constructor(@Inject(PRISMA) private readonly db: Database) {}

  async save(record: RefreshTokenRecord): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.orm.public.RefreshTokenFamily.upsert({
        create: {
          id: record.familyId,
          userId: record.userId,
          expiresAt: record.familyExpiresAt,
        },
        update: {
          userId: record.userId,
          expiresAt: record.familyExpiresAt,
        },
      });

      await tx.orm.public.RefreshToken.create({
        id: record.id,
        familyId: record.familyId,
        userId: record.userId,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
        familyExpiresAt: record.familyExpiresAt,
        usedAt: record.usedAt ?? null,
        claims: record.claims ?? null,
      });
    });
  }
}
```

事务内所有查询都使用 `tx`。
把多个 Service 调用放进事务时，需要把 `tx` 作为参数传下去，不能让子 Service 偷偷使用全局 `db`，否则原子性会断开。

## 错误转换和边界

数据库抛出的错误不应原样返回。
唯一约束冲突可以检查 PostgreSQL 错误对象的 `sqlState === '23505'`，转换成 409；外键约束冲突对应 `23503`，可以转换成 400 或 409；连接失败属于基础设施错误，记录日志后返回 503 或 500。
业务层不要靠匹配完整错误字符串判断，错误码和约束名更稳定。

建议只在一个边界层读取驱动错误的 `code`/`sqlState` 和约束名，并把它们转换成 NestJS 的 `HttpException` 子类或领域错误。
不要把驱动对象、SQL 文本、参数值整个放进响应。
死锁 `40P01`、序列化失败 `40001` 可以按用例决定是否有界重试；`23505` 唯一冲突是否重试，要看是否会变成幂等成功，不能盲目循环。

### Service 边界

Controller 只把 HTTP 输入映射成参数，Service 负责校验后的业务判断、事务边界和错误语义。
一次“确认预订”可以跨多个表，但不要跨网络请求。
若需要写数据库后再发通知，先在事务内写数据库和 Outbox 记录，提交后由后台任务投递；不要先发邮件再提交事务，否则事务回滚会留下无法撤回的通知。

缓存是数据库之外的加速层，读取缓存失败时要能回到 Service 查数据库；写入数据库成功后再删除或更新缓存。
不要把 Prisma 客户端放进请求级 Provider，也不要为一次事务创建第二个客户端。
应用关闭时释放连接，事务失败时让异常向上抛出，由统一过滤器处理响应。

现在 Prisma 8 已经成为 NestJS 的共享数据层。
下一部分会进入认证和授权，先建立身份、密码、令牌、会话和常见攻击的基础概念，再用 NestJS 12 官方包实现。

## 本章小结

数据库模块用全局 Provider 提供一个 Prisma 8 客户端，工厂从 `ConfigService` 读取连接串，进程内共享连接池。
业务 Service 通过 `PRISMA` token 注入，事务边界写在业务用例中，事务内统一使用 `tx`。
应用开启 shutdown hooks 并关闭连接池，数据库错误在边界转换成稳定的 HTTP 状态码，外部副作用通过 Outbox/任务与事务分离。

## 参考链接

- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS Lifecycle Events](https://docs.nestjs.com/fundamentals/lifecycle-events)
- [NestJS Configuration](https://docs.nestjs.com/techniques/configuration)
- [Prisma ORM Documentation](https://www.prisma.io/docs/orm)

---

← [第 92 章 分页、聚合、SQL Builder、原生 SQL 与预处理语句](92-分页聚合与原生SQL.md) · [返回教程目录](../README.md) · [第 94 章 认证、授权、加密、哈希、盐与慢哈希](../06-认证授权与Web安全/94-认证授权与密码学基础.md) →
