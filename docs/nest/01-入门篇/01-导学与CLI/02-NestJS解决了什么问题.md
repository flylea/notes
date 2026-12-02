# 01.02 NestJS 解决了什么问题

官方文档的 [Philosophy](https://docs.nestjs.com/#philosophy) 一节写着：Node.js 生态有很多优秀的库、辅助工具和工具，但没有一个能有效解决架构问题。

这句话不抽象。写一个预订接口，你很快会同时遇到登录校验、参数校验、业务规则、错误格式和日志。每件事都不难，难的是它们该放在哪，以及下一个接口要不要重复一遍。

一句话：**Nest 用五个固定位置，把团队口头约定变成代码结构。**

## 一个接口里混进了四件事

先看一段常见的 Express 写法：

```ts
app.post('/bookings', async (req, res) => {
  const user = await auth.verify(req.headers.authorization);
  if (!user) return res.status(401).json({ message: 'Unauthorized' });

  const parsed = createBookingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json(parsed.error);

  try {
    const booking = await bookings.create(parsed.data, user.id);
    res.status(201).json(booking);
  } catch (error) {
    logger.error(error);
    res.status(500).json({ message: 'Internal error' });
  }
});
```

这段代码能跑。问题在复制。第二个接口还要写登录判断，第三个接口还要写参数校验，错误格式稍微不一致，前端就要多写一套兼容。项目越大，这些重复越难统一。

还有三个隐患。登录规则散落在每个 handler 里，改一次要全局搜索。校验失败和业务失败都返回 JSON，字段名可能不一样。日志只写在 `catch` 里，正常请求的耗时没有记录。Nest 把这些事拆开，每一类只在一个地方处理。

先认零件。下面这些词会在书里反复出现，第一次见到时先记住一句话，具体用法后面各节展开。

| 术语 | 一句话解释 | 详见 |
| --- | --- | --- |
| 模块 Module | 用 `@Module()` 声明的边界和登记表，列出控制器、提供者、导入和导出 | 01.02、02.02 |
| 控制器 Controller | HTTP 入口，把方法和路径映射到处理函数，调用提供者，不写业务 | 01.02、01.04 |
| 服务 Service | 放业务逻辑的类，是最常见的一种提供者 | 01.02、01.05 |
| 提供者 Provider | 由容器创建并注入的对象，以及告诉容器“怎么创建它”的登记项 | 01.05、02.01 |
| 容器 Container | 读模块元数据，创建、缓存实例，并按构造器把依赖送进去 | 01.05 |
| 中间件 Middleware | 路由匹配之前执行的函数，拿原始请求和响应 | 03.02 |
| 守卫 Guard | 进入处理函数之前的门禁，决定请求能不能继续 | 02.03、03.06 |
| 管道 Pipe | 对参数做转换和校验，一次处理一个参数 | 03.04、03.05 |
| 拦截器 Interceptor | 包住处理函数，在前后加逻辑，也能改返回值 | 02.03、03.03 |
| 异常过滤器 ExceptionFilter | 接住未处理异常，决定状态码和错误响应体 | 02.03、03.06 |
| 自定义装饰器 | 自己写的装饰器，用来写元数据或组合多个装饰器 | 02.04、02.06 |

这张表是地图，不是讲义。每个词只给一句定位，正文用到时再展开。

## 位置一：模块

Nest 先给代码划边界。一个业务一个模块，模块声明自己有哪些控制器、哪些服务、对外导出什么。

```bash
npx @nestjs/cli generate module bookings
```

```ts
import { Module } from '@nestjs/common';
import { BookingsController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';

@Module({
  controllers: [BookingsController],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
```

`providers` 里放的是提供者。提供者由容器创建和注入，Service、Repository、Guard、Pipe 只要被 `@Injectable()` 标记并注册，都算提供者。模块只负责登记，不负责创建对象；真正创建、缓存和注入的是容器。

`exports` 决定别的模块能不能用。没导出的服务，其他模块拿不到。这条限制让依赖方向变得可读：看 `imports` 知道依赖谁，看 `exports` 知道承诺了什么。

模块不是文件夹。文件夹只影响文件放在哪，模块影响谁能注入谁。根模块负责组装，功能模块各自管自己的控制器和服务。删掉一个模块时，引用它的地方会在启动时报错，比全局搜索可靠。

## 位置二：依赖注入

服务需要数据库、配置或其他服务时，不在类里 `new`，而是在构造器里声明。

```ts
import { Injectable } from '@nestjs/common';
import { BookingsRepository } from './bookings.repository.js';

@Injectable()
export class BookingsService {
  constructor(private readonly repository: BookingsRepository) {}

  findById(id: string) {
    return this.repository.findById(id);
  }
}
```

控制器同样只声明自己要什么：

```ts
import { Controller, Get, Param } from '@nestjs/common';
import { BookingsService } from './bookings.service.js';

@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.bookings.findById(id);
  }
}
```

对象由容器创建。创建几份、什么时候创建、依赖谁，都由容器安排。测试时可以把真实仓库换成假对象，业务类不用改。01.05 会讲容器怎么建这张图。

构造器注入还有一个好处：依赖关系写在签名里。看构造函数就知道这个类需要什么，不用翻方法体。容器默认按单例管理，一个 token（容器里的取件码）在应用生命周期内只创建一次。需要每个请求一个新实例时，才改成请求作用域，代价是依赖链上的对象都跟着降级。

提供者回答“这个 token 怎么创建”，消费者不关心答案。01.05 会把这条链路拆开讲。

## 位置三：请求流水线

一个请求进入 Nest 后，会按固定顺序经过几个阶段。每个阶段只处理一类横切逻辑。

| 阶段 | 负责什么 | 常见用途 |
| --- | --- | --- |
| Middleware | 在路由匹配前处理请求 | 原始日志、请求 ID |
| Guard | 决定请求能不能继续 | 登录、角色、权限 |
| Pipe | 转换和校验参数 | 字符串转数字、DTO 校验 |
| Interceptor | 在处理器前后加逻辑 | 计时、统一响应、缓存 |
| Exception Filter | 把异常变成响应 | 统一错误格式 |

顺序是 Middleware、Guard、Pipe、Controller、Interceptor、Filter。Interceptor 的返回路径是反的，先进入的后返回。Filter 只在未捕获异常时执行。把这几个位置记住，排查时就知道该去哪一层。

Guard 和 Pipe 容易混。Guard 决定请求能不能继续，返回布尔值或抛异常。Pipe 决定参数能不能用，负责转换和校验。登录失败是 Guard 的事，参数格式不对是 Pipe 的事。

顺序不能随便换。Guard 要在 Pipe 之前，因为未登录的请求不该先做参数解析。Pipe 要在 Controller 之前，因为业务代码应该拿到已经转换好的值。Interceptor 放在 Controller 外面，才能在业务前后都插逻辑。

登录判断写在 Guard 里，控制器只处理登录之后的业务：

```ts
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';

@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    return Boolean(request.user);
  }
}
```

参数校验写在 Pipe 里，通常全局注册一次：

```ts
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
await app.listen(3000);
```

这段代码需要 `class-validator` 和 `class-transformer`。第 3 章会换成 Zod 4 和 Standard Schema，不依赖装饰器校验。

![图 01.02-1 请求经过的固定位置](../../assets/0102-1-fixed-positions.svg)

> **图 01.02-1** 一个请求从进入到返回，依次经过 Middleware、Guard、Pipe、Controller 和 Filter；Controller 是业务入口，也是调用提供者的消费者。

三个位置是配合关系。模块决定谁能用谁，依赖注入把对象送进来，流水线在调用前后处理横切逻辑。少了模块，依赖图会变成一团全局变量；少了流水线，每个控制器都要自己复制校验和错误处理。

## 位置四：第一方包

常用能力有官方包：认证、数据访问、队列、定时任务、邮件、文件存储、国际化、Webhook、GraphQL、WebSocket、微服务和可观测性。官方在 [Batteries included](https://docs.nestjs.com/faq/batteries-included) 里列了完整清单。

```bash
pnpm add @nestjs/config
```

这些包的导入方式接近，配置写法也接近。比如配置模块在各业务模块里长得一样，读者不用为每个库重新学一套约定。

第一方包不是必选项。项目只需要 HTTP 和数据库时，装核心包和 ORM 就够。认证、队列、邮件这些能力，等到真正需要再加。加之前先看官方清单，避免引入功能重叠的库。

版本对齐比包的数量重要。核心包升到 12.x，周边包还停在 11.x，启动时可能直接报 peer 冲突。升级时把 `@nestjs/core`、`@nestjs/common`、平台包和 CLI 放在同一条命令里，让包管理器一起解析依赖。

代价是版本要对齐。第一方包各有自己的发布线，升级时要看它的 `peerDependencies` 是否接受当前的 `@nestjs/core`。版本对不上，npm 会直接报 peer 冲突。

## 这套结构要付什么代价

第一，装饰器和依赖注入要学。会写 Express 的人，第一天就能加路由；用 Nest，要先理解模块、Provider 和构造器注入。

第二，抽象会挡住一些细节。Nest 暴露底层 `req` 和 `res`，但默认路径是先经过 Guard、Pipe 和 Interceptor。排查问题时，要知道请求走到哪一层。

比如一个 400 错误，可能来自 Guard 的拒绝，也可能来自 Pipe 的校验失败。只看控制器，永远找不到原因。知道流水线顺序，才能判断该去看哪个类。

第三，生态包有自己的节奏。核心包升级，周边包未必同一天跟上。锁定版本、读 peer 依赖，是日常工作。

第四，小项目会显得重。三个接口的服务，用 Nest 要写模块、控制器和服务，代码量比 Express 多。

学习成本集中在前两周。模块、Provider、装饰器、ExecutionContext 这几个词会反复出现。过了这一关，后面的守卫、管道、拦截器都共用同一套注入模型，不用每个都从头学。

## 什么时候值得

接口会增多，开发者会变多，需要数据库、后台任务和统一错误格式时，这套结构省下的是沟通成本。新人知道去哪个目录找控制器，知道校验在 Pipe，知道权限在 Guard。

只有几个接口，或者团队已经有一套稳定的 Express 约定，Nest 带来的结构收益有限。选型看的是未来半年的维护成本，不是框架热度。

判断标准可以更具体。接口超过二十个，或者有两个以上的人同时改后端，模块边界和统一流水线就开始回本。接口少于十个、只有一个人维护，轻量库更省事。

团队规模也要算进去。三个人各自写一套校验和错误格式，联调时前端要适配三种响应。Nest 把这些格式收在一处，前端只写一套解析。人越多，统一的收益越大。

Nest 不负责业务设计。模块怎么拆、服务职责怎么分、数据库怎么建模，仍然是人的工作。它只保证这些决定有地方落，并且落错时更容易被发现。

## 这一节要记住什么

Nest 解决的是“代码放哪、谁来创建、请求按什么顺序处理”。模块划边界，依赖注入管对象，请求流水线管横切逻辑，第一方包管常用能力。代价是学习成本和版本约束。

新人进项目，先看模块目录，再看流水线，就能知道请求从哪里进、在哪里被拦、错误在哪里统一。结构不是目的，让人快速找到改动点才是。

下一节把这些位置落到一个真实项目里：安装环境，创建第一个 Nest 应用。读完你应该能把这套结构讲给别人听。

<!-- chapter-nav:start -->
---

← [01.01 什么是NestJS](01-什么是NestJS.md) · [本章目录](README.md) · [01.03 创建第一个Nest项目](03-创建第一个Nest项目.md) →
<!-- chapter-nav:end -->
