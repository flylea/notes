<!-- status: verified -->

# Auth 变体：Better Auth OIDC 与 Supabase 第三方认证

应用已经能拿到 Better Auth 签发的 JWT，Supabase 却返回：

```text
invalid JWT: unable to find a matching signing key to verify the signature
```

前端把 token 放进了 `Authorization` 头，Supabase 仍然不认识它。Supabase Auth 默认只信任自己签发的 token；要用外部身份提供方，必须把对方配置成 Custom OIDC，并让 issuer、audience 和签名公钥都能被验证。

## 先分清三个角色

这条链路里有三个角色：

- Better Auth：管理用户、登录方式和会话，并签发 JWT。
- Supabase：把 JWT 当作数据库请求的身份凭证。
- PostgreSQL：通过 `auth.jwt()` 读取声明，RLS 据此判断行级权限。

Better Auth 是身份提供方，Supabase 是资源服务器，数据库是最终执行授权的地方。三者共享的不是密码，而是一组可验证的声明。

OIDC 是建立在 OAuth 2.0 之上的身份层。它规定 issuer 是谁、公钥从哪里获取、token 的 audience 是谁、用户标识放在哪个字段。Supabase 通过 discovery 文档找到 JWKS，再用公钥验证 JWT 签名。

## JWT 必须满足的契约

一枚能被 Supabase 接受的 JWT 至少要有：

```ts
type SupabaseClaims = {
  iss: string;
  aud: string;
  sub: string;
  exp: number;
  iat: number;
  role?: string;
};
```

`iss` 是签发方地址，必须与 Supabase Custom OIDC 配置完全一致，末尾斜杠也算差异。`aud` 表示这枚 token 给谁用，通常配置成 `supabase` 或项目约定值。`sub` 是稳定用户标识，注册后不能因为改邮箱而改变。

`exp` 是过期时间。外部 token 应该短时有效，由客户端定期刷新。`role` 可以映射到 PostgreSQL 角色，但不要把所有业务角色都塞进 JWT；组织角色和项目角色会变化，应该从数据库成员表读取。

不要用邮箱当 `sub`。邮箱可以修改、可以重复验证、也可能被回收。数据库成员表应该保存 Better Auth 的稳定用户 id，RLS 再用 `sub` 去匹配。

## Better Auth 侧要暴露什么

Better Auth 需要开启 JWT 插件，并暴露 OIDC discovery 与 JWKS：

```ts
import { betterAuth } from "better-auth";
import { jwt } from "better-auth/plugins";

export const auth = betterAuth({
  baseURL: "https://auth.example.com",
  plugins: [
    jwt({
      issuer: "https://auth.example.com",
      audience: "supabase",
      expiresIn: "10m",
    }),
  ],
});
```

不同版本的插件配置键可能略有差异，部署前以当前版本文档为准。需要对齐的核心不是某个字段名，而是四件事：

1. issuer 使用 HTTPS，且从公网可访问。
2. discovery 文档指向正确的 JWKS 地址。
3. JWT 的 `kid` 能在 JWKS 中找到对应公钥。
4. `aud` 与 Supabase 配置一致。

轮换签名密钥时，JWKS 要同时保留旧公钥和新公钥一段时间。只发布新公钥，已经签发但还没过期的 token 会全部失效。

## Supabase 侧配置 Custom OIDC

在 Supabase Auth 的第三方提供方里新增 Custom OIDC，填入：

```text
Issuer URL: https://auth.example.com
Audience: supabase
JWKS URL: https://auth.example.com/api/auth/jwks
```

如果 discovery 文档能自动发现 JWKS，可以只填 issuer。配置保存后，Supabase 会尝试拉取公钥；网络不通、证书错误或 issuer 不匹配都会导致保存失败。

预览和生产最好使用不同的 issuer 或 audience。两个环境共用一套签名密钥时，预览环境签发的 token 也可能被生产接受。隔离不只是换数据库，身份边界也要隔离。

## RLS 读取外部身份

外部 JWT 通过验证后，数据库里可以用 `auth.jwt()` 读取声明：

```sql
select
  auth.jwt()->>'iss' as issuer,
  auth.jwt()->>'aud' as audience,
  auth.jwt()->>'sub' as subject;
```

