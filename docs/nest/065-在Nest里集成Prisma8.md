# 07.07 在 Nest 里集成 Prisma 8

前面几节都用脚本直接调用 Prisma。

真实项目里，查询写在 Service 里。

数据库连接由 Nest 容器创建。

进程退出时还要关闭连接池。

这一节从空项目开始，把这些事串起来。

先建 Nest 项目。

```bash
pnpm dlx @nestjs/cli@12.0.15 new nest-prisma-demo --skip-tests --package-manager pnpm
cd nest-prisma-demo
```

这里先生成项目骨架，再进入目录。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/089216ef997c41be989759f60a74b76e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=846&h=666&s=266810&e=png&b=020202)

安装 Prisma 8 和配置模块。

```bash
pnpm add @prisma/orm-postgres@8.0.0-rc.28 temporal-polyfill @nestjs/config@12.1.1
pnpm add -D prisma@8.0.0-rc.40
pnpm add @nestjs/platform-node@12.6.3
```

这里仍然把运行时和 CLI 分开装，版本按仓库基线配对。

如果 CLI 模板没有带 `@nestjs/platform-node`，第三条命令负责补上。

Nest 12 默认用 ESM。

所以后面所有相对导入都带 `.js`。

## 建契约和连接文件

先写 Prisma 配置。

```ts
// prisma.config.ts
import {
  defineConfig as definePostgresConfig,
  postgres17,
  postgresDriver,
} from '@prisma/orm-postgres/config';
import { definePrismaConfig } from 'prisma/config';

export default definePrismaConfig({
  orm: definePostgresConfig({
    contract: {
      path: 'prisma/contract.prisma',
      requiredCapabilities: [...postgres17, ...postgresDriver],
    },
    output: 'src/generated/prisma8',
    db: {
      connection: process.env.DATABASE_URL ?? '',
    },
    migrations: {
      dir: 'prisma/migrations',
    },
  }),
});
```

这段配置让 CLI 读取契约、写生成物，迁移目录放在 `prisma/migrations`。

`requiredCapabilities` 按 PostgreSQL 17 声明，换数据库版本时要一起换。

再写模型。

```prisma
// prisma/contract.prisma
// use prisma-8

model Department {
  id        Uuid       @id @onCreate(uuid())
  name      String     @unique
  employees Employee[]
  createdAt TimestamptzString @default(now()) @map("created_at")

  @@map("departments")
}

model Employee {
  id           Uuid   @id @onCreate(uuid())
  name         String
  phone        String
  department   Department @relation(fields: [departmentId], references: [id], onDelete: Cascade)
  departmentId Uuid   @map("department_id")
  createdAt    TimestamptzString @default(now()) @map("created_at")

  @@index([departmentId])
  @@map("employees")
}
```

这段契约和 07.03 相同，方便你直接对照。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ea10e80f6fd04d7892d98c540a50c1ad~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1068&h=504&s=98914&e=png&b=181818)

写连接串。

```env
# .env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/prisma_test"
PORT=3000
```

这里的连接串指向本机 PostgreSQL，端口和密码按你的环境改。

生成产物并建表。

```bash
pnpm prisma contract emit
pnpm prisma db update
```

【预期输出】

```text
✔ Emitted contract.json and contract.d.ts
✔ Applied 2 operation(s) across 1 contract space
  App space
  ├─ Create table "departments"
  └─ Create table "employees"
```

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c9dce99f9e864813855eecba63ed88a7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1088&h=428&s=135687&e=png&b=eceae9)

现在是 Nest 项目，不是单独的脚本项目。

下一步把客户端交给 Nest 容器管理。

## 创建数据库客户端

新建 `src/database/prisma.ts`。

```ts
// src/database/prisma.ts
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from '../generated/prisma8/contract.js';
import contractJson from '../generated/prisma8/contract.json' with { type: 'json' };

export const contract = contractFromJson<Contract>(contractJson);

export const createDatabase = (url: string) =>
  postgres({
    contract,
    url,
    poolOptions: {
      connectionTimeoutMillis: 2_000,
      idleTimeoutMillis: 30_000,
    },
  });

export type Database = ReturnType<typeof createDatabase>;
```

这段代码只创建客户端工厂，不在这里执行查询。

`postgres()` 是惰性的。

应用启动时不会立刻连库。

第一条查询才会建连接。

`connectionTimeoutMillis` 防止数据库不可用时请求一直等。

`poolOptions` 属于连接池配置。

连接池不是越大越好。

