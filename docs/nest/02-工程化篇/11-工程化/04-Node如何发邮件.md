# 11.04 Node 如何发邮件

验证码、密码重置、告警都要发邮件。代码里调用 `sendMail` 成功，不代表用户能在收件箱看到它。信可能被中继收下后退回，也可能在收件方被判成垃圾邮件。

这一节按“能不能发出去、能不能进收件箱、怎么接进 Nest、失败怎么查”四步走。先保证链路通，再谈模板好不好看。

## 发信链路：250 只代表收下

```mermaid
sequenceDiagram
    participant App as Nest 应用
    participant SMTP as SMTP 服务
    participant MX as 收件方 MX
    participant Box as 收件箱/垃圾箱
    App->>SMTP: AUTH + MAIL FROM + RCPT TO + DATA
    SMTP-->>App: 250 queued
    SMTP->>MX: 投递，查 MX、TLS、重试
    MX->>MX: SPF / DKIM / DMARC / 声誉检查
    MX->>Box: 放行或标记垃圾
```

上面这条链路里，`sendMail` 成功只代表 SMTP 服务收下了信。真正的投递结果可能几分钟后才回来，退信和投诉都是异步事件。

垃圾箱判定发生在收件方，由 SPF、DKIM、DMARC、发信 IP 声誉、内容和投诉率共同决定。代码只能控制其中一部分。最终验收看结果：自己的邮箱能在收件箱里看到，接口没有报错不算通过。

发信有三条路：第三方 SMTP 中继、自建 MTA、服务商 HTTP API。绝大多数项目选第三方中继，域名验证和 IP 声誉由服务商处理。自建 MTA 要有独立 IP、退信处理和长期运维，不是后端功能开发的一部分。

选服务商时问清四个数：日发信上限、单域名限速、单封大小上限、退信率红线。验证码晚高峰会瞬间打满配额，超出后服务商返回 4xx，代码要把它当可重试错误，并给同一用户加 60 秒冷却。

## 让信进收件箱

SPF、DKIM、DMARC 是三条 DNS 记录。它们和 Node 代码无关，但决定邮件能不能送达。

| 记录 | 作用 | 典型值 |
| --- | --- | --- |
| SPF（TXT） | 声明哪些 IP 有权用这个域名发信 | `v=spf1 include:spf.mail.aliyun.com -all` |
| DKIM（TXT） | 用私钥签名，收件方用公钥验签 | 服务商给出 `selector._domainkey` 记录 |
| DMARC（TXT） | 告诉收件方 SPF/DKIM 失败时怎么办 | `v=DMARC1; p=none; rua=mailto:dmarc@example.com` |

![邮件认证记录](../../assets/1104-1-email-auth.png)

