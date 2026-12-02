<!-- status: verified -->

# Auth：Supabase 邮箱密码与 GitHub OAuth

登录成功后刷新页面，界面又回到未登录状态：

```tsx
function App() {
  const [user, setUser] = useState(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user));
  }, []);

  return user ? <Dashboard /> : <LoginPage />;
}
```

这段代码只读取了一次用户。刷新后组件重新挂载，Supabase 客户端还在从浏览器存储恢复会话，`getUser()` 可能先返回空值；OAuth 回调、邮箱确认和 token 自动刷新也没有监听。

认证不是一次请求，而是一条会话生命周期。页面要能登录、恢复、刷新、退出，还要在会话变化时同步路由和数据缓存。

## 会话存在哪里

Supabase Auth 登录成功后返回两类 token：

- access token：短期凭证，请求数据库时放在 `Authorization` 头里。
- refresh token：用来换取新的 access token。

浏览器客户端默认把会话持久化到 localStorage，并在过期前自动刷新。`getSession()` 读取本地会话，`getUser()` 会带着 access token 向 Auth 服务确认用户。

界面初始化时可以先读 `getSession()` 决定是否显示登录页，但真正的服务端授权不能只信本地会话。服务端和 RLS 使用 JWT 验证身份，数据库不会因为浏览器里有一份 localStorage 就放行。

## 建一个认证边界

```tsx
import {
  createContext,
  use,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase";

type AuthState = {
  session: Session | null;
  user: User | null;
  loading: boolean;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    session: null,
    user: null,
    loading: true,
  });

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      setState({
        session: data.session,
        user: data.session?.user ?? null,
        loading: false,
      });
    });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setState({
        session,
        user: session?.user ?? null,
        loading: false,
      });
    });

    return () => data.subscription.unsubscribe();
  }, []);

  return <AuthContext value={state}>{children}</AuthContext>;
}

export function useAuth() {
  const value = use(AuthContext);
  if (!value) throw new Error("useAuth 必须在 AuthProvider 内使用");
  return value;
}
```

React 19 可以直接用 `<AuthContext value={...}>`，不需要 `.Provider`。`use(AuthContext)` 读取上下文，未包裹时立即报错，避免得到一份看似可用但永远为空的认证状态。

`onAuthStateChange` 会在登录、退出、token 刷新和密码恢复时触发。所有标签页共享同一份 localStorage 会话，但 React 状态仍然要靠监听同步。

## 邮箱密码登录

```tsx
const [message, setMessage] = useState("");
const [pending, setPending] = useState(false);

async function handleSubmit(formData: FormData) {
  setPending(true);
  setMessage("");

  const email = String(formData.get("email"));
  const password = String(formData.get("password"));

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) setMessage(error.message);
  setPending(false);
}
```

提交按钮在 `pending` 时禁用，错误显示在表单附近。登录错误不要原样暴露“邮箱不存在”或“密码错误”的差异，统一提示“邮箱或密码不正确”，减少账号枚举。

注册和登录分开：

```ts
await supabase.auth.signUp({
  email,
  password,
  options: {
    emailRedirectTo: `${location.origin}/auth/callback`,
  },
});
```

Supabase 默认要求邮箱确认。注册成功后用户可能还没有会话，界面应该提示“去邮箱确认”，而不是直接跳进项目。确认链接会回到 `emailRedirectTo`，客户端再恢复会话。

## 密码重置不能泄露账号

```ts
await supabase.auth.resetPasswordForEmail(email, {
  redirectTo: `${location.origin}/auth/reset`,
});
```

无论邮箱是否存在，界面都显示“如果该邮箱已注册，会收到重置邮件”。重置页读取回调里的会话，再调用：

```ts
await supabase.auth.updateUser({ password: newPassword });
```

重置链接有时效，也可能被重复使用。页面要先确认当前会话存在，更新成功后清理地址栏中的 token 参数，避免用户刷新时重复提交。

## GitHub OAuth 回调

```ts
await supabase.auth.signInWithOAuth({
  provider: "github",
  options: {
    redirectTo: `${location.origin}/auth/callback`,
    scopes: "read:user user:email",
  },
});
```

