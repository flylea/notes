# 02.07 Metadata 和 Reflector：便签写给谁看

控制器上写着 `@Roles(['ADMIN'])`，普通用户调删除接口仍然返回 204，别人的预订被删掉了。

打开守卫，问题一眼能看见：

```ts
const roles = this.reflector.get(Roles, context.getClass());
```

只读类，不读方法。方法上那条 `@Roles(['ADMIN'])` 从来没有被读过。这种 bug 不抛异常、不打日志，只是安静地把权限放宽。

一句话：装饰器负责写元数据，`Reflector` 负责按目标读；读写位置对不上，权限就会失效，而且没有任何报错。

## 元数据是挂在类上的便签

元数据是“关于数据的数据”。落到代码里，它是一条挂在某个对象上的键值记录：键是名字，值是任意对象，目标可以是类、方法，也可以是普通函数。

打个比方，行李箱上的托运条。箱子还是那个箱子，条子上写着目的地、重量、易碎。条子不是行李，但没有它，分拣员不知道该把箱子扔到哪条传送带。元数据也一样，它不参与业务计算，只告诉框架“这段代码该怎么处理”。

没有元数据，Nest 启动时只能把路由、权限、缓存策略全部写死在框架源码里。你每加一个接口，都得改框架。有了这条记录，框架才能等到运行时再问：这个 handler 上写了什么？Nest 内部也是这么做的：`@Get('mine')` 写下的路径和方法，被 `RouterExplorer` 在启动时读走，翻译成路由表里的一行。路由能生效，靠的正是同一条读写链路。

三样东西容易混。装饰器是贴的动作，元数据是贴上去的字，反射是读字的动作。`@SetMetadata('roles', ['ADMIN'])` 里，`@SetMetadata` 是动作，`'roles'` 和数组是字，`Reflector.get` 是读。动作、字、读，三样缺一样，权限都不会生效。

元数据也不是请求数据。请求数据每次请求都不一样；元数据在类定义时写一次，所有请求共享同一份。它也不是配置文件，配置文件在磁盘上，元数据挂在内存里的类或函数对象上，进程重启就没了。

`reflect-metadata` 给 JavaScript 的 `Reflect` 补上了读写方法。Nest 启动时会先加载它。一个最小例子：

```ts
import 'reflect-metadata';
const handler = (): void => {};
Reflect.defineMetadata('roles', ['ADMIN'], handler);
console.log(Reflect.getMetadata('roles', handler));
```

【预期输出】

```text
[ 'ADMIN' ]
```

`Reflect.defineMetadata` 是写，`Reflect.getMetadata` 是读。Nest 的 `@SetMetadata(key, value)` 就是这两行的语法糖：

```ts
export const SetMetadata = (key: string, value: unknown) =>
  (target: object, propertyKey?: string | symbol, descriptor?: PropertyDescriptor) => {
    Reflect.defineMetadata(key, value, descriptor?.value ?? target);
  };
```

看清楚 `descriptor?.value ?? target`：装饰方法时，元数据挂在方法函数上；装饰类时，挂在类上。挂上去的那一刻，请求还没来。

这带来三个后果。一份元数据，所有请求共用，像小区公告栏，贴一张全楼看的是同一张。生命周期跟着类走，进程重启就重写一遍。别放运行时值，用户 ID、时间戳、请求体放进去，就是所有人看到最后一个人的值。

一个常见错误是写 `@SetMetadata('tenant', tenantId)`，想按请求区分租户。启动时 `tenantId` 是 `undefined`，所有租户拿到同一个值。要按请求变化的数据，放 `request` 对象或 `AsyncLocalStorage`。

## Reflect 和 Reflector 的分工

`Reflector` 是 Nest 对 `Reflect` 的一层薄包装。它不存元数据，只负责按约定把元数据读出来、合并好。

像公司前台专职查档案的人：你说查谁的哪份，他去档案柜取；你不用记柜子编号，也不用自己判断两份档案哪份优先。

直接 `Reflect.getMetadata` 也能读，但有两个麻烦：key 是裸字符串，拼错了编译期发现不了；方法和类上都有值时，优先级得自己写。`Reflector` 补的就是这两件事。

它由 Nest 注册在容器里，构造函数注入就能用：

