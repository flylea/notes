<!-- status: verified -->

# Suspense、lazy 与 Error Boundary

报表页面包含图表库，首次打开时主包很大。把所有页面静态导入：

```tsx
import { ReportsPage } from "./reports-page";
```

即使用户只访问任务列表，浏览器也要下载报表代码。页面首屏变慢，但用户可能永远不打开报表。

代码分割把不急着用的模块拆成独立文件，等到需要时再下载。`lazy` 负责延迟加载组件，`Suspense` 负责显示等待界面，Error Boundary 负责接住加载或渲染失败。

## 用 lazy 延迟加载页面

```tsx
import { lazy, Suspense } from "react";

const ReportsPage = lazy(() => import("./reports-page"));

function ReportsRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ReportsPage />
    </Suspense>
  );
}
```

`import("./reports-page")` 返回 Promise，模块加载完成后解析出组件。被加载模块必须有默认导出，或者用 `.then` 转成默认导出。

不要把每个按钮都包一层 lazy。拆分粒度应该对应真实访问边界：路由页面、重量级图表、编辑器、只在弹窗里出现的复杂表单。拆得太碎会增加请求数和等待次数。

## Suspense 是等待边界

Suspense 的 fallback 会显示到子树准备好为止。它不只服务 lazy，也能接住 `use(promise)` 读取的异步数据，以及支持 Suspense 的数据层。

```tsx
function TaskDetail({ taskPromise }: { taskPromise: Promise<Task> }) {
  const task = use(taskPromise);
  return <h1>{task.title}</h1>;
}

function TaskDetailRoute({ taskPromise }: { taskPromise: Promise<Task> }) {
  return (
    <Suspense fallback={<p>正在读取任务...</p>}>
      <TaskDetail taskPromise={taskPromise} />
    </Suspense>
  );
}
```

Promise 应该在稳定位置创建，不能每次渲染都新建。否则组件每次重渲染都会得到新的 Promise，Suspense 永远等不到同一个结果。

fallback 要和最终布局接近。整页突然变成一句“加载中”，内容出现后布局大幅跳动，体验比保留骨架更差。列表页可以用行骨架，详情页可以保留标题和侧栏。

![加载失败与渲染失败需要不同边界](../assets/工程化篇/ch-33/suspense-lazy-error-boundary-concept.svg)

*图 33-1：Suspense 处理等待，Error Boundary 处理抛错，两者不能互相替代。*

## Error Boundary 接住渲染错误

React 目前仍需要类组件定义错误边界：

```tsx
import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode; fallback: ReactNode };
type State = { failed: boolean };

class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("页面渲染失败", error, info.componentStack);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
```

错误边界能接住子树在渲染、生命周期和构造函数中抛出的错误。它不能接住事件处理函数里的错误，也不能接住 `setTimeout`、Promise 回调里的错误。那些位置需要 `try/catch` 或全局错误监听。

错误边界一旦进入失败状态，子树会停止渲染。用户点击“重试”时，需要重置边界状态。常见做法是给边界一个变化的 key：

```tsx
<ErrorBoundary key={taskId} fallback={<TaskLoadError />}>
  <TaskDetail taskId={taskId} />
</ErrorBoundary>
```

切换到另一个任务时，key 变化会创建新的边界，旧错误不会一直挡住新页面。

## 命名导出要转成默认导出

`lazy` 期望 Promise 解析出一个带 `default` 的模块。页面使用命名导出时，需要显式转换：

```tsx
const ReportsPage = lazy(() =>
  import("./reports-page").then((module) => ({
    default: module.ReportsPage,
  })),
);
```

直接写 `lazy(() => import("./reports-page"))`，而模块只有 `export function ReportsPage`，运行时会提示组件类型无效。不是加载失败，而是 `lazy` 拿到的是整个模块对象，不是组件。

团队可以约定页面文件使用默认导出，减少这层转换；组件库则更适合命名导出，方便按需引入。约定要统一，不要让同一目录一半默认导出一半命名导出。

## Suspense 和 TanStack Query 一起用

Query 可以把加载状态交给 Suspense：

