# 第 6 章 @Req、@Res、响应模式与完整路由

## `@Req()` 和 `@Res()` 何时使用

NestJS 的默认模式是让控制器返回值，框架再根据返回值生成响应。

这种模式下不要把 `@Res()` 当作普通参数注入，否则 NestJS 会认为你接管了响应，返回值可能不再自动发送。

确实需要设置响应头或 Cookie 时，可以使用 passthrough 模式：

```ts
import { Res } from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';

@Post()
createRoom(
  @Body() body: Omit<Room, 'id'>,
  @Res({ passthrough: true }) res: NodeResponse,
): Room {
  res.setHeader('x-room-created', 'true');
  return this.roomsService.create(body);
}
```

`passthrough: true` 表示只借用响应对象设置头信息，最终响应体仍由返回值决定。

如果直接写 `res.json(...)`，就绕过了拦截器、序列化和异常过滤器。

只有文件流、协议升级或第三方中间件要求主动写入响应时，才考虑完全接管响应。

`@Req()` 读请求头、原始 IP、连接信息时也会遇到适配器类型。

公共逻辑应该封装到中间件、守卫或自定义参数装饰器里。

业务 Service 不应接收 `Request` 对象。

Service 接收的是已经提取出来的用户 ID、分页参数或业务输入，才能在其他调用场景复用。

## 请求头、Cookie 与客户端地址

读取单个请求头使用 `@Headers()`：

```ts
import { Controller, Get, Headers } from '@nestjs/common';

@Controller('rooms')
export class RoomsController {
  @Get()
  list(
    @Headers('x-client-version') clientVersion: string | undefined,
    @Headers('accept-language') language: string | undefined,
  ) {
    return this.roomsService.list({
      clientVersion,
      language,
    });
  }
}
```

请求头名称不区分大小写。

传了多个同名头时，底层适配器可能返回数组。

业务只需要一个字符串时，应在边界检查或归一化。

请求头往往由客户端控制，不能把 `x-user-id` 当作可信身份。

认证信息必须经过令牌验证或会话校验。

NestJS 12 内置 `@Cookies()`，读取 Cookie 不需要额外安装解析中间件：

```ts
import { Controller, Cookies, Get } from '@nestjs/common';

@Controller('rooms')
export class RoomsController {
  @Get()
  list(@Cookies('theme') theme: string | undefined) {
    return {
      theme: theme === 'dark' ? 'dark' : 'light',
    };
  }
}
```

`@Cookies('theme')` 只读取名为 `theme` 的值。

`@Cookies()` 读取解析后的完整 Cookie 对象。

这个装饰器不验证签名。

需要验证签名时，在应用选项配置 `cookies.secret`，并使用 `@SignedCookies()`。

签名 Cookie 只能证明值由服务端签过，不能替代登录令牌和授权判断。

获取客户端地址使用 `@Ip()`：

```ts
import { Controller, Get, Ip } from '@nestjs/common';

@Controller('diagnostics')
export class DiagnosticsController {
  @Get('client-address')
  address(@Ip() ip: string) {
    return { ip };
  }
}
```

`@Ip()` 的结果来自适配器。

如果应用在 Nginx 或负载均衡后面，必须先只信任明确的代理地址，再读取转发头。

不要让任何客户端自行提交 `X-Forwarded-For` 就改变权限或限流身份。

代理信任配置会在 Nginx 和部署章节结合实际网络说明。

## 返回值和响应模式

控制器的返回值可以是普通对象、数组、字符串或 `Promise`。

```ts
@Get()
async list(): Promise<Room[]> {
  return [{ id: 'r1', name: '青松厅', capacity: 8, status: 'available' }];
}
```

NestJS 会等待 Promise 完成，再把结果序列化成 JSON。

如果返回字符串，默认响应类型可能是文本而不是 JSON。

业务 API 应尽量返回结构一致的对象，不要把不同接口混成字符串、布尔值和对象三种形态。

返回 `undefined` 或 `void` 时，状态码为 204 或没有响应体。

需要明确删除语义时，使用 `@HttpCode(204)`，不要让框架默认值决定客户端收到什么。

默认响应由 NestJS 生成。

第 36 章的全局拦截器会把普通数据包装为 `{ data }`，所以不要在 Service 里提前写响应外壳。