副本数乘每个池的最大连接数，不能超过 PostgreSQL 的连接上限。

再建注入 token。

```ts
// src/database/database.constants.ts
export const PRISMA = Symbol('PRISMA');
```

这里用 `Symbol` 做 token，所以业务代码只认这个注入标记。

用 `Symbol` 当 token，避免和字符串重名。

## 创建 DatabaseModule

```ts
// src/database/database.module.ts
import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PRISMA } from './database.constants.js';
import { DatabaseLifecycle } from './database.lifecycle.js';
import { createDatabase } from './prisma.js';

@Global()
@Module({
  providers: [
    {
      provide: PRISMA,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        createDatabase(config.getOrThrow<string>('DATABASE_URL')),
    },
    DatabaseLifecycle,
  ],
  exports: [PRISMA],
})
export class DatabaseModule {}
```

这段模块把连接串读取、客户端创建和生命周期钩子绑在一起。

`@Global()` 让业务模块不用逐个 import 数据库模块。

代价是依赖关系变得隐式。

团队小的时候省事。

模块边界严格时，可以去掉 `@Global()`，让每个模块显式 import。

`useFactory` 从 `ConfigService` 拿连接串。

配置缺失时 `getOrThrow` 会让应用直接起不来。

这比运行到第一个请求才发现连接串为空更好查。

再写关闭逻辑。

```ts
// src/database/database.lifecycle.ts
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { PRISMA } from './database.constants.js';
import type { Database } from './prisma.js';

@Injectable()
export class DatabaseLifecycle implements OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseLifecycle.name);

  constructor(@Inject(PRISMA) private readonly db: Database) {}

  async onApplicationShutdown(signal?: string): Promise<void> {
    this.logger.log(`收到 ${signal ?? 'shutdown'}，关闭数据库连接`);
    await this.db.close();
  }
}
```

这段代码在 Nest 关闭时释放连接池。

`onApplicationShutdown` 是 Nest 的生命周期钩子。

进程收到 `SIGTERM` 时，Nest 会调用它。

`db.close()` 会停止接收新查询。

等在途查询结束，再释放连接。

关掉以后不能重连。

要用只能重新创建客户端。

## 把配置和数据库模块接进 AppModule

```ts
// src/app.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DatabaseModule } from './database/database.module.js';
import { DepartmentModule } from './department/department.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    DepartmentModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

这段模块把配置、数据库和业务模块串起来。

`ConfigModule` 负责读取 `.env`。

`isGlobal: true` 让其他模块也能注入 `ConfigService`。

启动入口改成 `NodeAdapter`。

```ts
// src/main.ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());

app.enableShutdownHooks();

await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
```

这段入口打开关闭钩子，并监听所有网卡地址。

`enableShutdownHooks()` 必须开。

否则收到 `SIGTERM` 不会走关闭钩子。

滚动发布时，连接池可能被直接杀掉。

## 写 DepartmentService

新建模块和 Service。

```bash
pnpm exec nest g module department
pnpm exec nest g controller department
pnpm exec nest g service department
```

这里用三条命令分别生成模块、控制器和 Service 文件。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e373e6c5051744d6b466a0cc0af56f12~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=692&h=94&s=27645&e=png&b=181919)

改 Service。

```ts
// src/department/department.service.ts
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PRISMA } from '../database/database.constants.js';
import type { Database } from '../database/prisma.js';

export interface CreateDepartmentInput {
  name: string;
  employeeName: string;
  phone: string;
}

@Injectable()
export class DepartmentService {
  constructor(@Inject(PRISMA) private readonly db: Database) {}

  create(input: CreateDepartmentInput) {
    return this.db.transaction(async (tx) => {
      const department = await tx.orm.public.Department.create({
        name: input.name,
      });

      await tx.orm.public.Employee.create({
        name: input.employeeName,
        phone: input.phone,
        departmentId: department.id,
      });

      return department;
    });
  }

  async findOne(id: string) {
    const department = await this.db.orm.public.Department
      .where({ id })
      .select('id', 'name', 'createdAt')
      .include('employees', (employee) => employee
        .select('id', 'name', 'phone'))
      .first();

    if (!department) {
      throw new NotFoundException('部门不存在');
    }

    return department;
  }

