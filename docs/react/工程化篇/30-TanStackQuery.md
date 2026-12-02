<!-- status: verified -->

# TanStack Query：服务端数据、缓存与失效

任务列表加载成功后，又在另一个页面被请求一次：

```tsx
function TaskListPage() {
  const [tasks, setTasks] = useState<Task[]>([]);

  useEffect(() => {
    fetch("/api/tasks")
      .then((response) => response.json())
      .then(setTasks);
  }, []);
}
```

从概览页切到任务页，同一份任务重新请求；返回概览再切回来，又请求一次。加载状态、失败重试和缓存都要每个页面自己实现。

服务端数据不是组件私有状态。它来自外部系统，多个页面共享同一份副本，还需要在写入后失效。TanStack Query 专门管理这类数据。

## 建立 QueryClient

```bash
pnpm add @tanstack/react-query@5.108.4
```

```tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: 1,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
```

`staleTime` 表示数据在多久内算新鲜。新鲜期内再次挂载，Query 直接使用缓存，不发请求。`gcTime` 表示没有组件使用这份缓存后，多久从内存删除。把两者混为一谈，会出现“数据明明缓存了却一直重新请求”或“过期数据长期占内存”。

`retry: 1` 表示失败后最多重试一次。所有请求都重试三次会让错误页出现得很慢，尤其遇到 401、403、404 这类不该重试的状态。

## queryKey 是缓存身份

```tsx
export const taskKeys = {
  all: ["tasks"] as const,
  list: (filter: string) => [...taskKeys.all, "list", filter] as const,
  detail: (id: string) => [...taskKeys.all, "detail", id] as const,
};
```

`["tasks", "list", "all"]` 和 `["tasks", "list", "done"]` 是两份缓存。筛选条件不同，结果不同；任务 id 不同，详情也不同。queryKey 必须包含所有会影响请求结果的参数。

不要把整个对象直接塞进 key，除非对象结构稳定且字段都可序列化。常见做法是拆成明确字段：

```tsx
["tasks", "list", { filter, page, sort }] as const;
```

对象里字段顺序不影响 Query 的哈希，但传入每次都新建的类实例或函数，会让 key 不稳定。key 是缓存地址，不是展示文案。

## 用 queryOptions 复用配置

```tsx
import { queryOptions, useQuery } from "@tanstack/react-query";

function tasksQuery(filter: string) {
  return queryOptions({
    queryKey: taskKeys.list(filter),
    queryFn: ({ signal }) =>
      fetchTasks({ filter, signal }).then((response) => {
        if (!response.ok) throw new Error("任务加载失败");
        return response.json() as Promise<Task[]>;
      }),
    staleTime: 30_000,
  });
}

function TaskListPage({ filter }: { filter: string }) {
  const { data, isPending, isError, error, refetch } = useQuery(
    tasksQuery(filter),
  );

  if (isPending) return <p>正在加载任务...</p>;
  if (isError) return <p role="alert">{error.message}</p>;

  return <TaskList tasks={data} />;
}
```

`queryOptions` 把 key 和 queryFn 放在一起，预取、读缓存和组件查询都能复用同一份配置。`queryFn` 拿到的 `signal` 应该传给 fetch，页面卸载或 key 变化时请求才能取消。

`isPending` 表示还没有数据，`isFetching` 表示正在后台刷新。已有缓存但正在更新时，页面不应该退回骨架屏。区分这两个状态，才能做“保留旧数据、右上角转圈”的体验。

![服务端数据的缓存与失效循环](../assets/工程化篇/ch-30/tanstack-query-basics-concept.svg)

*图 30-1：查询命中缓存直接渲染，过期后后台刷新，写入成功后按 key 失效。*

## 不要把服务端数据复制进全局 store

下面这种写法会制造两份真相：

```tsx
const { data } = useQuery(tasksQuery("all"));
useEffect(() => {
  useTaskStore.setState({ tasks: data });
}, [data]);
```

Query 更新缓存后，Zustand 还要再同步一次；两边时序稍有不同，页面就会显示旧任务。服务端数据留在 Query，全局 store 只保存侧栏展开、主题和筛选面板这类客户端状态。

需要从 Query 读取数据的非组件代码，可以使用 `queryClient.getQueryData(taskKeys.list("all"))`。但不要在事件处理里频繁读缓存再写回，先确认是否真的需要跨出 React。

## 预取和占位数据

用户悬停任务链接时，可以预取详情：

```tsx
function TaskLink({ id }: { id: string }) {
  const queryClient = useQueryClient();

  return (
    <Link
      to={`/tasks/${id}`}
      onMouseEnter={() => {
        void queryClient.prefetchQuery(taskDetailQuery(id));
      }}
    >
      查看任务
    </Link>
  );
}
```

预取只是提前请求，不保证一定命中。网络慢时页面仍要显示加载状态。分页列表切换时可以用 `placeholderData: keepPreviousData` 保留上一页，避免每次翻页都闪白。

