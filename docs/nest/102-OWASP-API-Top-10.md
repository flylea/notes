# 09.17 OWASP API Top 10 与安全审计

接口返回 200，不代表安全。

一个 `GET /api/bookings/:id` 如果只按 id 查，不校验当前用户，任何登录用户都能遍历别人的订单。这类问题在 OWASP API Top 10 里叫 BOLA。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a363d08394dc4a5ab4a0d7d17aafc0c2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=954&h=396&s=41321&e=png&b=fefefe)

## 先查对象级授权

错误写法：

```ts
@Get(':id')
findOne(@Param('id') id: string) {
  return this.bookings.findById(id);
}
```

这段代码只按 id 查，没有校验归属。

正确写法：

```ts
@Get(':id')
findOne(@Param('id') id: string, @CurrentUser() user: CurrentUser) {
  return this.bookings.findByIdForUser(id, user.userId);
}
```

这段代码把当前用户 id 带进查询，查不到就当作不存在。

查询里带上 `userId`。找不到时返回 404 或 403，不要返回别人的数据。

管理员接口也要单独判断角色，不要复用普通用户接口再让前端隐藏按钮。

## 十个风险放在一张表里

OWASP API Security Top 10 2023 不是十种孤立漏洞。多数问题都出在“认证通过之后还能做什么”。

| 编号 | 风险 | 在会议室系统里的样子 | Nest 侧动作 |
| --- | --- | --- | --- |
| API1 | 对象级授权失效 | 改 URL 里的 id 看别人的订单 | 查询带 `userId` 或 `tenantId` |
| API2 | 认证失效 | 撞库、弱 token、重置码可猜 | 限流、强哈希、短 token |
| API3 | 对象属性级授权失效 | 请求体多传 `role` 或 `tenantId` | DTO 白名单，禁止批量赋值 |
| API4 | 资源消耗无限制 | `pageSize=100000` 一次查全表 | 分页上限、限流、超时 |
| API5 | 功能级授权失效 | 普通用户直接调管理员接口 | Guard 单独判断角色 |
| API6 | 敏感业务流被滥用 | 批量注册、刷预订、刷短信 | 验证码、频控、业务规则 |
| API7 | 服务端请求伪造 | 传任意 URL 让后端去抓取 | 域名白名单，拒绝内网地址 |
| API8 | 安全配置错误 | CORS 放开 `*`，错误页带堆栈 | Helmet、统一异常过滤器 |
| API9 | 接口清单管理不当 | 旧版本接口一直没下线 | 维护路由清单，按版本下线 |
| API10 | 不安全地消费第三方 API | 直接相信第三方返回和跳转 | 校验响应、设置超时、验签 |

审计时先查 API1、API5 和 API4。这三类最容易直接造成越权、越级操作和资源被打满。

## 再看认证和资源消耗

常见问题还有：

- 认证接口没有限流，攻击者可以撞库。
- 返回过多字段，把内部 id、手机号、密钥带出去。
- 分页参数没有上限，一次请求查出几十万行。
- 上传接口没有大小和类型限制。
- 第三方 URL 没有白名单，导致 SSRF。

这些都不是“前端注意一下”能解决的。后端要在 Guard、Pipe、DTO 和查询层做限制。

## 审计清单

每次上线前至少查这些：

1. 每个按 id 访问的接口，是否校验了资源归属。
2. 每个写接口，是否校验了角色和租户。
3. 每个列表接口，是否有分页上限。
4. 每个外部 URL 参数，是否有域名白名单。
5. 每个错误响应，是否泄漏堆栈和 SQL。
6. 每个日志字段，是否包含 token、密码和支付签名。

## 失败路径

发现越权后，先停掉相关接口或加临时 Guard，再修查询。

不要只在前端加路由守卫。攻击者可以直接调接口，前端守卫没有安全作用。

修复后要用两个不同账号验证：A 访问自己的数据成功，A 访问 B 的数据失败。这里说的是手工验证，不是写自动化测试。

## 参考链接

- [OWASP API Security Top 10](https://owasp.org/API-Security/editions/2023/en/0x00-header/)：API 安全风险清单。
- [OWASP BOLA](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/)：对象级授权失效。
- [Nest 授权](https://docs.nestjs.com/security/authorization)：Guard 和权限判断。

<!-- chapter-nav:start -->
---

← [09.16 多租户与数据隔离](./101-多租户与数据隔离.md) · [返回教程目录](./README.md) · [09.18 依赖供应链与依赖安全](./103-依赖供应链安全.md) →
<!-- chapter-nav:end -->