浏览器会跳到 GitHub，授权后回到 Supabase，再重定向到应用。回调页不需要手动解析 token，客户端设置 `detectSessionInUrl: true` 后会处理 URL 参数。

在 Supabase 控制台配置 GitHub OAuth 的 Client ID 与 Secret，并把应用回调地址加入允许列表。本地、预览和生产的地址不同，每个环境都要单独配置。只改前端 `redirectTo`，控制台没有允许，登录仍会失败。

回调页应该有一个稳定的等待状态：

```tsx
export function AuthCallbackPage() {
  const { loading, user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && user) navigate("/", { replace: true });
  }, [loading, user, navigate]);

  return <p role="status">{loading ? "正在完成登录..." : "登录失败"}</p>;
}
```

不要在回调页立刻读取业务数据。会话恢复和 OAuth 参数处理有先后顺序，等 `loading` 结束再决定跳转，能避免刚登录就请求失败。

## 路由守卫放在布局层

```tsx
export function RequireAuth({ children }: { children: ReactNode }) {
  const { loading, user } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageSpinner />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return children;
}
```

登录成功后读取 `location.state.from` 回到原地址。不要把所有未登录请求都送到首页，用户打开项目深链时会被打断。

路由守卫只负责界面导航。项目数据仍然要通过服务端查询，RLS 仍然要根据 JWT 判断。把 `user` 存在 Context 里，不等于用户拥有所有组织权限。

## 受保护查询遇到 401 怎么办

查询函数不应该把 401 当成普通空数据：

```ts
async function fetchTasks(projectId: string) {
  const { data, error } = await supabase
    .from("tasks")
    .select("id, title, status, version")
    .eq("project_id", projectId);

  if (error) {
    if (error.code === "PGRST301") {
      throw new Error("SESSION_EXPIRED");
    }
    throw error;
  }

  return data;
}
```

查询层抛出可识别的会话错误，页面再决定跳登录还是提示重试。不要在每个组件里分别判断 401，否则有的组件清缓存，有的组件只弹提示，界面状态会分裂。

TanStack Query 可以在全局错误处理里做一次统一判断：

```ts
const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => {
      if (error.message === "SESSION_EXPIRED") {
        void supabase.auth.refreshSession();
      }
    },
  }),
});
```

刷新成功不必手动重取，Query 会在下次挂载或重试时继续；刷新失败再清会话并跳登录。不要把 `refreshSession()` 放在渲染函数里，否则每次重渲染都可能发一次刷新请求。

## 多标签页共享会话

Supabase 客户端监听 localStorage 中的会话变化。一个标签页退出后，另一个标签页会收到 `SIGNED_OUT` 事件，`onAuthStateChange` 随之更新。页面应该在这个事件里清空 Query 缓存和用户相关的 Zustand 状态。

不要只监听 `SIGNED_IN`。用户切换账号时，旧账号的任务缓存仍然存在；下一次查询可能先显示旧数据，再被新数据替换。会话事件里同时处理登录、退出和 token 刷新，缓存才能跟身份一起切换。

如果应用自己缓存了用户资料，也要按用户 id 区分 queryKey。不要把“当前用户资料”放在一个固定 key 里，否则切换账号时会读到上一个人的名字和头像。

![Supabase 会话的生命周期](../assets/实战篇/ch-50/supabase-auth-concept.svg)

*图 50-1：登录得到会话，客户端持久化并刷新，路由读取用户，退出时清理。*

## 退出要清理三样东西

```ts
async function signOut() {
  await supabase.auth.signOut();
  queryClient.clear();
  useUiStore.getState().reset();
  navigate("/login", { replace: true });
}
```

会话、查询缓存和全局客户端状态要一起清理。只调用 `signOut()`，上一个用户的任务列表可能还在 Query 缓存里；下一个账号登录后，页面会短暂显示别人的数据。

如果使用持久化 store，还要清除与用户相关的 localStorage 键。不要把 token 手动复制到另一个 store，Supabase 客户端已经管理会话，复制只会制造两份不同步的凭证。

## 认证错误怎样分类

