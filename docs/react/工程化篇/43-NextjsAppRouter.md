<!-- status: verified -->

# Next.js 16 App Router 与 React 19.3

只用 Vite 搭建多页应用时，路由、SSR、数据加载和构建配置都要自己组合。Next.js 提供一套约定：文件放在 `app/` 下，目录结构就是路由，服务端组件默认生效。

App Router 的核心不是“页面文件放在哪里”，而是每一层都可以提供布局、加载状态、错误处理和页面内容。

## 目录就是路由

```text
app/
├── layout.tsx
├── page.tsx
├── tasks/
│   ├── page.tsx
│   ├── loading.tsx
│   └── [taskId]/
│       ├── page.tsx
│       └── error.tsx
└── api/
    └── tasks/
        └── route.ts
```

`app/page.tsx` 对应 `/`，`app/tasks/page.tsx` 对应 `/tasks`，`app/tasks/[taskId]/page.tsx` 对应 `/tasks/t-42`。目录层级天然形成嵌套路由。

## 根布局提供 html 和 body

```tsx
import type { ReactNode } from "react";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-dvh bg-surface text-ink">
        <header className="border-b">
          <nav className="mx-auto max-w-5xl p-4">任务协作</nav>
        </header>
        <main className="mx-auto max-w-5xl p-6">{children}</main>
      </body>
    </html>
  );
}
```

根布局必须包含 `<html>` 和 `<body>`，并且在导航时保持挂载。页面切换只替换 `children`，导航和全局样式不会重新创建。

## 服务端页面读取参数

Next.js 16 中，动态路由的 `params` 是 Promise：

```tsx
type TaskPageProps = {
  params: Promise<{ taskId: string }>;
};

export default async function TaskPage({ params }: TaskPageProps) {
  const { taskId } = await params;
  const task = await getTask(taskId);

  if (!task) notFound();

  return (
    <article>
      <h1>{task.title}</h1>
      <p>{task.description}</p>
    </article>
  );
}
```

页面默认是服务端组件，可以直接查询数据库。`notFound()` 会交给最近的 `not-found.tsx`，不要自己返回一个空白页。

`searchParams` 同样是 Promise。分页和筛选条件从 URL 读取，服务端页面根据参数请求数据，刷新和分享链接都能保持结果。

![App Router 的布局、页面与状态文件](../assets/工程化篇/ch-43/nextjs-app-router-concept.svg)

*图 43-1：布局包住页面，loading 和 error 在路由段内接管等待与失败。*

## loading 和 error 是路由段能力

```tsx
export default function Loading() {
  return <p>正在加载任务...</p>;
}
```

```tsx
"use client";

export default function TaskError({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <section role="alert">
      <h2>任务加载失败</h2>
      <p>{error.message}</p>
      <button type="button" onClick={reset}>
        重试
      </button>
    </section>
  );
}
```

`error.tsx` 必须是客户端组件，因为它需要 `reset` 交互。它只接住这个路由段及子段的错误，不会接住根布局自身的错误。根布局错误需要更外层的 `global-error.tsx`。

`loading.tsx` 在服务端数据准备期间显示，和 React `Suspense` 的 fallback 类似。它不是所有请求的通用加载状态，客户端查询仍然使用自己的 `isPending`。

## 导航使用 Link

```tsx
import Link from "next/link";

<Link href={`/tasks/${task.id}`}>{task.title}</Link>
```

`Link` 会预取可见链接，客户端切换路由。需要编程式导航时使用 `useRouter`，但优先让用户通过链接改变位置，链接可被新标签页打开，也更符合浏览器行为。

## Route Handler 提供 HTTP 接口

```ts
import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET() {
  const tasks = await db.task.findMany();
  return NextResponse.json({ tasks });
}
```

`route.ts` 适合第三方回调、Webhook 和客户端需要直接请求的接口。页面数据优先在服务端组件读取，不要为了“统一”把所有查询都绕成 HTTP 请求。

## 缓存策略要写清楚

Next.js 的缓存行为会随版本和配置变化。读请求要明确是每次请求、按时间失效还是按标签失效；写请求完成后调用 `revalidatePath` 或 `revalidateTag`。

```ts
import { revalidatePath } from "next/cache";

export async function updateTask() {
  await saveTask();
  revalidatePath("/tasks");
}
```

不要在不了解默认行为的情况下假设数据一定最新。上线前用真实请求确认：页面首次打开、刷新、另一个用户写入后，各自看到什么。

## 客户端组件尽量下沉

整个页面加 `"use client"` 会把页面依赖全部送进浏览器。把交互收进按钮、筛选器和表单，让外层页面保持服务端组件，客户端包更小，数据读取也更靠近数据库。

## metadata 和布局组合

页面可以导出静态 metadata：

```tsx
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "任务列表",
  description: "查看并管理当前项目的任务",
};
```

动态详情页可以用 `generateMetadata` 根据任务读取标题。metadata 在服务端生成，不要把用户隐私写进标题或描述，也不要依赖浏览器状态。

同一层只能有一个 `page.tsx`，但可以有多个布局和路由组。`(workspace)` 这样的括号目录只影响组织，不出现在 URL 中。路由组适合给不同区域套不同侧栏，但不要为了目录好看随意嵌套。

