# 什么是 NestJS

这一章要回答一个具体问题：当客户端请求 `GET /rooms/r1` 时，Node.js、NestJS 和你的代码各做了什么。

读这一章前，你只需要能读懂 TypeScript 的类、构造器参数和 `import`。

不熟悉类时，先看 [TypeScript Class 类型](../../typescript/08-Class类型.md)。

不熟悉导入和导出时，先看 [TypeScript 模块系统](../../typescript/22-模块系统.md)。

没有写过后端也没关系，下面先从一个能运行的 Node.js 小程序开始。

## 先看一条会议室接口怎样工作

浏览器打开网页，或者终端运行 `curl`，都会向服务器发送一次 HTTP 请求。

服务器处理完以后返回的内容叫 HTTP 响应。

比如，`curl http://localhost:3000/rooms/r1` 表达的是：向本机 3000 端口的 `/rooms/r1` 发请求。

先准备一个空目录，新建文件 `intro-server.mjs`：

```ts
import { createServer } from 'node:http';

const rooms = new Map([
  ['r1', { id: 'r1', name: '青松厅', capacity: 8 }],
]);

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const match = url.pathname.match(/^\/rooms\/([^/]+)$/);

  if (request.method !== 'GET' || !match) {
    response.writeHead(404, {
      'content-type': 'application/json; charset=utf-8',
    });
    response.end(JSON.stringify({ message: '路由不存在' }));
    return;
  }

  const room = rooms.get(decodeURIComponent(match[1]));

  if (!room) {
    response.writeHead(404, {
      'content-type': 'application/json; charset=utf-8',
    });
    response.end(JSON.stringify({ message: '会议室不存在' }));
    return;
  }

  response.writeHead(200, {
    'content-type': 'application/json; charset=utf-8',
  });
  response.end(JSON.stringify(room));
}).listen(3000, () => {
  console.log('http://localhost:3000');
});
```

上面这段代码使用 Node.js 自带的 `createServer()` 创建一个 HTTP 服务。

在文件所在目录运行：

```bash
node intro-server.mjs
```

运行上面的命令后，终端会打印监听地址，服务会保持运行。

再打开第二个终端，用 `curl` 发请求。

`-i` 会让 `curl` 把响应状态和响应头一起打印出来。

```bash
curl -i http://localhost:3000/rooms/r1
```

上面的命令会把 HTTP 请求发送到本机 3000 端口，并显示响应状态、响应头和响应体。

省略随时间和连接变化的部分响应头后，终端显示：

```text
HTTP/1.1 200 OK
content-type: application/json; charset=utf-8

{"id":"r1","name":"青松厅","capacity":8}
```

第一行的 `200` 是状态码。

它表示服务器成功处理了请求，下面的 JSON 是响应体。

`content-type` 告诉客户端，响应体是 JSON，不是 HTML 或普通文本。

这个 URL 的处理由两部分决定：`GET` 是请求方法，`/rooms/r1` 是路径。

请求进入文件后，`request.method` 给出方法，`url.pathname` 给出不含查询串的路径。

代码用正则从路径里取出 `r1`，再从 `rooms` 这个 `Map` 中查记录。

找到就返回 200 和会议室对象，找不到就返回 404。

换一个不存在的编号：

```bash
curl -i http://localhost:3000/rooms/r9
```

上面的命令请求一个不存在的会议室编号，用来观察失败响应。

```text
HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8

{"message":"会议室不存在"}
```

404 表示请求的资源不存在。

收到它时，先确认请求路径有没有拼错，再确认 `r1`、`r9` 这样的编号是否存在。

重新请求 `r1` 能得到 200，说明服务和路由本身都在工作。

这段代码已经完成了第一条接口。

接口就是服务器暴露给客户端调用的入口，客户端给出方法和路径，服务器按约定返回结果。

现在增加需求：创建预订、检查时间冲突、要求用户登录、校验请求体、统一错误格式、打印每个请求的耗时。

这些代码当然还可以继续塞进 `createServer()` 的回调。

可是 HTTP 解析、业务判断、身份检查和日志会出现在同一个函数里。

每换一种业务数据，还要重复决定怎样设置响应头、怎样抛出错误。