| 错误 | 用户看到什么 | 处理 |
| --- | --- | --- |
| 邮箱未确认 | 去邮箱完成确认 | 提供重发入口 |
| 密码错误 | 邮箱或密码不正确 | 保留邮箱，清空密码 |
| 会话过期 | 登录已过期 | 尝试刷新，失败再跳登录 |
| OAuth 回调失败 | 登录未完成 | 返回登录页并保留错误码 |
| 网络失败 | 检查网络后重试 | 不清空已输入内容 |

不要在每次 401 时无条件跳登录。先让 Supabase 客户端尝试刷新 token；刷新失败才结束会话。否则网络短暂抖动会把用户踢出正在编辑的页面。

## 开发环境的邮件与 OAuth

本地开发时，Supabase 默认邮件发送有限制。团队可以配置本地邮件服务器，或者使用测试邮箱服务查看确认邮件和重置邮件。不要在开发环境接真实用户邮箱，也不要关闭邮箱确认后忘记生产配置。

OAuth 回调地址要同时配置在 Supabase 控制台和 GitHub OAuth App 中。常见失败是本地地址配置了，预览域名没有加；或者协议从 HTTP 换成 HTTPS 后没有更新。回调失败时先看地址是否在允许列表，再看浏览器是否拦截了第三方 cookie。

开发时可以把 Supabase Auth 的调试日志打开，但不要在生产打印完整 token。日志里出现 access token、refresh token 和邮箱确认链接，都应该视为敏感信息处理。

## 不要从用户表读敏感字段

前端只需要当前用户的 id、邮箱和显示名称。`auth.users` 里还有加密后的密码、确认状态、最后登录时间等字段，不应该通过公开 API 暴露给其他用户。

建一个 `public.profiles` 表保存可展示资料，用用户 id 关联 `auth.users`。RLS 允许用户读取同一组织的成员资料，但只返回昵称、头像和职位。敏感字段留在 Auth schema，不进入业务查询。

如果确实需要在服务端读取邮箱做邀请匹配，放在 Edge Function 或数据库函数里，只返回“匹配/不匹配”的结果，不要把整行用户记录传给浏览器。

## 登录表单要能被键盘和读屏使用

邮箱和密码输入框必须有可见标签，不要只用 placeholder。错误信息用 `role="alert"` 或 `aria-live` 宣布，提交按钮在 pending 时显示“登录中”，而不是只换一个旋转图标。

密码显示切换按钮要有 `aria-pressed` 和明确的文本。表单提交失败后把焦点移到第一个错误字段，用户不需要重新寻找问题。OAuth 按钮说明会跳到第三方站点，避免用户在不知情时离开当前页面。

登录页也要处理“已经在登录”的状态。已登录用户打开 `/login` 时直接回到目标页，不要让他在一个永远提交成功的表单里困惑。

## 会话刷新失败不是世界末日

刷新 token 失败可能只是网络暂时不可用。页面可以先保留当前界面，提示“连接已中断”，等网络恢复后重试一次。只有服务端明确返回会话无效时，才清空缓存并跳登录。

如果用户正在编辑任务描述，直接跳登录会丢失输入。会话失效时先把草稿保存到本地，再跳转并在登录后恢复。草稿要按用户 id 区分，不能把上一个账号的内容带给下一个账号。

## 邮箱确认失败的重发入口

确认链接可能过期，也可能被邮件客户端提前打开。登录页要提供“重新发送确认邮件”，并限制发送频率。重发时仍然不透露邮箱是否存在，只显示统一提示。

确认成功后回到应用，客户端恢复会话并跳转目标页。如果用户已经在另一个标签页确认过，当前标签页可能仍然显示“等待确认”；监听认证事件后自动更新，避免用户反复刷新。

退出登录后，浏览器的后退按钮可能还能看到上一页的缓存快照。退出时清空查询缓存并跳转到登录页，登录页不要渲染任何组织数据；必要时监听 `pageshow`，在页面从缓存恢复时重新确认会话。

登录页本身也要清空上一名用户留下的错误信息和邮箱输入。

认证稳定后，下一章处理一个变体：不使用 Supabase Auth，而让 Better Auth 签发 JWT，再通过 Custom OIDC 让 Supabase 接受这枚 token。
