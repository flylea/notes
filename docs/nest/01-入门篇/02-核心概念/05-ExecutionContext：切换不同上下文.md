# 02.05 ExecutionContext：一套切面，四种入口

网关上线后，WebSocket 连接在握手后被成批断开，日志只有一行：

```text
TypeError: Cannot read properties of undefined (reading 'headers')
```

出问题的守卫在 HTTP 上跑了半年，取值那行写着 `context.switchToHttp().getRequest().headers.authorization`。HTTP 请求对象有 `headers`，socket.io 的 `client` 没有。

先确认连接是怎么断的。握手成功、日志报 `headers` 为空，问题在切面；握手就失败，问题在网关配置或客户端地址。两者的排查入口完全不同。

一句话：Guard、Interceptor、Filter 拿到的是一张描述本次调用的现场单，里面没有固定的 `req` 和 `res`；传输层换了，参数的形状也跟着换。

现场单这个说法有边界。它只描述本次调用，不保存业务状态；把用户信息、租户信息挂在上面跨请求复用，下一次调用就串了。

## 一个守卫，为什么换层就炸

HTTP 像去窗口办事，递材料、等答复、走人，一次一单。WebSocket 像打电话，接通后线路一直开着，双方随时能说，没有“这次请求”配“这次响应”的固定配对。协议不同，切面能拿到的字段也不同。先确认字段在哪，再谈复用。这个差别不只是连接是否常驻。HTTP 的每次请求都自带完整的头和体，服务端处理完就结束；WebSocket 连接建立时只握手一次，后续每条消息都复用同一条连接。连接上的用户身份、房间、订阅关系，需要在握手或首条消息时记住，不能指望每条消息都重新带一遍完整的认证信息。Nest 把接 WebSocket 的类叫网关，用 `@WebSocketGateway()` 标记，一条消息对应一个 `@SubscribeMessage()` 方法。

守卫原本照着 HTTP 写：拿 `req.headers`、改 `res`、返回状态码。换到 WebSocket，现场只有 socket 客户端和消息体；换到微服务，现场变成消息和上下文。若每个切面都写四套 `if`，同一条鉴权逻辑会散在十几个文件里。中间件也常被拿来比较。中间件跑在路由匹配之前，只能拿到原始请求和响应，不知道最终会落到哪个 handler。守卫跑在路由匹配之后，知道类和方法的元数据，适合做鉴权。把鉴权写进中间件，遇到 WebSocket 和 RPC 就完全失效，因为它们根本不经过 HTTP 中间件。Nest 的解法是统一成 `ExecutionContext`：一张现场单，写明从哪个传输层进来、落在哪个类、哪个方法、原始参数是什么。

`switchToHttp()` 不会检查当前到底是不是 HTTP。它按约定去参数数组里取第 0 个，再断言成请求类型。类型只影响编译器和编辑器，运行时只认实际传进来的对象。所以同一行代码在网关里不报类型错，直到访问 `.headers` 才炸。这也是 Nest 切面最常见的类型陷阱。泛型参数 `getRequest<Request>()` 只是让你在编辑器里有字段提示，编译后就被擦掉。真正决定对象形状的是适配器和传输层。写跨层切面时，把类型当成注释，不要当成运行时保证。

## ArgumentsHost 和 ExecutionContext 差在哪

`ArgumentsHost` 更薄，只包原始参数，提供 `getType()`、`getArgs()`、`getArgByIndex(i)`。异常过滤器拿到它，因为拼错误响应只需要参数，不需要知道哪个方法。这样设计有明确目的：只给过滤器需要的东西。过滤器要做的是把异常翻译成响应，它不需要知道业务方法叫什么，也不需要读方法上的角色。给它更少的上下文，反而更难写出越界代码。

`ExecutionContext` 继承前者，多出 `getClass()` 和 `getHandler()`。守卫要读方法上的 `@Roles()`，拦截器要按 handler 做缓存，所以它们拿的是后者。日志里写 `BookingsController.findAll` 也比写 `GET /bookings` 有用，同一个 URL 可能对应多个版本和多个方法。

| 能力 | ArgumentsHost | ExecutionContext |
| --- | --- | --- |
| 取传输层类型 | 有 | 有 |
| 取原始参数 | 有 | 有 |
| 切到 HTTP / WS / RPC 视图 | 有 | 有 |
| 取当前类 | 无 | `getClass()` |
| 取当前方法 | 无 | `getHandler()` |

