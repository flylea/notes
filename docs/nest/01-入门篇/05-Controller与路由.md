# Controller 与路由

Nest 的功能大多是通过装饰器来使用的。
上一章把 `meeting-api` 跑起来了，这一章把和 Controller、路由有关的装饰器过一遍。
装饰器写在 class、方法或者参数前面，用来声明路由、参数来源和响应行为。

## 声明 Controller

Nest 提供了一套模块系统，通过 `@Module` 声明模块：

![](../assets/nest-ref/d4b8451a9259.png)

*图 1：用 `@Module` 声明一个模块。*

通过 `@Controller`、`@Injectable` 分别声明其中的 controller 和 provider：

![](../assets/nest-ref/8f36a35ced6c.png)

*图 2：`@Controller` 声明控制器。*

![](../assets/nest-ref/9ba1650c89da.png)

*图 3：`@Injectable` 声明可以注入的 provider。*

`@Controller('rooms')` 给这个控制器里的路由统一加上 `rooms` 前缀。
方法上的 `@Get(':id')` 再拼上路径，就得到完整的 `GET /rooms/:id`。

## 从请求里取参数

`@Query` 是取 url 后的 `?bbb=true`，而 `@Param` 是取路径中的参数，比如 `/xxx/111` 中的 `111`：

![](../assets/nest-ref/52c3779f5d8c.png)

*图 4：`@Query` 取查询串里的参数。*

![](../assets/nest-ref/e640ded44a80.png)

*图 5：`@Param` 取路径里的参数。*

这里要注意路由的书写顺序：`@Controller('rooms')` 的路由和 `@Get(':id')` 的路由会拼到一起。
如果同一个控制器里还有 `@Get('available')` 这样的固定路径，要把它放到 `:id` 的前面。
因为 Nest 是从上往下匹配的，放在后面就会被 `:id` 先匹配走。

此外，如果是 `@Post` 请求，可以通过 `@Body` 取到 body 部分：

![](../assets/nest-ref/b20486f5d13f.png)

*图 6：`@Body` 取请求体。*

我们一般用 dto 的 class 来接受请求体里的参数：

![](../assets/nest-ref/8d8a1befae67.png)

*图 7：定义一个 DTO class 描述请求体。*

nest 会实例化一个 dto 对象：

用 postman 发个 post 请求：

![](../assets/nest-ref/0a361ce85a61.png)

*图 8：在 Postman 里发一个 POST 请求。*

可以看到 nest 接受到了 body 里的参数：

![](../assets/nest-ref/c2ba8480ef40.png)

*图 9：服务端拿到了 body 里的参数。*

除了 `@Get`、`@Post` 外，还可以用 `@Put`、`@Delete`、`@Patch`、`@Options`、`@Head` 装饰器分别接受 put、delete、patch、options、head 请求：

![](../assets/nest-ref/d1a31f8a91e4.png)

*图 10：`@Get`、`@Post`、`@Put` 等请求方法装饰器。*

你可以通过 `@Headers` 装饰器取某个请求头或者全部请求头：

![](../assets/nest-ref/a8e323bed50e.png)

*图 11：`@Headers` 取全部请求头。*

![](../assets/nest-ref/76ad5f799cfa.png)

*图 12：`@Headers('xxx')` 取某一个请求头。*

通过 `@Ip` 拿到请求的 ip：

![](../assets/nest-ref/2d40cc2c9245.png)

*图 13：`@Ip` 取客户端 IP。*

## 按域名匹配和直接拿请求对象

`@HostParam` 用于取域名部分的参数。
我们通过 CLI 再创建一个 controller：

```bash
pnpm exec nest generate controller aaa --no-spec --flat
```

上面的命令会在 `src` 下生成一个 Controller 文件。

![](../assets/nest-ref/100631a1e6af.png)

*图 14：用 CLI 生成一个 Controller。*

这样指定 controller 的生效路径：

```javascript
import { Controller, Get, HostParam } from '@nestjs/common';
@Controller({ host: ':host.0.0.1', path: 'aaa' })
export class AaaController {
    @Get('bbb')
    hello() {
        return 'hello';
    }
}
```

上面的代码把匹配的 host 限定为 `:host.0.0.1`，路径前缀为 `aaa`。

controller 除了可以指定某些 path 生效外，还可以指定 host：

![](../assets/nest-ref/074a175e7fe8.png)

*图 15：`@Controller` 里同时指定 host 和 path。*

然后再访问一下：

![](../assets/nest-ref/2b703200e7e2.gif)

*图 16：只有 host 满足 `xx.0.0.1` 时才会路由到这个 controller。*

这时候你会发现只有 host 满足 `xx.0.0.1` 的时候才会路由到这个 controller。
host 里的参数就可以通过 `@HostParam` 取出来：

```javascript
import { Controller, Get, HostParam } from '@nestjs/common';
@Controller({ host: ':host.0.0.1', path: 'aaa' })
export class AaaController {
    @Get('bbb')
    hello(@HostParam('host') host) {
        return host;
    }
}
```

这段代码把 host 里的 `xx` 通过 `@HostParam('host')` 取出来返回。

![](../assets/nest-ref/d48824b9c420.gif)

*图 17：访问 `xx.0.0.1` 时返回取到的 host 参数。*

前面取的这些都是 request 里的属性，当然也可以直接注入 request 对象：

