# CORS

会议室前端运行在 `http://localhost:5173`，API 运行在 `http://localhost:3000`。

这两个地址端口不同，在浏览器眼里属于不同源。

前端发送请求后，浏览器会检查服务端有没有允许它读取响应。

允许浏览器跨源访问的规则由 CORS 配置，它不负责判断用户能否操作某个会议室。

![简单请求直接发送，带 JSON 或 Authorization 的跨域请求先发送 OPTIONS 预检](../../assets/0329-1-cors-preflight.svg)

*图 1：跨域写请求通常先发预检，浏览器根据允许的来源、方法和头决定是否继续发送真实请求。*

## 浏览器先检查源和预检

源由协议、主机和端口三部分组成。

`https://app.example.com` 和 `https://admin.example.com` 是不同源，`http://localhost:5173` 和 `http://localhost:3000` 也是不同源。

浏览器发送跨域请求前，会根据请求方法和头判断是否需要预检。

带 `Content-Type: application/json` 或 `Authorization` 的请求通常会先发 `OPTIONS`。

预检请求不携带业务数据，只询问服务端允许哪些源、方法和请求头。

服务端同意后，浏览器才发送 `POST` 或 `DELETE` 请求。

简单请求不需要预检，但服务端仍会用响应头说明是否允许页面脚本读取结果。

CORS 是浏览器执行的安全策略。

`curl`、Postman 和服务端到服务端调用不受它限制。

所以 CORS 不能替代认证和授权，也不要因为它拦下了浏览器请求就认为接口不会受到服务端调用。

## 在会议室 API 中配置白名单

NestJS 的 `enableCors()` 在应用层面设置允许来源。

项目把允许的来源放进配置，再传给 `main.ts`。

```ts
const corsOrigins = config.get<string[]>('corsOrigins') ?? [];

app.enableCors({
  origin: corsOrigins.length > 0 ? corsOrigins : false,
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id'],
  exposedHeaders: ['x-request-id'],
});
```

`origin` 是允许的页面来源列表，空列表时 `false` 表示不把跨源响应交给页面脚本。

`credentials` 表示允许浏览器发送 Cookie 和 HTTP 认证信息。

启用 `credentials` 后，服务端不能把允许来源写成通配符 `*`。

浏览器看到 `Access-Control-Allow-Origin: *` 时会拒绝携带凭证的响应。

`methods` 和 `allowedHeaders` 要与前端实际使用的请求保持一致。

`exposedHeaders` 指定页面脚本可以读取的额外响应头，例如请求追踪 ID。

本地开发把 `http://localhost:5173` 放进 `CORS_ORIGINS`，生产环境只放真实域名。

来源是完整比较，末尾斜杠、子域名和协议不同都不匹配。

![每个跨域请求只匹配白名单中的具体源，通配符不能放行带凭证的请求](../../assets/0329-2-cors-allowlist.svg)

*图 2：允许来源逐项匹配协议、主机和端口；API 的认证与授权仍独立执行。*

## 预检、凭证和实际请求

浏览器会按 `Access-Control-Max-Age` 缓存预检结果，再次发送同类请求前先复用这份判断。

来源不在白名单时，浏览器通常不会把 `POST` 发给 API。

如果浏览器发出了预检，服务端返回的 `Access-Control-Allow-Methods` 必须包含实际方法。

`Access-Control-Allow-Headers` 必须包含 `Content-Type` 和 `Authorization` 等自定义头。

页面要携带 Cookie 时，前端请求需要 `credentials: 'include'`。

服务端同时返回 `Access-Control-Allow-Credentials: true`，并且允许来源必须是具体值。

只使用 `Authorization: Bearer` 的 API 通常不需要浏览器自动携带 Cookie。

即使不启用凭证，来源白名单仍应只包含前端站点。

CORS 放行的是页面读取响应的权限，不会跳过认证 Guard 和授权策略。

跨域请求成功到达控制器后，缺少令牌仍然返回 401，无权限仍然返回 403。

## 常见失败与恢复

浏览器显示 CORS 错误，但服务端日志没有真实请求时，先看 Network 面板里的 `OPTIONS`。

检查 `Origin` 是否与配置项完全一致，以及预检响应有没有返回允许方法和头。

`curl` 可以访问而浏览器失败，通常说明 CORS 或响应头没有满足浏览器要求。

这时不要直接用 `origin: true` 放宽全部来源，先确认实际请求来自哪个站点。

登录后带 Cookie 的请求全部失败时，检查 `credentials` 与允许来源是否同时满足约束。

允许来源是 `*` 时，把来源改成明确域名。

生产环境出现跨域失败，检查反向代理有没有改写 `Host`、协议或响应头。

