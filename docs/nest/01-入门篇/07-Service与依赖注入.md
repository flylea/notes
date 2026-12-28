# Service 与依赖注入

上一章把请求参数和响应都写在了 Controller 里。
接口继续增加以后，会议室规则和 HTTP 代码会混在一起，这一章把业务逻辑移到 Service，并解释 Controller 为什么不自己 `new RoomsService()`。

## 手动创建对象的麻烦

后端系统中，会有很多对象：

- Controller 对象：接收 http 请求，调用 Service，返回响应
- Service 对象：实现业务逻辑
- Repository 对象：实现对数据库的增删改查

此外，还有数据库链接对象 DataSource，配置对象 Config 等等。
这些对象有着错综复杂的关系：
Controller 依赖了 Service 实现业务逻辑，Service 依赖了 Repository 来做增删改查，Repository 依赖 DataSource 来建立连接，DataSource 又需要从 Config 对象拿到用户名密码等信息。

这就导致了创建这些对象是很复杂的，你要理清它们之间的依赖关系，哪个先创建哪个后创建。

比如这样：

```javascript
const config = new Config({ username: 'xxx', password: 'xxx'});

const dataSource = new DataSource(config);

const repository = new Repository(dataSource);

const service = new Service(repository);

const controller = new Controller(service);
```

上面的代码要经过一系列的初始化之后才可以使用 Controller 对象。
而且像 config、dataSource、repository、service、controller 等这些对象不需要每次都 new 一个新的，一直用一个就可以，也就是保持单例。

在应用初始化的时候，需要理清依赖的先后关系，创建一大堆对象组合起来，还要保证不要多次 new，是不是很麻烦？
没错，这是一个后端系统都有的痛点问题。
解决这个痛点的方式就是 IoC（Inverse of Control）。
Java 的 Spring 就实现了 IoC，Nest 也同样实现了。

## IoC 是什么

之前我们手动创建和组装对象不是很麻烦么？
我能不能在 class 上声明依赖了啥，然后让工具去分析我声明的依赖关系，根据先后顺序自动把对象创建好了并组装起来呢？

![](../assets/nest-ref/e4dcc69fb42c.png)

*图 1：声明 AppController 依赖两个 Service，由容器自动创建和组装。*

比如这样声明 AppController 依赖了这两个 Service，然后让工具分析依赖自动帮我创建好这三个对象并设置依赖关系。
这就是 IoC 的实现思路。

它有一个放对象的容器，程序初始化的时候会扫描 class 上声明的依赖关系，然后把这些 class 都给 new 一个实例放到容器里。
创建对象的时候，还会把它们依赖的对象注入进去。
这样不就完成了自动的对象创建和组装么？

这种依赖注入的方式叫做 Dependency Injection，简称 DI。
而这种方案为什么叫 IoC 也很容易理解了：本来是手动 new 依赖对象，然后组装起来，现在是声明依赖了啥，等待被注入。
从主动创建依赖到被动等待依赖注入，这就是 Inverse of Control，控制反转。

在 class 上声明依赖的方式，大家都选择了装饰器的方式（在 Java 里这种语法叫做注解）。

![](../assets/nest-ref/aceb9752ec85.png)

*图 2：用装饰器声明这个 class 要放进 IoC 容器，以及它的依赖是什么。*

比如上面就是声明这个 class 要放到 IoC 容器里，然后它的依赖是啥。
这样 IoC 容器扫描到它就知道怎么创建它的对象了。

## 在真实的 Nest 项目里看 IoC

知道了 IoC 是啥，下面我们来看看真实的 Nest 项目里是怎么用 IoC 的。
我们先创建一个演示项目：

```bash
pnpm dlx @nestjs/cli@12.1.0 new nest-ioc --package-manager pnpm
```

执行上面的命令，它会创建一个 nest 项目：

![](../assets/nest-ref/53c62671e7cc.png)

选择一个包管理工具，然后 nest cli 会自动创建项目结构并安装依赖：

![](../assets/nest-ref/c72dc774431d.png)

然后进入这个目录，执行 `pnpm start:dev`，把服务跑起来：

