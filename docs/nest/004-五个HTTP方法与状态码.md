# 01.04 五个 HTTP 方法与状态码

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

【实测】

```text
201
```

201 表示“已经创建了一个新资源”。
200 只表示“请求成功”。
两者都是 2xx，区别在语义。

这一节把剩下的 PUT、PATCH、DELETE 补上，再看每种方法该配什么状态码。

## 状态码先看第一位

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

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cf5a32293fde40beb8e9f19d91e81329~tplv-k3u1fbpfcp-watermark.image?)

除了 GET 和 POST，还有 PUT、PATCH、DELETE。
浏览器发出的 `method` 是哪一个，Nest 就找哪一个装饰器。

## 补上 PUT、PATCH 和 DELETE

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

## PUT 整体替换

先看一眼当前列表：

```js
await (await fetch('http://localhost:3000/rooms')).json();
```

这段请求先读当前列表。

【实测】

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

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a10d3521580a486ca1348b3f9b7bdde8~tplv-k3u1fbpfcp-watermark.image?)

在页面上点“保存”时，`fetch` 的 `method` 写 `PUT`。
请求体里少一个字段，服务端就会把它当成没传。

【实测】状态码：

```text
200
```

【实测】响应体：

```json
{"id":"a101","name":"A101-大会议室","floor":1}
```

结果返回的是替换后的对象。

PUT 的语义是“用请求体替换整个资源”。
客户端应该把完整对象发过来。
少发的字段，服务端可以当成被清空。

## PATCH 只改一部分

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

【实测】状态码：

```text
200
```

【实测】响应体：

```json
{"id":"a101","name":"A101-大会议室","floor":5}
```

结果 `name` 没发，保留了原值。
PATCH 只改请求体里出现的字段。

PUT 和 PATCH 用反了会出问题。
该用 PATCH 的地方用了 PUT，没发的字段会被清空。
该用 PUT 的地方用了 PATCH，容易漏掉必须更新的字段。

## DELETE 删除

删除 `b201`：

```js
const res = await fetch('http://localhost:3000/rooms/b201', {
  method: 'DELETE',
});

res.status;
await res.text();
```

这段请求删除 `b201`。

【实测】状态码：

```text
204
```

响应体是空字符串。

DELETE 默认也返回 200。
这里用 `@HttpCode(204)` 改成了 204。
204 表示成功，但服务器没有内容要返回。

先看装饰器怎么改状态码：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7148d5f586494f9891b1d4a43cebc103~tplv-k3u1fbpfcp-watermark.image?)

改完后再发一次请求，响应的状态码就变成了设置的值：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e2e4d8c9ee3b4598b6bfdd53f6d1c61d~tplv-k3u1fbpfcp-watermark.image?)

再查一次列表：

```js
await (await fetch('http://localhost:3000/rooms')).json();
```

这段请求再查一次列表。

【实测】

```json
[{"id":"a101","name":"A101-大会议室","floor":5}]
```

只剩一条，说明删除生效。

## 五个方法怎么选

| 方法 | 动作 | 例子 | 默认状态码 |
| --- | --- | --- | --- |
| GET | 查询 | `GET /rooms` | 200 |
| POST | 新建 | `POST /rooms` | 201 |
| PUT | 整体替换 | `PUT /rooms/a101` | 200 |
| PATCH | 部分修改 | `PATCH /rooms/a101` | 200 |
| DELETE | 删除 | `DELETE /rooms/b201` | 200，可用 `@HttpCode(204)` 改成 204 |

方法写错和路径写错一样，都会得到 404。
Nest 不会因为路径存在、方法不对就返回 405。

## 前端怎么判断成功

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

![](./assets/0104-1-status-codes.svg)

## 你现在能做什么

会议室现在能查、能建、能改、能删。

GET 查、POST 建、PUT 整体替换、PATCH 局部修改、DELETE 删除。
状态码跟着动作走：200、201、204 是最常见的三个。

前端拿到响应后，先看 `res.ok` 和 `res.status`，再决定读不读响应体。

下一节把控制器里的业务逻辑搬出去，让它别继续变长。

## 参考链接

- [Nest 控制器](https://docs.nestjs.com/controllers)：HTTP 方法装饰器和 `@HttpCode` 的用法。
- [MDN HTTP 请求方法](https://developer.mozilla.org/zh-CN/docs/Web/HTTP/Methods)：GET、POST、PUT、PATCH、DELETE 的语义。
- [MDN HTTP 状态码](https://developer.mozilla.org/zh-CN/docs/Web/HTTP/Status)：2xx、4xx、5xx 的完整列表。

<!-- chapter-nav:start -->
---

← [01.03 参数：路径、查询串和请求体](./003-参数.md) · [返回教程目录](./README.md) · [01.05 拆出服务](./005-拆出服务.md) →
<!-- chapter-nav:end -->