  async health() {
    const result = await this.db.orm.public.Department
      .aggregate((aggregate) => ({
        total: aggregate.count(),
      }));

    return { status: 'ok', departments: result.total };
  }
}
```

这段 Service 只关心业务，数据库客户端从构造器注入。

`DepartmentService` 只做业务。

数据库客户端从构造器注入。

创建部门和员工放在同一个事务里。

查详情用 `include` 一次带回员工。

健康检查真的查了一次数据库。

数据库不可用时，它会抛错。

不会假装进程还活着。

## 写 Controller

```ts
// src/department/department.controller.ts
import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import {
  DepartmentService,
  type CreateDepartmentInput,
} from './department.service.js';

@Controller('departments')
export class DepartmentController {
  constructor(private readonly departments: DepartmentService) {}

  @Post()
  create(@Body() body: CreateDepartmentInput) {
    return this.departments.create(body);
  }

  @Get('health')
  health() {
    return this.departments.health();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.departments.findOne(id);
  }
}
```

这段控制器把三个路由交给 Service 处理。

路由有三个。

`POST /departments` 创建部门和员工。

`GET /departments/health` 检查数据库。

`GET /departments/:id` 查部门详情。

再把 Controller 和 Service 注册到模块。

```ts
// src/department/department.module.ts
import { Module } from '@nestjs/common';
import { DepartmentController } from './department.controller.js';
import { DepartmentService } from './department.service.js';

@Module({
  controllers: [DepartmentController],
  providers: [DepartmentService],
})
export class DepartmentModule {}
```

这段模块只注册本模块的控制器和 Service。

现在跑起来。

```bash
pnpm start:dev
```

【预期输出】

```text
[Nest] ... LOG [NestApplication] Nest application successfully started
```

启动后看到 `successfully started`，就说明 Nest 已经起来。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/97accd6e7c8844c4a2a108dfe1ed31b8~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=636&h=212&s=17925&e=png&b=ffffff)

## 调接口验证

先建一个部门。

```bash
curl -s -X POST http://localhost:3000/departments \
  -H 'content-type: application/json' \
  -d '{"name":"技术部","employeeName":"小张","phone":"13333333333"}'
```

【预期输出】

```json
{
  "id": "<uuid>",
  "name": "技术部",
  "createdAt": "2026-12-07T10:40:00.000Z"
}
```

这里先把返回的 `id` 记下来，下一步查询要用。

把返回的 `id` 带到查询里。

```bash
curl -s http://localhost:3000/departments/<uuid>
```

【预期输出】

```json
{
  "id": "<uuid>",
  "name": "技术部",
  "createdAt": "2026-12-07T10:40:00.000Z",
  "employees": [
    {
      "id": "<uuid>",
      "name": "小张",
      "phone": "13333333333"
    }
  ]
}
```

这里查到的员工数组，应该包含刚插入的小张。

再检查数据库。

```bash
curl -s http://localhost:3000/departments/health
```

【预期输出】

```json
{
  "status": "ok",
  "departments": 1
}
```

这里返回的是数据库里真实的部门数量。

前端调用同一组接口。

```ts
// web/src/api/departments.ts
export async function getDepartment(id: string) {
  const response = await fetch(`http://localhost:3000/departments/${id}`);

  if (!response.ok) {
    throw new Error(`请求失败：${response.status}`);
  }

  return response.json();
}
```

这段前端代码只负责发请求和判断状态码。

浏览器里发的是同一条 `GET`。

区别只是你从终端换成了页面。

## 关闭时看日志

按 `Ctrl+C` 结束开发进程。

【预期输出】

```text
[Nest] ... LOG [DatabaseLifecycle] 收到 SIGINT，关闭数据库连接
```

这说明关闭钩子执行了。

数据库连接池在进程退出前被释放。

生产环境还要配合 `preStop` 和流量摘除。

先让 readiness 失败，再等几秒，最后才关连接。

数据库客户端只该有一个。

不要在每个请求里新建 `postgres()`。

那等于每个请求建一个连接池。

下一节换 Drizzle，用 TypeScript 直接写表定义，看看另一条路怎么走。

## 参考链接

- [NestJS 模块](https://docs.nestjs.com/modules)
- [NestJS 生命周期事件](https://docs.nestjs.com/fundamentals/lifecycle-events)
- [Prisma 8 运行时](https://www.prisma.io/docs/orm)

<!-- chapter-nav:start -->
---

← [07.06 Prisma 8 查询的补充用法](./064-Prisma8查询的补充用法.md) · [返回教程目录](./README.md) · [07.08 Drizzle 的最小工作流](./066-Drizzle快速入门SQL优先.md) →
<!-- chapter-nav:end -->
