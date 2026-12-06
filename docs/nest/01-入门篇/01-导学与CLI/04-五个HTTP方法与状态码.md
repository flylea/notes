# 01.04 五个 HTTP 方法与状态码

上一节的 POST 返回 201。把同一个请求再发一次，看 Network 面板：

```js
const res = await fetch('http://localhost:3000/rooms', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ name: 'C301', floor: 3 }),
});
res.status;
```

上面这段请求会打印状态码，先看数字，再看响应体。

【实测】

```text
201
```

上面这段输出说明 POST 默认返回 201。

GET 请求默认返回 200，POST 默认返回 201。
这一节补上 PUT、PATCH、DELETE，再看状态码怎么选。

## 状态码表示结果类别

状态码是响应里的三位数字。
`2xx` 表示成功，`4xx` 表示请求有问题，`5xx` 表示服务端出错。

常用的是三个：

- `200 OK`：请求成功，有响应体
- `201 Created`：新建成功
- `204 No Content`：成功，但没有响应体

## 补上 PUT、PATCH、DELETE

先改导入：

`meeting-api/src/app.controller.ts`

```diff
 import {
   Body,
   Controller,
+  Delete,
   Get,
+  HttpCode,
   NotFoundException,
   Param,
+  Patch,
   Post,
+  Put,
   Query,
 } from '@nestjs/common';
```

上面这段改动只加了四个导入。

然后在 `create` 方法后面补三个方法：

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

上面这段代码补全了会议室的增删改查。
`PUT` 要求客户端发送完整对象，`PATCH` 只发送要改的字段。
保存后 `start:dev` 会重启，内存里的数组回到两条初始数据。

## PUT 和 PATCH 有什么区别

先看当前数据：

```js
await (await fetch('http://localhost:3000/rooms')).json();
```

上面这段请求先看当前数组。

【实测】

```json
[{"id":"a101","name":"A101","floor":1},{"id":"b201","name":"B201","floor":2}]
```

用 PUT 整体替换 `a101`：

```js
const res = await fetch('http://localhost:3000/rooms/a101', {
  method: 'PUT',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ name: 'A101-大会议室', floor: 1 }),
});

res.status;
await res.json();
```

上面这段请求发送了 `name` 和 `floor` 两个字段。

【实测】

```text
200
```

上面这个状态码表示替换成功。

```json
{"id":"a101","name":"A101-大会议室","floor":1}
```

上面这段输出保留了 `id`，换了 `name` 和 `floor`。

服务器用这两个字段替换了原对象。

再用 PATCH 只改楼层：

```js
const res = await fetch('http://localhost:3000/rooms/a101', {
  method: 'PATCH',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ floor: 5 }),
});

res.status;
await res.json();
```

上面这段请求只发送了 `floor`，`name` 保留原值。

【实测】

```text
200
```

上面这个状态码表示修改成功。

```json
{"id":"a101","name":"A101-大会议室","floor":5}
```

如果把这两个方法用反，容易把没发送的字段清空，或者改不动。

删除 `b201`：

```js
const res = await fetch('http://localhost:3000/rooms/b201', {
  method: 'DELETE',
});

res.status;
await res.text();
```

上面这段请求删除一个会议室，成功时不返回内容。

【实测】

```text
204
```

上面这个状态码表示删除成功。

响应体是空字符串。
`@HttpCode(204)` 把 DELETE 的默认状态码改成 204。
204 表示成功，但服务器没有内容要返回。

再查一次列表：

```js
await (await fetch('http://localhost:3000/rooms')).json();
```

上面这段请求确认列表里只剩一条。

【实测】

```json
[{"id":"a101","name":"A101-大会议室","floor":5}]
```

上面这段输出说明 `b201` 已经删除。

## 五个方法怎么选

| 方法 | 动作 | 本项目的例子 | 默认状态码 |
| --- | --- | --- | --- |
| GET | 查询 | `GET /rooms` | 200 |
| POST | 新建 | `POST /rooms` | 201 |
| PUT | 整体替换 | `PUT /rooms/a101` | 200 |
| PATCH | 部分修改 | `PATCH /rooms/a101` | 200 |
| DELETE | 删除 | `DELETE /rooms/b201` | 204（用 `@HttpCode(204)`） |

方法写错和路径写错一样，都是 404。
Nest 不返回 405。

## 前端怎么判断成功

`fetch` 在 4xx、5xx 时不会抛错，只会把状态码放进 `res.ok` 和 `res.status`。
所以要先判断 `res.ok`，再读响应体：

```ts
const res = await fetch('http://localhost:3000/rooms/a101', {
  method: 'PATCH',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ floor: 5 }),
});

if (!res.ok) {
  const error = await res.json();
  console.error(res.status, error.message);
  return;
}

const room = await res.json();
console.log(room);
```

上面这段代码在 200 时读 JSON，在 404 时读错误信息。

204 没有响应体，不能调用 `res.json()`：

```ts
const res = await fetch('http://localhost:3000/rooms/b201', {
  method: 'DELETE',
});

if (res.status === 204) {
  console.log('删除成功，没有响应体');
}
```

![图 01.04-1 返回值如何变成状态码和响应体](../../assets/0104-1-status-codes.svg)

> **图 01.04-1** 处理方法返回对象时 Nest 写 JSON，返回空值时只写状态码。

## 检查点

- 你能说出 200、201、204 各表示什么
- PUT 发送完整对象，PATCH 只发送要改的字段
- DELETE 返回 204，响应体为空
- 你能在 Network 面板找到这五类请求

<!-- chapter-nav:start -->
---

← [01.03 参数：路径、查询串和请求体](03-参数.md) · [返回教程目录](../../README.md) · [01.05 拆出服务](05-拆出服务.md) →
<!-- chapter-nav:end -->
