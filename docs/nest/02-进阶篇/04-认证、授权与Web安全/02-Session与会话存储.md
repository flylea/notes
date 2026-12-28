# Session 与会话存储

登录成功后，浏览器只带回一个 Cookie，服务器怎样知道它属于哪个用户。

常见做法是让浏览器保存随机会话 ID，把用户资料和过期时间保存在服务端。

这种服务端保存的登录状态就是 Session，浏览器携带的随机会话 ID 常叫 `sid`。

![浏览器只保存 sid，服务端会话存储保存用户、过期时间和撤销状态](../../assets/0322-1-session-store.svg)

*图 1：Session 把用户状态留在服务端，Cookie 中只放无法猜测的会话 ID。*

## 把登录状态保存在服务端

先用内存 `Map` 写一个教学版 `SessionStore`。

真实项目会把同一份结构放进 Redis 或数据库，方法职责保持不变。

```ts
import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';

interface SessionRecord {
  userId: string;
  expiresAt: number;
}

@Injectable()
export class SessionStore {
  private readonly sessions = new Map<string, SessionRecord>();

  create(userId: string, ttlMs = 7 * 24 * 60 * 60 * 1000): string {
    const sessionId = randomBytes(32).toString('base64url');
    this.sessions.set(sessionId, {
      userId,
      expiresAt: Date.now() + ttlMs,
    });
    return sessionId;
  }

  read(sessionId: string): SessionRecord | undefined {
    const record = this.sessions.get(sessionId);
    if (!record) return undefined;

    if (record.expiresAt <= Date.now()) {
      this.sessions.delete(sessionId);
      return undefined;
    }
    return record;
  }

  destroy(sessionId: string): void {
    this.sessions.delete(sessionId);
  }
}
```

`create()` 生成 32 字节随机值，并用独立过期时间记录这次登录，攻击者无法通过递增数字猜到其他会话。

`read()` 在每次读取时检查过期时间，过期记录会从存储中删除。

`destroy()` 删除服务端记录，注销是否生效由这里决定。

登录接口创建会话后，把 `sid` 写入 `HttpOnly` Cookie。

```ts
@Post('login')
async login(
  @Body({ schema: loginSchema }) input: LoginInput,
  @Res({ passthrough: true }) response: NodeResponse,
) {
  const user = await this.authService.verifyCredentials(input);
  const sessionId = this.sessions.create(user.id);

  response.setHeader(
    'Set-Cookie',
    `sid=${sessionId}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`,
  );
  return { user };
}
```

上面的登录接口把用户 ID 交给 `SessionStore`，响应只把随机会话 ID 交给浏览器。

密码验证成功后不保留旧会话 ID，可以降低会话固定攻击的机会。

用户本来已经有匿名 Cookie 时，登录成功也应生成新的 `sid` 并让旧值失效。

保护接口的 Guard 读取 Cookie，再用会话 ID 查询服务端记录。

```ts
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly sessions: SessionStore) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<NodeRequest>();
    const sid = readCookie(request.headers.cookie, 'sid');
    const session = sid ? this.sessions.read(sid) : undefined;

    if (!session) {
      throw new UnauthorizedException('请先登录');
    }

    Object.assign(request, { userId: session.userId });
    return true;
  }
}
```

这段 `SessionGuard` 不信任 Cookie 里的用户编号，只把随机会话 ID 当成服务端查询键。

会话 ID 不存在、已经过期或已经注销时，接口统一返回 401。

控制器可以从 `request.userId` 读取用户 ID，不需要客户端再提交一次。

## 注销、过期与共享存储

注销接口先从服务端删除会话，再返回过期 Cookie。

```ts
@Post('logout')
@HttpCode(204)
logout(
  @Req() request: NodeRequest,
  @Res({ passthrough: true }) response: NodeResponse,
) {
  const sid = readCookie(request.headers.cookie, 'sid');
  if (sid) this.sessions.destroy(sid);

  response.setHeader(
    'Set-Cookie',
    'sid=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
  );
}
```

这段代码先删除服务端记录，再让浏览器删除 `sid`。

即使有人保留了旧 Cookie，再次请求也查不到会话。

修改密码、禁用账号和发现异常登录时，应删除该用户的全部会话。

