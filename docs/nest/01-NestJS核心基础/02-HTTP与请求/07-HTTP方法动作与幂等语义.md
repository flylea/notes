# 第 7 章 HTTP 方法：动作与幂等语义

同一个地址 `/api/bookings`，用 GET 是查询列表，用 POST 是创建预订，用 PATCH 是修改部分字段。HTTP 方法不是装饰器名字的缩写，它表达请求的语义；状态码也不是“成功就 200”这么简单。前端、网关、重试组件和缓存都依赖这两层约定。

## 方法表达动作

GET 读取资源，不应该修改数据。POST 通常创建资源或执行不可重复的操作。PUT 用完整表示替换目标资源，PATCH 只修改给出的字段，DELETE 删除资源。

这些词里只有一部分天然幂等。幂等指同一个请求执行一次和执行多次，对服务端最终状态的影响相同。GET、PUT、DELETE 按定义应当幂等；POST 默认不幂等，连续提交两次可能产生两条预订。PATCH 是否幂等取决于修改内容，例如“设为已取消”幂等，“剩余次数减一”不幂等。

```http
GET /api/bookings?status=PENDING HTTP/1.1
POST /api/bookings HTTP/1.1
PATCH /api/bookings/8f3c.../cancel HTTP/1.1
DELETE /api/uploads/8f3c... HTTP/1.1
```

预订创建还有一个业务层问题：用户重复点击提交，网络也可能重试。HTTP 方法本身不能保证只创建一次，需要客户端生成幂等键，服务端用唯一约束记录请求结果。第 102 章会把这件事展开。

## 安全的方法和幂等的方法不是同义词

HTTP 规范把 GET、HEAD、OPTIONS 和 TRACE 称为安全方法。

安全方法不应改变服务器状态。

幂等比安全更宽。

PUT 和 DELETE 会改变状态，但重复执行的效果应和一次相同。

这就是不能用 GET 执行“取消预订”或“删除附件”的原因。

浏览器预取、爬虫、缓存和代理都可能重放 GET。

一旦有副作用，用户没有点击也可能触发。

状态变更应使用 POST、PUT、PATCH 或 DELETE，并在服务端做认证和权限检查。

PUT 和 PATCH 的区别在表示的完整程度。

PUT 是“用我提供的完整表示替换资源”。

客户端没发的字段会被置空或重置为默认值。

PATCH 是局部修改，只改提供的字段。

多个客户端并发 PATCH 同一资源时，后提交的字段可能覆盖先提交的值。

这时需要乐观锁（版本号或 `If-Match`）或明确的业务命令接口。

项目中的“审批”“取消”是状态迁移。

可以使用 `POST /bookings/:id/approve`、`POST /bookings/:id/cancel` 或带明确动作的 PATCH。

动作方法要检查当前状态并只允许合法迁移，不能只按字段覆盖。

## 每个方法分别改变什么

把同一个预订资源放进一张表里比较，比只背英文单词更容易理解。

