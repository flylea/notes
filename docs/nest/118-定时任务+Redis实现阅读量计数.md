# 11.07 定时任务 + Redis 实现阅读量计数

文章页面一般都会显示阅读量：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/26b7aa9c69b14847ad90c389f236593b~tplv-k3u1fbpfcp-watermark.image?)

最直接的写法，是文章表里加一个 `view_count` 字段。

每次打开文章，就执行：

```sql
UPDATE articles
SET view_count = view_count + 1
WHERE id = $1;
```

这段 SQL 能加阅读量，但有两个问题。

同一个人刷新十次，会加十次。这个数字统计的是刷新量，不是看过的人数。

文章一火，所有请求同时更新同一行，数据库锁会排队，连接池很快被占满。

两个问题分开解决。

同一个人短时间重复阅读时，用 Redis 记一个带过期时间的标记。标记存在就不加，过期后再看才算新阅读。

高频计数不要直接写数据库。先把阅读量放 Redis，低峰期再用定时任务刷回 PostgreSQL。

先创建项目：

```bash
pnpm dlx @nestjs/cli@12 new article-views \
  --package-manager pnpm --skip-tests
cd article-views
pnpm add @nestjs/config@12.1.1 @nestjs/schedule@6.0.1 \
  ioredis@6.0.0
```

这段命令创建 Nest 12 项目，并安装配置、定时任务和 Redis 依赖。

数据库沿用 PostgreSQL 17 和 Prisma 8。先建文章表和用户表：

```prisma
// prisma/contract.prisma
// use prisma-8

model User {
  id       String @id @default(uuid())
  username String @unique
  password String
  @@map("users")
}

model Article {
  id         String @id @default(uuid())
  title      String
  content    String
  viewCount  Int    @default(0) @map("view_count")
  likeCount  Int    @default(0) @map("like_count")
  collectCount Int  @default(0) @map("collect_count")
  @@map("articles")
}
```

这里用 `view_count` 存数据库里的已刷值，Redis 里存还没刷走的增量。

生成客户端并迁移：

```bash
pnpm prisma contract emit
pnpm db:migrate
```

上面第一条命令生成 Prisma 8 客户端，第二条把表同步到 PostgreSQL。

创建文章模块：

```bash
pnpm exec nest g resource article --no-spec
pnpm exec nest g resource user --no-spec
```

`--no-spec` 让生成结果保持最小。先生成两个模块，后面只保留文章查询和阅读接口。

插两条初始文章：

```ts
// src/app.controller.ts
import { Controller, Get } from '@nestjs/common';
import { ArticlesService } from './article/articles.service.js';

@Controller()
export class AppController {
  constructor(private readonly articles: ArticlesService) {}

  @Get('init-data')
  async initData() {
    await this.articles.create({
      title: '基于 Axios 封装双 token 无感刷新',
      content: '用户登录之后，会返回一个用户标识。',
    });
    await this.articles.create({
      title: 'Three.js 手写跳一跳小游戏',
      content: '玩家从一个方块跳到下一个方块。',
    });
    return 'done';
  }
}
```

这段代码通过服务创建两条文章。真实的 seed 可以放到 `prisma/seed.ts`，这里先用接口方便观察。

启动项目后访问：

```bash
curl -s http://localhost:3000/init-data
```

这里调用 `initData()`，把两条示例文章写进数据库。

【预期输出】

```text
done
```

浏览器看到 `done`：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b41c9f560eb44c87bd7f2ef913f59c86~tplv-k3u1fbpfcp-watermark.image?)

数据库里能看到插入语句：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2d1726aa77334d79b5430b2df16e7e19~tplv-k3u1fbpfcp-watermark.image?)

文章表里已经有数据：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f4ea593b965a4509941e46f57d2251c4~tplv-k3u1fbpfcp-watermark.image?)

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0c0d4d171eb14fdebfe891e53e1ce7b9~tplv-k3u1fbpfcp-watermark.image?)

先做最直接的版本，每次阅读都改数据库：

```ts
// 片段：src/article/articles.service.ts
async view(id: string): Promise<number> {
  const article = await this.articles.findById(id);
  if (!article) throw new NotFoundException('文章不存在');

  await this.articles.updateViewCount(id, article.viewCount + 1);
  return article.viewCount + 1;
}
```

`findById` 先查文章，`updateViewCount` 再写回新值。功能没问题，但两次数据库往返，热门文章还会争同一行。

调用接口：

```bash
curl -s http://localhost:3000/article/文章ID/view
```