成员表不再引用 `auth.users`，而是保存外部用户 id：

```sql
create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id text not null,
  role public.organization_role not null default 'member',
  primary key (organization_id, user_id)
);
```

`user_id` 改成 `text`，因为外部 OIDC 的 `sub` 不一定是 UUID。策略仍然按成员关系判断：

```sql
create policy "members can read their organizations"
on public.organizations
for select
using (
  exists (
    select 1
    from public.organization_members m
    where m.organization_id = organizations.id
      and m.user_id = auth.jwt()->>'sub'
  )
);
```

不要在策略里直接信任 JWT 里的 `role` 或 `org_id`。这些声明可能过期，用户被移出组织后，旧 token 在过期前仍然带着旧角色。成员表是当前事实，JWT 只提供身份。

![第三方 OIDC 到 Supabase 的验签链](../assets/实战篇/ch-51/better-auth-oidc-concept.svg)

*图 51-1：Better Auth 签发 token，Supabase 按 issuer 与 JWKS 验签，RLS 读取 sub 判定成员关系。*

## discovery 与 JWKS 的缓存

OIDC 的 discovery 文档通常位于 `/.well-known/openid-configuration`，里面列出 issuer、authorization endpoint、token endpoint 和 `jwks_uri`。Supabase 保存配置时会读取一次，但公钥可能轮换，缓存时间要可控。

如果 Better Auth 更换了签名密钥，旧 token 在过期前仍会用旧 `kid`。JWKS 里同时保留新旧公钥，Supabase 才能验证两类 token。只保留新公钥，用户会突然收到 401，而且刷新 token 也不一定马上恢复。

排查时先把 token 解码，确认 header 里的 `kid`，再打开 JWKS 地址查找同名公钥。找不到 `kid` 说明密钥轮换没有同步；找到但验签失败，可能是公钥格式、算法或 issuer/audience 不匹配。

不要在浏览器里把 token 发给第三方解码服务。JWT 只是编码，不是加密，任何人都能读到声明。调试时在本地解码，生产日志不要记录完整 token。

## 时钟偏差与过期时间

JWT 的 `iat` 和 `exp` 依赖服务器时间。签发方和验证方时钟差几分钟，可能出现“刚签发就过期”或“已过期仍被接受”的现象。服务器开启时间同步，token 有效期不要短到几十秒。

短时 token 配合刷新是合适的，但刷新窗口要留余量。客户端在过期前一两分钟刷新，避免请求刚好卡在边界。刷新失败时不要继续用旧 token 重试几十次，应该结束会话并提示重新登录。

`exp` 不是唯一的安全边界。用户被移出组织后，旧 token 可能还没过期；RLS 必须查成员表，而不是只看 JWT 里的角色。把权限变化放在数据库事实里，token 只负责证明“你是谁”。

## 登录流程怎样衔接

前端仍然调用 Better Auth 登录，成功后取得 JWT，再把 token 交给 Supabase 客户端：

```ts
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export function createSupabaseWithToken(
  url: string,
  publishableKey: string,
  getToken: () => Promise<string | null>,
) {
  return createClient<Database>(url, publishableKey, {
    accessToken: async () => getToken(),
  });
}
```

`accessToken` 是一个异步函数，Supabase 每次请求前调用它。函数内部向 Better Auth 读取当前会话，token 快过期时先刷新。不要把 token 缓存在模块变量里永不更新。

如果 token 刷新失败，Supabase 请求会变成匿名请求，RLS 返回空结果或拒绝写入。前端应该捕获 401，跳回 Better Auth 登录，而不是把空数组当成“没有任务”。

## 两种认证不要混用

项目里可能同时存在 Supabase Auth 和 Better Auth。混用时最容易出现这些问题：

- 页面用 Better Auth 登录，查询却用 Supabase Auth 的 session。
- 成员表一半存 UUID，一半存外部字符串。
- 退出只清了一边，另一边仍然保持登录。
- 两套中间件都写 cookie，互相覆盖。

一个应用只选一条主认证链路。需要迁移时，先停写、双写成员映射、验证旧 token 过期，再切换登录入口。迁移期间可以让两套 token 都被接受，但数据库里的用户 id 必须完成统一映射。