```ts
@Injectable()
export class RolesGuard {
  constructor(private readonly reflector: Reflector) {}
}
```

四个方法，语义完全不同：

| 方法 | 返回值 | 什么时候用 |
| --- | --- | --- |
| `get(ref, target)` | 单个值或 `undefined` | 元数据只可能挂在一个地方 |
| `getAll(ref, targets)` | 数组，元素可能 `undefined` | 想自己写合并逻辑 |

`getAll` 返回的数组长度和传入的目标数量一致，没写元数据的位置就是 `undefined`。它适合需要知道“哪一层写了、哪一层没写”的场景；只想要最终值时，用另外两个合并方法更省事。
| `getAllAndOverride(ref, [handler, class])` | 第一个有定义的值 | 方法覆盖类 |
| `getAllAndMerge(ref, [handler, class])` | 数组拼接或对象浅合并 | 累加型标签 |

![图 02.07-1 读取目标决定优先级](../../assets/0207-1-reflector-priority.svg)

> **图 02.07-1** 方法级和类级各有一份元数据，get、override、merge 给出三种不同结果。

两个细节决定行为符不符合直觉。顺序由调用方决定，惯例写 `[getHandler(), getClass()]`，意思是先问方法，方法没写再问类。传反了就变成类优先，代码不报错，语义完全变了。像请假先问直属领导、再问人事，顺序一换，批不批由谁说了算就变了。

「有定义」包括空数组、`false`、空字符串。`@Roles([])` 会盖掉类上的 `['ADMIN']`，不会回退。空数组也是一张写了字的纸条，只是写着“这里没有角色要求”。这个行为在权限里很危险，空数组可能把类上的默认限制悄悄放开。

## createDecorator 带来的类型

Nest 12 里，`nest g decorator` 生成的默认写法变了：

```ts
export const Roles = Reflector.createDecorator<Role[]>();
```

`createDecorator<Role[]>()` 返回一个只接受 `Role[]` 的函数，key 被封在闭包里。像把钥匙焊在锁上：调用方不用记 key 是哪串字符串，也就拼不错；`reflector.get(Roles, target)` 读出来还有类型。

团队一大，字符串 key 的拼写错误就是最烦的那类问题。它只在运行时以“权限没生效”的形式出现，编译期一声不吭。带类型的装饰器把这类错误提前到了编辑器和构建阶段，排查成本完全不同。

代价是它只处理“一个 key 一个值”。需要同时挂多条元数据时，还是 `applyDecorators` 组合，或者回到 `SetMetadata`。没有参数、只表达一个布尔开关的场景，`SetMetadata(KEY, true)` 反而更直接。

先把目标定清楚：列表接口公开，其余默认 `ADMIN` 或 `USER` 可访问，删除只给 `ADMIN`；再加一个缓存标签，看看合并是什么效果。

```ts
export type Role = 'ADMIN' | 'USER';
export const Roles = Reflector.createDecorator<Role[]>();
export const CacheHints = Reflector.createDecorator<string[]>();
export const IS_PUBLIC = 'auth:is-public';
export const Public = () => SetMetadata(IS_PUBLIC, true);
```

## 守卫里的读取顺序

```ts
canActivate(context: ExecutionContext): boolean {
  const targets = [context.getHandler(), context.getClass()];
  const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets);
  if (isPublic === true) {
    return true;
  }
  const roles = this.reflector.getAllAndOverride<Role[]>(Roles, targets);
  if (roles === undefined || roles.length === 0) {
    return true;
  }
  const { headers } = context.switchToHttp().getRequest<RequestWithRole>();
  const role = headers['x-user-role'];
  if (role === undefined || !roles.includes(role as Role)) {
    throw new ForbiddenException(`需要以下角色之一：${roles.join('、')}`);
  }
  return true;
}
```

`@Public()` 的判断必须写在角色判断前面。读取顺序就是优先级，反过来的话，一个被 `@Public()` 标记的接口仍然会先撞上角色检查。

`roles` 为空时放行，这是“没配就不限制”。生产里更稳的默认是拒绝：没写角色就不许访问，要公开就显式 `@Public()`。选哪种是安全决策，不是代码细节，定下来写进团队文档。

控制器上，类级给默认值，方法级做覆盖：