这里请求 `view()`，读出当前阅读量后加一。

【预期输出】

```text
8
```

数据库里的阅读量跟着变了：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0909a6305c95493997cd6f34f2fbccba~tplv-k3u1fbpfcp-watermark.image?)

刷新几次会一直增加：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/31879fdb321a4f5994a1fe2ba3dc09be~tplv-k3u1fbpfcp-watermark.image?)

接下来把计数搬到 Redis。

创建 Redis 模块：

```bash
pnpm exec nest g module redis
pnpm exec nest g service redis --no-spec
```

上面两条命令生成 Redis 模块和服务文件，后面的连接代码分别放进这两个文件。

生成模块和服务后，在模块里连接 Redis：

```ts
// src/redis/redis.module.ts
import { Global, Module } from '@nestjs/common';
import Redis from 'ioredis';
import { RedisService } from './redis.service.js';

@Global()
@Module({
  providers: [
    {
      provide: 'REDIS_CLIENT',
      useFactory: () =>
        new Redis({
          host: process.env.REDIS_HOST ?? '127.0.0.1',
          port: Number(process.env.REDIS_PORT ?? 6379),
        }),
    },
    RedisService,
  ],
  exports: ['REDIS_CLIENT', RedisService],
})
export class RedisModule {}
```

`@Global()` 让文章模块不用重复 import。`useFactory` 创建连接，连接实例由 Nest 管理。

封装 Hash 操作：

```ts
// src/redis/redis.service.ts
import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';

@Injectable()
export class RedisService {
  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  async getHash(key: string): Promise<Record<string, string>> {
    return this.redis.hgetall(key);
  }

  async setHash(key: string, value: Record<string, string | number>) {
    await this.redis.hset(key, value);
  }

  async ttl(key: string): Promise<number> {
    return this.redis.ttl(key);
  }

  set(
    key: string,
    value: string,
    ttlSeconds: number,
    mode: 'NX' | 'XX' = 'NX',
  ): Promise<'OK' | null> {
    return this.redis.set(key, value, 'EX', ttlSeconds, mode);
  }
}
```

`hgetall` 一次取出整个 Hash，`hset` 批量写字段。文章数多时不要每次取整个大 Hash，后面会改成分桶。

把 `view` 改成先读 Redis：

```ts
// 片段：src/article/articles.service.ts
async view(id: string): Promise<number> {
  const key = `article:${id}`;
  const cached = await this.redis.getHash(key);

  if (!cached.viewCount) {
    const article = await this.articles.findById(id);
    if (!article) throw new NotFoundException('文章不存在');

    const next = article.viewCount + 1;
    await this.articles.updateViewCount(id, next);
    await this.redis.setHash(key, {
      viewCount: next,
      likeCount: article.likeCount,
      collectCount: article.collectCount,
    });
    return next;
  }

  const next = Number(cached.viewCount) + 1;
  await this.redis.setHash(key, { viewCount: next });
  return next;
}
```

这段代码第一次访问从数据库读，之后都读写 Redis。数据库里的旧值暂时不变。

这时接口已经返回新数字，Redis 里也有 Hash：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1e530ee6adad439ab08a6808947b4377~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2246&h=838&e=png&b=1a1a1a)

再刷新页面，数据库不会更新：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/026c9f9fe0ab42b696cf2717c38a9a5c~tplv-k3u1fbpfcp-watermark.image#?w=1270&h=670&e=gif&f=19&b=fbfbfb)

Redis 里的数字继续涨：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/acb2f7c7a439424b81a837c26e163db9~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1924&h=738&e=png&b=1c1c1c)

数据库暂时还是旧值：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f0e47c613c6f475881a4f8a93aa3afe2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1042&h=240&e=png&b=fafafa)

Redis 重启会丢数据，所以要把增量刷回数据库。

装定时任务模块：

```bash
pnpm add @nestjs/schedule@6.0.1
```

上面命令安装 Nest 的定时任务模块，`@Cron` 装饰器由它提供。

在 `AppModule` 注册：

```ts
import { ScheduleModule } from '@nestjs/schedule';

@Module({
  imports: [ScheduleModule.forRoot()],
})
export class AppModule {}
```

这里 `forRoot()` 会扫描 `@Cron` 装饰器，把任务注册到调度器。

先写一个每 10 秒执行的任务，观察它有没有跑：

