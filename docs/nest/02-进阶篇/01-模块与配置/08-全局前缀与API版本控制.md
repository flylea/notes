# 全局前缀与 API 版本控制

入门篇里的会议室接口直接使用 `/rooms`。

前后端分离后，浏览器地址、网关规则和接口文档都需要一个统一入口。

应用里除了会议室，还可能有健康检查和静态资源。

你希望业务接口统一挂在 `/api` 下，同时让健康检查保留更短的地址。

另一个问题来自字段改名。

旧客户端仍读取 `name` 和 `capacity`，新客户端想使用 `title` 和 `seats`。

如果直接修改同一接口的响应字段，旧客户端会立即失效。

这一章依次处理两个问题：全局前缀安排入口路径，API 版本让两套字段并存。

![全局前缀和版本控制改变 URL 的不同部分](../../assets/0208-1-prefix-version.svg)

*图 8-1：全局前缀属于整个应用，版本属于接口契约，资源路径仍由控制器决定。*

## 给所有接口加统一入口

打开入口文件。

`meeting-api/src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());

app.setGlobalPrefix('api');

await app.listen(3000);
```

上面这段入口代码给应用增加统一前缀，然后继续监听原端口。

重启服务后，原来的列表地址变成：

```bash
curl -i http://localhost:3000/api/rooms
```

上面这条请求会命中 `/api/rooms`，返回 200 和会议室数组。

再访问不带前缀的旧地址：

```bash
curl -i http://localhost:3000/rooms
```

上面这条请求没有前缀，因此返回 404，响应体是 `Cannot GET /rooms`。

`setGlobalPrefix()` 只改 URL 前缀，不改变模块依赖，也不改变 Service 方法。

如果健康检查不需要前缀，可以使用 `exclude`。

```ts
import { RequestMethod } from '@nestjs/common';

app.setGlobalPrefix('api', {
  exclude: [
    { path: 'metrics', method: RequestMethod.GET },
  ],
});
```

`exclude` 中的字符串表示排除该路径的所有方法。

带 `method` 的对象只排除指定请求方法。

这里只排除 `GET /metrics`，不会影响业务接口。

如果写 `exclude: ['health']`，健康检查将保留为 `/health`，不会进入 `/api`。

当前项目还没有健康检查控制器，排除项要等控制器存在后才会产生对应路由。

遇到 404 时，先检查请求地址的 `/api`，再检查控制器前缀和方法路径。

不要先改控制器里的 `@Controller('rooms')`，它只描述资源本身。

## 用 URI 版本保留两套契约

全局前缀解决入口问题，不解决字段变化。

开启 URI 版本控制：

```ts
import { VersioningType } from '@nestjs/common';

app.enableVersioning({
  type: VersioningType.URI,
  defaultVersion: '1',
});
```

上面这段配置启用 URI 版本，并把默认版本设置为 `1`。

URI 版本默认使用 `v` 作为前缀。

和全局前缀组合后，路径变成 `/api/v1/...`。

现在请求 `/api/rooms` 会得到 404。

正确地址是 `/api/v1/rooms`。

`defaultVersion: '1'` 的作用是让没有写 `@Version()` 的旧路由自动归入 v1。

这样不必一次给所有控制器补注解。

接下来在 `RoomsController` 中保留旧列表，并增加新列表：

```ts
import {
  Controller,
  Get,
  Version,
} from '@nestjs/common';
import { RoomsService } from './rooms.service.js';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Get()
  @Version('1')
  listV1() {
    return this.rooms.list();
  }

  @Get()
  @Version('2')
  listV2() {
    return this.rooms.list().map((room) => ({
      id: room.id,
      title: room.name,
      seats: room.capacity,
      available: room.status === 'available',
    }));
  }
}
```

这里只展示版本相关部分。

`listV1()` 保持入门篇的字段。

`listV2()` 读取同一个数组，再把字段映射成新契约。

分别请求两个版本：

```bash
curl http://localhost:3000/api/v1/rooms
curl http://localhost:3000/api/v2/rooms
```