安全中间件、CSRF 校验或限流命中规则时，会让预检提前返回 403 或 429。

预检请求不需要业务身份时，可以按路由和来源单独处理，但不要把全局鉴权关掉。

如果允许列表意外包含开发地址，先移除再发布，不要留下一个可被任意本地页面调用的入口。

## 参考拆解：跨域请求与 Cookie

**跨域**

cookie 为了安全，是做了 domain 的限制的，设置 cookie 的时候会指定一个 domain，只有这个 domain 的请求才会带上这个 cookie。

而且还可以设置过期时间、路径等：

![图 3](../../assets/nest-ref/01cf989bd40b.webp)

*图 3：参考教程中与“而且还可以设置过期时间、路径等：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d04f84f204e64ae48e94579b1e21a19f~tplv-k3u1fbpfcp-watermark.image?)。*

那万一是不同 domain 的请求呢？

也就是跨域的时候，怎么带 cookie 呢？

a.xxx.com 和 b.xxx.com 这种还好，只要把 domain 设置为顶级域名 xxx.com 就可以了，那二三级域名不同也能自动带上。

但如果顶级域名也不同就没办法了，这种只能在服务端做下中转，把这俩个域名统一成同一个。

上面说的不是 ajax 请求，ajax 请求有额外的机制：

ajax 请求跨域的时候是不会挟带 cookie 的，除非手动设置 withCredentials 为 true 才可以。

而且也要求后端代码设置了对应的 header：

    Access-Control-Allow-Origin: "当前域名";
    Access-Control-Allow-Credentials: true

这里的 allow origin 设置 \* 都不行，必须指定具体的域名才能接收跨域 cookie。

这是 session + cookie 方式的第三个坑，好在也是有解决方案的。

我们做下小结：

**session + cookie 的给 http 添加状态的方案是服务端保存 session 数据，然后把 id 放入 cookie 返回，cookie 是自动携带的，每个请求可以通过 cookie 里的 id 查找到对应的 session，从而实现请求的标识。这种方案能实现需求，但是有 CSRF、分布式 session、跨域等问题，不过都是有解决方案的。**

session + cookie 的方案确实不太完美，我们再来看另一种方式怎么样：

## 用白名单回调拒绝未知来源

前端域名可能不止一个，除了静态数组，还可以用回调函数读取配置并统一判断。

```ts
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';

const allowedOrigins = new Set(
  (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);

export function corsOrigin(
  origin: string | undefined,
  callback: (error: Error | null, allow?: boolean) => void,
): void {
  if (!origin || allowedOrigins.has(origin)) {
    callback(null, true);
    return;
  }
  callback(null, false);
}
```

这段函数在 `enableCors()` 的 `origin` 选项里使用，允许列表中的来源才会收到 `Access-Control-Allow-Origin`。

不带 `Origin` 的请求通常来自命令行或服务端调用，不属于浏览器跨域场景，可以放行。

浏览器报错 `No Access-Control-Allow-Origin header` 时，先看请求的 `Origin` 是否在 `CORS_ORIGINS` 中，再确认服务重启后环境变量是否已经加载。

如果预检请求 OPTIONS 返回 404，检查全局前缀是否也作用到了预检路由，以及 `enableCors()` 是否在全局前缀设置之前执行。

预检响应被 CDN 或 Nginx 缓存时，A 域名的允许结果会被 B 域名复用，响应里应当包含按 `Origin` 变化的 `Vary` 头。

带登录态的前端请求要同时设置 `credentials: 'include'` 和服务端的 `credentials: true`，并避免把 `Access-Control-Allow-Origin` 写成 `*`。

## 本地联调失败时怎样恢复

本地前端如果跑在随机端口，可以把端口写进 `.env` 的 `CORS_ORIGINS`，不要让开发环境默认放行所有域名。

修改 `.env` 后需要重启 Nest 服务，运行中的进程不会自动重新读取环境变量。

如果浏览器缓存了旧的预检结果，可以用开发者工具禁用缓存后再试一次，并在响应头里确认 `Access-Control-Max-Age` 是否过长。

## 本章小结

CORS 告诉浏览器哪些跨源页面可以读取 API 响应。

JSON 和带 `Authorization` 的请求通常会先发送 `OPTIONS` 预检。

携带 Cookie 时必须使用明确的允许来源，CORS 不能替代认证、授权或 CSRF 防护。

浏览器会按规则阻止读取响应，却仍可能发送写操作，下一篇解释 Cookie 登录场景中的 CSRF 与服务端校验。

## 参考链接

- [NestJS：CORS](https://docs.nestjs.com/security/cors)
- [MDN：Cross-Origin Resource Sharing](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS)
- [Fetch 标准：CORS protocol](https://fetch.spec.whatwg.org/#http-cors-protocol)