## 账号绑定与历史迁移

从 Supabase Auth 迁到 Better Auth 时，最危险的是用户 id 改变。旧任务、评论和成员记录都引用旧 id，换一套认证后如果不做映射，历史数据会全部失去归属。

迁移可以分三步：

1. 在 Better Auth 创建用户，保存旧 Supabase id 到新用户的映射。
2. 双写新业务数据，旧数据暂时保留旧 id。
3. 批量更新成员、任务和评论的 user_id，确认没有遗漏后切换登录入口。

迁移脚本要能重复执行，按旧 id 查映射，不重复插入。每批更新后记录数量，最后用总数核对。邮箱相同不代表是同一个人，不要让两个账号因为邮箱一致自动合并。

迁移期间两套认证都可能签发 token。数据库策略要接受两种 subject 格式，或者先把所有 id 统一成文本。不要在迁移中途改变列类型又要求旧前端继续工作，版本兼容要提前排好。

## 401 的排查顺序

遇到 Supabase 拒绝外部 JWT，按下面顺序检查：

1. 请求头是否真的带上了 `Authorization: Bearer <token>`。
2. token 是否过期，`exp` 与当前时间差多少。
3. `iss` 是否与控制台配置逐字符一致。
4. `aud` 是否是配置的 audience。
5. header 的 `kid` 是否在 JWKS 中。
6. Supabase 是否能访问 JWKS 地址。
7. RLS 是否因为成员关系返回空结果。

前六步是身份验证，最后一步是授权。401 通常表示身份没通过，403 或空数组更可能是 RLS 拒绝。把两者混在一起，会浪费很多时间改策略。

## 是否真的需要这条链路

如果团队没有独立身份系统，直接用 Supabase Auth 更简单。只有当组织已经有 Better Auth、统一登录或跨产品 SSO 时，Custom OIDC 才值得引入。

引入外部 OIDC 会增加配置、密钥轮换、迁移和排障成本。它能换来统一账号和跨应用会话，但不会自动带来更好的权限模型。RLS、成员表和能力判断仍然要单独设计。

## 不要把业务角色塞满 JWT

JWT 适合放身份和少量稳定声明。把用户在每个组织、每个项目的角色都塞进去，token 会变大，角色变化也要等 token 刷新才生效。成员表才是权限事实，token 只提供用户 id。

可以在 JWT 里放一个全局角色或租户提示，但数据库策略仍然要查成员关系。需要减少查询时，可以缓存权限结果，但要设置短过期时间并在成员变更时失效。

JWT 的内容对客户端可见，不要放内部备注、邮箱验证链接或数据库主键以外的敏感信息。签名保证内容没被篡改，不保证内容保密。

Supabase 无法访问 JWKS 时，配置保存或请求验证都会失败。先确认地址从公网可达，证书链完整，CDN 没有拦截 Supabase 的请求。把 JWKS 放在需要登录的内网地址，外部验证方永远拿不到公钥。

预览和生产要使用不同 audience，或者至少不同签名密钥。只在 URL 上区分环境不够，token 的接受范围也要区分。否则预览环境签发的 token 可以被生产项目当成有效身份。

配置变更后先重新登录，再验证旧的已登录标签页会发生什么。

## 上线前的核对清单

| 检查项 | 通过标准 |
| --- | --- |
| issuer | 与 Supabase 配置逐字符一致 |
| audience | token 与配置一致，预览和生产隔离 |
| JWKS | 公网可访问，kid 能匹配 |
| 过期时间 | 短期有效，客户端能刷新 |
| 用户标识 | 使用稳定 sub，不使用邮箱 |
| 退出 | Better Auth 会话与前端缓存同时清理 |

外部认证把身份系统从 Supabase 里拿了出来，也把配置责任一起拿了出来。任何一处 issuer、audience 或密钥不一致，表现出来的都只是“401”，排查时必须从 token 声明和 JWKS 开始。

认证链路确定后，下一章进入组织与成员：邀请怎样创建、接受、过期，角色变更又怎样保证不会留下两个 owner 或半个成员。
