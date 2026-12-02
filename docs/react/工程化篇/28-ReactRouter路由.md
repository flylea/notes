<!-- status: verified -->

# React Router 8：路由表、嵌套路由与页面跳转

任务应用增加详情页后，常见写法是用一个 `selectedId` 控制显示：

```tsx
const [selectedId, setSelectedId] = useState<string | null>(null);

return selectedId ? <TaskDetail id={selectedId} /> : <TaskList />;
```

页面能切换，但刷新后详情消失，链接无法分享，浏览器后退也不会回到上一个任务。URL 没有记录当前位置，路由状态只活在内存里。

路由的本质是把 URL 映射成组件树。URL 是用户可复制、可收藏、可前进后退的位置，组件只是这个位置对应的界面。

## 安装与路由表

```bash
pnpm add react-router@8.5.3
```

React Router 8 统一从 `react-router` 导入，不再使用 `react-router-dom`：

```tsx
import { createBrowserRouter, RouterProvider } from "react-router";

const router = createBrowserRouter([
  {
    path: "/",
    Component: AppLayout,
    children: [
      { index: true, Component: DashboardPage },
      { path: "tasks", Component: TaskListPage },
      { path: "tasks/:taskId", Component: TaskDetailPage },
      { path: "*", Component: NotFoundPage },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
```

`createBrowserRouter` 创建数据路由，路由表描述每个 URL 对应哪个组件。`RouterProvider` 把路由交给 React 渲染。`index: true` 表示父路径的默认子页面，访问 `/` 时显示仪表盘。

`path: "tasks/:taskId"` 里的冒号表示动态段。访问 `/tasks/t-42` 时，`taskId` 的值是 `t-42`，页面可以用 `useParams()` 读取。

## 嵌套路由与 Outlet

`AppLayout` 是父路由。它需要给子路由留出位置：

```tsx
import { NavLink, Outlet } from "react-router";

function AppLayout() {
  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="border-b bg-white">
        <nav className="mx-auto flex max-w-5xl gap-4 p-4">
          <NavLink to="/">概览</NavLink>
          <NavLink to="/tasks">任务</NavLink>
          <NavLink to="/settings">设置</NavLink>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl p-6">
        <Outlet />
      </main>
    </div>
  );
}
```

导航和页面外框只渲染一次，子路由在 `<Outlet />` 位置切换。访问 `/tasks` 时，`AppLayout` 包住 `TaskListPage`；访问 `/tasks/t-42` 时，同一个布局包住详情页。

嵌套路由的好处不是少写代码，而是布局和页面生命周期分开。切换子页面时，导航栏不会重新挂载，滚动位置、菜单状态和全局 Provider 也能保持。

如果某个父级只负责布局、不占用 URL 段，可以用无路径路由：

```tsx
{
  Component: AppLayout,
  children: [
    { path: "/", Component: DashboardPage },
    { path: "/tasks", Component: TaskListPage },
  ],
}
```

没有 `path` 的路由只参与组件嵌套，不改变 URL。适合统一外壳、权限包装和多层布局。不要为了共享一个 `div` 就写无路径路由，先确认布局是否真的需要在多个页面之间保持挂载。

![布局、子路由与 URL 参数的对应关系](../assets/工程化篇/ch-28/react-router-basics-concept.svg)

*图 28-1：父路由提供持久布局，子路由占住 Outlet，动态段从 URL 进入页面。*

## 链接不要写成普通 a 标签

站内跳转使用 `Link` 或 `NavLink`：

```tsx
import { Link, NavLink } from "react-router";

<Link to={`/tasks/${task.id}`}>{task.title}</Link>

<NavLink
  to="/tasks"
  className={({ isActive }) => (isActive ? "font-semibold" : "")}
>
  任务
</NavLink>
```

`Link` 会阻止浏览器整页刷新，让路由在客户端切换。普通 `<a href>` 也能工作，但会重新请求 HTML、重新加载脚本，应用状态全部丢失。

站外链接仍然使用 `<a>`。不要给所有链接都套 `Link`，只有应用内部路由才需要客户端导航。

## 编程式跳转

提交表单后需要跳转时，用 `useNavigate`：

```tsx
import { useNavigate } from "react-router";

function TaskCreatePage() {
  const navigate = useNavigate();

  async function handleCreate(input: NewTask) {
    const task = await createTask(input);
    navigate(`/tasks/${task.id}`);
  }
}
```

`navigate(-1)` 返回上一页，`navigate("/tasks", { replace: true })` 替换当前历史记录。登录后跳回原页面时，常用 `replace` 避免用户按后退又回到登录页。

渲染期间不要调用 `navigate`。它应该发生在事件、Effect 或 loader 中。渲染函数只计算界面，导航是外部动作。

