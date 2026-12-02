<!-- status: verified -->

# Supabase 云端项目、CLI 与环境变量

本地终端能连上数据库，部署到预览环境后却一直返回 401：

```bash
pnpm --filter @react-notes/react-collab build
```

【预期输出】

```text
vite v8.4.1 building for production...
✓ built in 1.42s
```

构建成功不代表配置正确。预览环境可能指向了另一个 Supabase 项目，或者根本没有注入 `VITE_SUPABASE_URL`。Supabase 的云端项目、本地 CLI、迁移目录和前端环境变量必须指向同一个 `project ref`，否则页面能打开，数据却读写到别处。

## 三个环境不是三套代码

协作台会同时接触三种运行环境：

- 本地开发：Vite 开发服务器连接本地 Supabase 或云端开发项目。
- 预览部署：每个分支一套前端，连接独立的预览数据库。
- 生产环境：真实用户、真实数据和受保护的迁移。

三套环境可以有不同的 URL、密钥和数据，但代码、迁移文件和表结构应该来自同一个仓库。把 SQL 只贴在 Supabase 控制台里，预览环境就无法从零重建；把密钥写进源码，换环境时只能手改代码。

Supabase 用 `project ref` 标识一个云端项目。它通常出现在控制台的项目设置和 API URL 里。`supabase link` 把这个 ref 写入本地配置，之后的迁移、类型生成和函数部署才知道要操作哪个项目。

## 初始化与链接

在仓库根目录初始化 Supabase 配置：

```bash
pnpm dlx supabase init
```

这条命令会创建 `supabase/config.toml` 和迁移目录。`config.toml` 保存本地端口、Auth 回调地址、Storage 大小限制等配置。它应该提交到仓库，团队成员才能得到相同的本地环境。

登录并链接云端项目：

```bash
pnpm dlx supabase login
pnpm dlx supabase link --project-ref <project-ref>
```

登录凭证保存在用户目录，不进入仓库。`link` 之后，终端里的 `supabase db push` 和 `supabase gen types` 默认操作这个项目。团队成员各自登录自己的账号，但共享同一份 `config.toml` 和迁移历史。

CI 中不使用交互式登录。把访问令牌放进 CI 的加密变量，再在任务里设置 `SUPABASE_ACCESS_TOKEN`。令牌只授予必要的组织或项目权限，不要用个人长期令牌跑所有环境。

## 环境变量只暴露该暴露的部分

前端需要两个值：

```bash
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxx
```

`VITE_` 前缀的变量会被 Vite 注入客户端代码。它们不是秘密，任何人都能在构建产物里找到。URL 和 publishable key 可以出现在浏览器，因为真正的权限由登录会话和 RLS 决定。

不能放进前端的值包括：

- `service_role` key。
- 数据库密码。
- JWT signing secret。
- 邮件服务、支付服务的私钥。

`service_role` 会绕过 RLS。它只允许出现在本地验证脚本、受控的后台任务和 CI 安全环境。不要在 `src` 里读取它，也不要用 `VITE_` 前缀命名。

本地文件使用 `.env.local`，并提交一份没有真实值的 `.env.example`：

```bash
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
```

`.env.local` 加入 `.gitignore`，`.env.example` 帮助新成员知道需要哪些变量。预览和生产环境在部署平台里配置，不从本地文件上传。

## 创建浏览器客户端

```ts
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!url || !publishableKey) {
  throw new Error("缺少 Supabase 环境变量");
}

export const supabase = createClient(url, publishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
```

`persistSession` 让刷新页面后还能恢复会话，`autoRefreshToken` 在 access token 过期前换取新 token，`detectSessionInUrl` 处理 OAuth 回调和邮箱确认链接里的参数。

只创建一个客户端实例。不要在每次渲染或每个请求里 `createClient`，否则会重复注册认证监听、重复刷新 token，还可能丢失内存中的会话状态。

为 `import.meta.env` 补类型，避免把变量名拼错：

```ts
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
```

类型只能检查名字，不能检查值是否正确。启动时仍然要检查空字符串，并在控制台给出明确错误，而不是让请求悄悄打到 `undefined.supabase.co`。

## 迁移是结构变化的唯一入口

表结构变化走迁移文件：

```bash
pnpm dlx supabase migration new create_projects
```

命令会在 `supabase/migrations/` 生成带时间戳的 SQL 文件。把建表、索引、触发器和 RLS 策略写进去，再用下面的命令推送：

```bash
pnpm dlx supabase db push
```

`db push` 按迁移记录判断哪些文件还没执行。已经执行过的迁移不要修改，否则本地和云端的历史会分叉。需要修正时新增一条迁移。

查看本地与云端差异：

```bash
pnpm dlx supabase migration list
```

列表里本地有、远端没有的迁移就是尚未部署的部分。预览环境部署前先确认这条差异，避免前端已经使用新列，数据库还没有加。

![Supabase 项目的四层配置](../assets/实战篇/ch-48/supabase-cloud-cli-concept.svg)

*图 48-1：云端项目、CLI、迁移目录和环境变量必须指向同一个 project ref。*

## 本地 Supabase 还是云端开发项目

本地 Supabase 用 Docker 启动数据库、Auth、Storage 和 Studio，断网也能开发，重置数据也很快。它适合写迁移、调试 RLS 和反复导数据。代价是第一次拉取镜像较慢，机器内存要够，邮件和 OAuth 回调也需要额外配置。