| 方法 | 典型地址 | 请求体 | 是否改变数据 | 重复发送后的目标状态 | 本项目例子 |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/bookings` | 无 | 否 | 不变 | 查询预订列表 |
| `GET` | `/bookings/:id` | 无 | 否 | 不变 | 查看预订详情 |
| `POST` | `/bookings` | 新资源内容 | 是 | 可能新增多行，默认不幂等 | 创建预订 |
| `PUT` | `/bookings/:id` | 完整表示 | 是 | 多次替换得到相同表示 | 完整修改一条预订 |
| `PATCH` | `/bookings/:id` | 部分字段 | 是 | 取决于被修改的字段和规则 | 更新备注 |
| `POST` | `/bookings/:id/cancel` | 可带原因 | 是 | 应让重复取消返回同一业务结果 | 执行取消动作 |
| `DELETE` | `/bookings/:id` | 无 | 是 | 最终都不存在 | 删除尚未开始的预订 |

`POST /bookings/:id/cancel` 没有真的使用 DELETE，因为这里不是删除预订事实。

取消会保留预订记录、记录取消时间和操作人，方便统计与审计。

URL 使用动作子资源，Controller 再把动作交给 Service 的具体方法。

```ts
@Post(':id/cancel')
cancel(
  @Param('id', { schema: z.uuid() }) id: string,
  @CurrentUser() user: AuthUser,
) {
  return this.bookingsService.cancel(id, user);
}
```

这个方法的幂等性不能只靠 `POST` 这个动词决定。

Service 发现预订已经是 `CANCELLED` 时，可以返回已有结果。

已经 `REJECTED` 或 `COMPLETED` 的预订则可能状态冲突，返回 409。

“同一种方法对所有接口都具有相同幂等性”是错误理解。

## 重试时哪些错误可以再发

客户端重试前先看状态码和请求是否幂等。

网络连接中断不代表服务端一定没有执行请求。

第一次 `POST` 可能已经写库，只是响应在返回途中丢了。

| 情况 | 是否适合直接重试 | 原因 |
| --- | --- | --- |
| 网络超时，`POST` 没有幂等键 | 否 | 可能重复创建 |
| 同一幂等键的网络超时 | 可以 | 服务端能返回已有结果 |
| 429 Too Many Requests | 按退避时间重试 | 需要遵守 `Retry-After` |
| 502、503、504 | 有限重试 | 上游可能短暂不可用 |
| 400 参数错误 | 不应原样重试 | 必须修改请求 |
| 401 访问令牌过期 | 刷新令牌后再请求 | 不是盲重试原请求 |
| 403 权限不足 | 不应重试 | 身份或资源权限没有变化 |
| 409 业务冲突 | 不应原样重试 | 需要用户处理冲突 |
| 412 版本不匹配 | 重新读取后重试 | 使用新版本重新提交 |

生产代码要设置总超时、最多重试次数和退避上限。

无限重试会把上游故障扩散到整个系统，也会让日志产生大量重复记录。

服务端也要保证接口处理时间可控，不能让客户端一直等到连接断开。

## 用状态迁移代替通用 PATCH

预订有 `PENDING`、`APPROVED`、`REJECTED`、`CANCELLED` 和 `COMPLETED` 等状态。

如果提供通用接口：

```ts
@Patch(':id')
update(@Param('id') id: string, @Body() body: { status: string }) {
  return this.bookingsService.setStatus(id, body.status);
}
```

Controller 只看到“客户端想改成某个状态”。

Service 仍然要检查当前状态和操作者，例如只有管理员能从待审批变成已通过。

更清晰的 API 是显式命令：

```text
PATCH /bookings/:id/approve
PATCH /bookings/:id/reject
PATCH /bookings/:id/cancel
```

每个入口对应一个业务动作，权限、输入和状态迁移都能单独约束。

客户端不需要知道内部状态枚举的全部组合。

接口文档也能直接说明“谁能调用、成功后变成什么状态”。

通用修改只用于真正的描述字段，例如备注和参与人。

## HEAD 与 OPTIONS 的含义

除常见五个方法外，HTTP 还有不会修改业务数据的方法。

`HEAD` 与对应的 `GET` 使用相同头部，但服务端不返回响应体。

它用于确认资源是否存在、长度和缓存元信息。

例如文件下载前先确认文件存在：

```bash
curl -I http://localhost:3000/api/rooms/r1
```

`-I` 让 curl 使用 `HEAD`。

NestJS 控制器写 `@Get()` 时，适配器可以处理相应 HEAD 语义，不需要为每一个读取接口单独写一个 `@Head()`。

只有需要特殊 HEAD 行为时再显式声明。

`OPTIONS` 用来查询某个资源支持哪些方法。

浏览器进行跨域请求前可能发送预检请求。

CORS 配置会决定预检响应。

普通业务控制器不应手写允许所有来源和所有请求头的 OPTIONS。

跨域策略由入口统一配置，后面安全章节会结合来源白名单说明。

## 预订状态为什么不能靠通用更新接口

预订状态迁移可以写成显式 Service 方法：

```ts
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

const BOOKING_REPOSITORY = Symbol('BOOKING_REPOSITORY');

type BookingStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'COMPLETED';

interface Booking {
  id: string;
  status: BookingStatus;
}

interface BookingRepository {
  findById(id: string): Promise<Booking | null>;
  updateStatus(id: string, status: BookingStatus): Promise<Booking>;
}

@Injectable()
export class BookingsService {
  constructor(
    @Inject(BOOKING_REPOSITORY)
    private readonly bookings: BookingRepository,
  ) {}