这张表不用背。写过滤器时问一句“我要不要知道方法名”，答案是否，就用 `ArgumentsHost`；写守卫时问一句“我要不要读方法上的元数据”，答案是是，就用 `ExecutionContext`。

选择哪一个，只看你要不要方法信息。过滤器只需要把异常变成响应，给它 `ExecutionContext` 也不会多出什么；守卫要读 `@Roles()`，只给 `ArgumentsHost` 就做不到。参数越少，能做的事越窄，代码越不容易越界。

## 四种入口的参数形状

| 传输层 | `getType()` | `getArgs()` | 切换方法 |
| --- | --- | --- | --- |
| HTTP | `http` | `[request, response, next]` | `switchToHttp()` |
| WebSocket | `ws` | `[client, data]` | `switchToWs()` |
| 微服务 | `rpc` | `[data, context]` | `switchToRpc()` |
| GraphQL | `graphql` | `[root, args, context, info]` | 无专用方法 |

表里的顺序是 Nest 默认适配器的约定，换适配器要以实际文档为准。两个细节值得记住。第一，`getArgs()` 的顺序随传输层变，别背索引。`getArgByIndex(0).headers` 在 WS 下拿到的是客户端对象，在 RPC 下拿到的是消息体，同样是 `undefined`，报错位置却离原因隔了两层。

第二，GraphQL 是特例。`getType()` 返回 `graphql`，没有 `switchToGraphql()`，社区惯例是从第 3 个参数取上下文。`getType<'ws'>()` 的泛型也只在编译期生效，分支判断必须比较运行时的字符串。HTTP 的参数里还有 `next`，但 Nest 的守卫和拦截器通常不用它，它留给中间件链。WS 的 `data` 是消息体，不是整个请求；RPC 的 `context` 也不是 HTTP 响应，别把 `res.status()` 那套搬过来。实际项目里，最稳妥的写法是先判断 `getType()`，再进入对应的 switch 分支。不要在守卫里直接 `switchToHttp()`，然后假设调用方一定是 HTTP。

## 把分支收进一个函数

原则是：所有 `switchToXxx` 只出现在一个文件里，切面本身只剩副作用。

这个文件应该只有几十行，不依赖任何业务模块。它一旦 import 了 `BookingsService`，就会重新把上下文和业务绑在一起，前面的解耦白做。

```ts
// src/common/context/resolve-context.ts
import type { ExecutionContext } from '@nestjs/common';

export type TransportType = 'http' | 'rpc' | 'ws';
interface Resolved {
  transport: TransportType;
  controller: string;
  handler: string;
  requestId: string;
}

export const resolveContext = (context: ExecutionContext): Resolved => {
  const transport = context.getType<TransportType>();
  const base = { transport, controller: context.getClass().name, handler: context.getHandler().name };
  if (transport === 'http') {
    const req = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>();
    return { ...base, requestId: req.headers['x-request-id'] ?? 'n/a' };
  }
  if (transport === 'ws') {
    return { ...base, requestId: context.switchToWs().getClient<{ id?: string }>().id ?? 'n/a' };
  }
  if (transport === 'rpc') {
    const data = context.switchToRpc().getData<{ requestId?: string }>();
    return { ...base, requestId: data.requestId ?? 'n/a' };
  }
  const unreachable: never = transport;
  throw new Error(`Unsupported transport: ${String(unreachable)}`);
};
```

这段代码只做三件事：拿类型、拿类和方法名、按类型取一个请求标识。它不查数据库，也不做权限判断，所以能被所有切面复用。返回值里的 `requestId` 只做展示，不参与鉴权。它的作用是让日志能串起来，不要拿它当用户身份。

这叫归一化。像前台把电话、微信、邮件的来访都记到同一张登记表，后面的人只看登记表，不用管消息从哪来。归一化还有一层收益：日志、审计、链路追踪都只认 `ResolvedContext`，不需要各自再判断传输层。类比的边界也要说清楚：登记表只能统一格式，不能替你判断来访者身份；身份校验仍然要在 Guard 里做。以后新增传输层，只改这个文件；反过来，如果每个切面各自 `switchToXxx`，同一条判断会散在十几个地方。

![图 02.05-1 三种入口收敛到同一个上下文](../../assets/0205-1-context-normalize.svg)

> **图 02.05-1** HTTP、WebSocket、RPC 的原始参数先收进 ExecutionContext，再由 switchTo 视图取成统一结果。

