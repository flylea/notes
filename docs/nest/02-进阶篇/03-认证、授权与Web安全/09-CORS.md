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

服务端同意后，浏览器才发送真正的 `POST` 或 `DELETE`。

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

来源不在白名单时，浏览器通常不会把真正的 `POST` 发给 API。

如果浏览器发出了预检，服务端返回的 `Access-Control-Allow-Methods` 必须包含实际方法。

`Access-Control-Allow-Headers` 必须包含 `Content-Type` 和 `Authorization` 等自定义头。

页面要携带 Cookie 时，前端请求需要 `credentials: 'include'`。

服务端同时返回 `Access-Control-Allow-Credentials: true`，并且允许来源必须是具体值。

只使用 `Authorization: Bearer` 的 API 通常不需要浏览器自动携带 Cookie。

即使不启用凭证，来源白名单仍应只包含真正的前端站点。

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

## 本章小结

CORS 告诉浏览器哪些跨源页面可以读取 API 响应。

JSON 和带 `Authorization` 的请求通常会先发送 `OPTIONS` 预检。

携带 Cookie 时必须使用明确的允许来源，CORS 不能替代认证、授权或 CSRF 防护。

浏览器会按规则阻止读取响应，却仍可能发送写操作，下一篇解释 Cookie 登录场景中的 CSRF 与服务端校验。

## 参考链接

- [NestJS：CORS](https://docs.nestjs.com/security/cors)
- [MDN：Cross-Origin Resource Sharing](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS)
- [Fetch 标准：CORS protocol](https://fetch.spec.whatwg.org/#http-cors-protocol)