  async cancel(id: string): Promise<Booking> {
    const booking = await this.bookings.findById(id);

    if (!booking) {
      throw new NotFoundException('预订不存在');
    }

    if (booking.status === 'CANCELLED') {
      return booking;
    }

    if (
      booking.status !== 'PENDING' &&
      booking.status !== 'APPROVED'
    ) {
      throw new ConflictException({
        code: 'BOOKING_NOT_CANCELLABLE',
        message: '当前预订状态不允许取消',
      });
    }

    return this.bookings.updateStatus(id, 'CANCELLED');
  }
}
```

这段方法把 HTTP 语义落到了业务动作上。

找不到预订时抛 `NotFoundException`，状态码是 404。

已经是 `CANCELLED` 时直接返回旧结果，满足“重复取消”的幂等目标。

`COMPLETED` 或 `REJECTED` 的预订不能取消，抛 `ConflictException`，状态码是 409。

Controller 只负责路由和调用：

```ts
@Post(':id/cancel')
@HttpCode(200)
cancel(@Param('id', { schema: z.uuid() }) id: string) {
  return this.bookingsService.cancel(id);
}
```

使用 `POST` 而不是把状态写进通用 `PATCH`，是为了让动作和权限边界明确。

状态检查与更新必须由数据库条件和事务兜底。

两个并发取消请求可能同时读到 `PENDING`，所以真正实现时更新语句还要带当前状态条件。

Service 返回同一业务结果，并不能替代数据库层的并发控制。

## 细讲：01.04 五个 HTTP 方法与状态码

上一节的新建接口返回了 201。
同样是成功，列表接口返回的却是 200。

先看一次新建请求：

```js
const res = await fetch('http://localhost:3000/rooms', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ name: 'C301', floor: 3 }),
});

res.status;
```

这段请求会打印状态码。


```text
201
```

201 表示“已经创建了一个新资源”。
200 只表示“请求成功”。
两者都是 2xx，区别在语义。

这一节把剩下的 PUT、PATCH、DELETE 补上，再看每种方法该配什么状态码。

### 状态码先看第一位

状态码是三位数字，第一位表示结果类别：

| 开头 | 含义 | 常见例子 |
| --- | --- | --- |
| 2xx | 成功 | 200、201、204 |
| 4xx | 请求方有问题 | 400、401、403、404 |
| 5xx | 服务端有问题 | 500、502、503 |

最常用的三个成功状态码：

- `200 OK`：成功，响应体里有内容
- `201 Created`：新建成功
- `204 No Content`：成功，但服务器没有内容要返回

方法不同，Nest 给的默认状态码也不同。
GET 默认 200，POST 默认 201。

Nest 用不同的方法装饰器接住不同的 HTTP 方法。

![](../../assets/p1-004-01.png)

除了 GET 和 POST，还有 PUT、PATCH、DELETE。
浏览器发出的 `method` 是哪一个，Nest 就找哪一个装饰器。

### 补上 PUT、PATCH 和 DELETE

先改导入，加上 `Delete`、`HttpCode`、`Patch`、`Put`：

`meeting-api/src/app.controller.ts`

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
  Put,
  Query,
} from '@nestjs/common';
```

这段导入只补了四个方法装饰器。

然后在 `create` 后面补三个方法：

`meeting-api/src/app.controller.ts`

```ts
  @Put('rooms/:id')
  replace(
    @Param('id') id: string,
    @Body() body: { name: string; floor: number },
  ) {
    const room = this.findOne(id);
    room.name = body.name;
    room.floor = body.floor;
    return room;
  }

  @Patch('rooms/:id')
  update(
    @Param('id') id: string,
    @Body() body: { name?: string; floor?: number },
  ) {
    const room = this.findOne(id);
    if (body.name !== undefined) {
      room.name = body.name;
    }
    if (body.floor !== undefined) {
      room.floor = body.floor;
    }
    return room;
  }

  @Delete('rooms/:id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    const index = this.rooms.findIndex((item) => item.id === id);
    if (index === -1) {
      throw new NotFoundException(`会议室 ${id} 不存在`);
    }
    this.rooms.splice(index, 1);
  }
```

这段代码补全了替换、修改和删除。

保存后 `start:dev` 会重启。
内存里的数组回到两条初始数据。

### PUT 整体替换

先看一眼当前列表：

```js
await (await fetch('http://localhost:3000/rooms')).json();
```

这段请求先读当前列表。


```json
[{"id":"a101","name":"A101","floor":1},{"id":"b201","name":"B201","floor":2}]
```

结果列表里还是两条初始数据。

用 PUT 替换 `a101`：

```js
const res = await fetch('http://localhost:3000/rooms/a101', {
  method: 'PUT',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ name: 'A101-大会议室', floor: 1 }),
});

res.status;
await res.json();
```

这段请求发送完整的 `name` 和 `floor`。
Postman 或前端页面发 PUT 时，也是把整份 JSON 放进请求体：

![](../../assets/p1-004-02.png)

在页面上点“保存”时，`fetch` 的 `method` 写 `PUT`。
请求体里少一个字段，服务端就会把它当成没传。


```text
200
```


```json
{"id":"a101","name":"A101-大会议室","floor":1}
```

结果返回的是替换后的对象。

PUT 的语义是“用请求体替换整个资源”。
客户端应该把完整对象发过来。
少发的字段，服务端可以当成被清空。

### PATCH 只改一部分

只改楼层：