![](../assets/nest-ref/be72c11e4af9.png)

*图 18：在 handler 里直接声明 `@Req()`。*

通过 `@Req` 或者 `@Request` 装饰器，这俩是同一个东西：

![](../assets/nest-ref/85d7c46017db.png)

*图 19：`@Req()` 与 `@Request()` 等价。*

注入 request 对象后，可以手动取任何参数：

![](../assets/nest-ref/bddc1055ff03.png)

*图 20：通过 request 对象手动读取参数。*

当然，也可以 `@Res` 或者 `@Response` 注入 response 对象，只不过 response 对象有点特殊：

![](../assets/nest-ref/78d32fb8e737.png)

*图 21：在 handler 里注入 `@Res()`。*

当你注入 response 对象之后，服务器会一直没有响应：

![](../assets/nest-ref/de6c32f4d8a5.png)

*图 22：注入 `@Res()` 后没有返回值，请求一直挂着。*

因为这时候 Nest 就不会再把 handler 返回值作为响应内容了。
你可以自己返回响应：

![](../assets/nest-ref/8450a89095d8.png)

*图 23：用 `res.end()` 自己写出响应。*

Nest 这么设计是为了避免你自己返回的响应和 Nest 返回的响应的冲突。
如果你不会自己返回响应，可以通过 `passthrough` 参数告诉 Nest：

![](../assets/nest-ref/dbc3f65b4881.png)

*图 24：`@Res({ passthrough: true })` 让 Nest 仍然处理返回值。*

除了注入 `@Res` 不会返回响应外，注入 `@Next` 也不会：

![](../assets/nest-ref/320f68d173d2.png)

*图 25：注入 `@Next()` 时 Nest 不处理返回值。*

当你有两个 handler 来处理同一个路由的时候，可以在第一个 handler 里注入 next，调用它来把请求转发到第二个 handler：

![](../assets/nest-ref/9396c7b03b51.png)

*图 26：用 `next()` 把同一个路由交给下一个 handler。*

Nest 不会处理注入 `@Next` 的 handler 的返回值。

## 控制响应的状态码、响应头和重定向

handler 默认返回的是 200 的状态码，你可以通过 `@HttpCode` 修改它：

![](../assets/nest-ref/f5217f44c87c.png)

*图 27：`@HttpCode(200)` 修改状态码。*

![](../assets/nest-ref/63a5e8d42940.png)

*图 28：`@HttpCode(404)` 修改状态码。*

当然，你也可以修改 response header，通过 `@Header` 装饰器：

![](../assets/nest-ref/1d42847c5de6.png)

*图 29：`@Header('xxx', 'yyy')` 添加响应头。*

![](../assets/nest-ref/de1600eb74c7.png)

*图 30：响应里出现设置好的 header。*

此外，你还可以通过 `@Redirect` 装饰器来指定路由重定向的 url：

![](../assets/nest-ref/20c10159ca26.png)

*图 31：`@Redirect` 指定重定向地址。*

![](../assets/nest-ref/ed46081a4c57.gif)

*图 32：浏览器访问被重定向到新的地址。*

或者在返回值的地方设置 url：

```javascript
@Get('xxx')
@Redirect()
async jump() {
    return {
      url: 'https://www.baidu.com',
      statusCode: 302
    }
}
```

这段代码不在装饰器里写死地址，而是在返回值里给出 `url` 和 `statusCode`。

## 写路由时常见的失败

请求返回 404，先核对请求方法和完整路径是否和装饰器拼出来的路由一致。
注意控制器上的前缀和方法上的路径会拼在一起，`@Controller('rooms')` 加 `@Get(':id')` 得到的是 `GET /rooms/:id`。

同一个控制器里既有固定路径又有 `:id` 时，固定路径要写在前面。
顺序反了，`/rooms/available` 会被当成 `id = available` 的详情请求，接口返回 404 或查不到数据。

注入 `@Res()` 之后请求一直没有响应，是另一类常见现象。
要么调用 `res.end()` 自己把响应写完，要么在不需要接管响应时去掉 `@Res()`，或者加上 `{ passthrough: true }`。

## 总结

这节我们梳理了下 Controller 和路由相关的装饰器：

- `@Controller`：声明模块里的 controller
- `@Get`、`@Post`、`@Put`、`@Delete`、`@Patch`、`@Options`、`@Head`：声明 get、post、put、delete、patch、options、head 的请求方式
- `@Param`：取出 url 中的参数，比如 `/aaa/:id` 中的 id
- `@Query`：取出 query 部分的参数，比如 `/aaa?name=xx` 中的 name
- `@Body`：取出请求 body，通过 dto class 来接收
- `@Headers`：取出某个或全部请求头
- `@Ip`：取客户端 IP
- `@HostParam`：取出 host 里的参数
- `@Req`、`@Request`：注入 request 对象
- `@Res`、`@Response`：注入 response 对象，一旦注入了这个 Nest 就不会把返回值作为响应了，除非指定 `passthrough` 为 true
- `@Next`：注入调用下一个 handler 的 next 方法
- `@HttpCode`：修改响应的状态码
- `@Header`：修改响应头
- `@Redirect`：指定重定向的 url

把这些装饰器用熟，就掌握了 nest 大部分功能了。
下一章把它们对到会议室接口上，看路径参数、查询参数、请求体和响应各怎么写。