v1 中看到 `name` 和 `capacity`，v2 中看到 `title` 和 `seats`。

两个响应来自同一份内存数据。

版本化发生在响应边界，没有复制一份会议室数据。

![v1 和 v2 对同一个资源使用不同字段契约](../../assets/0208-2-version-routing.svg)

*图 8-2：两个版本的方法分别生成字段，但都调用同一个 RoomsService。*

创建接口返回的 `Location` 头也要同步更新。

原来的 `/rooms/r1` 现在应写 `/api/v1/rooms/r1`。

否则客户端拿到一个看起来像新资源地址的路径，实际请求会得到 404。

## 版本是路由级属性

请求 v2 的详情地址：

```bash
curl http://localhost:3000/api/v2/rooms/r1
```

上面这条请求访问的是 v2 详情，但详情路由没有加入 v2，因此返回 404。

原因是列表方法添加了 `@Version('2')`，详情方法没有。

详情方法只属于默认版本 v1。

Nest 的版本信息挂在路由上，不是整个控制器自动升级。

如果希望两个版本都支持详情，可以给该方法传入数组：

```ts
@Get(':id')
@Version(['1', '2'])
findOne(@Param('id') id: string) {
  return this.rooms.getOrThrow(id);
}
```

如果某个路由不属于任何版本，例如健康检查，使用 `VERSION_NEUTRAL`。

```ts
import {
  Controller,
  Get,
  VERSION_NEUTRAL,
  Version,
} from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  @Version(VERSION_NEUTRAL)
  check() {
    return { status: 'ok' };
  }
}
```

如果前面的全局前缀没有排除 `health`，这个地址是 `/api/health`，不会带上 `/v1`。

把健康检查设为中性后，部署平台可以在服务尚未完成版本路由前继续探测它。

版本协议不只 URI 一种。

请求头和媒体类型也能携带版本，但内部项目通常先采用 URI，因为地址一眼能看懂，网关日志也容易筛选。

不管使用哪种方式，版本都只标记契约边界，不替代认证和权限。

## 常见失败与恢复

所有接口突然返回 404，先检查入口是否执行了 `app.setGlobalPrefix('api')`。

再检查请求地址有没有同时补上版本段。

只给列表加版本时，详情地址返回 404 是路由范围造成的。

给详情方法补上 `@Version('1')` 或 `@Version(['1', '2'])` 后重试。

旧客户端升级后字段变成 `undefined`，检查它调用的版本地址是否已经切到 v2。

保留 v1 路由时不要直接修改 v1 方法里的字段名。

健康检查仍在 `/api/v1/health` 返回 404 时，检查 `VERSION_NEUTRAL` 是否加在方法上。

如果全局前缀设置了 `exclude`，还要确认排除路径和请求方法完全匹配。

## 参考拆解：接口多版本共存

下面保留参考教程的步骤、代码和截图，用来对照理解概念。示例里出现的 Express、`@nestjs/platform-express`、`@nestjs/swagger`、`class-validator`、cookie-parser 或 Redis 依赖属于参考项目背景；当前主线按 NestJS 12、NodeAdapter、Zod 4、Prisma 8 与官方认证包编写，新项目不要直接照抄这些依赖组合。

应用开发完一版上线之后，还会不断的迭代。

后续可能需要修改已有的接口，但是为了兼容，之前版本的接口还要保留。

那如何同时支持多个版本的接口呢？

Nest 内置了这个功能，我们来试一下：

```bash
nest new version-test
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 9](../../assets/nest-ref/bedd6e9943cd.png)

*图 9：参考教程中与“Nest 内置了这个功能，我们来试一下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dbc6fecf784a40ffbd3c823017362a69~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=856&h=710&s=260160&e=png&b=010101)。*

创建个 nest 项目。

进入项目，创建 aaa 模块：

```bash
nest g resource aaa --no-spec
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 10](../../assets/nest-ref/d54c2ebe489e.png)

*图 10：参考教程中与“进入项目，创建 aaa 模块：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cf3332080b664801b11e248725f7a073~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=774&h=360&s=88876&e=png&b=191919)。*

