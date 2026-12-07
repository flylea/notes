# 11.04 Node 如何发邮件

除了微信，邮件也是常用通讯方式。

平时收发邮件一般用邮箱客户端：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b92c0eae252a47a8a22512126f4fe0e3~tplv-k3u1fbpfcp-watermark.image?)

写邮件时，客户端只给一个富文本编辑器：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/01086b793a8b4063ac6a5930140f952a~tplv-k3u1fbpfcp-watermark.image?)

如果想把自己的 HTML 页面直接当邮件内容，靠编辑器很麻烦。

用代码发就简单多了。

发邮件用 SMTP 协议，收邮件用 POP3 或 IMAP 协议。Node 里发邮件常用 `nodemailer`。

先以 QQ 邮箱为例，开启 SMTP。打开帮助中心：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0224a90307f8434dbbfa14bd294b39e9~tplv-k3u1fbpfcp-watermark.image?)

开启后，在设置里能看到 SMTP 服务：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9000e01314fc470b87a406fb254d003b~tplv-k3u1fbpfcp-watermark.image?)

接着搜“授权码”：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/45036a9ade4f47339c0e4c3bf7a12840~tplv-k3u1fbpfcp-watermark.image?)

按提示生成授权码：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/48886d0d39564171ac029998ef538cba~tplv-k3u1fbpfcp-watermark.image?)

这个授权码代替邮箱密码，给第三方客户端登录 SMTP：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/22911ac0100b4f2a9f0e829b67a1e57e~tplv-k3u1fbpfcp-watermark.image?)

先写一个最小脚本：

```bash
mkdir mail-demo
cd mail-demo
pnpm init
pnpm add nodemailer@7.0.3
```

这段命令创建试验目录并安装 Nodemailer。这里先不接 Nest，只确认 SMTP 能连通。

新建 `send.mjs`：

```js
// send.mjs
import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  host: 'smtp.qq.com',
  port: 587,
  secure: false,
  auth: {
    user: '你的 QQ 邮箱',
    pass: '你的授权码',
  },
});

const info = await transporter.sendMail({
  from: '"会议室预订" <你的 QQ 邮箱>',
  to: '收件邮箱',
  subject: '第一封 Node 邮件',
  text: '这封信由 Node 发出。',
});

console.log(info.messageId);
```

`host` 和 `port` 是 SMTP 服务地址。587 端口先用明文连接，再升级到 TLS，所以 `secure` 是 `false`。

运行：

```bash
node send.mjs
```

终端会打印 `messageId`：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1de52723b3e745b1aae9ccc95899d04b~tplv-k3u1fbpfcp-watermark.image?)

`messageId` 出现只代表 SMTP 服务收下了信，不代表收件人已经看到。

打开收件箱：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2811274a2652417fbfff8148640c0e4c~tplv-k3u1fbpfcp-watermark.image?)

能看到邮件：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5f8c9963490a4a78b6a6c26530e3c7f6~tplv-k3u1fbpfcp-watermark.image?)

第一封信通了。

邮件正文支持 HTML 和 CSS。做一张 HTML 页面：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8cfe464929c448648c2dae4a5d6eb788~tplv-k3u1fbpfcp-watermark.image?)

发信时读取这个文件：

```js
// send-html.mjs
import { readFile } from 'node:fs/promises';
import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  host: 'smtp.qq.com',
  port: 587,
  secure: false,
  auth: {
    user: '你的 QQ 邮箱',
    pass: '你的授权码',
  },
});

const html = await readFile('./mail.html', 'utf8');

await transporter.sendMail({
  from: '"会议室预订" <你的 QQ 邮箱>',
  to: '收件邮箱',
  subject: 'HTML 邮件',
  html,
});
```

`html` 字段交给 Nodemailer，客户端会按 HTML 渲染。CSS 动画也能生效。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/16aa6adb898148649ea359e17a5b6fc9~tplv-k3u1fbpfcp-watermark.image?)

收到的邮件效果：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/88eeaf82f5bc42f889e2fd7fcddd5984~tplv-k3u1fbpfcp-watermark.image?)

邮件里不能执行 JavaScript。HTML 和 CSS 能控制样式，交互脚本会被客户端去掉。

接下来接进 Nest。创建项目：

```bash
pnpm dlx @nestjs/cli@12 new mail-service \
  --package-manager pnpm --skip-tests
cd mail-service
pnpm add nodemailer@7.0.3 @nestjs/config@12.1.1
```

这段命令创建 Nest 12 项目，并安装邮件和配置模块。

先放环境变量：

```bash
# .env
SMTP_HOST=smtp.qq.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=你的QQ邮箱
SMTP_PASS=你的授权码
MAIL_FROM=你的QQ邮箱
```

密钥放在 `.env`，不要写进源码。`.env` 加进 `.gitignore`，只提交 `.env.example`。

