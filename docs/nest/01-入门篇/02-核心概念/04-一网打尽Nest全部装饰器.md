# 02.04 装饰器：写便签的人和读便签的人

控制器上写了 `@Version('2')`，重启后请求新地址：

```bash
curl -i -s http://localhost:3000/api/v2/bookings
```

【预期输出】

```text
HTTP/1.1 404 Not Found
```

路由没生效。代码没拼错，问题是 `main.ts` 里少了一行 `enableVersioning()`。装饰器只是往方法上贴了一张便签，写着“这条是 v2”；启动时没人去读它，便签就是一张废纸。

一句话：**装饰器写元数据，读取者按元数据干活；读取者没来，装饰器不报错，只会安静地失效。**

## 装饰器到底是什么

`@Controller()`、`@Get()`、`@Injectable()` 这些以 `@` 开头的写法，是 TypeScript 的装饰器。它本身是一个函数，贴在类、方法、属性或参数前面，在类定义那一刻执行。

它做的事只有一件：往目标上写一条信息。这条信息叫元数据，可以当成贴在档案袋上的便签，上面写着“这是路由”“这个参数从 URL 来”“这个方法要 admin 角色”。

Nest 用的是 `experimentalDecorators` 打开的那套旧版装饰器。TypeScript 5 的标准装饰器是另一套语义，两者不能混用。`tsconfig.json` 里那两个开关，Nest CLI 已经配好，不要手动关掉。

便签不会自己产生行为。启动时，`RouterExplorer` 扫控制器，把 `@Get('mine')` 翻译进路由表；DI 容器读构造器参数的 `design:paramtypes`，决定注入什么；请求进来后，守卫、管道、拦截器再按元数据决定怎么处理。

元数据存在 Reflect 的一张表里，键通常是字符串或 Symbol，值可以是任意对象。Nest 把路由路径、HTTP 方法、参数位置、角色列表分别写到不同的键上。读取者按约定的键去取，取不到就当作没写。键名写错不会有编译错误，这是很多“装饰器失效”的根源。

![图 02.04-1 装饰器、元数据与读取者](../../assets/0204-1-decorator-readers.svg)

> **图 02.04-1** 类定义阶段写入元数据，启动时由不同的读取者读走，变成路由、对象图和请求行为。

## 六组一张表

按字母背装饰器没用，因为它们作用的对象根本不是一回事。按“改的是哪段元数据、谁来读”分组，排查时先定位组，比逐个怀疑快。

| 类别 | 装饰器 | 管什么 | 谁来读 |
| --- | --- | --- | --- |
| 模块与类 | `@Module` `@Controller` `@Injectable` `@Global` `@Catch` | 依赖图、切面归属 | 容器、启动扫描器 |
| 路由 | `@Get` `@Post` `@Put` `@Patch` `@Delete` `@All` | URL、HTTP 方法 | `RouterExplorer` |
| 响应 | `@Header` `@HttpCode` `@Redirect` `@Sse` `@Render` | 状态码、响应头、渲染方式 | 适配器 |
| 参数 | `@Param` `@Query` `@Body` `@Headers` `@Ip` `@Req` `@Res` | 从请求哪一部分取值 | 参数解析器 |
| AOP 绑定 | `@UseGuards` `@UseInterceptors` `@UsePipes` `@UseFilters` | 把切面挂到类或方法 | 增强器扫描 |
| DI 与元数据 | `@Inject` `@Optional` `@Self` `@SkipSelf` `@Host` `@SetMetadata` | 注入什么、留什么标记 | 容器、`Reflector` |

前四组决定请求怎么进来，后两组决定对象怎么被造出来、切面怎么知道该做什么。装饰器负责贴在哪，切面类负责干什么，两者缺一不可。

## 路由和参数

`@Get`、`@Post`、`@Put`、`@Patch`、`@Delete` 是同一件事的不同 HTTP 方法。括号里写路径，不写就是控制器的根路径。`@Post` 默认返回 201，其余默认 200。

参数装饰器只负责取，不负责转换。`@Query('page')` 拿到的永远是字符串 `'2'`，不是数字 `2`。要数字、要枚举、要 UUID，靠 Pipe 转换或 schema 校验。

| 装饰器 | 一句人话 | 注意 |
| --- | --- | --- |
| `@Param('id')` | 取路径里的那一段 | 不写键就取全部，得到一个对象 |
| `@Query('page')` | 取查询串里的一个值 | 值永远是字符串 |
| `@Body()` | 取解析好的请求体 | `@Body('name')` 只取一个字段 |
| `@Headers('x-tenant-id')` | 取请求头 | Node 把名字都转成小写 |
| `@Ip()` | 取客户端 IP | 反向代理后面拿到的是代理地址 |
| `@HostParam('account')` | 取域名里的那一段 | 控制器要写 `host` 才有值 |
| `@Req()` / `@Res()` | 取原始请求和响应 | 用了 `@Res()`，Nest 就不再管响应 |
| `@RawBody()` | 取未解析的 Buffer | 创建应用时要开 `rawBody: true` |

参数装饰器不改变请求本身，只把某一块取出来放进方法参数。取不到时给 `undefined`，不会自动报错。需要“必填”语义，靠 Pipe 校验，别指望装饰器。

一个最小的控制器长这样：

```ts
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  findOne(@Param('id') id: string) {
    return this.bookings.findOne(id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.bookings.remove(id);
  }
}
```

`@Header` 的值只能是字符串，写数字编译不过。`@HttpCode` 改默认状态码，DELETE 想返回 204 就靠它。

## 响应装饰器的坑

`@Header`、`@HttpCode`、`@Redirect` 都在 Nest 把返回值写回响应之前生效。一旦参数里注入 `@Res()`，控制权就交给你了，这三个装饰器全部失效，拦截器也包不到返回值。

