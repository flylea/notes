<!-- status: verified -->

# Effect 清理、依赖与 useEffectEvent

这个 Effect 连接了一个聊天室，但没有取消订阅。下面用 `createConnection` 代表任意外部连接 SDK，重点看订阅和清理是否成对。

```tsx
useEffect(() => {
  const connection = createConnection(roomId);
  connection.connect();
  connection.on("message", handleMessage);
}, [roomId]);
```

切换聊天室时，旧连接仍然存在。它会继续接收消息、占用网络，还可能把旧房间的数据写进当前页面。

每次建立外部同步，都要考虑怎样撤销它。

## 返回清理函数

```tsx
useEffect(() => {
  const connection = createConnection(roomId);
  connection.connect();

  return () => {
    connection.disconnect();
  };
}, [roomId]);
```

Effect 返回的函数就是清理函数。React 会在两种时机调用它：

1. 依赖变化，准备执行下一次 Effect 之前。
2. 组件卸载时。

可以把 Effect 想成“开始同步”，把清理函数想成“停止同步”。两者应该成对出现。

## 清理定时器

```tsx
useEffect(() => {
  const id = window.setInterval(() => {
    setTick((value) => value + 1);
  }, 1000);

  return () => {
    window.clearInterval(id);
  };
}, []);
```

没有 `clearInterval`，组件卸载后计时器仍然运行。它可能继续调用已经不存在的组件，造成内存泄漏或错误日志。

## 清理事件监听

```tsx
useEffect(() => {
  function handleOnline() {
    setOnline(true);
  }

  function handleOffline() {
    setOnline(false);
  }

  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);

  return () => {
    window.removeEventListener("online", handleOnline);
    window.removeEventListener("offline", handleOffline);
  };
}, []);
```

添加和移除必须使用同一个函数引用。下面这样写无法移除：

```tsx
window.addEventListener("online", () => setOnline(true));
window.removeEventListener("online", () => setOnline(true));
```

每次箭头函数都是新函数，浏览器找不到要移除的那一个。

## 取消请求

异步请求也要考虑组件已经不需要结果的情况：

```tsx
useEffect(() => {
  const controller = new AbortController();

  async function load() {
    const response = await fetch(`/api/tasks/${taskId}`, {
      signal: controller.signal,
    });
    const data = await response.json();
    setTask(data);
  }

  load().catch((error) => {
    if (error.name !== "AbortError") {
      setError("任务加载失败");
    }
  });

  return () => {
    controller.abort();
  };
}, [taskId]);
```

`AbortController` 会取消旧请求，避免旧响应覆盖新任务。真实项目通常把这类请求交给 TanStack Query，Effect 只负责和外部系统同步。

## 依赖数组要诚实

Effect 里读取了哪些 props、state 或组件内变量，哪些就是依赖：

```tsx
useEffect(() => {
  document.title = `${project.name} · ${task.title}`;
}, [project.name, task.title]);
```

不要用 `// eslint-disable` 把依赖警告压掉。先判断是不是 Effect 设计错了，再把不需要的依赖移出去。

如果某个值只用于事件回调，不需要让订阅重建，可以用 `useEffectEvent`。

## useEffectEvent 读取最新值

假设连接只在 `roomId` 变化时重建，但收到消息时要用最新的 `theme`：

```tsx
import { useEffect, useEffectEvent } from "react";

function ChatRoom({ roomId, theme }: { roomId: string; theme: string }) {
  const onMessage = useEffectEvent((message: string) => {
    showToast(message, theme);
  });

  useEffect(() => {
    const connection = createConnection(roomId);
    connection.on("message", onMessage);
    connection.connect();

    return () => {
      connection.disconnect();
    };
  }, [roomId]);
}
```

Effect 内部调用 `onMessage` 时，它能读到最新的 `theme`，但 `theme` 变化不会导致连接重建。依赖数组只保留真正需要触发重新同步的 `roomId`。

不要依赖 `useEffectEvent` 返回函数的引用稳定性。官方文档没有承诺它在多次渲染之间保持同一个函数，也不应该把它放进依赖数组。它解决的是“Effect 需要读取最新值，但不希望因为这个值重新同步”，不是“给我一个永远不变的 callback”。

Effect Event 只能在 Effect 或另一个 Effect Event 内调用。不要把它作为普通事件处理函数传给按钮、子组件或外部库的长期回调。它和 DOM 事件处理函数的职责不同：前者服务于 Effect 的同步逻辑，后者响应用户操作。

![依赖变化时先清理旧订阅，再建立新订阅](../assets/入门篇/ch-19/effects-cleanup-concept.svg)

*图 19-1：每次同步都有对应的撤销，依赖变化时先清理旧连接。*

## StrictMode 下为什么连接两次

开发环境开启 StrictMode 时，React 可能先执行 Effect，再执行清理，再次执行 Effect。你会看到两次“连接”和一次“断开”。

这不是 bug，而是检查清理逻辑。生产环境不会故意这样执行。只要每次连接都能被清理，最终仍然只有一个有效连接。

不要用模块级 `let connected` 之类的变量“只连接一次”。这会把开发检查变成真正的泄漏，也无法处理依赖变化。

## 清理检查表

写完 Effect 后检查：

1. 这段代码修改了什么外部系统？
2. 依赖变化时，旧系统会怎样被撤销？
3. 组件卸载时，还有没有残留的订阅、计时器或请求？
4. 清理函数是否和建立函数一一对应？
5. 依赖数组是否漏了 Effect 读取的值？

## 处理竞态条件

同一个任务 id 快速切换时，两个请求可能按相反顺序返回。旧请求后返回，会把新任务的数据覆盖掉：