把服务跑起来：

```bash
npm run start:dev
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 11](../../assets/nest-ref/122e43f2e761.png)

*图 11：参考教程中与“把服务跑起来：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/21b85d2cd9344f2384a446d9b2e58367~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1590&h=548&s=232419&e=png&b=181818)。*

postman 里访问下：

![图 12](../../assets/nest-ref/d7d122d42153.png)

*图 12：参考教程中与“postman 里访问下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4d41c68443f040309f25c13feba419a2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=646&h=494&s=40222&e=png&b=fcfcfc)。*

这是版本一的接口。

假设后面我们又开发了一版接口，但路由还是 aaa，怎么做呢？

这样：

![图 13](../../assets/nest-ref/71fbb21617ed.png)

*图 13：参考教程中与“这样：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c250308ccd844d718012f31be1936210~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1046&h=1046&s=203587&e=png&b=1f1f1f)。*

在 controller 上标记为 version 1，这样默认全部的接口都是 version 1。

然后单独用 @Version 把 version 2 的接口标识一下。

在 main.ts 里调用 enableVersioning 开启接口版本功能：

```ts
import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.enableVersioning({
    type: VersioningType.HEADER,
    header: 'version'
  })
  await app.listen(3000);
}
bootstrap();
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

开启接口版本功能，指定通过 version 这个 header 来携带版本号。

测试下：

![图 14](../../assets/nest-ref/5f27cc7f1e1c.png)

*图 14：参考教程中与“测试下：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5ceb66b0e2054af1b380f3941dabf294~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=834&h=744&s=71130&e=png&b=fbfbfb)。*

![图 15](../../assets/nest-ref/fe33fa2a93d3.png)

*图 15：参考教程中与“测试下：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2d4017c479d2462aaaa3be46395b33e3~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=780&h=738&s=68871&e=png&b=fafafa)。*

可以看到，带上 version:1 的 header，访问的就是版本 1 的接口。

带上 version:2 的 header，访问的就是版本 2 的接口。

它们都是同一个路由。

但这时候有个问题：

![图 16](../../assets/nest-ref/88defc33e939.png)

*图 16：参考教程中与“但这时候有个问题：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0820e02311694cb99587de5e9bd47d50~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=844&h=834&s=86331&e=png&b=fbfbfb)。*

如果不带版本号就 404 了。

这个也很正常，因为这就是版本一的接口嘛，只有显式声明版本才可以。

如果你想所有版本都能访问这个接口，可以用 VERSION_NEUTRAL 这个常量：

![图 17](../../assets/nest-ref/2c6f3d4c4cab.png)

*图 17：参考教程中与“如果你想所有版本都能访问这个接口，可以用 VERSION_NEUTRAL 这…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6b8a0b312a954fcd9a06fa6ae61f3fc2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=952&h=940&s=177909&e=png&b=1f1f1f)。*

现在带不带版本号，不管版本号是几都可以访问这些接口：

![图 18](../../assets/nest-ref/478f5c6de732.png)

*图 18：参考教程中与“现在带不带版本号，不管版本号是几都可以访问这些接口：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/74e38dbd860340ce92b733371d2a1e12~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=820&h=662&s=65007&e=png&b=fafafa)。*

![图 19](../../assets/nest-ref/2ef199da096b.png)

*图 19：参考教程中与“现在带不带版本号，不管版本号是几都可以访问这些接口：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ee57c76be2e144d09b5b5cf066443f04~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=824&h=688&s=65226&e=png&b=fafafa)。*

![图 20](../../assets/nest-ref/44a5dbe9928b.png)

*图 20：参考教程中与“现在带不带版本号，不管版本号是几都可以访问这些接口：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a46469a0d5854a0eaba556af9fb40b4a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=860&h=682&s=67222&e=png&b=fbfbfb)。*

但是现在因为从上到下匹配，版本 2 的接口不起作用了：

![图 21](../../assets/nest-ref/b33cfd709e5f.png)