```tsx
import { keepPreviousData, useQuery } from "@tanstack/react-query";

function TaskPage({ page }: { page: number }) {
  const { data, isPlaceholderData } = useQuery({
    queryKey: ["tasks", "list", { page }],
    queryFn: () => fetchTasks({ page }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      {isPlaceholderData ? <p>正在加载第 {page} 页...</p> : null}
      <TaskList tasks={data ?? []} />
    </>
  );
}
```

`keepPreviousData` 让新 key 还没有数据时先显示上一页，`isPlaceholderData` 表示当前显示的是占位数据。不要把它和 `isFetching` 混为一谈：前者说明数据属于旧 key，后者说明后台正在请求。

## 用 select 转换缓存数据

组件只需要任务标题时，不必在查询函数里改变缓存形状：

```tsx
const { data: titles } = useQuery({
  ...tasksQuery("all"),
  select: (tasks) => tasks.map((task) => task.title),
});
```

`select` 在读取缓存后执行，不改变 QueryClient 里保存的原始数据。另一个组件仍然可以读取完整任务对象。

`select` 应该保持纯函数，不要在里面对缓存对象排序或修改。每次渲染都会重新执行，除非函数引用稳定且结果可缓存。转换很重时，把函数提到组件外，或者先确认是否真的需要。

## 用 enabled 表达依赖

查询依赖另一个查询的结果时，不要先发一个空 id 的请求：

```tsx
const projectQuery = useQuery(projectQueryOptions(projectId));

const taskQuery = useQuery({
  ...taskQueryOptions(projectId, taskId),
  enabled: Boolean(projectId && taskId),
});
```

`enabled: false` 时查询不会执行，`isPending` 仍然是 true。界面需要区分“还没准备好参数”和“正在请求”，否则会一直显示加载中。可以同时检查 `projectQuery.isPending`。

依赖查询的错误也要向上传递。项目加载失败时，任务查询不应该继续发请求；先显示项目的错误和重试入口，再决定是否加载任务。

## 后台刷新不要打断阅读

`refetchOnWindowFocus` 默认在窗口重新获得焦点时刷新。用户从其他标签页回来，列表可能在后台更新。此时不应该整页退回骨架屏：

```tsx
if (isPending) return <ListSkeleton />;

return (
  <>
    {isFetching ? <span role="status">正在更新...</span> : null}
    <TaskList tasks={data} />
  </>
);
```

`isPending` 只在完全没有数据时为 true；已有缓存时后台刷新是 `isFetching`。把两者分开，才能做到“旧内容继续可读，新内容准备好再替换”。

## 失效要精确

```tsx
queryClient.invalidateQueries({ queryKey: taskKeys.all });
```

这会失效所有以 `["tasks"]` 开头的查询。只改了某个任务时，可以同时更新详情并失效列表：

```tsx
queryClient.setQueryData(taskKeys.detail(task.id), task);
queryClient.invalidateQueries({ queryKey: taskKeys.list("all") });
```

## 错误重试要分类

所有错误都重试，会把权限失败和资源不存在拖成很长的等待。可以按状态码决定：

```tsx
retry: (failureCount, error) => {
  const status = error instanceof HttpError ? error.status : 0;
  return status >= 500 && failureCount < 2;
}
```

5xx 和网络中断可以重试，401、403、404 通常不该重试。重试间隔也应该退避，避免服务端刚恢复时被大量请求再次压垮。Query 的默认重试策略适合一般场景，涉及支付和写入时要根据业务重新设计。

## 缓存键要包含权限范围

同一个任务列表对不同用户可能返回不同结果。queryKey 只写 `["tasks", "all"]`，切换账号后可能命中上一个账号的缓存。把租户、用户或权限范围放进 key：

```tsx
taskKeys.list({ tenantId, userId, filter });
```

服务端仍然要按当前会话鉴权，不能因为 key 里有 `userId` 就相信客户端。缓存键解决的是客户端缓存身份，权限解决的是服务端能否返回数据。

退出登录时要清空 Query 缓存：

```tsx
queryClient.clear();
```

只清某一个列表不够，用户资料、通知和项目缓存都可能残留。清空缓存的时机应该和认证状态变化绑定，而不是等页面刷新。

登录切换时还要取消正在进行的查询，避免旧账号的响应在新账号界面落地。`queryClient.clear()` 会移除数据，但已经发出的请求仍可能返回；必要时让请求带当前会话标识，或在数据层拒绝过期响应。

失效范围要跟业务影响一致。修改任务标题只需要让任务列表和该任务详情失效，不必清空整个 QueryClient。过大范围会让所有页面同时重新请求，过小范围又会让某些页面显示旧数据。写出数据依赖关系，比记住某个 key 更可靠。

`invalidateQueries` 默认让活跃查询重新请求。数据已经确定时用 `setQueryData` 直接写入，不能确定服务端最终结果时再失效。下一章会用 Mutation 把写入、缓存更新和失败回滚串起来。
