# 异常与 ExceptionFilter

控制器抛出 `NotFoundException` 时，Nest 会生成 404 JSON。

数据库连接失败时，普通 `Error` 会变成 500。

如果每个控制器自己 `try/catch`，错误格式很快会不一致。

异常过滤器集中接住异常，再生成一个稳定结构。

Service 只需要抛出错误，不需要知道 HTTP 响应怎么拼。

## 先抛出内置 HTTP 异常

```ts
throw new NotFoundException('会议室不存在');
throw new ConflictException('会议室正在维护，不能预订');
throw new BadRequestException('结束时间必须晚于开始时间');
```

上面这三行都继承自 `HttpException`，各自携带状态码。

它们只表示业务失败，不负责写 JSON。

## 写一个全局异常过滤器

`meeting-api/src/common/all-exceptions.filter.ts`

```ts
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<NodeResponse>();
    const request = context.getRequest<RequestWithId>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : 500;
    const body = {
      statusCode: status,
      message:
        exception instanceof HttpException
          ? exception.message
          : 'Internal Server Error',
      requestId: request.id ?? 'unknown',
    };

    if (!response.headersSent) {
      response.status(status).json(body);
    }
  }
}
```

这段过滤器把 `HttpException` 的状态码和消息拿出来。

非 HTTP 异常统一隐藏成 500，不把堆栈返回给客户端。

`headersSent` 用于避免重复写入已经开始的响应。

![异常统一交给过滤器处理](../../assets/0315-1-exception-filter.svg)

*图 14-1：控制器、管道和守卫抛出的错误都沿同一出口进入过滤器。来源：原教程仓库既有本地示意图。*

## 错误路径怎样恢复

请求不存在的会议室时，Service 抛出 `NotFoundException`。

过滤器生成 404，并带上当前 `requestId`。

如果客户端收到 500，而日志里有 `Nest can't resolve dependencies`，问题在启动依赖，不在请求逻辑。

如果收到 500 且日志打印了 `TypeError`，先查请求参数是否已经被管道校验。

不要把原始 `error.stack` 放进响应；它只应进入服务端日志。

使用 `Logger` 记录 `method`、`url`、`status` 和 `requestId`，排查时才能和前端对上。

## 本章小结

你现在知道业务代码可以只抛异常，错误响应由过滤器集中生成。

非 HTTP 异常要隐藏内部细节，HTTP 异常保留状态码和可读消息。

下一节处理多个过滤器同时存在时的优先级，以及业务错误码。

## 参考链接

- [NestJS Exception filters](https://docs.nestjs.com/exception-filters)