![](../assets/nest-ref/7aecb94eb016.png)

浏览器访问 <http://localhost:3000> 就可以看到 nest 服务返回的 hello world：

![](../assets/nest-ref/67b2b3468e27.png)

我们看看代码里它是怎么创建对象的：

![](../assets/nest-ref/b06d9c5d83fe.png)

上面的 `main.ts` 调用了 `NestFactory.create`，把 `AppModule` 交给 Nest 去解析。
它有一个 `AppService` 声明了 `@Injectable`，代表这个 class 可注入，那么 nest 就会把它的对象放到 IoC 容器里。

![](../assets/nest-ref/ff54931d73d3.png)

*图 5：`AppService` 用 `@Injectable` 声明。*

`AppController` 声明了 `@Controller`，代表这个 class 可以被注入，nest 也会把它放到 IoC 容器里。
`AppController` 的构造器参数依赖了 `AppService`。
或者这样通过属性的方式声明依赖：

![](../assets/nest-ref/a2a8e0d1e7da.png)

*图 6：也可以把依赖写在属性上。*

前者是构造器注入，后者是属性注入，两种都可以。
本教程统一使用构造器注入。

为什么 Controller 是单独的装饰器呢？
因为 Service 是可以被注入也是可以注入到别的对象的，所以用 `@Injectable` 声明。
而 Controller 只需要被注入，所以 nest 单独给它加了 `@Controller` 的装饰器。
然后在 `AppModule` 里引入：

![](../assets/nest-ref/53eccf8ef801.png)

*图 7：在 AppModule 里登记 controller 和 provider。*

通过 `@Module` 声明模块，其中 `controllers` 是控制器，只能被注入。
`providers` 里可以被注入，也可以注入别的对象，比如这里的 `AppService`。
然后在入口模块里跑起来：

![](../assets/nest-ref/3f2c8190a1d7.png)

*图 8：入口文件里创建应用。*

那么 nest 就会从 `AppModule` 开始解析 class 上通过装饰器声明的依赖信息，自动创建和组装对象。

![](../assets/nest-ref/3900a91c61db.png)

*图 9：Nest 从 AppModule 开始解析依赖，自动创建对象。*

所以 `AppController` 只是声明了对 `AppService` 的依赖，就可以调用它的方法了：

![](../assets/nest-ref/2bbba41742e5.png)

*图 10：Controller 直接调用注入进来的 Service。*

nest 在背后自动做了对象创建和依赖注入的工作。

## 模块之间怎样共享 Provider

nest 还加了模块机制，可以把不同业务的 controller、service 等放到不同模块里。

```bash
pnpm exec nest g module other
```

![](../assets/nest-ref/daed49df04ac.png)

*图 11：用 CLI 生成一个 other 模块。*

会生成如下代码：

![](../assets/nest-ref/f891af2195fc.png)

*图 12：生成的 OtherModule。*

用 nest cli 的 generate 命令生成一个模块，会在 `AppModule` 里自动 imports 这个模块：

![](../assets/nest-ref/0a4ff43c287a.png)

*图 13：AppModule 自动引入新模块。*

当 import 别的模块后，那个模块 exports 的 provider 就可以在当前模块注入了。
比如我们再生成 `OtherService`：

```bash
pnpm exec nest g service other
```

![](../assets/nest-ref/3df5eaeaabc6.png)

*图 14：生成 OtherService。*

会生成 Service 的代码：

![](../assets/nest-ref/1c15d9d6d19c.png)

*图 15：生成的 OtherService 代码。*

并自动添加到 `OtherModule` 的 `providers` 中：

![](../assets/nest-ref/b18fa1c68669.png)

*图 16：OtherService 自动进入 OtherModule 的 providers。*

我们改下 `OtherService`，添加一个方法：

![](../assets/nest-ref/97b7dfb5c253.png)

*图 17：在 OtherService 里加一个方法。*

然后在 `OtherModule` 里 exports：

![](../assets/nest-ref/4ca044617998.png)

*图 18：OtherModule 导出 OtherService。*

那当 `AppModule` 引用了 `OtherModule` 之后，就可以注入它 exports 的 `OtherService` 了：