## Route Handler 和 Server Action 怎样选

页面数据读取优先放在服务端组件里，直接调用查询函数。表单写入可以用 Server Action，享受渐进增强和内置提交状态。

Route Handler 更适合外部系统调用：Webhook、第三方回调、公开 API、文件下载。它返回标准 HTTP 响应，不参与 React 的渲染树。

## 静态参数要在构建时列出来

内容页面需要预生成时，用 `generateStaticParams` 返回动态段：

```tsx
export async function generateStaticParams() {
  const projects = await db.project.findMany({
    select: { slug: true },
  });

  return projects.map((project) => ({ slug: project.slug }));
}
```

构建时会为每个 `slug` 生成对应页面。新增项目后，需要重新构建或使用增量再生成策略，否则新页面可能直到下次发布才出现。

不要为数量巨大、频繁变化的资源生成静态参数。任务详情、用户设置这类按请求变化的数据，更适合动态渲染。先确认页面是否真的可以公开缓存，再决定静态化。

## 用 Suspense 分段流式输出

页面里某个区域很慢时，不要让它阻塞整个页面：

```tsx
import { Suspense } from "react";

export default function TaskPage() {
  return (
    <main>
      <h1>任务</h1>
      <Suspense fallback={<p>正在加载统计...</p>}>
        <TaskStats />
      </Suspense>
      <TaskList />
    </main>
  );
}
```

`TaskStats` 是 async 服务端组件时，外层标题和任务列表可以先发送，统计区域完成后再补。用户不会因为一个慢查询看到整页空白。

Suspense 边界不要包住整个页面。包得太大，fallback 会覆盖导航和标题，流式的收益消失。把边界放在独立数据块周围，并让 fallback 的尺寸接近最终内容，减少布局跳动。

多个互不依赖的服务端查询可以并行：

```tsx
const [task, comments] = await Promise.all([
  getTask(taskId),
  getComments(taskId),
]);
```

串行 `await` 会让总耗时相加。只有后一个查询需要前一个结果时才串行，例如先查任务再根据任务的项目 id 查权限。

## 缓存失效要带标签

`revalidatePath` 适合按路径失效，`revalidateTag` 适合按数据标签失效：

```tsx
import { revalidateTag } from "next/cache";

await db.task.update({ where: { id }, data: { title } });
revalidateTag(`task:${id}`);
revalidateTag("task-list");
```

读取数据时给 `fetch` 或缓存函数打上相同标签：

```tsx
const task = await fetch(`${API_URL}/tasks/${id}`, {
  next: { tags: [`task:${id}`, "task-list"] },
});
```

标签名要能表达数据依赖，不要全部用 `"data"`。失效范围过大会让所有页面同时重算，过小又会让部分页面残留旧数据。写操作完成后，至少让详情和列表都失效。

## 路由组只影响布局

`(workspace)` 和 `(marketing)` 这样的括号目录不会出现在 URL 里。它们适合给不同区域提供不同侧栏、导航和权限布局：

```text
app/
├── (marketing)/
│   ├── layout.tsx
│   └── pricing/page.tsx
└── (workspace)/
    ├── layout.tsx
    └── tasks/page.tsx
```

`/pricing` 和 `/tasks` 仍然是顶层路径。路由组不是权限边界，布局里的隐藏菜单不能阻止用户直接访问 URL。权限要在服务端页面、Server Function 或数据层检查。

同一路径不能同时出现在两个路由组里，否则构建会报冲突。规划路由组时先画清楚 URL，不要先建目录再猜最终路径。

## notFound 和 redirect 也是控制流

服务端页面找不到资源时调用 `notFound()`，它会进入最近的 `not-found.tsx`。不要在页面里返回 `null` 假装没有数据，用户需要知道是地址错了还是任务被删除了。

```tsx
const task = await getTask(taskId);
if (!task) notFound();
```

提交成功后可以用 `redirect("/tasks")` 导航。`redirect` 通过抛出特殊信号实现，外层不要用宽泛的 `try/catch` 把它当成异常吞掉。确实需要捕获时，要识别框架的导航错误并重新抛出。

`not-found.tsx` 也可以放在具体路由段，显示更贴近场景的文案。根级 404 用于未知地址，任务详情 404 可以说“任务不存在或已被删除”。

动态 metadata 可以读取同一份服务端数据：

```tsx
export async function generateMetadata({ params }: TaskPageProps) {
  const { taskId } = await params;
  const task = await getTask(taskId);
  return { title: task ? `${task.title} · 任务` : "任务不存在" };
}
```

metadata 生成失败不应该让整页崩溃，缺失时使用默认标题。不要在 metadata 里返回用户邮箱、内部 id 或未公开的项目名。

路由组可以让不同区域共享布局，同时保持 URL 干净。例如 `(marketing)` 和 `(workspace)` 各自有根布局，但路径仍然是 `/pricing` 和 `/tasks`。路由组内部的布局必须包含 `<html>` 和 `<body>` 时，要确认根布局没有被重复嵌套。

不要为了统一把所有操作都做成 API，再由客户端 fetch。每多一层接口，就多一份鉴权、错误映射和缓存配置。下一章处理错误和可观测性：不是所有错误都能被边界接住，线上还需要知道发生了什么。
