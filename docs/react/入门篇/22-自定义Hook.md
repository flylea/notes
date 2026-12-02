<!-- status: verified -->

# 自定义 Hook：复用逻辑，不共享状态

在线状态、窗口尺寸和本地存储读写，经常在多个组件里重复。复制 `useEffect` 和 `useState` 可以工作，但每次修改都要同步很多份。

自定义 Hook 把这些有状态逻辑收成一个函数。

## 从重复代码开始

```tsx
function OnlineBadge() {
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);

    window.addEventListener("online", on);
    window.addEventListener("offline", off);

    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  return <span>{online ? "在线" : "离线"}</span>;
}
```

另一个组件也需要在线状态，于是又复制一遍。此时可以抽成：

```tsx
function useOnlineStatus() {
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);

    window.addEventListener("online", on);
    window.addEventListener("offline", off);

    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  return online;
}
```

组件里直接使用：

```tsx
function StatusBar() {
  const online = useOnlineStatus();
  return <span>{online ? "在线" : "离线"}</span>;
}
```

自定义 Hook 本质上是把一组 Hook 调用打包。它没有新的运行时能力，只是让逻辑有了名字和边界。

## 每次调用都有独立状态

两个组件调用同一个 Hook，不会共享：

```tsx
function App() {
  return (
    <>
      <StatusBar />
      <ConnectionPanel />
    </>
  );
}
```

`StatusBar` 和 `ConnectionPanel` 都调用 `useOnlineStatus`，但各自有一份 `online` state 和各自的 Effect。Hook 复用逻辑，不共享状态。

需要共享状态时，把状态提升到共同父级，或者使用 Context、Zustand。自定义 Hook 不是全局 store。

## 返回对象还是数组

只返回一个值时，直接返回：

```tsx
function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
```

需要多个值时，可以返回对象：

```tsx
function useToggle(initial = false) {
  const [value, setValue] = useState(initial);

  function toggle() {
    setValue((current) => !current);
  }

  return { value, toggle, setValue };
}
```

对象返回可读性更好，调用方按需解构：

```tsx
const { value: open, toggle } = useToggle();
```

数组返回适合像 `useState` 一样位置固定、命名自由的 API。选择哪种形式，看调用方怎样使用更自然。

## 自定义 Hook 里可以组合其他 Hook

```tsx
function useOnlineStatus() {
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    // 订阅 online / offline
  }, []);

  return online;
}

function useConnectionLabel() {
  const online = useOnlineStatus();
  return online ? "在线" : "离线";
}
```

自定义 Hook 可以调用 `useState`、`useEffect`、其他自定义 Hook。它不能从事件处理函数或普通函数里调用，因为那会破坏 Hooks 的调用顺序。

## 闭包和最新值

自定义 Hook 里的回调也会捕获当次渲染的变量。下面这个 Hook 的 `save` 每次渲染都会重新创建：

```tsx
function useDraft(initial: string) {
  const [value, setValue] = useState(initial);

  function save() {
    localStorage.setItem("draft", value);
  }

  return { value, setValue, save };
}
```

这通常没问题，因为事件处理函数拿到的是当前渲染的 `save`。如果把它传给长时间存在的订阅，就要注意闭包可能过期。Effect 内部需要最新值时，用 `useEffectEvent`。

![两个组件调用同一自定义 Hook，各自拥有独立状态](../assets/入门篇/ch-22/custom-hooks-concept.svg)

*图 22-1：自定义 Hook 复用逻辑，不共享 state；每个调用点都有自己的 Hooks 链。*

## 什么时候不要抽 Hook

- 逻辑只在一个组件里出现，抽出去反而多一层跳转。
- 只是格式化字符串，不需要 state 或 Effect，写成普通工具函数。
- 抽象后要传十个参数，调用方比原来更难读。
- 逻辑依赖特定组件的 DOM 结构，还没有稳定边界。

自定义 Hook 的名字必须以 `use` 开头。这样 ESLint 才会按 Hooks 规则检查它，React DevTools 也能把它显示成 Hook。

## 参数和返回值要稳定

自定义 Hook 的 API 也会影响调用方。参数太多时，可以传一个配置对象；返回值太多时，返回对象并让调用方解构：

