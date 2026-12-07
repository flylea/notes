# 08.02 在 Nest 里操作 Redis

前面我们用 `redis-cli` 和 RedisInsight 入门了 Redis。

那在 Node 里怎么操作 Redis？

这就要用 Redis 的 Node 客户端。

Redis 有很多 Node 客户端包：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0ee372edb494479a868020cda99a4a0b~tplv-k3u1fbpfcp-watermark.image)

最常用的两个是 `redis` 和 `ioredis`。

这套教程统一用 `ioredis`。它的连接控制更细，断线重连、离线队列和错误事件都容易配置。

先建一个普通 Node 项目试一下：

```bash
mkdir redis-node-demo
cd redis-node-demo
pnpm init
pnpm add ioredis@6
```

`ioredis` 6 是当前的客户端版本，Redis 服务端用上一节的 Redis 8。

新建 `index.ts`：

```ts
// index.ts
import { Redis } from 'ioredis';

const redis = new Redis('redis://127.0.0.1:6379');

redis.on('error', (error) => {
  console.error('Redis Client Error', error);
});

const keys = await redis.keys('*');
console.log(keys);

await redis.quit();
```

这段代码用 `new Redis(url)` 建立一条到 Redis 的 TCP 长连接。

`redis.on('error', ...)` 必须挂上。没有 `error` 监听时，一次断线就可能把 Node 进程带崩。

`keys('*')` 对应 Redis 的 `KEYS *`，会返回当前所有 key。

执行：

```bash
pnpm tsx index.ts
```

【预期输出】打印一个数组，里面有上一节写入的 key。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/82bc3c74c1214f708d29eb861cdb881a~tplv-k3u1fbpfcp-watermark.image)

再写一个 hash：

```ts
await redis.hset('user:1', {
  name: 'guang',
  role: 'ADMIN',
});

const user = await redis.hgetall('user:1');
console.log(user);
```

【预期输出】`{ name: 'guang', role: 'ADMIN' }`。

Redis 的每条命令，`ioredis` 基本都有同名方法。`hset`、`hgetall`、`lpush`、`zadd` 都能直接调用。

在 RedisInsight 里能看到写入的数据：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/097ecb127c7a46d6afa2bc8b67850921~tplv-k3u1fbpfcp-watermark.image)

普通 Node 项目里这样用就够了。

那 Nest 里怎么接？

## 创建 Nest 项目

```bash
pnpm dlx @nestjs/cli@12 new nest-redis --package-manager pnpm --skip-tests
cd nest-redis
pnpm add ioredis@6 @nestjs/platform-node@^12.6.3
```

先换成 NodeAdapter：

```ts
// src/main.ts
import { NestFactory } from '@nestjs/core';
import { NestNodeApplication, NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create<NestNodeApplication>(
  AppModule,
  new NodeAdapter(),
);

await app.listen(process.env.PORT ?? 3000);
```

`NestFactory.create` 的第二个参数是 `new NodeAdapter()`。

它告诉 Nest：底层 HTTP 请求交给 NodeAdapter 处理。

## 把连接注册成 Provider

在 `AppModule` 里加一个自定义 provider：

```ts
// src/app.module.ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { Redis } from 'ioredis';

@Module({
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: 'REDIS_CLIENT',
      useFactory: async () => {
        const client = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
        });

        client.on('error', (error) => {
          console.error('Redis Client Error', error);
        });

        await client.connect();
        return client;
      },
    },
  ],
})
export class AppModule {}
```

`provide: 'REDIS_CLIENT'` 是这个 provider 的 token。

`useFactory` 在应用启动时执行。它在里面创建连接，再把客户端返回给 Nest。

`lazyConnect: true` 表示先创建对象，等 `connect()` 时再真正连接。

`enableOfflineQueue: false` 表示断线后新命令立刻失败，不堆在内存里等。

`maxRetriesPerRequest: 1` 表示单条命令最多重试一次，失败要尽快返回。

然后把它注入到 service：

```ts
// src/app.service.ts
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';

@Injectable()
export class AppService {
  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  async getHello(): Promise<string> {
    const keys = await this.redis.keys('*');
    console.log(keys);
    return `Redis keys: ${keys.length}`;
  }
}
```

`@Inject('REDIS_CLIENT')` 让 Nest 找到前面注册的客户端。

`keys` 是异步方法，所以 `getHello` 要加 `async`。

controller 也跟着改成异步：

```ts
// src/app.controller.ts
import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): Promise<string> {
    return this.appService.getHello();
  }
}
```

上面的 controller 把 service 返回的 Promise 原样交给 Nest。

启动：

```bash
pnpm start:dev
```