`SessionStore` 还需要按 `userId` 保存索引，才能一次撤销该用户的所有登录设备。

![多个 API 实例共享同一个会话存储，注销或过期状态对所有实例生效](../../assets/0322-2-shared-session-store.svg)

*图 2：单机内存会话在重启或多实例后互相不可见，共享存储让所有实例读取同一份登录状态。*

内存 `Map` 只在当前进程有效。

应用重启后所有会话消失，用户会被要求重新登录。

部署两个 API 实例时，请求落到不同实例会看到不同的 `Map`，表现为“偶尔自动退出”。

这类问题需要把会话记录移到 Redis 或数据库，并给过期时间设置存储层 TTL。

共享存储只保存随机会话 ID 和用户关系，不保存密码。

把会话 ID 放进日志、错误上报或前端可读 Cookie 都会扩大泄露面。

## 常见失败与恢复

所有受保护请求都返回 401 时，先检查浏览器是否发送了 `sid`。

再检查 `Secure` 是否让本地 HTTP 调试无法带回 Cookie。

本地开发可以只在 `NODE_ENV=development` 时关闭 `Secure`，生产环境保持开启。

登录后偶发 401 时，检查是否配置了多个实例却仍使用进程内存。

注销后旧请求仍然成功时，检查 Guard 是否只验证 Cookie 签名而没有查询服务端会话。

会话记录泄露时，删除受影响用户的全部会话并要求重新登录。

服务端还需要限制登录尝试次数，避免攻击者通过大量密码猜测建立会话。

Session 解决了服务端撤销问题，但跨域 API 和移动端更习惯在请求头中携带 Bearer Token。

下一篇比较会话 ID、JWT、访问令牌和刷新令牌各自保存了什么。

## 参考拆解：分布式 Session

下面保留参考教程的步骤、代码和截图，用来对照理解概念。示例里出现的 Express、`@nestjs/platform-express`、`@nestjs/swagger`、`class-validator`、cookie-parser 或 Redis 依赖属于参考项目背景；当前主线按 NestJS 12、NodeAdapter、Zod 4、Prisma 8 与官方认证包编写，新项目不要直接照抄这些依赖组合。

**分布式 session**

session 是把状态数据保存在服务端，那么问题来了，如果有多台服务器呢？

当并发量上去了，单台服务器根本承受不了，自然需要做集群，也就需要多台服务器来提供服务。

而且现在后端还会把不同的功能拆分到不同的服务中，也就是微服务架构，自然也需要多台服务器。

那不同服务器之间的 session 怎么同步？

![图 3](../../assets/nest-ref/d589434b68db.webp)

*图 3：参考教程中与“那不同服务器之间的 session 怎么同步？”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/84a780b5c8ba496b8c72bd60c7d7e1cc~tplv-k3u1fbpfcp-watermark.image?)。*

登录之后 session 是保存在某一台服务器的，之后可能会访问到别的服务器，这时候那台服务器是没有对应的 session 的，就没法完成对应的功能。

这个问题的解决有两种方案：

一种是 session 复制，也就是通过一种机制在各台机器自动复制 session，并且每次修改都同步下。

这个有对应的框架来做，比如 java 的 spring-session。

各台服务器都做了 session 复制了，那你访问任何一台都能找到对应的 session。

还有一种方案是把 session 保存在 redis，这样每台服务器都去那里查，只要一台服务器登录了，其他的服务器也就能查到 session，这样就不需要复制了。

分布式会话的场景，redis + session 的方案更常用一点。

还好，session 在分布式时的这个问题也算是有解决方案的。

但你你以为这就完了么？

session + cookie 还有跨域的问题：

## 参考拆解：基于 Redis 实现分布式 Session

前面我们学习了登录鉴权的两种方式 session 和 jwt。

session 是在服务端保存用户数据，然后通过 cookie 返回 sessionId。

cookie 在每次请求的时候会自动带上，服务端就能根据 sessionId 找到对应的 session，拿到用户的数据

![图 4](../../assets/nest-ref/3543a4cdc6f9.png)

*图 4：参考教程中与“session 是在服务端保存用户数据，然后通过 cookie 返回 ses…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c5298508d5b74d4585c58b0034a96125~tplv-k3u1fbpfcp-watermark.image?)。*