> **图 11.04-1** SPF 校验发信 IP，DKIM 校验邮件内容有没有被改，DMARC 规定前两者失败后的处理方式。来源：[Mailtrap](https://mailtrap.io/blog/email-authentication/)

DMARC 先上 `p=none`，只收报告不拦截，观察两周。确认 SPF 通过、DKIM 通过后，再升到 `p=quarantine`，最后才考虑 `p=reject`。

常见错误是 SPF 写了 `-all`，却没把服务商的 `include` 写全。自己的信会被判失败，收件方自然不敢放进收件箱。

发信身份要按用途拆子域。验证码用 `noreply@notify.example.com`，业务通知用 `notice@notify.example.com`，营销用 `news@mail.example.com`。营销邮件被投诉几次，不会连带验证码进垃圾箱。

`from` 的显示名用“会议室预订”这类能认出的中文名，`replyTo` 指向真实可收信地址。很多反垃圾系统会做回信探测，只有 `noreply` 不给 `replyTo` 的邮件更容易被扣分。

## Nodemailer 最小可用

```bash
pnpm add nodemailer
```

nodemailer 10 自带 TypeScript 类型，不用再装 `@types/nodemailer`。它要求 Node 20+，同时产出 ESM 和 CJS。

创建 transporter：

```ts
// src/mail/mail.transporter.ts
import nodemailer, { type Transporter } from 'nodemailer';

export function createTransporter(env: {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
}): Transporter {
  return nodemailer.createTransport({
    host: env.host,
    port: env.port,
    secure: env.secure,
    auth: { user: env.user, pass: env.pass },
    pool: true,
    maxConnections: 3,
    maxMessages: 100,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}
```

`secure` 最容易写错。465 端口连上就是 TLS，要 `true`；587 端口先明文再 STARTTLS，要 `false`。写反了会超时，或者报 `wrong version number`。

`pool: true` 让连接复用。不开池，每封信都要重新建立 TCP、TLS、AUTH，几十毫秒到几百毫秒就没了。验证码场景必须开。

三个超时也要设。对端挂住时，不设超时的请求会一直悬着，把连接和事件循环一起拖住。

发一封验证码：

```ts
const info = await transporter.sendMail({
  from: '"会议室预订" <noreply@notify.example.com>',
  to: user.email,
  replyTo: 'support@example.com',
  subject: '【会议室预订】登录验证码',
  text: '你的验证码是 834921，10 分钟内有效。',
  html: '<p>你的验证码是 <b>834921</b>，10 分钟内有效。</p>',
  headers: {
    'X-Entity-Ref-ID': requestId,
  },
});

logger.log(
  {
    accepted: info.accepted,
    rejected: info.rejected,
    response: info.response,
  },
  'mail:sent',
);
```

`text` 和 `html` 都要给。只给 HTML 的邮件在部分客户端和反垃圾规则下评分更低，读屏软件也更难处理。`info.accepted`、`info.rejected` 和 `info.response` 是排障时的三个关键字段，日志里要留。

transporter 放进 Nest Provider，别在每个 Service 里 new：

```ts
// src/mail/mail.service.ts
import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Transporter } from 'nodemailer';
import { createTransporter } from './mail.transporter.js';

@Injectable()
export class MailService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;

  constructor(config: ConfigService) {
    this.transporter = createTransporter({
      host: config.getOrThrow('smtp.host'),
      port: config.getOrThrow('smtp.port'),
      secure: config.getOrThrow('smtp.secure'),
      user: config.getOrThrow('smtp.user'),
      pass: config.getOrThrow('smtp.pass'),
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.transporter.verify();
      this.logger.log('SMTP 连接验证通过');
    } catch (err) {
      this.logger.error({ err }, 'SMTP 连接验证失败，邮件功能不可用');
    }
  }

  async onApplicationShutdown(): Promise<void> {
    this.transporter.close();
  }

  async sendOtp(
    to: string,
    code: string,
    purpose: 'login' | 'reset' | 'bind',
  ): Promise<void> {
    const action = {
      login: '登录',
      reset: '重置密码',
      bind: '绑定',
    }[purpose];

    await this.transporter.sendMail({
      from: '"会议室预订" <noreply@notify.example.com>',
      to,
      subject: `【会议室预订】${action}验证码`,
      text: `你的${action}验证码是 ${code}，10 分钟内有效。`,
      html: `<p>你的${action}验证码是 <b>${code}</b>，10 分钟内有效。</p>`,
    });
  }
}
```

`verify()` 放在 `onModuleInit`，失败只告警不抛。邮件挂了不该让登录整体起不来，但必须让人知道。`onApplicationShutdown` 里 `close()` 释放连接池，滚动发布时不会留下僵尸连接。

方法名统一叫 `sendOtp`，11.05 节会直接调用它。参数里的 `purpose` 决定邮件标题和正文，调用方不需要自己拼文案。

`MailService` 放在 `@Global()` 的 `MailModule` 里，其他模块直接注入。`from` 用常量，不要让业务方随便传，否则 SPF 和 DKIM 的域名对不上。

## 失败、安全与本地调试

SMTP 错误先分 4xx 和 5xx：

```ts
try {
  await transporter.sendMail(opts);
} catch (err) {
  const code = (err as { responseCode?: number }).responseCode;
  const permanent = typeof code === 'number' && code >= 500;

  logger.warn({ code, permanent, err }, 'mail:failed');

  if (!permanent) {
    throw err;
  }
}
```

4xx 是临时失败，限流或对端忙，可以退避重试。5xx 是永久失败，收件人不存在或被拒，重试没有意义。网络错误 `ETIMEDOUT`、`ECONNRESET` 也按临时失败处理。

重试要带退避，并且同一个验证码不要重复发。用户点两次“发送”不是两次重试，应该被频控拦住。

正文里的用户输入必须转义：

```ts
const escapeHtml = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char]!,
  );
```

用户名里放一段 `<a href="...">点这里</a>`，不转义就会变成钓鱼入口。附件路径也不能直接用用户输入，`attachments: [{ path: req.body.file }]` 等于把服务器文件系统开放出去。

日志里不能出现验证码和完整正文。只记脱敏后的收件人、模板名、`messageId` 和 `response`。验证码进了日志，等于第二因素对所有有日志权限的人公开。

本地开发用 Mailpit 接住邮件：

```yaml
# docker-compose.override.yml
services:
  mailpit:
    image: axllent/mailpit:v1.34
    ports:
      - '8025:8025'
      - '1025:1025'
```

8025 是 Web UI，1025 是 SMTP。`.env` 里把 SMTP 指向 `127.0.0.1:1025`，`secure=false`，不填 auth。打开 `http://localhost:8025` 就能看到每封信的正文、附件和原始头。

不要在生产用 Ethereal 这类测试邮箱。它的凭据是公开的，邮件内容谁都能看。

退信和投诉要落到一张抑制表。硬退信把地址标记为无效，软退信退避重试，投诉立即退订。服务商后台配 webhook，把事件写进 `email_suppressions`，发信前查一次。这张表比换模板更能保住送达率。

## 上线检查与坑表

先看三个字段：`accepted`、`rejected`、`response`。`messageId` 一定要记进日志或数据库，用户说没收到时，拿它去服务商后台查投递记录。

```bash
docker compose up -d mailpit
pnpm start:dev 2>&1 | grep -i 'SMTP'
```

【预期输出】

```text
SMTP 连接验证通过
```

看到这行说明账号、端口和 TLS 配置都对。再发一封测试信，打开 `http://localhost:8025` 检查 From、Subject、正文和 `X-Entity-Ref-ID`。

常见问题：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 发送成功但收不到 | 250 只代表中继收下 | 查服务商投递日志和收件方认证结果 |
| `wrong version number` | 465 配了 `secure:false`，或 587 配了 `true` | 465 用 `true`，587 用 `false` |
| 启动正常但第一封超时 | 云主机封了 25 端口 | 改用 465 或 587 |
| 验证码进垃圾箱 | SPF/DKIM 没配，或 `from` 域名不一致 | 配三条 DNS 记录 |
| 并发几十封后卡死 | 没开池，或连接数超过服务商上限 | 开池，控制 `maxConnections` |
| 热更新后连接泄漏 | 没在 shutdown 里 `close()` | 释放连接池 |
| 正文被记进日志 | 直接打印了 `opts` | 只记脱敏字段和 `messageId` |
| 本地调试发到真实用户 | `.env` 指向生产 SMTP | 用 Mailpit 隔离环境 |
| 中文主题乱码 | 手拼了 `Subject:` 头 | 用 `subject` 字段传原文 |

下一节用这个 `MailService` 做邮箱验证码登录：验证码怎么存、怎么防爆破、怎么签发登录态。

<!-- chapter-nav:start -->
---

← [11.03 使用 Compodoc 生成文档](03-使用compodoc生成文档.md) · [返回教程目录](../../README.md) · [11.05 实现基于邮箱验证码的登录](05-实现基于邮箱验证码的登录.md) →
<!-- chapter-nav:end -->