```tsx
useEffect(() => {
  let ignore = false;

  async function load() {
    const data = await fetchTask(taskId);
    if (!ignore) setTask(data);
  }

  load();

  return () => {
    ignore = true;
  };
}, [taskId]);
```

清理函数把上一次请求标记为失效。也可以使用 `AbortController`，让浏览器真正取消请求。两种方式都必须在依赖变化前执行，不能只依赖组件卸载。

## 清理函数不要依赖旧变量

清理函数会捕获创建它那次 Effect 的变量：

```tsx
useEffect(() => {
  const connection = createConnection(roomId);
  connection.connect();

  return () => {
    connection.disconnect();
  };
}, [roomId]);
```

这里的 `connection` 就是这次 Effect 创建的实例，不需要重新查找。不要把清理写成 `disconnect(roomId)` 却让外部函数去猜当前连接；直接关闭闭包里的实例最稳。

## 清理和下一次执行的顺序

依赖变化时，React 会先调用上一次的清理函数，再执行新的 Effect：

```text
roomId = "A"
  -> 建立连接 A

roomId 变成 "B"
  -> 清理连接 A
  -> 建立连接 B

组件卸载
  -> 清理连接 B
```

这个顺序保证同一时刻最多只有一个有效同步。不会先建立 B、再关闭 A，也不会让两个连接同时往页面写数据。

多个 Effect 之间也有顺序。React 按 Effect 在组件中的声明顺序执行清理和建立，但业务代码不应依赖跨组件的精确顺序。需要“先完成 A 再开始 B”时，把 B 放进 A 的清理之后，或者用依赖关系表达，不要靠日志顺序猜测。

开发环境 StrictMode 会额外执行一次“建立、清理、建立”。看到这个序列是正常的，前提是每个建立都有对应清理。看到“建立、建立、清理”才说明顺序或清理写错了。

## 不要用 ref 绕过依赖

为了不把某个值放进依赖，常见写法是用 ref 保存最新值：

```tsx
const themeRef = useRef(theme);
themeRef.current = theme;

useEffect(() => {
  connection.on("message", (message) => {
    showToast(message, themeRef.current);
  });
}, [roomId]);
```

这段代码能工作，但它在 render 阶段修改 ref，而且把“最新值”这件事藏进了可变对象。React 19 提供 `useEffectEvent`，正是为了表达“Effect 需要读取最新值，但不因它重新同步”：

```tsx
const onMessage = useEffectEvent((message: string) => {
  showToast(message, theme);
});

useEffect(() => {
  connection.on("message", onMessage);
}, [roomId]);
```

`useEffectEvent` 让意图更明确，也避免 ref 在并发渲染中被提前写入。不要用 ref 保存“最新回调”再到处传递，那会退回到手动管理闭包的老路。

ref 仍然适合保存定时器 id、连接实例和 DOM 节点。区分标准是：这个值是不是 Effect 的事件逻辑需要读取的响应式值？是，用 `useEffectEvent`；只是一个可变容器，用 ref。

## 依赖数组里有函数怎么办

父组件每次渲染都传入新的回调时，Effect 会反复执行：

```tsx
useEffect(() => {
  const id = setInterval(onTick, 1000);
  return () => clearInterval(id);
}, [onTick]);
```

如果 `onTick` 每次都是新函数，计时器每秒都被清除重建，可能永远等不到下一次触发。处理方式取决于语义：

- 回调只在触发时执行，不需要重建计时器：用 `useEffectEvent`。
- 回调变化时确实要重建外部系统：保留 `onTick` 依赖，并让父组件稳定它。
- 回调完全不需要最新值：把函数移到组件外，或只依赖它读取的原始值。

不要简单删掉 `onTick` 依赖。Effect 里用到了它，删掉就会读到旧闭包。先判断“变化时要不要重新同步”，再选择工具。

## 清理函数里的异步操作

清理函数可以返回 Promise，但 React 不会等待它。关闭 WebSocket、断开数据库连接这类异步操作，不能让清理函数变成 `async` 后期待它完成：

```tsx
useEffect(() => {
  const socket = connect();

  return () => {
    socket.stopReceiving();
    void socket.close();
  };
}, []);
```

先同步停止接收消息，再异步关闭底层连接。组件已经卸载后，迟到的消息不应该再更新 state。清理的目标是尽快切断联系，不是等待所有网络工作结束。

如果第三方库提供 `destroy()` 并返回 Promise，可以调用它，但不要 `await`。把错误捕获并上报，避免未处理的 Promise rejection。

## 清理应该幂等

清理函数可能执行一次，也可能因为 StrictMode 或依赖变化执行多次。重复调用不应该抛错，也不应该把共享状态清空两次。连接断开、计时器清除、监听移除这些操作，最好允许安全重复执行。

## 清理和错误处理要分开

请求失败不等于组件卸载。清理函数负责取消，错误处理负责告诉用户发生了什么：

```tsx
load().catch((error) => {
  if (error.name === "AbortError") return;
  setError("加载失败，请重试");
});
```

不要把 `AbortError` 当成真实错误弹给用户。用户切换页面导致请求取消，是正常流程，不是失败提示。

错误状态也要在重新请求时清空，否则旧错误会一直留在页面上。先设 `setError(null)`，再发请求，成功或失败后再写入新结果。

## 清理函数里不要做重活

清理函数应该快速、幂等。不要在里面发新请求、等待网络或触发复杂状态更新。它只需要撤销当前 Effect 建立的东西。

如果清理需要异步，例如关闭连接要等待握手，先把“停止接收消息”的同步部分做完，再让底层库处理异步关闭。React 不会等待你的清理 Promise，组件也不会因此停留。

下一章进入 ref。它不负责显示界面，而是给 React 一条访问 DOM 或保存可变值的窄通道。