而 jwt 是把所有的用户数据保存在加密后的 token 里返回，客户端只要在 authorization 的 header 里带上 token，服务端就能从中解析出用户数据。

![图 5](../../assets/nest-ref/8fdb51d24c99.png)

*图 5：参考教程中与“而 jwt 是把所有的用户数据保存在加密后的 token 里返回，客户端只要…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/95fd322ae4ec4b2bba3973405a659de4~tplv-k3u1fbpfcp-watermark.image?)。*

jwt 天然是支持分布式的，比如有两个服务器的时候，任何一个服务器都能从 token 出拿到用户数据：

![图 6](../../assets/nest-ref/e373e82b63ee.png)

*图 6：参考教程中与“jwt 天然是支持分布式的，比如有两个服务器的时候，任何一个服务器都能从 t…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c2d4af048e3e4c1f965b23f6184f7a70~tplv-k3u1fbpfcp-watermark.image?)。*

但是 session 的方式不行，它的数据是存在单台服务器的内存的，如果再请求另一台服务器就找不到对应的 session 了：

![图 7](../../assets/nest-ref/9a856eebffbf.png)

*图 7：参考教程中与“但是 session 的方式不行，它的数据是存在单台服务器的内存的，如果再请…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/76f00b76e0d944d584927aa6e913ba0d~tplv-k3u1fbpfcp-watermark.image?)。*

那如何让 session 支持分布式环境呢？

一种方式就是做 session 的同步，在多台服务器之间复制 session。

另一种方式就是自己基于 redis 实现一个分布式 session 了。

这节我们就来实现一下。

首先我们来分析下思路：

分布式 session 就是在多台服务器都可以访问到同一个 session。

我们可以在 redis 里存储它：

![图 8](../../assets/nest-ref/82d0ea49e9b6.png)

*图 8：参考教程中与“我们可以在 redis 里存储它：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c92708cac3374e99a3e4a813bcfe7fe3~tplv-k3u1fbpfcp-watermark.image?)。*

用户第一次请求的时候，生成一个随机 id，以它作为 key，存储的对象作为 value 放到 redis 里。

之后携带 cookie 的时候，根据其中的 sid 来取 redis 中的值，注入 handler。

修改 session 之后再设置到 redis 里。

这样就完成了 session 的创建、保存、修改。

我们具体实现下：

```bash
nest new redis-session-test -p npm
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 9](../../assets/nest-ref/0899a5fc2020.png)

*图 9：参考教程中与“我们具体实现下：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/875d542bb4a1407f90c43798f4fe6098~tplv-k3u1fbpfcp-watermark.image?)。*

创建 nest 项目。

安装 redis 的包：

```bash
npm install --save redis
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后创建个 redis 模块：

```bash
nest g module redis
nest g service redis
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 10](../../assets/nest-ref/05fe13cd2d84.webp)

*图 10：参考教程中与“然后创建个 redis 模块：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eaf36dbe385544309bc35de23c2a45a7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=722&h=196&e=webp&b=1f1f1f)。*

在 RedisModule 创建连接 redis 的 provider，导出 RedisService，并把这个模块标记为 @Global 模块

```ts
import { Global, Module } from '@nestjs/common';
import { createClient } from 'redis';
import { RedisService } from './redis.service';

@Global()
@Module({
  providers: [
    RedisService,
    {
      provide: 'REDIS_CLIENT',
      async useFactory() {
        const client = createClient({
            socket: {
                host: 'localhost',
                port: 6379
            }
        });
        await client.connect();
        return client;
      }
    }
  ],
  exports: [RedisService]
})
export class RedisModule {}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后在 RedisService 里注入 REDIS_CLIENT，并封装一些方法：

```ts
import { Inject, Injectable } from '@nestjs/common';
import { RedisClientType } from 'redis';

@Injectable()
export class RedisService {

    @Inject('REDIS_CLIENT')
    private redisClient: RedisClientType;

    async hashGet(key: string) {
        return await this.redisClient.hGetAll(key);
    }

    async hashSet(key: string, obj: Record<string, any>, ttl?: number) {
        for(let name in obj) {
            await this.redisClient.hSet(key, name, obj[name]);
        }

        if(ttl) {
            await this.redisClient.expire(key, ttl);
        }
    }
}
```

因为我们要操作的是对象结构，比较适合使用 hash。

