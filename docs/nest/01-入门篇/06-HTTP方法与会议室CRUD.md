# HTTP 方法与会议室 CRUD

第 5 章已经能用 `GET /rooms` 查询列表，用 `POST /rooms` 新建会议室。

客户端还需要修改已有会议室、只更新其中一个字段，以及删除不再使用的会议室。

Nest 用 `@Put()`、`@Patch()` 和 `@Delete()` 把这些动作交给不同的控制器方法。

## 五种方法分别表达什么动作

CRUD 指创建、读取、更新和删除四类常见资源操作。

HTTP 把动作放在请求方法里，把资源位置放在路径里。

`GET /rooms` 读取整个集合，`GET /rooms/:id` 读取其中一条记录。

`POST /rooms` 向集合提交一条新记录。

`PUT /rooms/:id` 和 `PATCH /rooms/:id` 更新一条记录，但两者要求的请求内容不同。

`DELETE /rooms/:id` 删除指定记录。

![五个 HTTP 方法对会议室资源的动作](../assets/0106-1-http-methods.svg)

*图 6-1：同一个会议室资源使用不同方法表达读取、创建、替换、部分修改和删除，并分别考虑安全性与幂等性；来源：本教程自绘。*

安全方法和幂等方法描述的是两个不同性质。

安全方法只读取资源，不改变服务端状态。

`GET` 在正常实现中属于安全方法，因为查询列表和详情不修改会议室。

幂等方法表示相同请求执行一次和多次以后，服务端最终资源状态相同。

`PUT` 和 `DELETE` 重复执行后，最终状态与执行一次相同。

`POST /rooms` 每执行一次都可能新建一条记录，所以通常不幂等。

`PATCH` 是否幂等取决于修改规则：把容量设为 12 是幂等的，把容量增加 1 不是。

安全和幂等只描述接口约定，具体实现仍然可能写错。

## PUT 用完整内容替换会议室

打开 `src/rooms/rooms.controller.ts`，在 `@nestjs/common` 的导入中补上 `Put`、`Patch` 和 `Delete`：

```ts
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
```

上面的导入让控制器可以分别接收替换、部分修改和删除请求。

在 `CreateRoomBody` 后面再加一个描述更新请求的类型：

```ts
type RoomFieldsBody = {
  name?: unknown;
  capacity?: unknown;
  status?: unknown;
};
```

`PUT` 和 `PATCH` 都把请求体中的字段视为未知输入。

区别在于方法如何解释缺失字段：`PUT` 要求完整内容，`PATCH` 只处理明确出现的字段。

在控制器类中加入整体替换方法：

```ts
  @Put(':id')
  replace(
    @Param('id') id: string,
    @Body() body: RoomFieldsBody,
  ) {
    const index = this.rooms.findIndex((room) => room.id === id);
    if (index === -1) {
      throw new NotFoundException('会议室不存在');
    }

    if (
      typeof body.name !== 'string' ||
      body.name.trim().length === 0 ||
      typeof body.capacity !== 'number' ||
      !Number.isInteger(body.capacity) ||
      body.capacity <= 0 ||
      (body.status !== 'available' && body.status !== 'maintenance')
    ) {
      throw new BadRequestException('PUT 需要完整的会议室内容');
    }

    const replaced: Room = {
      id,
      name: body.name.trim(),
      capacity: body.capacity,
      status: body.status,
    };

    this.rooms[index] = replaced;
    return replaced;
  }
```

这段方法先确认会议室存在，再验证名称、容量和状态三个字段都合法。

`findIndex()` 返回目标在数组中的位置，返回 `-1` 表示没有这条记录。

缺少 `status` 时会进入 400 分支，不会悄悄保留原来的状态。

验证通过后，新对象保留原 `id`，其余字段全部取自请求体，再写回数组的同一位置。

`PUT` 的含义是用提交的完整表示替换目标资源，所以不能把缺字段当成“保持旧值”。

把 `r1` 整体替换为容量 10 的会议室：

```bash
curl -i -X PUT http://localhost:3000/rooms/r1 \
  -H 'content-type: application/json' \
  -d '{"name":"青松厅","capacity":10,"status":"available"}'
```

请求结果中的响应为：

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"id":"r1","name":"青松厅","capacity":10,"status":"available"}
```

再发送一次完全相同的请求，响应仍然是同一个对象，数组中也没有新增会议室。

这就是 `PUT` 重复执行后资源状态保持稳定的具体表现。

请求缺少 `status`：

```bash
curl -i -X PUT http://localhost:3000/rooms/r1 \
  -H 'content-type: application/json' \
  -d '{"name":"青松厅","capacity":10}'
```

如果请求内容不完整，结果会变成：

```text
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8

