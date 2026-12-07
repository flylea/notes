# 08.03 ioredis 与 cache-manager 的选择

上一节我们在 Nest 里直接接了 Redis。

你会问：Nest 官方文档里不是用 cache-manager 吗？为什么不用它？

官方文档的缓存章节确实用了 cache-manager：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cb5f906d5c884a7097eaeb9aaf3c2f49~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1734&h=848&s=127296&e=png&b=fafafa)

cache-manager 有它的好处。它能统一内存、Redis 等存储，`get`、`set`、`del` 很简单。

但它的能力也停在这里。

先试一下就知道了。

## 先用 cache-manager 做一次缓存

创建项目：

```bash
pnpm dlx @nestjs/cli@12 new cache-manager-demo --package-manager pnpm --skip-tests
cd cache-manager-demo
pnpm add @nestjs/cache-manager cache-manager
```

上面命令装好依赖，接着启动项目。

```bash
pnpm start:dev
```

【预期输出】`Nest application successfully started`。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0f1ad82a40f6455182b49aea9bda3c2c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1580&h=346&s=114543&e=png&b=181818)

在 `AppModule` 注册缓存：

```ts
// src/app.module.ts
import { Module } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

@Module({
  imports: [
    CacheModule.register({
      ttl: 60_000,
      isGlobal: true,
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

`ttl` 的单位是毫秒。`60_000` 表示 60 秒。

默认存储是进程内存。要换成 Redis，后面再加 Redis store。

在 controller 里注入 `CacheManager`，加三个路由：

```ts
// src/app.controller.ts
import {
  Controller,
  Get,
  Inject,
  Query,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Inject(CACHE_MANAGER)
  private cacheManager: Cache;

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('set')
  async set(@Query('value') value: string): Promise<string> {
    await this.cacheManager.set('kkk', value);
    return 'done';
  }

  @Get('get')
  async get(): Promise<string | undefined> {
    return this.cacheManager.get<string>('kkk');
  }

  @Get('del')
  async del(): Promise<string> {
    await this.cacheManager.del('kkk');
    return 'done';
  }
}
```

这段 controller 用 `set` 写缓存，`get` 读缓存，`del` 删缓存。

先访问 `get`：

```bash
curl http://localhost:3000/get
```

【预期输出】空响应。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6327531b1a4e4aeb9a4812208969d6a9~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=632&h=200&s=15474&e=png&b=ffffff)

再 `set` 一个值：

```bash
curl 'http://localhost:3000/set?value=111'
curl http://localhost:3000/get
```

【预期输出】第二次请求返回 `111`。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3a1c1d14207a44aa86f9e941e65ce82f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=612&h=190&s=15558&e=png&b=ffffff)

删除后再读：

```bash
curl http://localhost:3000/del
curl http://localhost:3000/get
```

【预期输出】又变成空响应。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0f09be1d28c64466b4aae5fdb560e1d0~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=608&h=170&s=14784&e=png&b=ffffff)

这一套很简单。

## 用拦截器自动缓存接口

cache-manager 还带了一个 `CacheInterceptor`，可以自动缓存 handler 的返回值：

```ts
// src/app.controller.ts
import { CacheInterceptor, CacheTTL } from '@nestjs/cache-manager';
import {
  Controller,
  Get,
  Query,
  UseInterceptors,
} from '@nestjs/common';

@Get('aaa')
@UseInterceptors(CacheInterceptor)
@CacheTTL(60_000)
aaa(@Query('a') a: string): string {
  console.log('aaa', a);
  return 'aaa';
}
```

这段代码给 handler 挂上 `CacheInterceptor`。第一次访问 `/aaa?a=1`，控制台打印 `aaa 1`。

再刷新几次，参数不变，控制台不再打印。

参数改成 `a=2`，控制台又打印一次。

原理是拦截器拿请求路径加查询串做 key。路径和参数相同，就直接返回缓存。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1ec8759b36634adab88210743bd88faf~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=678&h=442&s=69269&e=png&b=1f1f1f)

这看起来很省事。

但 key 只有路径和查询串，没有用户、租户和语言。

如果缓存的是“我的预订”，用户 A 请求 `/bookings`，结果会被用户 B 直接拿到。

接口级缓存很方便，也最容易把用户数据串在一起。

## 把缓存换成 Redis

默认缓存放在进程内存里。多副本部署时，每个 Pod 各存一份，删不干净。

要换 Redis，安装 Redis store：

```bash
pnpm add @keyv/redis
```

上面命令只安装 Redis store。下面在 `AppModule` 里换 store：

```ts
// src/app.module.ts
import { Module } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { createKeyv } from '@keyv/redis';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

