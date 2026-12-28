# Helmet 与安全响应头

浏览器收到 API 或页面响应时，会根据响应头决定是否加载脚本、是否允许页面被嵌入以及是否强制使用 HTTPS。

不设置这些头时，浏览器会采用较宽松的默认行为。

会议室 API 的 JSON 接口同样需要这些保护，因为错误页、上传文件和文档页面可能被浏览器当成网页处理。

Helmet 通过中间件统一写入常见安全响应头，项目已经在根依赖中安装它。

![浏览器根据响应头限制脚本、嵌入、MIME 猜测和来源信息](../../assets/43-web-attacks.png)

*图 1：安全响应头覆盖浏览器侧的风险面，输入注入、身份验证和资源越权仍需服务端自行处理。*

## 先看 Helmet 写了哪些头

在 `main.ts` 创建应用后注册 Helmet。

```ts
import helmet from 'helmet';

const app = await NestFactory.create(AppModule, new NodeAdapter());
const isProduction = process.env.NODE_ENV === 'production';

if (isProduction) {
  app.use(helmet());
} else {
  app.use(helmet({ contentSecurityPolicy: false }));
}
```

这段配置在生产环境使用默认值，开发环境只关闭 CSP，方便打开 Swagger UI。

`Content-Security-Policy` 限制页面可以加载哪些脚本、样式、图片和连接地址。

`Strict-Transport-Security` 让浏览器在一段时间内只通过 HTTPS 访问站点。

`X-Content-Type-Options: nosniff` 阻止浏览器把 JSON 或上传文件猜测成 HTML 执行。

`X-Frame-Options` 阻止其他站点用 iframe 嵌入页面。

`Referrer-Policy` 控制跳转到其他站点时发送多少来源信息。

`Cross-Origin-Opener-Policy` 隔离跨源窗口引用。

Helmet 默认还会移除 `X-Powered-By`，避免响应告诉客户端框架名称和版本。

这些头不能防御 SQL 注入、越权或密码猜测。

它们的作用是缩小浏览器端发生 XSS、点击劫持和内容嗅探后的影响范围。

![安全响应头在路由之前注册，后续成功响应和错误响应都会经过它](../../assets/0304-1-middleware-position.svg)

*图 2：Helmet 作为中间件位于请求入口，Guard、Controller 和异常过滤器产生的响应都会带上安全头。*

## 注册顺序会影响生效范围

`app.use()` 按注册顺序加入中间件。

安全头中间件应在路由和业务中间件之前注册，并在 `app.listen()` 之前完成。

如果先启动应用再调用 `app.use(helmet())`，已经绑定的处理链不会自动改写。

CSP 默认不允许内联脚本和未知来源。

Swagger UI、第三方图表或 WebSocket 连接被 CSP 拦截时，应把实际需要的来源加入指令。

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

上面的 `defaultSrc` 为没有单独列出的资源类型提供默认来源。

`scriptSrc` 和 `connectSrc` 分别控制脚本加载和页面发起的连接。

不要为了让文档打开就把生产 CSP 全部关闭，开发和生产应使用不同配置。

生产站点上线 HTTPS 后再开启 HSTS。

如果证书配置不稳定，浏览器会被 HSTS 缓存并强制跳转 HTTPS，恢复成本比普通响应头高。

初次启用可以使用较短的 `maxAge`，确认 HTTPS 稳定后再逐步延长。

## 反向代理与验证

检查响应头时可以发送一个普通请求并只看响应头。

```bash
curl -I http://localhost:3000/api/rooms
```

这个请求返回的响应头里应检查 `content-security-policy`、`x-content-type-options`、`x-frame-options` 和 `referrer-policy`。

生产域名还要检查 `strict-transport-security`。

`x-powered-by` 不应出现在响应里。

如果本地有而部署后没有，检查 Nginx 是否覆盖了上游响应头。

Nginx 只应追加或调整必要头，不要把 API 已经设置的安全头全部清空。

代理终止 HTTPS 时，应用仍需知道外部协议和安全边界。

只信任明确配置的代理转发信息，不能直接相信任意客户端发来的 `X-Forwarded-Proto`。

## 常见失败与恢复

页面脚本不执行、样式丢失或接口请求被浏览器拦截时，先打开浏览器控制台的 CSP 报错。

报错会指出被阻止的资源类型和具体来源，再按来源加入最窄的指令。

不要把 `script-src 'unsafe-inline' 'unsafe-eval'` 当成长期修复。

需要内联脚本时优先使用 nonce 或哈希，需要外部脚本时只列明确域名。

文档页面开发可用，生产却无法打开时，检查生产配置是否只关闭了开发分支的 CSP。

这通常说明文档不应暴露到生产，或需要单独为文档路由设计策略。

缺少 `X-Content-Type-Options` 时，检查 Helmet 是否在请求进入路由之前注册。

如果错误响应缺少安全头，检查异常过滤器是否在安全中间件注册前就已经接管了请求。

## 用 Node 脚本核对响应头

手动打开浏览器开发者工具容易漏掉响应头，可以写一个最小的 Node 脚本检查关键字段。

```ts
const response = await fetch('http://localhost:3000/rooms', {
  method: 'GET',
});

const expected = [
  'x-content-type-options',
  'x-frame-options',
  'content-security-policy',
  'strict-transport-security',
];

for (const name of expected) {
  console.log(name, response.headers.get(name));
}
```

这段脚本只读取响应头，不会修改服务端状态，适合在调整 Helmet 配置后反复运行。

本地浏览器用 `http://localhost` 访问时，`strict-transport-security` 可能不会出现在响应里，这是浏览器只在 HTTPS 下采用 HSTS 的规则，不是服务端没配置。

部署到 HTTPS 以后，再执行一次同样的脚本，`strict-transport-security` 应该出现并包含合理的 `max-age`。

如果 `content-security-policy` 把页面自身的脚本拦截了，先看浏览器控制台的 CSP 报错，再把需要的来源加入指令。

不要把 `script-src` 直接改成 `*` 或 `unsafe-inline`，那会让 XSS 防护失去意义。

恢复办法是把 CSP 先切换为 `Content-Security-Policy-Report-Only`，收集违规报告，确认白名单来源后再改为强制执行。

## 处理静态资源和第三方登录的例外

会议室 API 如果还要提供 Swagger 文档页、登录回调页或第三方脚本，统一的 Helmet 配置可能过严。

可以在某个路由组里覆盖策略，而不是全局关闭安全头。

```ts
import { Controller, Get } from '@nestjs/common';

@Controller('docs')
export class DocsController {
  @Get()
  index(): string {
    return 'docs';
  }
}
```

如果文档页需要额外的内联脚本，在启动应用时只针对文档路径设置单独的响应头，保留其他路径的默认 CSP。

这类例外要写在部署配置或明确的 Controller 中，并记录原因，否则下一次升级 Helmet 时很容易误删。

## 本章小结

Helmet 通过响应头告诉浏览器怎样处理页面和资源。

它对 XSS、点击劫持和 MIME 嗅探提供浏览器侧保护，不能替代服务端认证、授权和输入校验。

CSP 只放开实际需要的来源，HSTS 只在 HTTPS 稳定后启用。

安全头解决响应被怎样解释，下一篇解释浏览器是否允许另一个源的页面试图读取这个响应。

## 参考链接

- [NestJS：Security headers](https://docs.nestjs.com/security/helmet)
- [Helmet 官方文档](https://helmetjs.github.io/)
- [MDN：Content-Security-Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy)
- [MDN：Strict-Transport-Security](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Strict-Transport-Security)