NestJS 要解决的就是“这些职责应该放在哪里，应用启动时又由谁把它们连起来”。

## NestJS 怎样声明同一条路由

NestJS 是一个运行在 Node.js 上的应用框架。

框架不是新的 JavaScript 运行时，也不替代 Node.js。

它在 Node.js 的 HTTP 能力之上，规定了一组对象类型和启动流程，让路由、业务、依赖和错误处理有稳定的位置。

![NestJS 在 Node.js 后端中的位置](../assets/0101-1-nest-layers.svg)

*图 1：Node.js 监听端口并提供底层 HTTP 能力；NestJS 在其上组织控制器、服务和请求处理组件。*

同一间会议室的查询可以写成一个控制器：

```ts
import {
  Controller,
  Get,
  NotFoundException,
  Param,
} from '@nestjs/common';

@Controller('rooms')
export class RoomsController {
  private readonly rooms = new Map([
    ['r1', { id: 'r1', name: '青松厅', capacity: 8 }],
  ]);

  @Get(':id')
  findOne(@Param('id') id: string) {
    const room = this.rooms.get(id);

    if (!room) {
      throw new NotFoundException('会议室不存在');
    }

    return room;
  }
}
```

上面这段代码用装饰器声明了一个处理 `rooms` 路径的控制器。

`RoomsController` 是一个普通的 TypeScript 类。

类上的 `@Controller('rooms')` 声明：这个类负责 `rooms` 路径下的请求。

方法上的 `@Get(':id')` 声明：`findOne()` 处理 `GET /rooms/:id`。

冒号开头的 `:id` 是一段可变路径。

客户端请求 `/rooms/r1` 时，`:id` 的值就是 `r1`。

参数上的 `@Param('id')` 表示从路径参数中取出 `id`，再传给方法。

这种以 `@` 开头、写在类或方法前面的写法叫装饰器。

装饰器本身是函数。

它没有在这里查询数据库，也没有直接调用 `findOne()`。

它把“哪个类处理 rooms、哪个方法处理 GET、哪个值来自路径”记在类和方法附带的信息里。

应用启动时，NestJS 读取这些描述，建立从请求到方法的对应关系。

请求进来以后，NestJS 把 `r1` 传给 `findOne()`。

方法返回普通对象，NestJS 负责把它序列化成 JSON，并设置响应头。

![一条请求从 Node.js 进入控制器再返回](../assets/01-request-mainline.png)

*图 2：请求先经过 Node.js 和 NestJS 的路由匹配，再进入控制器；返回对象或异常会转成 HTTP 响应。*

找不到会议室时，方法抛出 `NotFoundException`。

NestJS 识别这个异常，把它转换成 404，不需要在方法里手写 `response.writeHead()`。

和前面的原生 Node.js 代码相比，`RoomsController` 没有直接处理底层响应。

它只保留控制器该做的事：接收 HTTP 输入，调用业务，返回结果或表达失败。

## Service、Module 和依赖注入怎样连接对象

上面的会议室数据暂时放在控制器里。

增加预订以后，“同一会议室不能重复占用”和“结束时间必须晚于开始时间”属于业务规则。

把业务规则留在控制器里，会让 HTTP 参数、状态码和业务计算混在一起。

把这些规则移到普通类 `RoomsService`：

```ts
import { Injectable, NotFoundException } from '@nestjs/common';

@Injectable()
export class RoomsService {
  private readonly rooms = new Map([
    ['r1', { id: 'r1', name: '青松厅', capacity: 8 }],
  ]);

  findOne(id: string) {
    const room = this.rooms.get(id);

    if (!room) {
      throw new NotFoundException('会议室不存在');
    }

    return room;
  }
}
```

上面这段代码把会议室的查询放进一个可注入的服务中。

`@Injectable()` 声明这个类可以由 NestJS 创建并交给其他对象使用。

控制器不再自己创建 `RoomsService`，而是在构造器里声明需要它：

```ts
import { Controller, Get, Param } from '@nestjs/common';
import { RoomsService } from './rooms.service.js';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.rooms.findOne(id);
  }
}
```

