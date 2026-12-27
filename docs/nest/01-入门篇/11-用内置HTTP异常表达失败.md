# 用内置 HTTP 异常表达失败

前面的接口已经开始处理失败。

编号不存在时抛出 `NotFoundException`，字段格式不对时抛出 `BadRequestException`。

客户端需要根据状态码判断下一步：是修改请求、降低容量，还是换一个会议室名称。

这一章会补上“名称重复”这种状态冲突，并解释异常怎样变成 HTTP 响应。

## 业务失败要选择对应的状态码

创建会议室时已经检查了名称和容量格式。

格式合法以后，还会出现一种业务冲突：数据库中已经有同名会议室。

名称重复不是字段缺失，也不能当成“会议室不存在”。

它表示请求内容与现有资源状态冲突，更适合返回 409。

打开 `src/rooms/rooms.service.ts`，在 `@nestjs/common` 的导入中补上 `ConflictException`，再修改 `create()`：

```ts
  create(input: CreateRoomInput): Room {
    if (input.capacity > this.options.maxCapacity) {
      throw new BadRequestException(
        `capacity 不能超过 ${this.options.maxCapacity}`,
      );
    }

    if (this.rooms.some((room) => room.name === input.name)) {
      throw new ConflictException('会议室名称已存在');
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
```

这段方法在生成编号和写入数组之前，先检查容量上限和名称冲突。

`Array.some()` 只要找到一间同名会议室就返回 `true`。

发现重复时抛出 `ConflictException`，Nest 会把状态码写成 409。

抛出异常会中断后面的编号生成和数组写入，因此失败请求不会留下半条记录。

控制器不需要再去检查名称是否重复，继续调用 Service 即可。

## 内置异常怎样变成响应

`NotFoundException`、`BadRequestException` 和 `ConflictException` 都是 Nest 提供的内置 HTTP 异常。

它们继承自 `HttpException`，内部保存 HTTP 状态码和错误内容。

请求进入方法以后，只要代码在失败位置 `throw`，当前调用栈就会停止执行。

Nest 捕获异常，把状态码、消息和错误名称写成 JSON 响应。

![内置异常经过 Nest 异常处理层生成 HTTP 响应](../assets/0111-1-exception-flow.svg)

*图 11-1：内置异常带着明确状态码进入 Nest 异常处理层，普通 `Error` 没有 HTTP 状态，会被当作 500 未预期失败；来源：本教程自绘。*

控制器和 Service 只负责在失败点抛出合适异常。

它们不需要手动设置 `statusCode`，也不需要拼错误 JSON。

这层统一处理让所有接口的错误格式保持一致。

后续使用全局异常过滤器时，可以在这个基础上加入业务码和 `requestId`。

## 常用内置异常与失败类型

选择异常时先看请求为什么不能完成。

字段缺失、格式错误和取值不合法使用 `BadRequestException`，状态码为 400。

请求没有有效身份使用 `UnauthorizedException`，状态码为 401。

身份有效但没有操作权限使用 `ForbiddenException`，状态码为 403。

资源不存在使用 `NotFoundException`，状态码为 404。

与其他现有资源或状态冲突使用 `ConflictException`，状态码为 409。

这些对应关系可以先用一张表记住：

| 失败情形 | 内置异常 | 状态码 |
| --- | --- | --- |
| 字段缺失、格式错误或范围不合法 | `BadRequestException` | 400 |
| 未登录或令牌无效 | `UnauthorizedException` | 401 |
| 已登录但没有权限 | `ForbiddenException` | 403 |
| 会议室或预订不存在 | `NotFoundException` | 404 |
| 名称重复或资源状态冲突 | `ConflictException` | 409 |

![状态码由实际处理结果决定](../assets/0108-1-status-decision.svg)

*图 11-2：创建成功使用 201，参数错误使用 400，未登录和无权限使用 401 或 403，资源不存在和状态冲突使用 404 或 409，未预期失败使用 500；来源：本教程自绘。*

同一个请求失败不能被所有分支都写成 400。

客户端看到 400 会修改字段，看到 409 会换名称或处理冲突，看到 404 会检查资源编号。

状态码不同，客户端的恢复动作也不同。

## 验证名称冲突和不存在

重启开发进程，让内存数据回到三间初始会议室。

先创建一间新会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":10}'
```

第一次创建得到 201，服务生成编号 `r4` 并返回会议室对象。

再次提交完全相同的名称：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":10}'
```

请求结果中的状态码和响应体为：

```text
HTTP/1.1 409 Conflict
Content-Type: application/json; charset=utf-8

{"message":"会议室名称已存在","error":"Conflict","statusCode":409}
```

响应中的 `statusCode` 是 409，`error` 是 `Conflict`，`message` 来自 Service。

把名称改成“望海厅”后再次发送，就能创建另一条记录。

再请求一个不存在的编号：

```bash
curl -i http://localhost:3000/rooms/r9
```

请求结果中的状态码和响应体为：

```text
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8

{"message":"会议室不存在","error":"Not Found","statusCode":404}
```

两次失败都返回 JSON，但状态码和消息不同，分别对应“名称冲突”和“资源不存在”。

## 抛出普通错误会有什么不同

如果把代码改成 `throw new Error('会议室名称已存在')`，这个对象不携带 HTTP 状态码。

Nest 会把它当成未预期的服务端失败，向客户端返回 500。

500 表示服务端代码出了问题，不适合表达客户端可以修改后重试的业务冲突。

普通 `Error` 适合表达代码或依赖异常，例如程序逻辑未覆盖到的状态。

只有明确属于请求流程的失败，才选择对应的 HTTP 异常。

如果把异常包在 `try` 中再执行一个空的 `catch`，调用方会继续收到 200，失败被吞掉。

当前业务不需要捕获后再忽略异常。

需要补充日志或转换错误时，应把原异常或明确的新异常继续抛出。

## 出错了怎样恢复和排查

创建返回 400，先核对请求头是否是 JSON，再检查字段类型和取值范围。

容量 51 超过 Service 注入的上限 50，需要降低容量或调整 `ROOMS_OPTIONS` 配置。

创建返回 409，检查当前数组中是否已经有同名会议室。

进程重启后内存数据会恢复成 `r1` 到 `r3`，之前创建的记录会消失。

查询详情返回 404，先确认编号拼写，再确认这条记录是否还在内存数组中。

所有失败都返回 500 时，检查抛出的对象是不是 Nest 的 HTTP 异常，以及错误是否来自未处理的代码。

## 本章小结

现在会议室创建可以区分三种失败：字段格式错误返回 400，容量超过上限返回 400，名称重复返回 409。

不存在的会议室继续返回 404。

控制器和 Service 负责在失败位置抛出内置异常，Nest 负责把异常转换成统一 JSON。

下一章会把前面所有文件放在一起，从一个空项目走完内存版会议室 API，并逐条验证成功和失败路径。

## 参考链接

- [NestJS Exception filters](https://docs.nestjs.com/exception-filters)
- [NestJS Built-in HTTP exceptions](https://docs.nestjs.com/exception-filters#built-in-http-exceptions)
- [MDN HTTP response status codes](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status)