{"message":"PUT 需要完整的会议室内容","error":"Bad Request","statusCode":400}
```

补齐名称、容量和状态后再发送，接口就能完成替换。

## PATCH 只修改明确出现的字段

`PATCH` 适合只修改容量、名称或状态中的一个字段。

在控制器类中加入部分修改方法：

```ts
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() body: RoomFieldsBody,
  ) {
    const current = this.rooms.find((room) => room.id === id);
    if (!current) {
      throw new NotFoundException('会议室不存在');
    }

    if (
      body.name === undefined &&
      body.capacity === undefined &&
      body.status === undefined
    ) {
      throw new BadRequestException('至少提供一个要修改的字段');
    }

    if (
      body.name !== undefined &&
      (typeof body.name !== 'string' || body.name.trim().length === 0)
    ) {
      throw new BadRequestException('name 必须是非空字符串');
    }

    if (
      body.capacity !== undefined &&
      (typeof body.capacity !== 'number' ||
        !Number.isInteger(body.capacity) ||
        body.capacity <= 0)
    ) {
      throw new BadRequestException('capacity 必须是正整数');
    }

    if (
      body.status !== undefined &&
      body.status !== 'available' &&
      body.status !== 'maintenance'
    ) {
      throw new BadRequestException('status 不合法');
    }

    const updated: Room = {
      ...current,
      ...(typeof body.name === 'string'
        ? { name: body.name.trim() }
        : {}),
      ...(typeof body.capacity === 'number'
        ? { capacity: body.capacity }
        : {}),
      ...(body.status === 'available' || body.status === 'maintenance'
        ? { status: body.status }
        : {}),
    };

    const index = this.rooms.indexOf(current);
    this.rooms[index] = updated;
    return updated;
  }
```

这段方法先找到当前对象，再分别检查请求中出现的字段。

三个字段都是 `undefined` 时，请求没有任何修改内容，方法返回 400。

某个字段不等于 `undefined` 时才验证它，也只有在通过验证后才放进新对象。

`...current` 先复制原字段，后面的条件展开只覆盖请求中出现的部分。

名称、状态和编号如果没有出现在请求里，就会继续使用原值。

只修改容量：

```bash
curl -i -X PATCH http://localhost:3000/rooms/r1 \
  -H 'content-type: application/json' \
  -d '{"capacity":12}'
```

请求结果中的响应为：

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"id":"r1","name":"青松厅","capacity":12,"status":"available"}
```

名称和状态保持不变，只有容量从 10 变成 12。

发送空的 JSON 对象：

```bash
curl -i -X PATCH http://localhost:3000/rooms/r1 \
  -H 'content-type: application/json' \
  -d '{}'
```

如果没有要修改的字段，结果会变成：

```text
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8

{"message":"至少提供一个要修改的字段","error":"Bad Request","statusCode":400}
```

在请求体里补上至少一个允许修改的字段后重新发送即可。

![PUT 完整替换与 PATCH 部分修改的差异](../assets/0106-2-put-vs-patch.svg)

*图 6-2：PUT 要求请求体包含完整表示，缺字段时返回 400；PATCH 只覆盖请求中出现的字段，空对象返回 400；来源：本教程自绘。*

## DELETE 删除会议室

加入删除方法：

```ts
  @Delete(':id')
  remove(@Param('id') id: string) {
    const index = this.rooms.findIndex((room) => room.id === id);
    if (index === -1) {
      throw new NotFoundException('会议室不存在');
    }

    const [removed] = this.rooms.splice(index, 1);
    return removed;
  }
```

这段方法查到目标位置以后，用 `splice()` 从数组中移除并返回被删除的对象。

删除成功时暂时沿用 Nest 的默认 200，并在响应体里返回刚删除的会议室。

请求删除 `r3`：

```bash
curl -i -X DELETE http://localhost:3000/rooms/r3
```

请求结果中的响应为：

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"id":"r3","name":"远山厅","capacity":6,"status":"maintenance"}
```

再删除同一个编号：

```bash
curl -i -X DELETE http://localhost:3000/rooms/r3
```

如果会议室已经不存在，结果会变成：

```text
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8

{"message":"会议室不存在","error":"Not Found","statusCode":404}
```

第二次请求得到 404，服务端的最终状态仍然是“这间会议室不存在”。

HTTP 的幂等性关注重复请求对资源状态的影响，允许两次响应状态不同。

## 更新和删除时容易写错的边界

`PUT` 如果只覆盖请求中出现的字段，实际行为就变成了 `PATCH`。

客户端会以为没提交的字段已经被清空或替换，结果却看到旧值仍然存在。

恢复办法是给 `PUT` 定义完整输入，缺字段时返回 400，把部分修改留给 `PATCH`。

`PATCH` 如果把缺失字段写成默认值，客户端只改容量时可能把名称或状态重置。

缺失字段应保持原值，只有明确出现的字段才进入更新逻辑。

`PATCH` 把容量加 1 不是幂等操作。

客户端因为超时重发一次，会让容量再次增加，最终结果取决于执行次数。

`DELETE` 重复执行时，第二次会返回 404，但资源状态没有再变化。

客户端或网关要按接口约定决定：404 表示“目标已经不存在”，不一定说明第一次删除失败。

对不存在的编号执行 `PUT` 或 `PATCH` 会进入 404 分支，不会凭空创建资源。

## 本章小结

现在同一个控制器已经能完成会议室的新增、列表、详情、整体替换、部分修改和删除。

`PUT` 用完整内容替换资源，`PATCH` 只改出现的字段，`DELETE` 从数组中移除目标。

方法表达动作，安全性和幂等性描述接口重复执行时的效果，三者需要分别实现和验证。

当前删除成功返回 200，创建成功已经返回默认的 201。

下一章会控制状态码和响应头，让创建接口返回新资源地址，并让删除接口按需要返回 204。

## 参考链接

- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [MDN HTTP request methods](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Methods)
- [RFC 9110: Idempotent Methods](https://www.rfc-editor.org/rfc/rfc9110#name-idempotent-methods)