```tsx
function useTaskFilter(tasks: Task[], filter: Filter) {
  const visibleTasks = tasks.filter((task) => {
    if (filter === "active") return !task.done;
    if (filter === "done") return task.done;
    return true;
  });

  const remaining = tasks.filter((task) => !task.done).length;

  return { visibleTasks, remaining };
}
```

调用方只取需要的字段：

```tsx
const { visibleTasks, remaining } = useTaskFilter(tasks, filter);
```

返回对象比返回一长串数组更容易扩展。数组只适合位置固定、语义明确的 API，例如 `useState` 的值和 setter。

## 不要在 Hook 里隐藏请求

`useTasks` 这样的 Hook 如果内部直接发请求、缓存和错误处理全部包住，调用方很难知道什么时候请求、怎样重试、缓存键是什么。数据请求优先使用 TanStack Query 或路由 loader，自定义 Hook 只封装真正属于界面的逻辑。

自定义 Hook 的边界应该是“复用有状态逻辑”，不是“把整个业务模块塞进一个函数”。当 Hook 超过一百行、依赖四五个外部服务时，拆回普通函数和更小的 Hook 通常更清楚。

## 自定义 Hook 也要考虑错误

Hook 返回的数据可能为空，也可能加载失败。不要只返回一个布尔值，把所有错误藏起来：

```tsx
function useTask(id: string) {
  const [task, setTask] = useState<Task | null>(null);
  const [error, setError] = useState<string | null>(null);

  // ...

  return { task, error };
}
```

调用方需要区分“还没有数据”“加载失败”和“确实没有这条任务”。如果 Hook 只返回 `undefined`，调用方无法判断该显示加载、错误还是空状态。

接口一旦公开，就要考虑后续扩展。少返回几个布尔值，多返回一个带明确状态的对象，通常更容易维护。

## 初始值不要直接读浏览器对象

`useOnlineStatus` 里写了 `useState(navigator.onLine)`。在纯客户端 Vite 应用里，这行能工作；到了 SSR，服务端没有 `navigator`，组件在服务端渲染时会直接报错。

更稳的初始值要能在服务端和客户端都执行：

```tsx
function useOnlineStatus() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setOnline(navigator.onLine);

    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);

    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  return online;
}
```

初始值 `true` 是一个双方都能接受的默认值，真实状态在 Effect 里再同步。这样服务端和客户端首次渲染一致，不会因为读取不到 `navigator` 而崩溃，也不会产生 hydration 不匹配。

同样的边界适用于 `window`、`document`、`localStorage`、`matchMedia` 和 `ResizeObserver`。自定义 Hook 如果要在 SSR 下使用，初始值必须是确定且可序列化的；浏览器 API 只在 Effect 或事件里访问。

## 返回函数要不要缓存

自定义 Hook 返回的 `toggle`、`save` 这类函数默认每次渲染都会新建。大多数时候没问题，因为事件处理函数只需要当前这次渲染的版本。

只有当函数被传给 `memo` 子组件、进入其他 Hook 的依赖数组，或者成为外部订阅的回调时，引用变化才可能造成额外工作。此时可以：

- 用 `useCallback` 包住函数，并写清真实依赖。
- 用 `useEffectEvent` 包住只供 Effect 使用的回调。
- 把函数定义移到组件外，做成不依赖渲染数据的纯函数。

不要给每个返回函数都套 `useCallback`。依赖数组写错会让函数读到旧值，代价比一次普通重建更高。

## 把 Hook 当成组件 API

自定义 Hook 是给组件使用的 API。命名、参数和返回值要像公共函数一样设计。不要返回内部 setter 让调用方随意改乱状态，除非这个 Hook 的定位就是一个通用状态容器。

优先返回语义动作：

```tsx
const { value, setValue, reset } = useDraft(initial);
```

比返回 `setInternalState` 更清楚。调用方知道自己在做“重置草稿”，而不是操作某个内部实现。

返回值也不要每次渲染都换一种形状。今天返回数组、明天返回对象，调用方会被迫跟着改。确定 API 后，新增能力优先追加字段，不要轻易改变已有字段的含义。

如果 Hook 返回函数，调用方通常不需要给这些函数包 `useCallback`。只有函数进入 Effect 依赖或传给缓存组件时，引用稳定才有意义。先确认是否存在真实的重渲染问题，再决定是否记忆化。

下一章讨论组件分类：页面组件、业务组件、UI 组件和无状态组件分别负责什么。