云端开发项目不需要本地容器，团队成员连同一个地址，适合联调和预览部署。代价是每次实验都会产生真实数据，迁移和密钥管理必须更谨慎。误把生产 key 填进本地 `.env.local`，一次删除测试就可能清掉真实任务。

一个稳妥的组合是：

- 日常写 SQL 和策略时用本地 Supabase。
- 需要多人同时查看界面时用云端开发项目。
- 预览部署只连接预览项目。
- 生产环境单独配置，不共享任何密钥。

不需要一开始就搭四套环境。至少把“本地”和“生产”分开，再为预览准备一套独立项目。环境数量越多，迁移和变量越容易漏；但把预览直接接到生产，风险更高。

本地启动后，Studio 地址、API 地址和 publishable key 会打印在终端。把它们写进 `.env.local`，不要复制云端项目的值。切换环境时先停开发服务器，再改文件，避免 Vite 已经缓存了旧变量。

## 常见故障先查哪一层

| 现象 | 先检查 | 常见原因 |
| --- | --- | --- |
| 页面请求 401 | 环境变量与登录状态 | publishable key 为空，或会话没有恢复 |
| 请求打到了错误项目 | `VITE_SUPABASE_URL` | 预览环境和本地共用了变量 |
| 表不存在 | `migration list` | 迁移没有推送，或推送到了另一个 ref |
| 类型提示缺少新列 | 生成命令与文件路径 | 类型文件没有重新生成 |
| 本地函数能跑，线上 403 | Auth 回调与 RLS | 回调地址、JWT 或策略不一致 |

排查顺序从“请求到底去了哪里”开始。打开浏览器 Network，确认请求域名和项目 ref；再检查请求头有没有 `apikey` 和 `Authorization`；最后才看 SQL 和策略。只看前端报错，很容易把配置问题误判成代码问题。

## 启动时做一次配置自检

环境变量错误越早暴露越好。应用启动时可以打印一条不含密钥的自检信息：

```ts
const projectRef = new URL(url).hostname.split(".")[0];

if (import.meta.env.DEV) {
  console.info("Supabase project:", projectRef);
}
```

只打印 project ref，不打印完整 key。开发时看到 ref 与预期不符，就能立刻发现环境变量串了。生产环境不要输出调试信息，也不要把它渲染到页面上。

更完整的自检可以检查 URL 协议、主机名和 key 前缀。URL 必须是 HTTPS，key 不能是空字符串。自检失败时直接抛出明确错误，让页面停在启动阶段，而不是让每个查询各自返回 401。

不要把自检写成会阻塞所有环境的硬编码判断。本地 Supabase 可能使用 `http://127.0.0.1`，预览和生产必须使用 HTTPS。按环境区分规则，不要把本地限制带到线上。

## 密钥轮换与权限收窄

publishable key 可以公开，但它仍然标识一个项目。怀疑泄露时，轮换 key 比继续观察更安全。轮换前确认部署平台、CI 和本地环境都能更新变量，避免前端换 key 后旧预览全部失效。

访问令牌和 service role key 轮换要更谨慎。先创建新凭证，更新后台任务和 CI，确认新凭证可用，再撤销旧凭证。直接删除旧 key 会让正在运行的任务立即失败。

给 CI 的 Supabase token 只授予需要的项目，不要授予整个组织。预览环境不需要删除生产项目的权限，迁移任务也不需要读取所有用户数据。权限越大，泄露后的影响越大。

## 迁移和函数部署分开

数据库迁移和 Edge Function 部署是两条路径。`supabase db push` 更新表、策略和函数体；`supabase functions deploy` 更新独立的 Deno 函数。把两者塞进同一个脚本，失败时很难判断哪一步已经生效。

部署顺序通常先数据库，后函数。新函数可能依赖新列或新策略；数据库先准备好，函数上线才不会立刻报错。如果前端也依赖新列，先发布兼容旧前端的数据库，再发布新前端。

函数的环境变量在 Supabase 控制台或 `config.toml` 中配置，不会自动读取 Vite 的 `.env.local`。`SUPABASE_SERVICE_ROLE_KEY` 只能放在函数运行环境，不能通过响应返回给浏览器。

回滚函数可以重新部署上一个版本，回滚数据库迁移则要写一条反向迁移。发布前想清楚哪些变更可以回滚，哪些只能向前修复。删除列这种不可逆操作尤其要谨慎。

本地启动失败时，先看端口是否被占用。Supabase 默认使用一组固定端口，另一个项目或旧容器可能还占着数据库端口。停掉旧容器，或在 `config.toml` 里改端口，再重新启动。不要同时开两个 Supabase 项目，却以为浏览器连的是最新的那个。

CLI 版本也要在团队内保持一致。把 Supabase CLI 固定为开发依赖，或者在 CI 里锁定版本再执行。不同版本的命令参数和配置格式可能变化，本地能跑、CI 失败通常就是版本差异。

## 让配置可交接

仓库里至少保留这些文件：

```text
supabase/
  config.toml
  migrations/
apps/react_collab/
  .env.example
  src/lib/supabase.ts
```

新成员拉取代码后，登录 Supabase、链接项目、复制 `.env.example`、执行迁移，就能得到可运行的环境。预览环境用同一套迁移，只在部署平台注入不同的 URL 和 key。

配置稳定后，下一章开始写第一版 schema：组织、项目、任务和评论如何用 PostgreSQL 表达，迁移又怎样生成前端可用的 TypeScript 类型。