@Module({
  imports: [
    CacheModule.registerAsync({
      isGlobal: true,
      useFactory: async () => {
        const redisStore = createKeyv('redis://127.0.0.1:6379');

        redisStore.on('error', (error) => {
          console.error('Redis cache error', error);
        });

        return {
          stores: [redisStore],
          ttl: 60_000,
        };
      },
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

这段配置把默认内存 store 换成 Redis。`createKeyv` 返回一个 Keyv store，cache-manager 通过 Keyv 接 Redis。

Redis store 要挂 `error` 监听。连接断开时，没有人接住错误，进程可能直接退出。

这时候在 RedisInsight 里能看到缓存 key：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0de8a6755a334810a5db949b32357e49~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1570&h=666&s=95461&e=png&b=131313)

看得到 key，才能排查缓存到底有没有写进去。

## cache-manager 为什么不够

cache-manager 的核心 API 就是 `get`、`set`、`del`。

Redis 不止这些。

它还有 list、hash、zset、geo，还有 pipeline、Lua、pub/sub、Stream。

用 cache-manager 时，这些能力都被挡在抽象层后面：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1bea0047201f432d9a678f8fb2c6a67e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=646&h=290&s=50209&e=png&b=212121)

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/53e32c9431f647fb9ac188d3e4f0b996~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=686&h=248&s=48930&e=png&b=212121)

而 cache-manager 只暴露少数几个方法：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d1dfbfad0c0e4f109e0063278a25f75c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=618&h=276&s=38615&e=png&b=212121)

要用排行榜、附近搜索、分布式锁，还是得自己封装 Redis。

那不如一开始就用 `ioredis`。

## 自己实现一个缓存拦截器

你可能会说，`CacheInterceptor` 很方便。

接口缓存一般用得不多。真要做，自己写一个也不难。

先把 Redis 客户端注册成 provider：

```ts
// src/app.module.ts
import { Module } from '@nestjs/common';
import { Redis } from 'ioredis';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { MyCacheInterceptor } from './my-cache.interceptor.js';

@Module({
  controllers: [AppController],
  providers: [
    AppService,
    MyCacheInterceptor,
    {
      provide: 'REDIS_CLIENT',
      useFactory: async () => {
        const client = new Redis('redis://127.0.0.1:6379');
        client.on('error', (error) => {
          console.error('Redis Client Error', error);
        });
        return client;
      },
    },
  ],
})
export class AppModule {}
```

这段代码注册 Redis 客户端和拦截器。创建拦截器：

```bash
pnpm exec nest g interceptor my-cache --no-spec --flat
```

接着实现拦截器：

```ts
// src/my-cache.interceptor.ts
import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { of, tap } from 'rxjs';
import type { NodeRequest } from '@nestjs/platform-node';

@Injectable()
export class MyCacheInterceptor implements NestInterceptor {
  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<NodeRequest>();
    const key = `cache:${request.url}`;
    const value = await this.redis.get(key);

    if (value) {
      return of(JSON.parse(value));
    }

    return next.handle().pipe(
      tap((result) => {
        void this.redis.set(key, JSON.stringify(result), 'EX', 60);
      }),
    );
  }
}
```

这段拦截器用 `request.url` 做 key。`request.url` 是当前请求的路径加查询串。

`redis.get` 命中就直接返回，用 `of` 包成 Observable。

没命中就执行 handler，再把结果写回 Redis。

在接口上使用：

```ts
// src/app.controller.ts
import { UseInterceptors } from '@nestjs/common';
import { MyCacheInterceptor } from './my-cache.interceptor.js';

@Get('aaa')
@UseInterceptors(MyCacheInterceptor)
aaa(): string {
  console.log('handler executed');
  return 'aaa';
}
```

挂上自定义拦截器后，多次刷新只会执行一次 handler。

在 RedisInsight 里能看到对应的 key：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3a38b9f715a44ffebab0bb6b737cfcc3~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1206&h=632&s=74637&e=png&b=151515)

这样，接口缓存和 Redis 命令都在同一套客户端里。

## 怎么选

需求只在 HTTP 响应缓存这一层，cache-manager 够用。

要用 Redis 的 hash、zset、geo、pipeline、Lua 和分布式锁，直接用 `ioredis`。

两套可以共存，但会有两组连接、两套 key 和两条失效路径。

出问题时，先判断是 cache-manager 写的，还是业务代码写的。

中小项目统一成一套更省心。

这套教程后面统一用 `ioredis`，自己封装 RedisModule。

## 参考链接

- [Nest 缓存](https://docs.nestjs.com/data/caching)：`CacheModule` 和缓存拦截器。
- [cache-manager](https://github.com/jaredwray/cacheable/tree/main/packages/cache-manager)：多级缓存和存储适配器。
- [Keyv](https://keyv.org/docs/)：cache-manager 的存储接口。
- [ioredis](https://github.com/redis/ioredis)：直接操作 Redis 的客户端。

<!-- chapter-nav:start -->
---

← [08.02 在 Nest 里操作 Redis](./069-在Nest里操作Redis.md) · [返回教程目录](./README.md) · [08.04 Redis 过期、淘汰与内存上限](./071-Redis过期淘汰.md) →
<!-- chapter-nav:end -->