控制器返回的是“业务结果”，响应包装属于 HTTP 边界。

## 一个完整的会议室路由

把生成的前缀改成 `rooms`，路由文件最终可以写成：

```ts
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';

interface Room {
  id: string;
  name: string;
  capacity: number;
  status: 'available' | 'maintenance';
}

@Controller('rooms')
export class RoomsController {
  private readonly rooms: Room[] = [];

  @Get()
  list(@Query('status') status?: string): Room[] {
    return status
      ? this.rooms.filter((room) => room.status === status)
      : this.rooms;
  }

  @Post()
  create(@Body() body: Omit<Room, 'id'>): Room {
    const room = { id: `r${this.rooms.length + 1}`, ...body };
    this.rooms.push(room);
    return room;
  }

  @Get(':id')
  findOne(@Param('id') id: string): Room {
    const room = this.rooms.find((item) => item.id === id);
    if (!room) {
      throw new NotFoundException('会议室不存在');
    }
    return room;
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() body: Partial<Omit<Room, 'id'>>,
  ): Room {
    const room = this.findOne(id);
    Object.assign(room, body);
    return room;
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string): void {
    const index = this.rooms.findIndex((room) => room.id === id);
    if (index === -1) {
      throw new NotFoundException('会议室不存在');
    }
    this.rooms.splice(index, 1);
  }
}
```

这段代码是路由教学的最小模型，数据只存在当前进程内存里。

重启服务后房间会消失，这是有意留下的缺口。

后面会把存储迁移到 PostgreSQL 和 Prisma 8，但路由参数和 HTTP 入口形状保持不变。

### 创建并查询

创建一条：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'Content-Type: application/json' \
  -d '{"name":"青松厅","capacity":8,"status":"available"}'
```

响应状态应为 `201 Created`，响应体包含新建对象。

查询列表：

```bash
curl http://localhost:3000/rooms
```

按状态筛选：

```bash
curl 'http://localhost:3000/rooms?status=available'
```

请求单条：

```bash
curl http://localhost:3000/rooms/r1
```

修改容量：

```bash
curl -i -X PATCH http://localhost:3000/rooms/r1 \
  -H 'Content-Type: application/json' \
  -d '{"capacity":10}'
```

删除：

```bash
curl -i -X DELETE http://localhost:3000/rooms/r1
```

删除成功时应看到 `204 No Content`，响应体为空。

每条请求都在验证一个装饰器、一个状态码或一个参数来源。

### 请求失败时先检查什么

看到 404 时，先确认 URL 与控制器前缀、全局前缀是否一致。

看到 400 且提示 JSON 解析失败，先检查 `Content-Type` 和请求体引号。

路径参数明明是数字却仍是字符串，检查是否缺少转换管道。

控制器从未执行，检查 `AppModule` 是否真的导入了 `RoomsModule`。

日志里看到方法执行了但响应为空，检查是否误用了 `@Res()` 并主动结束响应。

修改路由后没有变化，确认开发进程已经重新编译并重启。

现在接口已经能表达资源、参数和常见结果。下一章会把内存数组和业务方法移出控制器，说明 Service、Module 和依赖注入怎样协作。

## 本章小结

本章围绕“@Req、@Res、响应模式与完整路由”展开，依次讲清：`@Req()` 和 `@Res()` 何时使用、请求头、Cookie 与客户端地址、返回值和响应模式、一个完整的会议室路由。


路由由 HTTP 方法和路径组成。`@Param` 读路径参数，`@Query` 读查询字符串，`@Body` 读 JSON 请求体。状态码是接口契约的一部分：成功、资源不存在、输入错误和状态冲突要用不同的状态表达。固定路径要排在动态参数路径之前，幂等性则决定客户端能否安全重试。

## 参考链接

- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [NestJS Routing](https://docs.nestjs.com/controllers#routing)
- [NestJS Versioning](https://docs.nestjs.com/techniques/versioning)
- [NestJS Cookies](https://docs.nestjs.com/techniques/cookies)
- [MDN HTTP response status codes](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status)
- [RFC 9110: HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110)

---

← [第 5 章 请求参数：路径、查询与请求体](05-请求参数路径查询与请求体.md) · [返回教程目录](../../README.md) · [第 7 章 HTTP 方法：动作与幂等语义](07-HTTP方法动作与幂等语义.md) →