*图 21：参考教程中与“但是现在因为从上到下匹配，版本 2 的接口不起作用了：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/04e8fc6531764dcfbce0743dc3923d58~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=740&h=820&s=117414&e=png&b=1f1f1f)。*

这时候或者可以把它移到上面去：

![图 22](../../assets/nest-ref/8079a29b4cd0.png)

*图 22：参考教程中与“这时候或者可以把它移到上面去：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a2e86f2604ee4129807e98954a972575~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=754&h=864&s=120678&e=png&b=1f1f1f)。*

![图 23](../../assets/nest-ref/fda2533b9fda.png)

*图 23：参考教程中与“这时候或者可以把它移到上面去：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e27d6c8fdbe74286a697fc4f9179708c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=782&h=690&s=64622&e=png&b=fbfbfb)。*

或者单独建一个 version 2 的 controller
```bash
nest g controller aaa/aaa-v2 --no-spec --flat
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 24](../../assets/nest-ref/057ec3bedb56.png)

*图 24：参考教程中与“或者单独建一个 version 2 的 controller”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4e1a6c503ba1493b93aee2f5d2dcae8b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=822&h=122&s=29419&e=png&b=191919)。*

把 AaaController 里 version 2 的接口删掉，移到这里来：

```ts
import { Controller, Get,Version } from '@nestjs/common';
import { AaaService } from './aaa.service';

@Controller({
    path: 'aaa',
    version: '2'
})
export class AaaV2Controller {
    constructor(private readonly aaaService: AaaService) {}

    @Get()
    findAllV2() {
      return this.aaaService.findAll() + '222';
    }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

现在版本 2 就走的 AaaV2Controller：

![图 25](../../assets/nest-ref/fa62ab8e4d2c.png)

*图 25：参考教程中与“现在版本 2 就走的 AaaV2Controller：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9be3257c23fc4f52956cc93a8190c64f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=920&h=688&s=71303&e=png&b=fbfbfb)。*

其他版本走 AaaController：

![图 26](../../assets/nest-ref/89bbfd0580f3.png)

*图 26：参考教程中与“其他版本走 AaaController：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/473e09b4438e44a483171d7804b91ad8~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=748&h=650&s=61604&e=png&b=fafafa)。*

一般我们就是这样做的，有一个 Controller 标记为 VERSION_NEUTRAL，其他版本的接口放在单独 Controller 里。

注意，controller 之间同样要注意顺序，前面的 controller 先生效：

![图 27](../../assets/nest-ref/effd5a3f6ac6.png)

*图 27：参考教程中与“注意，controller 之间同样要注意顺序，前面的 controller…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/023021b745054ed99b8184fa4ebfc9a0~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1054&h=422&s=101609&e=png&b=1f1f1f)。*

试一下：

![图 28](../../assets/nest-ref/0931b8c366df.png)

*图 28：参考教程中与“试一下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/860fb89a3c8e43f8921e4fffe6ed80e9~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=842&h=538&s=56896&e=png&b=fafafa)。*

![图 29](../../assets/nest-ref/c4c94dac6c56.png)

*图 29：参考教程中与“试一下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3edf83a92cf5454cb86fb9ec9820c931~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=758&h=572&s=54199&e=png&b=fafafa)。*

除了用自定义 header 携带版本号，还有别的方式：

![图 30](../../assets/nest-ref/d21abeaa5b89.png)

*图 30：参考教程中与“除了用自定义 header 携带版本号，还有别的方式：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d4ebe215f03746fc84767f688d362f77~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=908&h=680&s=124059&e=png&b=1f1f1f)。*