![](../assets/nest-ref/d5c07f020c79.png)

*图 19：AppModule 引入 OtherModule 后就能注入它导出的服务。*

我们在 `AppService` 里注入下：

```javascript
import { OtherService } from './other/other.service';
import { Inject, Injectable } from '@nestjs/common';
@Injectable()
export class AppService {
  @Inject(OtherService)
  private otherService: OtherService;
  getHello(): string {
    return 'Hello World!' + this.otherService.xxx();
  }
}
```

上面这段代码是通关秘籍里演示的属性注入写法。
本教程统一用构造器注入，写成 `constructor(private readonly otherService: OtherService) {}`。
把服务跑起来：

```bash
pnpm start:dev
```

![](../assets/nest-ref/cc0f06a9f29b.png)

*图 20：启动开发服务。*

浏览器访问下，可以看到 `AppModule` 的 `AppService` 调用 `OtherModule` 的 `OtherService` 成功了：

![](../assets/nest-ref/2969741e6c3b.png)

*图 21：跨模块注入调用成功。*

这就是 Nest 的 IoC 机制。

## 放回 meeting-api：RoomsService

同样的写法放回我们的 `meeting-api`，就是把会议室数据和规则从 Controller 移进 Service。
新建 `src/rooms/rooms.service.ts`：

```ts
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

export type RoomStatus = 'available' | 'maintenance';

export type Room = {
  id: string;
  name: string;
  capacity: number;
  status: RoomStatus;
};

@Injectable()
export class RoomsService {
  private readonly rooms: Room[] = [
    { id: 'r1', name: '青松厅', capacity: 8, status: 'available' },
    { id: 'r2', name: '海风厅', capacity: 12, status: 'available' },
    { id: 'r3', name: '远山厅', capacity: 6, status: 'maintenance' },
  ];
  private nextId = 4;

  findOne(id: string): Room {
    const room = this.rooms.find((item) => item.id === id);

    if (!room) {
      throw new NotFoundException('会议室不存在');
    }

    return room;
  }

  create(input: { name: string; capacity: number }): Room {
    if (input.capacity > 50) {
      throw new BadRequestException('capacity 不能超过 50');
    }

    const room: Room = {
      id: `r${this.nextId++}`,
      name: input.name,
      capacity: input.capacity,
      status: 'available',
    };
    this.rooms.push(room);
    return room;
  }
}
```

上面的 `RoomsService` 用 `@Injectable()` 标记可以由容器创建，里面只放会议室数据和业务规则。
Controller 去掉 `new RoomsService()`，改成在构造器里声明依赖：

```ts
@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.roomsService.findOne(id);
  }
}
```

这段代码只声明 `RoomsController` 需要一个 `RoomsService`，实例由 Nest 创建并传进来。
Service 不读取 `Request`，也不直接操作 `Response`，这样同一个业务操作以后还能被其他 Controller、定时任务或事件处理器调用。

## 漏掉 `@Injectable()` 或没登记 Provider 时怎样恢复

启动时报 `Nest can't resolve dependencies of the RoomsController (?)`，先检查 `RoomsService` 有没有加 `@Injectable()`。
再检查它有没有出现在 `RoomsModule`（或 `AppModule`）的 `providers` 数组里。
两处都补上，重启开发进程，报错就会消失。

## 总结

后端系统有很多的对象，这些对象之间的关系错综复杂，如果手动创建并组装对象比较麻烦，所以后端框架一般都提供了 IoC 机制。
IoC 机制是在 class 上标识哪些是可以被注入的、它的依赖是什么，然后从入口开始扫描这些对象和依赖，自动创建和组装对象。
Nest 里通过 `@Controller` 声明可以被注入的 controller，通过 `@Injectable` 声明可以被注入也可以注入别的对象的 provider，然后在 `@Module` 声明的模块里引入。

并且 Nest 还提供了 Module 和 Module 之间的 import，可以引入别的模块的 provider 来注入。
虽然 Nest 这套实现了 IoC 的模块机制看起来繁琐，但是却解决了后端系统的对象依赖关系错综复杂的痛点问题。

下一章继续把模块和 provider 的写法讲全。