`default` 里的 `never` 赋值不是摆设。以后有人把 `TransportType` 扩成四类却忘了加分支，TypeScript 会在编译期报错。它防不住运行时传进来的意外值，所以 `throw` 也要留着，不能当成“不可能发生”删掉。如果团队里有人不喜欢 `never`，也可以只写 `throw`。但 `never` 能在编译期提醒你漏了分支，代价只是多一行赋值。`getType()` 返回的是字符串，不是枚举。第三方适配器可能给出自定义类型，比如 `graphql` 或 `ws` 的变体。遇到未知类型时，记录一条 warn 再抛错，比静默走到 default 更容易定位。

## 守卫只写一次

```ts
// src/common/guards/context.guard.ts
@Injectable()
export class ContextGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { transport, controller, handler, requestId } = resolveContext(context);
    console.log(`${transport} ${controller}.${handler} requestId=${requestId}`);
    return true;
  }
}
```

守卫挂在控制器上，对 HTTP 路由和 `@MessagePattern` 处理器同时生效：

```ts
// src/bookings/bookings.controller.ts（节选）
@Controller({ path: 'bookings', version: '1' })
@UseGuards(ContextGuard)
export class BookingsController {
  @Get()
  findAll() {
    return this.bookingsService.findAll();
  }

  @MessagePattern({ cmd: 'bookings.list' })
  findAllRpc(@Payload() payload: { requestId?: string }) {
    return this.bookingsService.findAll();
  }
}
```

`@MessagePattern` 是微服务的路由声明，没有 URL、HTTP 方法和状态码，靠 `{ cmd: 'bookings.list' }` 这种消息模式匹配。它和 `@Get` 可以共存在一个类里，Nest 启动时分两套扫描：一个进 HTTP 路由表，一个进微服务消息表。类级的 `@UseGuards()` 对两者都生效。

网关则单独一个类，守卫同样挂类级：

```ts
@WebSocketGateway({ namespace: 'bookings' })
@UseGuards(ContextGuard)
export class BookingsGateway {
  constructor(private readonly bookingsService: BookingsService) {}

  @SubscribeMessage('bookings:list')
  handleList(@ConnectedSocket() client: Socket) {
    return this.bookingsService.findAll();
  }
}
```

网关、守卫都要进 `providers`，否则容器不会实例化它们，启动日志里也看不到对应的行。模块里的 `providers` 是登记表，不是自动扫描；类写了 `@Injectable()` 不代表它已经被登记。`@SubscribeMessage` 写进普通控制器不会报错，但永远不会被调用。注意这里用 `console.log` 而不是 `Logger`，是为了让一次性脚本的输出不被 Nest 的日志前缀打散。真实项目换成 `Logger`，并把 `requestId` 写进结构化字段。守卫只写一次，前提是它真的不依赖 HTTP。只要里面出现 `switchToHttp()`，它就已经绑死传输层。判断方法很简单：把 `switchToHttp` 全删掉，守卫还能不能编译、还能不能拿到它需要的信息。不能，就说明逻辑还没归一化完。

## 混合应用怎么启动

```ts
// src/main.ts
const app = await NestFactory.create(AppModule);
app.connectMicroservice<MicroserviceOptions>({
  transport: Transport.TCP,
  options: { host: '127.0.0.1', port: 3001 },
});
await app.startAllMicroservices();
await app.listen(3000);
```

`startAllMicroservices()` 必须在 `listen()` 之前。顺序反了不会报错，但 RPC 消息会在应用“看起来已启动”之后的一小段时间里超时，很难复现。

端口规划写进部署清单，不要只留在启动代码里。两个端口要分开规划。HTTP 端口对外，RPC 端口通常只在内网开放；把 `3001` 暴露到公网，等于把没有 HTTP 鉴权的入口直接交出去。部署时用安全组或 Kubernetes NetworkPolicy 限制来源。启动顺序还有一个细节：先起微服务，再 `listen`，外部看到端口可连时，RPC 已经就绪；反过来，健康检查通过后的几百毫秒内，RPC 仍可能拒绝连接。

这叫混合应用：一个进程里同时跑 HTTP 和微服务监听。`connectMicroservice()` 只是把微服务注册到应用上，`startAllMicroservices()` 才真正建立监听。此时 `3000` 同时服务 HTTP 和 Socket.IO，`3001` 是 TCP 微服务端口。`connectMicroservice()` 可以调用多次，接多个传输层；每多一个，就多一组端口和一套健康检查。不要在一个进程里塞四五种协议，排障成本会超过收益。

## 三条路径一起验