这段构造器没有写 `new RoomsService()`。

NestJS 的依赖注入容器会在启动时创建 `RoomsService`，再把它传给 `RoomsController`。

“依赖注入”可以先理解成：对象只声明自己需要什么，创建和传递由容器完成。

容器还需要知道哪些类属于当前应用。

这一步由 Module 完成：

```ts
import { Module } from '@nestjs/common';
import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

@Module({
  controllers: [RoomsController],
  providers: [RoomsService],
})
export class RoomsModule {}
```

上面这段代码用模块登记控制器和服务，应用启动时才能扫描到它们。

Module 是一组相关对象的边界。

`controllers` 登记 HTTP 入口。

`providers` 登记可以由容器创建和注入的类。

根模块再把 `RoomsModule` 放进 `imports`，应用启动时才会扫描到会议室控制器。

如果控制器写好了却没有登记到任何模块，请求会得到 404。

如果把控制器放进模块，却忘记登记它构造器需要的服务，启动时就会报依赖无法解析。

所以看到这两种错误时，检查顺序很明确：先看模块有没有导入根模块，再看对应的服务有没有登记。

把前面的 Controller、Service、Module 和一个启动入口组成完整最小应用后，我在当前环境编译并运行了它。

请求 `/rooms/r1` 得到：

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"id":"r1","name":"青松厅","capacity":8}
```

请求 `/rooms/r9` 得到：

```text
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8

{"message":"会议室不存在","error":"Not Found","statusCode":404}
```

两次响应和前面的原生 Node.js 版本表达的是同一件事。

区别在于，NestJS 已经替应用处理了参数传递、JSON 输出和异常到状态码的转换。

下一章会创建真实项目，把这段最小应用放进 `meeting-api`，并让你在终端重复这两个结果。

## 装饰器为什么能变成真实路由

看到这里，还有一件事值得先建立直觉：类和方法只是写在代码里，谁把它们变成路由？

答案分三步。

第一步，装饰器把声明写进元数据。

元数据就是附着在类、方法或参数上的描述数据，程序运行时可以读取它。

例如 `@Controller('rooms')` 把路径描述写到 `RoomsController` 上，`@Get(':id')` 把 HTTP 方法描述写到 `findOne()` 上。

第二步，TypeScript 和 `reflect-metadata` 让这些描述在运行时存在。

JavaScript 运行时本身不保留 TypeScript 的类型标注，装饰器元数据提供了一套可以读取和保存描述的办法。

第三步，NestJS 在启动时通过反射读取这些描述。

反射就是“程序在运行时检查对象上保存了哪些类型或元数据”。

NestJS 读取 `RoomsModule`、控制器、路由方法和构造器参数，生成路由表与依赖关系。

这解释了为什么只写装饰器不会自动出现一条路由。

路由需要模块把这些类登记进 Application，再由启动流程扫描和装配。

目前不需要背 `reflect-metadata` 的 API，也不用自己实现容器。

只要先记住：装饰器负责写声明，元数据保存声明，NestJS 启动时读取声明并执行对应逻辑。

深入篇会用十几个小例子拆开 TypeScript 类、装饰器执行顺序和反射。

## 本章小结

你现在能说清一次请求的基本路径：客户端发请求，Node.js 接收 HTTP 数据，服务器返回状态码和响应体。

没有框架时，读取路径、选择处理函数、设置响应和转换异常都要自己组织。

NestJS 把这些工作交给 Controller、Service、Module 和依赖注入容器。

控制器负责 HTTP 输入输出，服务负责业务规则，模块登记一组对象，容器负责创建和传递依赖。

装饰器不会直接执行业务，它先写元数据，启动流程再通过反射把描述变成路由和依赖图。

你也看到了一个实际边界：NestJS 能统一处理 JSON、404 和对象创建，但业务规则仍要写在 Service 里。

下一章创建 `meeting-api` 项目，把这一章的三个对象放进真实目录并启动验证。

## 参考链接

- [NestJS Introduction](https://docs.nestjs.com/)
- [NestJS First steps](https://docs.nestjs.com/first-steps)
- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [Node.js HTTP servers](https://nodejs.org/api/http.html#class-httpserver)
