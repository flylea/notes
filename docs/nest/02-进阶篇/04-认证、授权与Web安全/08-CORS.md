# CORS

会议室前端运行在 `http://localhost:5173`，API 运行在 `http://localhost:3000`。
它们端口不同，在浏览器眼里就是两个源。
前端发送带 JSON 或 `Authorization` 的请求时，浏览器会先检查服务端是否允许这个跨源访问，这套规则就是 CORS。

![简单请求直接发送，带 JSON 或 Authorization 的跨域请求先发送 OPTIONS 预检](../../assets/0329-1-cors-preflight.svg)

*图 1：跨域写请求通常先发 OPTIONS 预检，浏览器根据允许的来源、方法和头决定是否继续发送真实请求。*

## 浏览器先问，再由浏览器判断

源由协议、主机和端口三部分组成。
`https://app.example.com` 和 `https://admin.example.com` 是不同源，`http://localhost:5173` 和 `http://localhost:3000` 也是不同源。
浏览器发起跨域请求时，会先判断请求是否需要预检。

带 `Content-Type: application/json`、`Authorization` 或自定义请求头的请求通常会先发送 `OPTIONS`。
预检请求不带业务数据，只询问服务端允许哪些源、方法和请求头。
服务端同意后，浏览器才会发送真正的 `POST`、`PATCH` 或 `DELETE` 请求。

GET、HEAD 和 POST 配 `text/plain`、`multipart/form-data`、`application/x-www-form-urlencoded` 的请求属于简单请求，可能不经过预检。
简单请求仍然会被 CORS 限制读取响应，但请求本身可能已经到达服务端并产生副作用。
这一点决定了 CORS 不能替代认证、授权和 CSRF 防护。

CORS 是浏览器执行的策略。
`curl`、Postman 和服务端到服务端的调用不会执行它，浏览器地址栏也不会因为 CORS 错误阻止服务端收到请求。
不要因为 `curl` 能访问就认为前端一定能访问，也不要因为浏览器报 CORS 错误就认为接口不会受到攻击。

## 在会议室 API 中配置白名单

`meeting-api` 把允许的来源放进 `CORS_ORIGINS` 环境变量。
配置读取时会按逗号拆分、裁剪空白并去掉空值，再交给 `main.ts` 的 `enableCors()`。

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

`origin` 是允许的来源列表。
列表为空时传 `false`，表示不向跨源页面暴露允许响应，而不是放开所有来源。
不要为了“先跑起来”改成 `origin: true` 或 `origin: '*'`，浏览器会拒绝把携带凭证的响应交给页面脚本。
如果确实有多个前端域名，把它们逐个放进环境变量；末尾斜杠、子域名和协议不同都算不同来源。

`credentials: true` 允许浏览器在跨域请求中携带 Cookie 和 HTTP 认证信息。
启用它时，服务端返回的允许来源必须是具体域名，不能是通配符。
前端请求也要设置 `credentials: 'include'`，两者缺一不可。

`methods` 和 `allowedHeaders` 要与前端实际使用的请求匹配。
前端发送 `x-request-id` 但后端允许头列表里没有它，预检就会失败；响应里的 `x-request-id` 没有放进 `exposedHeaders`，页面脚本就读不到这个追踪 ID。
新增自定义请求头或方法时，同步更新这两项，不要通过放开全部来源来解决。

![每个跨域请求只匹配白名单中的具体源，通配符不能放行带凭证的请求](../../assets/0329-2-cors-allowlist.svg)

*图 2：允许来源逐项匹配协议、主机和端口；CORS 只决定页面能否读取响应，API 认证与授权仍独立执行。*

## 预检、凭证和实际请求

浏览器可能缓存预检结果，`Access-Control-Max-Age` 决定缓存多久。
来源不在白名单时，浏览器通常不会发送需要预检的真实请求。
如果浏览器发出了预检，服务端返回的 `Access-Control-Allow-Methods` 必须包含实际方法，`Access-Control-Allow-Headers` 必须包含实际请求头。

浏览器看到允许来源与当前页面来源完全一致时，才会让脚本读取响应。
`Access-Control-Allow-Origin` 回显的是浏览器发送的 `Origin`，不是配置数组里的任意字符串。
把多个来源拼成逗号分隔的字符串不合规范，浏览器不会接受，应该使用数组或回调函数逐项判断。

只有 `Authorization: Bearer` 的 API 一般不需要浏览器自动携带 Cookie，前端不需要 `credentials: 'include'`。
但这不代表可以放开所有来源，允许列表仍应只包含自己的前端站点，减少页面被第三方脚本利用的机会。
浏览器 Cookie 认证的 API 则必须同时处理 `credentials`、`SameSite` 和 CSRF。

允许 CORS 不会跳过认证 Guard 和授权策略。
跨域请求到达控制器后，缺少访问令牌仍然返回 401，角色不够仍然返回 403。
只有预检请求由浏览器和 CORS 中间件处理，不需要业务登录；业务接口本身仍按正常认证流程检查。

## CORS 不生效时怎么恢复

浏览器控制台显示跨域错误，但服务端日志没有真实请求时，先看 Network 面板里的 `OPTIONS`。
检查 `Origin` 是否与 `CORS_ORIGINS` 中某一项完全相同，包括协议、端口和有没有末尾斜杠。
本地开发最常见的错误是前端跑在 `http://127.0.0.1:5173`，配置里写的是 `http://localhost:5173`，浏览器认为它们是两个来源。

浏览器发出了真实请求，服务端也返回了 200，但页面脚本读不到响应时，检查响应头里有没有 `Access-Control-Allow-Origin`，以及它的值是否等于页面的 `Origin`。
同时检查 `Access-Control-Allow-Credentials` 是否为 `true`，前端 `fetch` 是否设置了 `credentials: 'include'`。

预检请求返回 404 或 405 时，检查 `app.enableCors()` 是否在 `app.listen()` 之前调用，以及全局前缀和代理有没有改写 `OPTIONS` 路由。
生产环境使用 CDN 缓存预检响应时，要确认缓存按 `Origin` 区分，或直接不缓存带 `Vary: Origin` 的动态响应，避免一个域名的允许结果被另一个域名复用。

修改 `.env` 后记得重启进程，运行中的应用不会自动重新读取环境变量。
如果是代理部署，检查 Nginx 或 CDN 是否把 `Origin` 请求头删掉，或者把上游的 `Access-Control-Allow-Origin` 改写成了固定值。
恢复跨域访问时只补需要的来源和方法，不要临时使用 `origin: true` 或把整个环境变量留空后靠通配符兜底。
