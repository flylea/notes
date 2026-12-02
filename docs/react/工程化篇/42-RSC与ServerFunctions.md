<!-- status: verified -->

# RSC 与 Server Functions：客户端和服务端边界

一个任务列表组件直接导入数据库客户端：

```tsx
"use client";

import { db } from "../lib/db";

export function TaskList() {
  const tasks = db.task.findMany();
  return <ul>{tasks.map((task) => <li key={task.id}>{task.title}</li>)}</ul>;
}
```

这会把数据库访问代码打进浏览器包，连接串和查询逻辑暴露给用户。浏览器也没有数据库驱动所需的网络权限。

React Server Components（RSC）允许一部分组件只在服务端运行。它们可以直接读数据库、文件系统和密钥，渲染结果再发送给浏览器。客户端组件负责交互，两者通过明确的边界组合。

## 服务端组件默认不送 JS

在支持 RSC 的框架里，页面组件默认就是服务端组件：

```tsx
import { db } from "@/lib/db";

export default async function TaskPage() {
  const tasks = await db.task.findMany({
    orderBy: { createdAt: "desc" },
  });

  return (
    <main>
      <h1>任务</h1>
      <TaskList tasks={tasks} />
    </main>
  );
}
```

服务端组件可以是 `async`，可以直接 `await` 数据。它不能使用 `useState`、`useEffect`、事件处理函数和浏览器 API，因为这些能力需要客户端运行时。

服务端组件的代码不会作为组件包发送到浏览器。它生成的是可序列化的渲染结果，浏览器只接收最终结构和少量客户端组件代码。

## 客户端组件用 use client 标记

需要点击、输入和本地状态的部分，在文件顶部加 `"use client"`：

```tsx
"use client";

import { useState } from "react";

export function TaskFilter({ initialFilter }: { initialFilter: string }) {
  const [filter, setFilter] = useState(initialFilter);

  return (
    <select value={filter} onChange={(event) => setFilter(event.target.value)}>
      <option value="all">全部</option>
      <option value="active">进行中</option>
      <option value="done">已完成</option>
    </select>
  );
}
```

`"use client"` 是模块边界，不是单个组件的标记。这个文件导入的其他模块也会进入客户端包。不要在一个文件里混放数据库访问和客户端交互，否则整个模块都可能被送进浏览器。

客户端组件可以接收服务端组件传来的 props，但 props 必须可序列化。普通对象、数组、字符串、数字、布尔值、`null`、`Date`、`Map`、`Set` 和 JSX 通常可以传递；函数、类实例和数据库连接不行。Server Function 是例外，它可以作为 action 传给客户端。

![服务端组件与客户端组件的边界](../assets/工程化篇/ch-42/rsc-server-functions-concept.svg)

*图 42-1：服务端读数据并渲染静态结构，客户端只接管需要交互的部分。*

## Server Functions 处理写入

```tsx
"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";

export async function createTask(formData: FormData) {
  const user = await requireUser();
  const title = String(formData.get("title") ?? "").trim();

  if (!title) throw new Error("任务名称不能为空");

  await db.task.create({
    data: { title, ownerId: user.id },
  });

  revalidatePath("/tasks");
}
```

带 `"use server"` 的函数可以被客户端组件调用。客户端看到的是一次网络请求，参数和返回值都要经过序列化。函数在服务端执行，可以访问数据库和密钥。

服务端函数必须在服务端验证权限。客户端传来的 `ownerId`、`role` 和 `isAdmin` 都可以被篡改，不能作为安全依据。当前用户从会话读取，输入用 schema 校验，数据库再用 RLS 或权限约束兜底。

## 在表单里直接调用

```tsx
import { createTask } from "./actions";

export function TaskCreateForm() {
  return (
    <form action={createTask}>
      <label htmlFor="title">任务名称</label>
      <input id="title" name="title" required />
      <button type="submit">创建</button>
    </form>
  );
}
```

`<form action>` 可以直接接收 Server Function。没有 JavaScript 时，表单仍然能提交到服务端；有 JavaScript 时，React 会增强提交体验。这比只绑定 `onSubmit` 更稳健。

## 跨边界的数据必须可序列化

服务端组件可以把数据作为 props 传给客户端组件，但传过去的是序列化后的结果，不是服务端对象本身：

```tsx
// 服务端组件
<TaskFilter
  initialFilter={filter}
  owners={owners.map((owner) => ({
    id: owner.id,
    name: owner.name,
  }))}
/>
```

只传客户端真正需要的字段。数据库整行、密码哈希、内部权限字段和连接对象都不应该出现在 props 里。`Date`、`Map`、`Set` 和 JSX 通常可以序列化，函数、类实例和 Symbol 不行。