【预期输出】终端出现 `Nest application successfully started`。

浏览器访问 `http://localhost:3000`：

```text
Redis keys: 4
```

控制台也会打印 Redis 里的 key：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d51073000fef4d49a3b47f332d4a4676~tplv-k3u1fbpfcp-watermark.image)

这就是在 Nest 里操作 Redis 的基本方式。

## 封装 RedisService

直接注入 `REDIS_CLIENT` 适合先跑通。业务代码里，把常用操作收进一个 service 更好维护。

```ts
// src/redis/redis.service.ts
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';

@Injectable()
export class RedisService {
  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  async getJson<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.redis.get(key);
      return raw === null ? null : (JSON.parse(raw) as T);
    } catch (error) {
      console.warn('Redis 读取失败，回源', error);
      return null;
    }
  }

  async setJson(
    key: string,
    value: unknown,
    ttlSeconds: number,
  ): Promise<void> {
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch (error) {
      console.warn('Redis 写入失败，跳过缓存', error);
    }
  }

  async del(key: string): Promise<void> {
    await this.redis.del(key);
  }
}
```

`getJson` 把 Redis 里的字符串反序列化成对象。没命中或 Redis 不可用时返回 `null`。

`setJson` 把对象序列化后写入，并设置过期时间。`del` 删除一个 key。

要把 service 暴露给别的模块，建一个全局模块：

```ts
// src/redis/redis.module.ts
import { Global, Module } from '@nestjs/common';
import { Redis } from 'ioredis';
import { RedisService } from './redis.service.js';

@Global()
@Module({
  providers: [
    RedisService,
    {
      provide: 'REDIS_CLIENT',
      useFactory: async () => {
        const client = new Redis(
          process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
        );

        client.on('error', (error) => {
          console.error('Redis Client Error', error);
        });

        await client.connect();
        return client;
      },
    },
  ],
  exports: [RedisService],
})
export class RedisModule {}
```

`@Global()` 让别的模块不用重复 import。`exports` 把 `RedisService` 暴露出去。

`AppModule` 导入 `RedisModule` 后，删掉原来的 `REDIS_CLIENT` provider。后面的认证章节都复用这个 service。

## 关掉连接

应用退出时，连接要关掉：

```ts
// src/app.service.ts
import {
  Inject,
  Injectable,
  type OnModuleDestroy,
} from '@nestjs/common';
import type { Redis } from 'ioredis';

@Injectable()
export class AppService implements OnModuleDestroy {
  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  async getHello(): Promise<string> {
    const keys = await this.redis.keys('*');
    return `Redis keys: ${keys.length}`;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis.status === 'ready' || this.redis.status === 'connect') {
      await this.redis.quit();
    } else {
      this.redis.disconnect();
    }
  }
}
```

这段代码在应用退出时调用 `quit()`。它会发 `QUIT`，等在途命令跑完。

`disconnect()` 直接断开，适合连接已经不健康的时候。

## 连接断了会怎样

把 Redis 容器停掉：

```bash
docker stop redis
```

停掉容器后，再访问接口。

如果没写 `try/catch`，接口会返回 500。日志里能看到 `ECONNREFUSED` 或 `Connection is closed`。

缓存是加速层，不应该把主业务带死。

简单业务可以这样降级：

```ts
async getHello(): Promise<string> {
  try {
    const keys = await this.redis.keys('*');
    return `Redis keys: ${keys.length}`;
  } catch (error) {
    console.warn('Redis 不可用，跳过缓存', error);
    return 'Redis unavailable';
  }
}
```

这段代码在 Redis 出错时返回降级结果，主业务继续。

设计上要分清两类数据：

- 缓存丢了还能查 PostgreSQL，这类可以降级。
- refresh token、幂等键、分布式锁，不能静默失败，这类要直接返回 503。

Redis 重新启动后，`ioredis` 会自动重连。恢复后接口又能命中缓存。

这样，Nest 就能通过 provider 管理 Redis 连接，在 service 里执行各种命令。

## 参考链接

- [ioredis](https://github.com/redis/ioredis)：连接、重连和常用命令。
- [Nest 自定义 Provider](https://docs.nestjs.com/fundamentals/dependency-injection)：用工厂函数管理 Redis 连接。
- [Redis 命令参考](https://redis.io/docs/latest/commands/)：全部命令和参数。

<!-- chapter-nav:start -->
---

← [08.01 Redis 入门](./068-Redis入门.md) · [返回教程目录](./README.md) · [08.03 ioredis 与 cache-manager 的选择](./070-ioredis与cache-manager的选择.md) →
<!-- chapter-nav:end -->