确实要动原生响应，用 `@Res({ passthrough: true })`。`passthrough` 表示你只借用响应对象，最后还是让 Nest 负责发送。

`@Redirect` 的地址可以不写死。装饰器不传参时，方法返回 `{ url, statusCode }` 就能在运行时决定跳去哪。字段名必须是这两个，拼错不会报类型错，只会跳到错误地址。

`@Sse` 把返回的 Observable 转成 `text/event-stream`。它要求返回的每个值带 `data` 字段，连接会一直开着。反向代理的超时时间要调大，否则几分钟后连接就被切断。

SSE 适合单向推送，比如进度条、通知流。需要双向通信，用 WebSocket 网关。两者的装饰器不一样，`@Sse` 仍然走 HTTP 路由，WebSocket 走 `@SubscribeMessage`。

## 版本与前缀

开头那个 404，补上版本功能就通了：

```ts
const app = await NestFactory.create(AppModule);
app.setGlobalPrefix('api');
app.enableVersioning({ type: VersioningType.URI });
await app.listen(3000);
```

```bash
curl -i -s http://localhost:3000/api/v2/bookings
```

【预期输出】

```text
HTTP/1.1 200 OK
```

最终地址由四段拼成：全局前缀、版本段、控制器路径、方法路径。顺序固定，改任何一段都会影响所有路由。URI 版本默认放在全局前缀后面，所以是 `/api/v2/bookings`，不是 `/v2/api/bookings`。

版本策略有三种：URI 把版本放进路径，Header 把版本放进请求头，Media Type 把版本放进 `Accept`。URI 最直观，也最容易被缓存和日志记录；Header 不污染路径，但调试时要多看一眼请求头。

只想给某一个方法加版本，就把 `@Version('2')` 写在方法上。控制器和方法都写了，方法上的优先。没写版本的路由在 `VersioningType.URI` 下仍然可访问，地址里不带版本段。

## DI 与自定义元数据

类依赖靠类型元数据自动注入。接口、字符串常量、第三方实例没有类型可读，就得手动给令牌。

| 装饰器 | 作用 |
| --- | --- |
| `@Inject(TOKEN)` | 指定注入哪个令牌，非类依赖必须给 |
| `@Optional()` | 找不到就注入 `undefined`，只给可降级依赖用 |
| `@Self()` | 只在当前模块找，避免误用父模块的同名提供者 |
| `@SkipSelf()` | 跳过当前模块往上找，用来打断自己注入自己 |
| `@Host()` | 只在宿主模块找，挂在控制器上的切面常用 |

```ts
@Injectable()
export class ReportService {
  constructor(
    @Inject(REPORT_CLOCK) private readonly clock: Clock,
    @Optional() private readonly metrics?: MetricsService,
  ) {}
}
```

`@Optional()` 不适合配置、数据库连接、鉴权服务。启动时看着正常，第一次请求才炸，排查成本更高。

可选依赖注入进来以后仍然是 `undefined`，消费方必须判空。只在“有监控就上报，没有就跳过”这类场景用，别把它当成懒加载。

自定义标记用 `@SetMetadata` 写，守卫用 `Reflector` 读：

```ts
export const Roles = (...roles: string[]) => SetMetadata('roles', roles);

@Get('admin')
@Roles('ADMIN')
listForAdmin() {
  return this.bookings.findAll();
}
```

`Reflector` 的读取方法下一节展开。这里先记住：标记写错键名不会报错，守卫读不到就按默认逻辑走，表现同样是静默失效。

## 边界

装饰器的执行时机是类定义阶段，不是请求阶段。想在装饰器里读当前用户、查数据库，拿不到。那些事属于守卫、拦截器和业务方法。

多个装饰器贴在同一个目标上时，表达式从上往下求值，结果从下往上应用。需要固定顺序的逻辑，不要依赖装饰器的书写顺序，写进一个组合装饰器里更清楚。

装饰器只写元数据，不校验元数据。`@Header` 的值类型、`@Version` 的格式、`@Inject` 的令牌是否存在，都要靠 TypeScript 和启动时的容器检查。运行期发现不了的问题，测试也很难覆盖。

排查“装饰器没生效”时，先找读取者：路由没变，看 `RouterExplorer` 需要的开关有没有开；注入失败，看容器有没有注册令牌；守卫没跑，看它有没有挂到正确的层级。

两个路由匹配同一路径时，先注册的优先。控制器的加载顺序会影响结果，调换模块导入顺序可能让 200 变成 404。路径设计尽量避开重叠，别把判断交给注册顺序。

自定义装饰器就是你自己写的装饰器，内部仍然是在写元数据或组合其他装饰器。它不是新机制，只是把几个装饰器包成一个函数。`applyDecorators` 可以组合多个，`SetMetadata` 可以只写标记。组合出来的装饰器同样遵循“写了没人读就不生效”的规则，这条规则要记住，02.06 会完整展开。

## 收束

装饰器是 Nest 的输入层。它把路由、参数、依赖、切面意图写成元数据，启动时再由不同的读取者翻译成运行时结构。记住三句话：类定义阶段执行，只写不读不生效，读的人决定行为。遇到静默失效，先查读取者，比逐个改装饰器快得多。

下一节进入执行上下文，看同一份守卫怎么同时处理 HTTP、RPC 和 WebSocket。

<!-- chapter-nav:start -->
---

← [02.03 AOP：把横切逻辑从业务里拿出来](03-AOP架构有什么好处.md) · [本章目录](README.md) · [02.05 ExecutionContext：切换不同上下文](05-ExecutionContext：切换不同上下文.md) →
<!-- chapter-nav:end -->