```ts
app.enableVersioning({
    type: VersioningType.MEDIA_TYPE,
    key: 'vv='
})
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

MEDIA_TYPE 是在 accept 的 header 里携带版本号：

![图 31](../../assets/nest-ref/424122364b28.png)

*图 31：参考教程中与“MEDIA_TYPE 是在 accept 的 header 里携带版本号：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a7ff07b6eff24d84b1f463a15159b35e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=876&h=656&s=68634&e=png&b=fbfbfb)。*

![图 32](../../assets/nest-ref/63a9a0bc8afd.png)

*图 32：参考教程中与“MEDIA_TYPE 是在 accept 的 header 里携带版本号：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/89e5cbf05f164f90b92ef10181241ce0~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=878&h=652&s=67990&e=png&b=fbfbfb)。*

你也可以用 URI 的方式：

```ts
app.enableVersioning({
    type: VersioningType.URI
})
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

![图 33](../../assets/nest-ref/c19868fe6fe2.png)

*图 33：参考教程中与“你也可以用 URI 的方式：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2862e5a2ccce4c9fb7b4033fa51aaea5~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=788&h=586&s=55320&e=png&b=fcfcfc)。*

但是这种方式不支持 VERSION_NEUTRAL，你要指定明确的版本号才可以：

![图 34](../../assets/nest-ref/d7e34613311e.png)

*图 34：参考教程中与“但是这种方式不支持 VERSION_NEUTRAL，你要指定明确的版本号才可…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a74148c256fd4ee5a09cd17d5ea1c30c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=694&h=664&s=66147&e=png&b=fcfcfc)。*

![图 35](../../assets/nest-ref/29c33a364c1d.png)

*图 35：参考教程中与“但是这种方式不支持 VERSION_NEUTRAL，你要指定明确的版本号才可…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5b1954e36140460689f19854d62c1927~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=838&h=528&s=113934&e=png&b=1f1f1f)。*

![图 36](../../assets/nest-ref/b1667b437f23.png)

*图 36：参考教程中与“但是这种方式不支持 VERSION_NEUTRAL，你要指定明确的版本号才可…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3ce8e4c765354d06a654225b02a8106c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=820&h=566&s=55477&e=png&b=fbfbfb)。*

![图 37](../../assets/nest-ref/e06424677372.png)

*图 37：参考教程中与“但是这种方式不支持 VERSION_NEUTRAL，你要指定明确的版本号才可…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cf2075b1dca3440a9b7da62add45e185~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=706&h=564&s=51386&e=png&b=fafafa)。*

此外，如果觉得这些指定版本号的方式都不满足需求，可以自己写：

```ts
import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Request } from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const extractor = (request: Request)=> {
    if(request.headers['disable-custom']) {
      return '';
    }
    return request.url.includes('guang') ? '2' : '1';
  }

  app.enableVersioning({
    type: VersioningType.CUSTOM,
    extractor
  })

  await app.listen(3000);
}

bootstrap();
```

我们自己实现了一个版本号的逻辑，如果 url 里包含 guang，就返回版本 2 的接口，否则返回版本 1 的。

此外，如果有 disable-custom 的 header 就返回 404。

试一下：

![图 38](../../assets/nest-ref/7f5c9de316c3.png)

*图 38：参考教程中与“试一下：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c67fc216cb0945f995bdf277e1e320be~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=782&h=496&s=46961&e=png&b=fafafa)。*

![图 39](../../assets/nest-ref/2d41523ecbe1.png)

*图 39：参考教程中与“试一下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/db6ff09759d545c5b4d6f1cb62d1c61c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=718&h=482&s=42144&e=png&b=fbfbfb)。*

![图 40](../../assets/nest-ref/db169e50d62c.png)

*图 40：参考教程中与“试一下：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8f8f5eca724f4f4bb4102c5488829f28~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=830&h=604&s=66267&e=png&b=fbfbfb)。*

这样，就能实现各种灵活的版本号规则。

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/version-test)。

## 本章小结

你现在能给整个应用加统一前缀，并用 URI 版本把旧字段和新字段分开。

版本标记按方法生效，默认版本只负责没有单独标注的路由。

请求 404 时，先核对前缀、版本和控制器路径这三段。

下一章用 `RouterModule` 把同一个模块挂到不同的入口前缀。

## 参考链接

- [NestJS Routing](https://docs.nestjs.com/controllers#routing)
- [NestJS Versioning](https://docs.nestjs.com/techniques/versioning)
