# RouterModule 与自动路由（选读）

会议室模块已经被普通用户端和管理员后台复用。
普通用户请求 `/api/v1/rooms`。
管理后台希望同一个控制器出现在 `/api/v1/admin/rooms`。
直接在控制器上改 `@Controller('admin/rooms')`，普通用户端路径就消失了。

复制一份控制器又会复制路由和参数检查。
`RouterModule` 解决的是“模块挂在哪里”的问题。
它给整个模块增加一段路径，控制器内部的 `@Controller('rooms')` 保持不变。
它适合一个模块需要从多个入口暴露的场景。

## 给模块加挂载路径

`RouterModule` 来自 `@nestjs/core`。
在根模块导入它并注册路径：

```ts
import { Module } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { BookingsModule } from './modules/bookings/bookings.module.js';
import { RoomsModule } from './modules/rooms/rooms.module.js';

@Module({
  imports: [
    RoomsModule,
    BookingsModule,
    RouterModule.register([
      { path: 'admin', module: RoomsModule },
    ]),
  ],
})
export class AppModule {}
```

把 `RoomsModule` 登记到 `admin` 路径，同时仍然把业务模块放进 `imports`。
`RoomsModule` 内部的控制器还是：

```ts
@Controller('rooms')
export class RoomsController {}
```

这个控制器没有写 `admin`，它只声明资源路径 `rooms`。
经过注册后，这个控制器的路由前缀变成 `admin/rooms`。
上一章已经设置了全局 `/api` 和默认版本 v1。
Nest 拼接路径的顺序是：

```text
/api + /v1 + /admin + /rooms
```

所以实际地址是：

```text
GET /api/v1/admin/rooms
```

如果在当前项目里请求 `/admin/rooms`，会得到 404。
因为前缀和版本是应用级配置，模块路径只补在它们之间。

![RouterModule 给模块增加独立的路径前缀](../../assets/0209-1-router-module.svg)

*图 1：控制器路径保持 `rooms`，RouterModule 只在模块外面加 `admin`。*

核对地址时，把四段分开看：全局前缀、版本、模块路径、控制器路径。
这也是排查 404 的最快方法。

## 一个模块多渠道暴露

管理后台和用户端共享读取逻辑，但入口不同。
可以同时注册两条模块路径：

```ts
RouterModule.register([
  { path: 'admin', module: RoomsModule },
  { path: 'client', module: RoomsModule },
])
```

上面这两条挂载记录把同一个模块放进两个路径前缀。
控制器和 Service 只保留一份，路由表里会生成两组入口。

同一个 `RoomsController` 现在有两个地址：

```text
/api/v1/admin/rooms
/api/v1/client/rooms
```

两个地址对应的仍然是同一个控制器类和同一个 `RoomsService` 单例。
如果控制器只负责返回当前用户可见的会议室，这个共享没有问题。
如果两个入口需要完全不同的数据过滤、审计或权限，就不要直接把同一个模块挂两次。

把共有业务留在 Service，让两个入口分别使用不同的 Guard 和参数。
`RouterModule` 只改路由表。
它不会自动增加登录检查，也不会判断管理员和普通用户的权限。
真正的管理员校验仍然要放在 Guard 或授权策略里，否则客户端直接请求 `/admin/rooms` 一样可以拿到数据。

![全局前缀、版本与模块前缀叠加](../../assets/0209-2-global-vs-router.svg)

*图 2：全局前缀、版本和模块路径属于不同层，最后才拼成完整 URL。*

## 常见失败和恢复办法

如果请求 `/api/v1/admin/rooms` 返回 404，按下面顺序检查。
第一，确认 `RouterModule.register()` 真的在 `AppModule` 的 `imports` 里。
第二，确认 `RoomsModule` 本身也在 `imports` 里。
`RouterModule` 只记录挂载路径，不会替你导入业务模块。

第三，确认控制器里的路径仍然是 `rooms`。
如果控制器写成 `@Controller('admin/rooms')`，最终会变成 `/api/v1/admin/admin/rooms`。
恢复时只保留一层 `admin`。
第四，检查全局前缀和版本是否启用。
把 `main.ts` 中的 `setGlobalPrefix('api')` 和 `enableVersioning()` 临时注释掉，可以直接验证模块路径本身是否生效。
验证完再把应用级配置恢复，不要为了修一个路径去改所有控制器的 `@Controller()`。

`RouterModule` 和 `forwardRef()` 不是同一个工具。
前者只改变路径，后者用来处理循环依赖。
路由挂载成功也不代表模块依赖正确。
如果启动时报 `RoomsService` 无法解析，先检查 `RoomsModule` 是否导入，而不是继续加路由。

## 把请求地址拆成四层

看到一条最终地址时，可以按四段拆开：

```text
/api/v1/admin/rooms
 │    │   │     └─ Controller('rooms')
 │    │   └─────── RouterModule path: 'admin'
 │    └─────────── enableVersioning defaultVersion: '1'
 └──────────────── setGlobalPrefix('api')
```

地址把应用级前缀、版本、模块挂载路径和控制器路径叠在一起。
任何一段重复或缺失都会改变最终路由。
版本属于路由方法或控制器，不会自动应用到 RouterModule 挂载的其他模块。

如果只给 `RoomsController` 的某个方法加了 `@Version('2')`，其他模块方法仍然属于默认版本。
排查时可以临时写一个只返回 `request.url` 的测试处理器，确认 Nest 收到的内部路径。
确认后再逐段恢复前缀和版本。

RouterModule 解决的是模块挂载位置，不是模块之间的依赖关系。
下一组进入请求处理管线，沿着一次创建预订的请求看中间件、守卫、拦截器和 Pipe 的顺序。