```ts
// src/task/task.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

@Injectable()
export class TaskService {
  private readonly logger = new Logger(TaskService.name);

  @Cron(CronExpression.EVERY_10_SECONDS)
  handleCron() {
    this.logger.log('task execute');
  }
}
```

`@Cron` 接收 cron 表达式或枚举。`EVERY_10_SECONDS` 方便本地观察。

控制台每十秒打印一次：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ebee4294bf994a3e8f057dfe909b3d14~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1084&h=738&e=png&b=181818)

看到日志，说明调度器工作。

把刷库方法放进文章服务：

```ts
// 片段：src/article/articles.service.ts
async flushRedisToDb(): Promise<void> {
  const keys = await this.redis.keys('article:*');

  for (const key of keys) {
    const data = await this.redis.getHash(key);
    const [, id] = key.split(':');
    if (!id || !data.viewCount) continue;

    await this.articles.updateViewCount(id, Number(data.viewCount));
  }
}
```

这段代码先找所有文章 key，再逐篇更新。文章少时够用，量大时要批量更新。

任务每分钟调用一次：

```ts
// 片段：src/task/task.service.ts
@Cron(CronExpression.EVERY_MINUTE)
async flushViews() {
  await this.articles.flushRedisToDb();
}
```

每分钟把 Redis 的阅读量写回 PostgreSQL。先观察日志和数据库，再改成低峰期执行。

任务执行时能看到更新语句：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8b2ded51d38646a0b1a6fc54b16a0fb9~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1176&h=180&e=png&b=191919)

数据库随之更新：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/64857cb5a78745028c80ea6d1da94b74~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1048&h=236&e=png&b=f9f9f9)

最后把执行时间改到凌晨 4 点：

```ts
@Cron(CronExpression.EVERY_DAY_AT_4AM)
async flushViews() {
  await this.articles.flushRedisToDb();
}
```

这段代码把刷库任务改到每天凌晨 4 点执行。

低峰期刷库，白天只写 Redis。阅读量允许延迟，这个方案可以接受。

还有“同一个人重复刷新”的问题。每次阅读时写一个 10 分钟过期的标记：

```ts
// 片段：src/article/articles.service.ts
async view(id: string, viewerId: string): Promise<number> {
  const marker = `viewed:${viewerId}:${id}`;
  const fresh = await this.redis.set(marker, '1', 600, 'NX');
  const key = `article:${id}`;
  const cached = await this.redis.getHash(key);

  let current: number;
  if (!cached.viewCount) {
    const article = await this.articles.findById(id);
    if (!article) throw new NotFoundException('文章不存在');
    current = article.viewCount;
  } else {
    current = Number(cached.viewCount);
  }

  if (!fresh) return current;

  const next = current + 1;
  await this.redis.setHash(key, { viewCount: next });
  return next;
}
```

`SET NX EX` 只有 key 不存在时才成功。十分钟内第二次刷新拿不到标记，阅读量不加。

登录用户传 `user.id`，匿名用户传 Cookie 里的随机访客 id。不要用 IP，同一个出口后面可能是一整栋楼。

前端阅读文章时调用：

```ts
// src/api/article.ts
export async function readArticle(id: string): Promise<number> {
  const response = await fetch(`/api/articles/${id}/view`, {
    method: 'POST',
    credentials: 'include',
  });

  if (!response.ok) throw new Error(`阅读计数失败：${response.status}`);

  const data = (await response.json()) as { viewCount: number };
  return data.viewCount;
}
```

页面打开时调用这个函数，把返回的 `viewCount` 渲染到文章标题下面。

Redis 丢了，最多丢一个刷库周期的阅读量。余额、库存不能这样处理。

多副本部署时，每个实例都会跑定时任务。要么用分布式锁，要么把刷库任务单独部署一份。

`KEYS article:*` 在 key 多时会阻塞 Redis。线上改用 `SCAN`，或者按天/小时分 key。

## 参考链接

- [Nest 官方文档：Task Scheduling](https://docs.nestjs.com/application/task-scheduling)
- [Nest 官方文档：Redis](https://docs.nestjs.com/microservices/redis)
- [Redis 官方文档：SET](https://redis.io/docs/latest/commands/set/)
- [Redis 官方文档：SCAN](https://redis.io/docs/latest/commands/scan/)

<!-- chapter-nav:start -->
---

← [11.06 使用阿里云的邮件和短信服务](./117-使用阿里云的邮件和短信服务.md) · [返回教程目录](./README.md) · [11.08 Nest 的三种定时任务](./119-Nest的三种定时任务.md) →
<!-- chapter-nav:end -->