```bash
curl -s -D - -o /dev/null http://localhost:3000/api/v1/bookings \
  -H 'x-request-id: req-http-1' | grep -iE 'HTTP/|x-request-id'
```

【预期输出】

```text
HTTP/1.1 200 OK
```

RPC 和 WS 用一段一次性脚本跑通即可：

```ts
// scripts/smoke-context.mjs
const rpc = ClientProxyFactory.create({ transport: Transport.TCP, options: { port: 3001 } });
await rpc.connect();
const list = await firstValueFrom(rpc.send({ cmd: 'bookings.list' }, { requestId: 'rpc-1' }));
console.log(`rpc: ${list.length}`);

const socket = io('http://127.0.0.1:3000/bookings');
socket.on('connect', () => socket.emit('bookings:list', {}, (data) => {
  console.log(`ws: ${data.length}`);
  socket.close();
}));
```

先看 HTTP，是因为它最容易复现。RPC 和 WS 的脚本只用来确认守卫能拿到上下文，不要把它们当成长驻测试，跑完关掉连接，避免端口占用。应用终端里应出现三条守卫日志，`transport` 分别是 `http`、`rpc`、`ws`，`controller.handler` 指向各自实际方法。这就是归一化的价值：上层切面不知道传输层，下层传输层也不知道切面。

日志里的 `controller.handler` 也要对得上。HTTP 应该出现 `BookingsController.findAll`，RPC 是 `findAllRpc`，WS 是 `BookingsGateway.handleList`。三条都指向同一个 `findAll`，说明类级守卫挂错了位置。

RPC 一直超时，先查 `startAllMicroservices()` 的位置和 `3001` 是否被占用。WS 没有日志，检查客户端是不是连了 `/bookings` 命名空间，网关有没有进 `providers`。

适配器不同，`getArgs()` 的索引也可能不同。写跨层代码时，把取值收进 `resolveContext`，比在切面里直接按下标取更稳。

只用 HTTP 时，不必为了统一而统一。等第二种传输层真的进来，再抽上下文解析。

## 排错表

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| RPC 上下文里 `setHeader` 报错 | 在 RPC 上下文调用了 `switchToHttp()` | 先 `getType()` 分支 |
| `getArgs()[1]` 在 RPC 里是上下文 | 各传输层参数顺序不同 | 用命名方法，别背索引 |
| WS 鉴权失败，客户端收不到 401 | WS 没有 HTTP 状态码 | 抛 `WsException`，由过滤器转成 `exception` 事件 |
| WS 里 `client.handshake` 为空 | socket.io 与 ws 适配器形状不同 | 用类型守卫区分适配器 |
| GraphQL 请求没有日志 | `getType()` 返回 `graphql`，走了 `default` | 显式处理 `graphql` |
| 全局守卫和网关叠加时日志打两遍 | 全局和类级各挂了一次 | 保留一种绑定方式 |

排错时按“入口有没有进来、上下文类型对不对、参数形状对不对”三步走。先看第一条日志有没有出现，判断请求有没有到达切面；再看 `getType()` 的值，判断分支有没有进对；最后看字段名，判断是不是把 socket 客户端当成了 HTTP 请求。三步走完，大多数问题都能定位到具体一行。还有三条边界。跨传输层的鉴权只能用守卫，中间件只在 HTTP 上跑，WS 握手和 RPC 消息不经过它。不要为了复用而复用。只有一个 HTTP 入口时，写 `switchToHttp()` 完全够用；等到真的接了 WS 或 RPC，再抽 `resolveContext`。提前抽象会让简单代码多一层跳转，读的人先要理解上下文解析，才能看懂守卫。传输层类型不要泄进 Service，Service 里出现 `switchToHttp`，这个用例就再也无法被 RPC 复用。`requestId` 要贯穿到底，HTTP 的请求头、WS 的 `client.id`、RPC 的 `payload.requestId` 统一成一个字段，日志和链路追踪才有同一个锚点。

下一节处理另一个重复：参数从哪来。请求头里的租户、`request.user`、客户端 IP，这些每次都要 `switchToHttp()` 取一遍的字段，可以收成一个 `@CurrentUser()`。

<!-- chapter-nav:start -->
---

← [02.04 装饰器：写便签的人和读便签的人](04-一网打尽Nest全部装饰器.md) · [本章目录](README.md) · [02.06 Nest如何自定义装饰器](06-Nest如何自定义装饰器.md) →
<!-- chapter-nav:end -->