导航后是否保留滚动位置，也要按场景决定。进入新页面通常回到顶部，返回列表则希望恢复原来的位置。React Router 提供 `<ScrollRestoration />`，可以放在根布局里：

```tsx
import { ScrollRestoration } from "react-router";

function AppLayout() {
  return (
    <>
      <Outlet />
      <ScrollRestoration />
    </>
  );
}
```

它会按 location key 保存和恢复滚动位置。列表数据是异步加载时，恢复时机可能与内容高度不匹配，需要等列表渲染后再滚动。先使用默认能力，确认不满足再手写。

## 查询参数也是 URL 状态

筛选和分页应该放进 URL，而不是只存在组件 state：

```tsx
import { useSearchParams } from "react-router";

function TaskListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = searchParams.get("filter") ?? "all";

  function changeFilter(next: string) {
    setSearchParams({ filter: next });
  }
}
```

刷新页面、分享链接和后退时，筛选条件都能恢复。组件 state 适合临时展开、输入草稿和 hover；会影响“用户看到哪一屏数据”的值，优先放进 URL。

## 路由表要和功能目录对齐

路由表是应用入口，不需要知道任务功能的内部实现。它可以只引用功能公开页面：

```tsx
import { TaskListPage } from "../features/tasks";
import { TaskDetailPage } from "../features/tasks";
```

任务功能内部如何拆组件、怎样请求数据，由功能目录决定。路由表只负责 URL、布局和页面组合。

页面体积较大时，可以在路由层做代码分割：

```tsx
import { lazy } from "react";

const ReportsPage = lazy(() => import("../features/reports/reports-page"));

{
  path: "reports",
  Component: ReportsPage,
}
```

React Router 会配合 React 的 Suspense 显示等待界面。路由级懒加载适合报表、设置和编辑器这类不一定访问的页面，不要把每个小组件都拆成单独请求。第 33 章会展开 Suspense 和错误边界。

路由懒加载的 `import()` 路径必须是静态字符串，构建工具才能分析。用变量拼接路径，打包时无法确定要拆哪个文件，最终可能把整个目录打进主包。

## 路由参数要校验

`useParams()` 返回的是字符串，缺失时可能是 `undefined`。详情页不能直接假设 `taskId` 一定存在：

```tsx
import { useParams } from "react-router";

function TaskDetailPage() {
  const { taskId } = useParams();

  if (!taskId) {
    return <p>缺少任务编号。</p>;
  }

  return <TaskDetail taskId={taskId} />;
}
```

URL 是用户可编辑的输入。`/tasks/abc` 可能对应不存在的任务，`/tasks/../../admin` 也可能被用户手动输入。路由匹配只保证形状，不保证数据存在。权限和存在性仍然由 loader 或服务端检查。

## 404 和滚动恢复

通配路由应该放在最后：

```tsx
{ path: "*", Component: NotFoundPage }
```

它会接住没有匹配的 URL，但要放在具体路由之后。路由表按顺序匹配，通配符提前会把所有页面都吃掉。

浏览器前进后退时，滚动位置默认由浏览器恢复。列表页滚动到中间后进入详情，再返回时，React Router 可能保留组件状态但滚动位置不对。需要精细控制时，可以在布局里监听 `useLocation()`，按 pathname 保存和恢复滚动位置。先确认默认行为是否已经满足，不要为每个页面手写一套滚动逻辑。

`NavLink` 默认按前缀匹配，`/tasks` 在 `/tasks/t-42` 下也会显示为激活。只希望在精确路径激活时加 `end`：

```tsx
<NavLink to="/tasks" end>
  任务
</NavLink>
```

导航栏的“概览”链接通常需要 `end`，否则访问任何子页面时它都可能保持高亮。侧栏的分组链接是否要高亮，取决于它代表的是分组还是具体页面。

## 相对路径和绝对路径

嵌套路由里的 `to="edit"` 是相对当前路由解析，`to="/tasks/edit"` 从根路径解析。详情页的编辑链接使用相对路径更稳，路由前缀变化时不需要逐处修改。导航栏等全局入口使用绝对路径，避免在深层页面里解析到意外位置。

`index` 路由只表示父路径的默认子页面，不是“首页”的固定写法。`/tasks` 可以有 index 页面，`/settings` 也可以有。把 index 当成只能出现一次，会在嵌套布局里写出错误路径。

路由应该围绕用户可理解的位置设计，而不是照搬组件树。一个页面里同时有列表和详情，也可以拆成 `/tasks` 与 `/tasks/:id`，让链接和后退行为符合浏览器习惯。

登录和权限页面也应该是真实路由，而不是弹窗里的临时状态。这样未登录用户可以收到可分享的登录地址，登录后还能回到原位置。

下一章把数据加载接到路由上：页面渲染前先取数据，失败时由路由错误页接住。