```js
const res = await fetch('http://localhost:3000/rooms/a101', {
  method: 'PATCH',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ floor: 5 }),
});

res.status;
await res.json();
```

这段请求只发送 `floor`。


```text
200
```


```json
{"id":"a101","name":"A101-大会议室","floor":5}
```

结果 `name` 没发，保留了原值。
PATCH 只改请求体里出现的字段。

PUT 和 PATCH 用反了会出问题。
该用 PATCH 的地方用了 PUT，没发的字段会被清空。
该用 PUT 的地方用了 PATCH，容易漏掉必须更新的字段。

### DELETE 删除

删除 `b201`：

```js
const res = await fetch('http://localhost:3000/rooms/b201', {
  method: 'DELETE',
});

res.status;
await res.text();
```

这段请求删除 `b201`。


```text
204
```

响应体是空字符串。

DELETE 默认也返回 200。
这里用 `@HttpCode(204)` 改成了 204。
204 表示成功，但服务器没有内容要返回。

先看装饰器怎么改状态码：

![](../../assets/p1-004-03.png)

改完后再发一次请求，响应的状态码就变成了设置的值：

![](../../assets/p1-004-04.png)

再查一次列表：

```js
await (await fetch('http://localhost:3000/rooms')).json();
```

这段请求再查一次列表。


```json
[{"id":"a101","name":"A101-大会议室","floor":5}]
```

只剩一条，说明删除生效。

### 五个方法怎么选

| 方法 | 动作 | 例子 | 默认状态码 |
| --- | --- | --- | --- |
| GET | 查询 | `GET /rooms` | 200 |
| POST | 新建 | `POST /rooms` | 201 |
| PUT | 整体替换 | `PUT /rooms/a101` | 200 |
| PATCH | 部分修改 | `PATCH /rooms/a101` | 200 |
| DELETE | 删除 | `DELETE /rooms/b201` | 200，可用 `@HttpCode(204)` 改成 204 |

方法写错和路径写错一样，都会得到 404。
Nest 不会因为路径存在、方法不对就返回 405。

### 前端怎么判断成功

`fetch` 在 4xx 和 5xx 时不会抛错。
它只会把状态码放进 `res.status`，把结果放进 `res.ok`。

所以前端要自己判断：

```ts
async function patchRoom(id: string, input: { floor?: number }) {
  const res = await fetch(`/rooms/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });

  if (!res.ok) {
    const error = await res.json();
    throw new Error(error.message ?? `请求失败：${res.status}`);
  }

  return res.json();
}
```

这段代码先看 `res.ok`。
失败时读错误信息，成功时才读 JSON。

204 没有响应体，不能调用 `res.json()`：

```ts
async function deleteRoom(id: string) {
  const res = await fetch(`/rooms/${id}`, { method: 'DELETE' });

  if (res.status === 204) {
    return;
  }

  return res.json();
}
```

这段代码处理 204 的情况。

前端封装接口时，把这两个判断写在一个函数里，页面里就不用每次都判断。

![](../../assets/0104-1-status-codes.svg)


会议室现在能查、能建、能改、能删。

GET 查、POST 建、PUT 整体替换、PATCH 局部修改、DELETE 删除。
状态码跟着动作走：200、201、204 是最常见的三个。

前端拿到响应后，先看 `res.ok` 和 `res.status`，再决定读不读响应体。

下一节把控制器里的业务逻辑搬出去，让它别继续变长。

## 本章小结

本章围绕“HTTP 方法：动作与幂等语义”展开，依次讲清：方法表达动作、安全的方法和幂等的方法不是同义词、每个方法分别改变什么、重试时哪些错误可以再发、用状态迁移代替通用 PATCH、HEAD 与 OPTIONS 的含义、预订状态为什么不能靠通用更新接口。

## 参考链接

- [MDN HTTP request methods](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Methods)
- [MDN HTTP response status codes](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status)
- [RFC 9110: HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110)
- [RFC 9110: Idempotent Methods](https://www.rfc-editor.org/rfc/rfc9110#name-idempotent-methods)
- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [Nest 控制器](https://docs.nestjs.com/controllers)：HTTP 方法装饰器和 `@HttpCode` 的用法。
- [MDN HTTP 请求方法](https://developer.mozilla.org/zh-CN/docs/Web/HTTP/Methods)：GET、POST、PUT、PATCH、DELETE 的语义。
- [MDN HTTP 状态码](https://developer.mozilla.org/zh-CN/docs/Web/HTTP/Status)：2xx、4xx、5xx 的完整列表。

---

← [第 6 章 @Req、@Res、响应模式与完整路由](06-ReqRes响应模式与完整路由.md) · [返回教程目录](../../README.md) · [第 8 章 状态码与响应控制](08-状态码与响应控制.md) →