redis 的 hash 有这些方法：

- `HSET key field value`：设置指定哈希表 key 中字段 field 的值为 value。
- `HGET key field`：获取指定哈希表 key 中字段 field 的值。
- `HMSET key field1 value1 field2 value2 ...`：同时设置多个字段的值到哈希表 key 中。
- `HMGET key field1 field2 ...`：同时获取多个字段的值从哈希表 key 中。
- `HGETALL key`：获取哈希表 key 中所有字段和值。
- `HDEL key field1 field2 ...`：删除哈希表 key 中一个或多个字段。
- `HEXISTS key field`：检查哈希表 key 中是否存在字段 field。
- `HKEYS key`：获取哈希表 key 中的所有字段。
- `HVALUES key`：获取哈希表 key 中所有的值。
-`HLEN key`：获取哈希表 key 中字段的数量。
- `HINCRBY key field increment`：将哈希表 key 中字段 field 的值增加 increment。
- `HSETNX key field value`：只在字段 field 不存在时，设置其值为 value。

这里我们就用到 hGetAll 和 hSet 方法，再就是用 expire 设置 key 的过期时间。

这里的 Record<string, any> 是对象类型的意思。

然后再封装个 SessionModule：

```bash
nest g module session
nest g service session --no-spec
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 11](../../assets/nest-ref/71fe3890dcfd.png)

*图 11：参考教程中与“然后再封装个 SessionModule：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2c8d0a8556f24180825e213dd36958b2~tplv-k3u1fbpfcp-watermark.image?)。*

导出 SessionService，并且设置 SessionModule 为 Global：
```ts
import { Global, Module } from '@nestjs/common';
import { SessionService } from './session.service';

@Global()
@Module({
  providers: [SessionService],
  exports: [SessionService]
})
export class SessionModule {}

```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

![图 12](../../assets/nest-ref/4bdad28c88de.png)

*图 12：参考教程中与“导出 SessionService，并且设置 SessionModule 为…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/af5a3f5a84854fa9aa7f9af167eb7575~tplv-k3u1fbpfcp-watermark.image?)。*

然后实现 SessionService：

```ts
import { Inject, Injectable } from '@nestjs/common';
import { RedisService } from 'src/redis/redis.service';

@Injectable()
export class SessionService {

    @Inject(RedisService)
    private redisService: RedisService;

    async setSession(sid: string, value: Record<string, any>, ttl: number = 30 * 60) {
        if(!sid) {
            sid = this.generateSid();
        }
        await this.redisService.hashSet(`sid_${sid}`, value, ttl);
        return sid;
    }

    async getSession(sid: string) {
        return await this.redisService.hashGet(`sid_${sid}`);
    }

    generateSid() {
        return Math.random().toString().slice(2,12);
    }
}
```

setSession 就是用 sid_xx 的 key 在 redis 里创建 string 的数据结构。

getSession 是用 sid_xx 从 redis 取值。

generateSid 是生成随机的 session id

![图 13](../../assets/nest-ref/4ea7dddb8ce5.png)

*图 13：参考教程中与“generateSid 是生成随机的 session id”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/29816011bc1741f49df6715d3513503a~tplv-k3u1fbpfcp-watermark.image?)。*

setSession 的时候如果没有传入 sid，则随机生成一个，并返回 sid。

我们在 AppController 添加个方法测试下：

```ts
@Inject(SessionService)
private sessionService: SessionService;

@Get('count')
async count(@Req() req: Request, @Res() res: Response) {
    const sid = req.cookies?.sid;

    const session = await this.sessionService.getSession(sid);

}

```

这里用到 cookie，需要安装 cookie-parser 的包：

```bash
npm install --save cookie-parser
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

在 main.ts 里启用：

![图 14](../../assets/nest-ref/4e0b0f9c3c43.png)

*图 14：参考教程中与“在 main.ts 里启用：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a881300cf443467e8540debaa894ec23~tplv-k3u1fbpfcp-watermark.image?)。*

现在 getSession 返回的是 Record<string, any> 也就是对象类型，但并不知道有啥具体的属性。

![图 15](../../assets/nest-ref/5d4e49692d17.png)

*图 15：参考教程中与“现在 getSession 返回的是 Record<string, any>…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4c14008ddf454a5ea7f0b823b1aed9ac~tplv-k3u1fbpfcp-watermark.image?)。*