```ts
@Controller('bookings')
@Version('1')
@Roles(['ADMIN', 'USER'])
@UseGuards(RolesGuard)
export class BookingsController {
  @Get()
  @Public()
  findAll() {
    return this.bookingsService.findAll();
  }
  @Delete(':id')
  @Roles(['ADMIN'])
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    this.bookingsService.remove(id);
  }
}
```

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X DELETE \
  http://localhost:3000/api/v1/bookings/3f1c2b9e \
  -H 'x-user-role: USER'
```

【预期输出】

```text
403
```

把请求头换成 `ADMIN` 再发一次，返回 `204`。同一个方法因为角色不同给出两种结果，说明方法上的 `@Roles(['ADMIN'])` 真的被读到了。两次都是 403，先查守卫有没有把 `getHandler()` 放进数组；两次都是 204，说明它还在读 `getClass()`。

`@Get('mine')` 要排在 `@Get(':id')` 前面，这条和上一节同一个道理。路由按声明顺序匹配，`mine` 先撞上 `:id`，会被 UUID 管道判成非法参数。看起来像权限坏了，实际是路由顺序。

## 覆盖和合并

缓存标签是累加语义。类上放 `['v1']`，方法上放 `['bookings', 'mine']`，期望三个都在：

```ts
const hints = this.reflector.getAllAndMerge<string[]>(CacheHints, [
  context.getHandler(),
  context.getClass(),
]);
if (hints.length > 0) {
  context
    .switchToHttp()
    .getResponse<HeaderWritable>()
    .setHeader('X-Cache-Hints', hints.join(','));
}
return next.handle();
```

```bash
curl -s -D - -o /dev/null http://localhost:3000/api/v1/bookings/mine \
  -H 'x-user-role: USER' | grep -i x-cache-hints
```

【预期输出】

```text
X-Cache-Hints: bookings,mine,v1
```

换成 `getAllAndOverride` 就只剩方法那一份，类上的 `v1` 直接丢了。覆盖和合并没有谁更好，语义不同：一个像新规定覆盖旧规定，一个像把两张清单拼成一张。

读元数据之前，先确认目标是不是同一个。`context.getClass()` 给的是当前控制器类，`getHandler()` 给的是原型上的方法函数；拿实例去读方法元数据，读不到。合并也有边界。`getAllAndMerge` 对数组做拼接，对对象做浅合并，不会递归。两层对象里同名的嵌套字段，后一个会整个盖掉前一个，不会逐字段合并。用之前先确认元数据的形状，别把深层配置交给它。

## 排错表

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 方法上的 `@Roles` 不生效 | 守卫只读了 `getClass()` | 用 `getAllAndOverride`，数组里放 handler 和 class |
| 类上的默认角色被空数组覆盖 | `[]` 也算已定义 | 想表达没配就别写装饰器 |
| 子类控制器继承了基类权限 | `getMetadata` 沿原型链查找 | 用 `getOwnMetadata`，或不在基类挂权限 |
| 两个同类装饰器只有一个生效 | 后应用的覆盖先应用的 | 合并成一个装饰器 |
| 守卫里 `reflector` 是 `undefined` | 守卫被 `new` 出来，没走容器 | 注册进 `providers` |
| 类和方法标签重复 | `getAllAndMerge` 只拼接，不去重 | 读取后 `new Set(hints)` |

还有一条不属于代码，但更常见：把优先级规则留给读代码的人去猜。同一个项目里，有的接口方法覆盖类，有的类方法合并，有的空数组表示关闭，半年后没人说得清哪个接口到底谁能调。规则本身不复杂，复杂的是没写下来。

到这儿，元数据这条链路闭合了：装饰器在类定义期写一条记录，`Reflector` 在请求期按方法优先、类兜底或合并读出来，守卫和拦截器拿它做决策。下一节换个方向：两个 Service 互相依赖，或者两个模块互相 import，容器会给出两种完全不同的报错。

<!-- chapter-nav:start -->
---

← [02.06 Nest如何自定义装饰器](06-Nest如何自定义装饰器.md) · [本章目录](README.md) · [02.08 Module和Provider的循环依赖怎么处理](08-Module和Provider的循环依赖怎么处理.md) →
<!-- chapter-nav:end -->