修改 `AppModule`：

```ts
// src/app.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MailModule } from './mail/mail.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MailModule,
  ],
})
export class AppModule {}
```

`isGlobal: true` 让其他模块直接注入 `ConfigService`，不用每个模块都 import 一次。

写 `MailService`：

```ts
// src/mail/mail.service.ts
import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';

@Injectable()
export class MailService implements OnApplicationShutdown {
  private readonly transporter: Transporter;

  constructor(private readonly config: ConfigService) {
    this.transporter = nodemailer.createTransport({
      host: this.config.getOrThrow<string>('SMTP_HOST'),
      port: this.config.getOrThrow<number>('SMTP_PORT'),
      secure: this.config.getOrThrow<string>('SMTP_SECURE') === 'true',
      auth: {
        user: this.config.getOrThrow<string>('SMTP_USER'),
        pass: this.config.getOrThrow<string>('SMTP_PASS'),
      },
      pool: true,
      maxConnections: 3,
    });
  }

  async send(input: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<string> {
    const info = await this.transporter.sendMail({
      from: `"会议室预订" <${this.config.getOrThrow<string>('MAIL_FROM')}>`,
      ...input,
    });

    return info.messageId;
  }

  onApplicationShutdown(): void {
    this.transporter.close();
  }
}
```

这段代码在启动时创建连接池，在关闭时释放连接。`pool: true` 让多封邮件复用 TCP 和 TLS 连接。

`html` 和 `text` 都要传。纯文本版本给读屏软件、老客户端和反垃圾系统使用。

注册模块：

```ts
// src/mail/mail.module.ts
import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service.js';

@Global()
@Module({
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
```

`@Global()` 让 `MailService` 在全局可用。邮件属于基础能力，很多业务模块都会调用。

加一个试发接口：

```ts
// src/mail/mail.controller.ts
import { Body, Controller, Post } from '@nestjs/common';
import { MailService } from './mail.service.js';

@Controller('mail')
export class MailController {
  constructor(private readonly mail: MailService) {}

  @Post('test')
  async test(@Body() body: { to: string }) {
    const messageId = await this.mail.send({
      to: body.to,
      subject: 'Nest 发信验证',
      text: '如果你看到这封信，SMTP 配置已经生效。',
      html: '<p>如果你看到这封信，SMTP 配置已经生效。</p>',
    });

    return { messageId };
  }
}
```

`@Body()` 取请求体里的收件地址。控制器只转发，不直接创建 transporter。

把控制器加进 `MailModule` 的 `controllers`，然后启动：

```bash
pnpm start:dev
```

调用接口：

```bash
curl -s -X POST http://localhost:3000/mail/test \
  -H 'content-type: application/json' \
  -d '{"to":"你的收件邮箱"}'
```

【预期输出】

```json
{"messageId":"<...@qq.com>"}
```

返回 `messageId` 说明 SMTP 已经受理。去收件箱确认，才算整条链路成功。

前端点击“发送验证邮件”时调用这个接口：

```tsx
// src/features/mail/send-test-mail.tsx
import { useState } from 'react';

export function SendTestMail() {
  const [status, setStatus] = useState('');

  async function send() {
    setStatus('发送中');

    const response = await fetch('/api/mail/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ to: 'user@example.com' }),
    });

    if (!response.ok) {
      setStatus(`发送失败：${response.status}`);
      return;
    }

    const data = (await response.json()) as { messageId: string };
    setStatus(`已受理：${data.messageId}`);
  }

  return <button onClick={send}>{status || '发送验证邮件'}</button>;
}
```

按钮调用接口，拿到 `messageId` 后显示“已受理”。这里不要把“已受理”写成“已送达”。

发信失败时先看状态码：

```text
535 Authentication failed
```

这个错误通常是授权码错误，或者邮箱没有开启 SMTP。

```text
ETIMEDOUT
```

这个错误通常是端口被网络拦截。先试 465，配上 `secure: true`。

发送成功但收件箱没有，去垃圾箱和服务商的投递记录里查。SPF、DKIM、DMARC 没配好时，邮件很容易被判垃圾。

验证码不要写进日志。日志里只留 `messageId`、脱敏后的收件地址和 SMTP 返回码。

## 参考链接

- [Nodemailer 官方文档](https://nodemailer.com/)
- [Nodemailer SMTP 配置](https://nodemailer.com/smtp/)
- [Nest 官方文档：Configuration](https://docs.nestjs.com/application/configuration)

<!-- chapter-nav:start -->
---

← [11.03 使用 Compodoc 生成文档](./114-使用compodoc生成文档.md) · [返回教程目录](./README.md) · [11.05 实现基于邮箱验证码的登录](./116-实现基于邮箱验证码的登录.md) →
<!-- chapter-nav:end -->