服务端组件不能把事件处理函数传给客户端组件。事件处理函数属于浏览器运行时，必须在 `"use client"` 模块里定义。需要把“点击后执行什么”交出去时，传 Server Function 或可序列化的动作标识，让客户端组件自己绑定事件。

这个边界也影响调试。浏览器 DevTools 里看不到服务端组件的 props 和源码，只能看到最终渲染结果和客户端组件状态。排查数据问题时，先在服务端加日志或断点，不要只在浏览器里找。

## Server Function 的错误要可区分

Server Function 抛出的错误会经过网络返回，客户端拿到的通常不是原始堆栈。可预期的业务错误应该返回结构化结果，而不是全部抛异常：

```tsx
"use server";

type ActionResult =
  | { ok: true }
  | { ok: false; message: string; field?: "title" | "dueDate" };

export async function createTask(input: {
  title: string;
}): Promise<ActionResult> {
  const user = await requireUser();
  const title = input.title.trim();

  if (!title) {
    return { ok: false, message: "请输入任务名称", field: "title" };
  }

  await db.task.create({
    data: { title, ownerId: user.id },
  });

  revalidatePath("/tasks");
  return { ok: true };
}
```

客户端可以根据 `field` 把错误放到对应输入框附近。数据库不可用、网络中断这类意外仍然可以抛错，由错误边界或全局监听接住。

不要把数据库错误原文直接返回给客户端。它可能包含表名、SQL 片段或内部 id。对外返回稳定的错误码和用户能理解的文案，详细信息写入服务端日志。

## 服务端组件也会被缓存

服务端组件的渲染结果可能被框架缓存，尤其是没有读取 cookie、header 或用户数据的页面。读取当前用户会让页面变成动态渲染，但这不等于自动安全：共享缓存仍然可能把 A 用户的结果发给 B 用户。

需要按用户区分时，缓存键要包含用户或租户标识，或者显式禁用共享缓存。公开的市场页可以长期缓存，登录后的任务页通常按请求渲染。不要因为“服务端组件不送 JS”就忽略数据隔离。

`"use server"` 文件里的每个导出都会被当成可调用端点。不要把内部 helper 也导出，否则客户端可能直接调用本不该公开的函数。只导出真正需要从客户端触发的动作，其余函数保持模块私有。

Server Function 的参数是网络输入，TypeScript 类型不会在运行时校验。用 schema 检查字段、长度和格式，再检查当前用户对目标资源的权限。前端隐藏按钮只是体验优化，不能替代服务端鉴权。

## RSC 不等于 SSR

SSR 是把整个 React 树在服务端渲染成 HTML，然后在浏览器 hydration。RSC 是把组件树拆成服务端部分和客户端部分，服务端组件的代码不必送到浏览器。

SSR 解决首屏 HTML 和 hydration；RSC 解决数据访问位置和客户端包体积。一个应用可以同时使用两者，也可以只用 SSR 不用 RSC。

## 不要把服务端组件当接口层

服务端组件适合页面级数据读取和静态结构渲染。频繁的客户端交互、分页加载和乐观更新，仍然需要客户端数据层或 Server Function。

每次交互都重新渲染整个服务端页面，会让网络往返变成瓶颈。把可交互区域拆成客户端组件，让服务端只提供初始数据和写入动作，边界会更清楚。

## 缓存要显式

服务端数据读取可能被框架缓存，也可能每次请求都执行。具体行为取决于框架版本和配置。不要把“刚好是最新”当成默认，读操作要写明缓存策略，写操作完成后用 `revalidatePath` 或标签失效。

## 用 server-only 防止误导入

数据库客户端和密钥读取模块可以在文件顶部加入：

```ts
import "server-only";
```

一旦客户端组件或浏览器包导入这个模块，构建会直接失败。它比依赖开发者记住“这个文件不能进客户端”更可靠。

`server-only` 不能替代权限检查，它只防止模块被打进错误的 bundle。真正的数据访问仍然要在每个 Server Function 和服务端组件里校验当前用户和输入。

服务端组件过多地串行 `await` 会增加首屏等待。互不依赖的查询可以并行，慢模块用 Suspense 分段流式输出。不要为了让一个页面“只有一个请求”而把无关数据硬塞进同一层。

Server Function 的参数来自网络，类型声明不能当作校验。对 `formData` 的每个字段做长度、格式和权限检查，再把可信值传给数据库。错误信息不要回传 SQL、堆栈或内部表名。

敏感数据不能进入共享缓存。用户相关的任务列表要按用户区分缓存键，或者禁用缓存。下一章把这些能力放进 Next.js App Router 的目录约定。