```tsx
import { useSuspenseQuery } from "@tanstack/react-query";

function TaskDetail({ taskId }: { taskId: string }) {
  const { data: task } = useSuspenseQuery(taskDetailQuery(taskId));
  return <h1>{task.title}</h1>;
}

function TaskRoute({ taskId }: { taskId: string }) {
  return (
    <Suspense fallback={<TaskDetailSkeleton />}>
      <TaskDetail taskId={taskId} />
    </Suspense>
  );
}
```

`useSuspenseQuery` 在数据准备好之前会挂起，组件里不再写 `isPending` 分支。错误仍然需要错误边界接住，或者用 Query 的 `throwOnError` 配合边界。

不要让 Suspense 的 fallback 覆盖整个应用。把边界放在详情卡片、图表或列表区域，导航和外层布局保持可见。用户等待局部数据时，仍然可以切换页面。

## 错误边界接不住哪些错误

错误边界只处理渲染阶段和提交阶段的错误，不处理：

- `onClick` 里抛出的异常。
- `setTimeout`、Promise 回调里的异常。
- 服务端渲染时的异步错误（取决于框架）。
- 静态资源 404。

事件处理函数里的错误要自己 `try/catch`，或者在全局 `window.error` / `unhandledrejection` 里兜底。异步请求失败优先转换成数据层的错误状态，交给页面显示，不要直接让 Promise 拒绝到无人处理。

错误边界也不应该用来控制正常业务分支。用户输入错误、权限不足、任务不存在都是可预期状态，用条件渲染和错误页处理。错误边界留给“这个子树无法继续渲染”的异常。

## 边界放在哪一层

边界放得太高，一个图表失败会让整个应用变成错误页；放得太低，每个组件都要重复提示。实用分层是：

- 根边界接住无法恢复的应用级错误。
- 路由边界接住页面加载和渲染失败。
- 局部边界接住图表、编辑器等可独立失败的模块。

React Router 的 `errorElement` 已经能接住路由级错误。页面里再包一层边界，通常用于保留导航和侧栏，只替换失败的内容区。

## 重试不等于重新渲染

错误边界重置后，如果数据仍失败，会再次显示错误。重试按钮应该重新发起请求或重新导航，而不只是把 `failed` 改回 false。

```tsx
function RetryButton({ onRetry }: { onRetry: () => void }) {
  return (
    <button type="button" onClick={onRetry}>
      重新加载
    </button>
  );
}
```

`onRetry` 可以调用 `refetch()`、`navigate(0)` 或重新创建 Promise。错误提示要说明发生了什么，并给出下一步，而不是只显示技术堆栈。

## 加载失败和空数据不是一回事

请求成功但没有任务，应该显示空状态；请求失败才显示错误；请求还没完成才显示加载。三者混成一个 `data.length === 0` 分支，会让用户误以为数据为空。

```tsx
if (isPending) return <ListSkeleton />;
if (isError) return <LoadError onRetry={refetch} />;
if (data.length === 0) return <EmptyTasks />;
return <TaskList tasks={data} />;
```

## 预加载要克制

页面模块可以提前下载，减少点击后的等待：

```tsx
function ReportsLink() {
  return (
    <Link
      to="/reports"
      onMouseEnter={() => {
        void import("./reports-page");
      }}
    >
      报表
    </Link>
  );
}
```

悬停时只下载模块，不执行页面渲染。真正进入路由时，`lazy` 可以直接使用已经缓存的模块。移动端没有 hover，首次点击仍然要加载，所以 fallback 不能省略。

预加载所有路由会抵消代码分割。只预加载用户很可能进入、体积又较大的页面，例如当前列表的详情和下一步向导。用 Network 面板确认预加载没有和首屏关键资源抢带宽。

Suspense 边界也不要包住整个应用。一个图表等待数据时，如果根 Suspense 接管，整个页面都会变成 fallback。把边界放到图表卡片附近，标题、导航和其他内容可以继续显示。

fallback 要有可访问状态。一个只有旋转图标的区域，屏幕阅读器用户不知道正在发生什么。可以加 `role="status"` 和“正在加载报表”的文字，并在内容出现后移除，避免重复朗读。

lazy 加载失败也可以重试。网络断开时，模块下载失败会抛出错误，错误边界可以显示“重新加载”按钮。重试时重新执行 `import()`，不要只重置一个布尔值，否则模块仍然是失败状态。

顺序很重要：先判断等待，再判断失败，最后才判断空数组。下一章处理另一种“慢”：计算或渲染很重时，怎样让输入框先响应。