所以我们改造下 getSession 的类型声明加个重载：

```ts
async getSession<SessionType extends Record<string,any>>(sid: string): Promise<SessionType>;
async getSession(sid: string) {
    return await this.redisService.hashGet(`sid_${sid}`);
}
```

这样再用的时候，当不传类型参数，返回的是默认类型 Record<string, any>：

![图 16](../../assets/nest-ref/fb52c4508ee9.png)

*图 16：参考教程中与“这样再用的时候，当不传类型参数，返回的是默认类型 Record<string…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1be5e6fc8e0142cb8212d9089b2ecde4~tplv-k3u1fbpfcp-watermark.image?)。*

传入类型参数之后，返回的就是该类型了：

![图 17](../../assets/nest-ref/bc52a6b0a34b.png)

*图 17：参考教程中与“传入类型参数之后，返回的就是该类型了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/13e8b607cf6244ffb9fcb78770892ec1~tplv-k3u1fbpfcp-watermark.image?)。*

为什么这里是 string 呢？

因为 redis 虽然可以存整数、浮点数，但是它会转为 string 来存，所以取到的是 string，需要自己转换一下。

我们实现下计数逻辑：

```ts
@Inject(SessionService)
private sessionService: SessionService;

@Get('count')
async count(@Req() req: Request, @Res({ passthrough: true}) res: Response) {
    const sid = req.cookies?.sid;

    const session = await this.sessionService.getSession<{count: string}>(sid);

    const curCount = session.count ? parseInt(session.count) + 1 : 1;
    const curSid = await this.sessionService.setSession(sid, {
      count: curCount
    });

    res.cookie('sid', curSid, { maxAge: 1800000 });
    return curCount;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

先根据 cookie 的 sid 调用 getSession 取 session。

拿到的如果有 count，就 + 1 之后放回去，没有就设置 1

然后 setSession 更新 session。

在 cookie 中返回 sid。

默认用了 @Res 传入 response 之后就需要手动返回响应了，比如 res.end('xxx')，如果还是想让 nest 把返回值作为响应，就加个 passthrough: true。

我们测试下：

![图 18](../../assets/nest-ref/652f521b1ae5.gif)

*图 18：参考教程中与“我们测试下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/09b4d078662e4fc2908d1e284d4866d1~tplv-k3u1fbpfcp-watermark.image?)。*

我们自己实现的 session 就生效了：

![图 19](../../assets/nest-ref/149358aad579.png)

*图 19：参考教程中与“我们自己实现的 session 就生效了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/faaa9f20ae824c8294941553cd3f39e5~tplv-k3u1fbpfcp-watermark.image?)。*

在 Redis Insight 里可以看到 session 的值

![图 20](../../assets/nest-ref/d761bbef2ef0.png)

*图 20：参考教程中与“在 Redis Insight 里可以看到 session 的值”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5ee658369fbd4a0cb212cf4f2aefd361~tplv-k3u1fbpfcp-watermark.image?)。*

而且这个 session 是支持分布式的。

![图 21](../../assets/nest-ref/c6c454562fce.png)

*图 21：参考教程中与“而且这个 session 是支持分布式的。”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/991dd7dd3a6440d1bb63999a63bb2881~tplv-k3u1fbpfcp-watermark.image?)。*

我们用 nginx 做网关层，使用轮询的负载均衡策略，那请求可能到任何一台服务器上。

如果是之前的 session，当前机器没有对应的 session 对象，就拿不到登录状态。

而现在基于 redis 存储的 session，不管请求到了哪台服务器，都能从 redis 中取出对应的 session 从而拿到登录状态、用户数据。

这就是分布式 session。

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/redis-session-test)。

## 本章小结

Session 把用户状态保存在服务端，浏览器只保存随机 `sid`。

注销和强制下线依赖服务端删除会话，不能只删除浏览器 Cookie。

内存会话适合单进程练习，多实例部署需要共享存储和统一过期策略。

下一篇会解释 Bearer Token 的请求格式、JWT 的签名与声明，以及刷新令牌为什么通常单独保存。

## 参考链接

- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [MDN: HTTP Cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies)
- [NestJS：Authentication](https://docs.nestjs.com/security/authentication)
