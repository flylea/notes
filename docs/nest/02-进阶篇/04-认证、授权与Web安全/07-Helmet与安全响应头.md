# Helmet 与安全响应头

浏览器收到 API 或页面响应后，会根据响应头决定能否加载脚本、能否把页面放进 iframe、是否强制使用 HTTPS。
会议室 API 返回的 JSON、错误页和上传文件，都可能被浏览器按网页解释。
不设置这些头时，浏览器会采用较宽松的默认行为；Helmet 用中间件统一写入一组常见安全响应头。

![浏览器根据响应头限制脚本、嵌入、MIME 猜测和来源信息](../../assets/43-web-attacks.png)

*图 1：安全响应头覆盖浏览器侧的风险面，输入注入、身份验证和资源越权仍需服务端自行处理。*

## Helmet 在请求入口写入哪些头

`meeting-api` 已经在根依赖中安装 Helmet，并在 `main.ts` 创建应用后注册。
生产环境使用默认策略，开发环境只关闭 CSP，方便打开 Swagger UI。

```ts
import helmet from 'helmet';

const app = await NestFactory.create(AppModule, new NodeAdapter());
const isProduction = config.get<string>('environment') === 'production';

app.use(isProduction ? helmet() : helmet({ contentSecurityPolicy: false }));
```

`Content-Security-Policy` 限制页面能加载哪些脚本、样式、图片和连接地址。
`Strict-Transport-Security` 告诉浏览器一段时间内只通过 HTTPS 访问站点。
`X-Content-Type-Options: nosniff` 阻止浏览器把 JSON 或上传文件按 MIME 猜测成 HTML 执行。

Helmet 默认还会设置 `X-Frame-Options`、`Referrer-Policy`、`Cross-Origin-Opener-Policy` 等头，并移除 `X-Powered-By`。
这些头不能阻止 SQL 注入、越权访问或密码猜测，它们只缩小浏览器端出现 XSS、点击劫持和内容嗅探后的影响范围。
需要把安全头当成纵深防御的一层，而不是认证授权的替代品。

![安全响应头在路由之前注册，后续成功响应和错误响应都会经过它](../../assets/0304-1-middleware-position.svg)

*图 2：Helmet 作为入口中间件运行，后续 Guard、Controller 和异常过滤器产生的响应都会带上安全头。*

## 注册顺序决定响应有没有这些头

`app.use()` 按注册顺序把中间件加入请求处理链。
Helmet 应在 `app.listen()` 之前注册，并放在业务路由和请求体处理之前。
如果注册得太晚，已经处理完的请求不会再经过它，返回的错误页和静态文件也可能缺少安全头。

当前 `main.ts` 的注册顺序是：全局前缀、Helmet、请求 ID 中间件、CORS、校验管道和 Swagger。
请求 ID 中间件需要读取入口请求，所以放在 Helmet 后面没有问题；安全头在更早的位置就已经写入响应对象。
控制器抛出的异常会经过 `AllExceptionsFilter`，过滤器只写状态码和 JSON，不会清掉 Helmet 已经设置的头。

未知路由和预检请求也会经过入口中间件。
如果浏览器访问了一个不存在的路径，404 响应同样应该带有 `X-Content-Type-Options` 和 CSP，避免攻击者利用错误页做内容嗅探。
排查“正常接口有安全头、错误响应没有”时，重点检查是否有中间件在 Helmet 之后调用了 `response.writeHead()` 或覆盖了响应对象。

## 开发、生产与 Swagger 的 CSP 边界

CSP 默认不允许内联脚本和未知来源。
Swagger UI 在本地开发时会加载内联脚本和样式，所以当前代码只在非生产分支关闭 CSP。
生产环境没有注册 Swagger 文档，Helmet 可以保持默认策略。

如果生产确实需要文档页面，应该只给文档路径配置更窄的策略，不要把整个应用的 `contentSecurityPolicy` 关掉。

```ts
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        connectSrc: ["'self'", 'https://api.example.com'],
      },
    },
  }),
);
```

这段配置为没有单独列出的资源类型设置默认来源，并分别限制脚本和页面连接。
实际页面用到的资源来源必须在这里列出，少写一个域名时浏览器控制台会指出被拦截的资源类型和地址。
不要把 `unsafe-inline` 和 `unsafe-eval` 当成长期方案；确实需要内联脚本时，用 nonce 或哈希，外部脚本只列明确域名。

HSTS 只在 HTTPS 上生效，浏览器访问 HTTP 时会忽略它。
证书和反向代理配置稳定后再在 HTTPS 上启用较长的 `maxAge`，否则浏览器会记住强制跳转，证书恢复期间用户会一直打不开页面。
本地 HTTP 开发看到 `strict-transport-security` 头不代表浏览器会强制 HTTPS，这不影响本地调试。

## 验证、反向代理与排错

用 `curl` 查看响应头时，不要把响应体混在一起输出。

```bash
curl -s -D - -o /dev/null http://localhost:3000/api/rooms
```

命令只把响应头打印到终端，`-o /dev/null` 丢弃响应体。
检查输出里是否有 `content-security-policy`、`x-content-type-options`、`x-frame-options` 和 `referrer-policy`，并确认没有 `x-powered-by`。
生产域名额外检查 `strict-transport-security`，但只在 HTTPS 请求上判断。

部署后头消失时，检查 Nginx 或 CDN 是否清空了上游响应头。
代理默认会把上游头传给浏览器，但 `proxy_hide_header`、响应头白名单或 CDN 的自定义缓存规则可能把它覆盖。
不要把所有安全头只写在 Nginx 里，API 自己的错误响应和未经过代理的调用也要覆盖，应用侧保留 Helmet 配置更稳。

页面脚本不执行、样式丢失或接口请求被浏览器拦截时，打开开发者工具的 Console 查看 CSP 报错。
按报错指出的资源类型和具体来源修改指令，不要一上来就关闭整个 CSP。
如果错误页仍带有 `X-Frame-Options`，而页面需要嵌入另一个域名的表单，考虑用 `frame-ancestors` 精确控制，不要删除所有防点击劫持头。

上传文件后浏览器直接下载而不是展示，或下载页变成空白，检查 `Content-Disposition` 和 `X-Content-Type-Options`。
Helmet 不会替你决定文件应该下载还是展示，文件接口要明确返回正确的类型和下载头，不能把用户上传的 HTML 当作同源页面直接打开。
