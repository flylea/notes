<!-- status: verified -->

# Effect 基础：把 React 和外部世界连起来

组件渲染只负责算出界面。有些工作需要等页面更新后再做：

- 修改浏览器标题。
- 订阅在线状态。
- 连接 WebSocket。
- 启动或停止计时器。

这些工作会接触 React 之外的东西，统称为副作用。`useEffect` 用来在页面提交后同步这些外部系统。

## 一个最小 Effect

```tsx
import { useEffect, useState } from "react";

function Counter() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    document.title = `点击了 ${count} 次`;
  }, [count]);

  return (
    <button onClick={() => setCount((value) => value + 1)}>
      点击了 {count} 次
    </button>
  );
}
```

组件渲染完成后，React 执行 Effect，把标题改成“点击了 0 次”。点击按钮后，`count` 变化，组件重新渲染，Effect 再根据新的 `count` 更新标题。

`[count]` 是依赖数组。React 会比较上一次和这一次的依赖，发现 `count` 变了才重新执行 Effect。

## Effect 在什么时候执行

顺序大致是：

1. 组件函数执行，返回元素。
2. React 比较新旧界面。
3. React 把变化提交到 DOM。
4. 浏览器绘制。
5. React 执行 Effect。

所以 Effect 里可以访问已经更新的 DOM，但不应该期待它在组件函数执行时立刻运行。Effect 不是 render 的一部分。

一次更新中，如果有多个 Effect，React 会先按顺序清理需要重新执行的旧 Effect，再按顺序执行新的 Effect。不同组件之间的顺序大致是子组件先于父组件，但业务代码不应该依赖这个顺序。

需要“A 完成后 B 再开始”时，不要让两个 Effect 靠执行顺序碰运气。把 B 依赖的数据写进 B 的依赖数组，或者把两步合并到一个 Effect 里，让先后关系在代码里明确表达。

## 依赖数组的三种形式

```tsx
useEffect(() => {
  // 每次渲染后都执行
});

useEffect(() => {
  // 只在挂载后执行一次
}, []);

useEffect(() => {
  // count 变化时执行
}, [count]);
```

不写依赖数组，Effect 会在每次渲染后执行。空数组只执行一次，但开发环境的 StrictMode 可能执行两次，用来检查清理逻辑。依赖数组只影响是否重新执行，不改变 Effect 的执行时机。

不要为了让 Effect “只跑一次”而故意漏依赖。依赖决定 Effect 读取了哪些响应式值，漏掉会让它读到旧值。需要读取最新值但不想重新订阅时，用第 19 章的 `useEffectEvent`。

## 哪些事情不需要 Effect

### 1. 能直接算的值

```tsx
// 不需要 Effect
const total = items.reduce((sum, item) => sum + item.price, 0);
```

### 2. 用户操作

```tsx
function handleSubmit() {
  saveTask();
}

<button onClick={handleSubmit}>保存</button>
```

按钮点击是事件，不需要先写入一个 state，再用 Effect 观察 state 变化。直接调用函数更清楚。

### 3. 由 props 变化触发的界面

```tsx
function Greeting({ name }: { name: string }) {
  return <p>你好，{name}</p>;
}
```

父组件传入新的 `name`，组件自然重新渲染。不需要 Effect 监听 `name` 再设置一个本地 state。

### 4. 数据请求的默认方案

服务端数据通常交给路由 loader 或 TanStack Query。它们负责缓存、去重、失效和错误状态。`useEffect` 里手写 fetch 只适合很小的实验，不适合作为整个应用的数据层。

![Effect 在页面提交后同步外部系统](../assets/入门篇/ch-18/effects-basics-concept.svg)

*图 18-1：render 只算界面，Effect 等提交完成后再修改标题、订阅或连接外部系统。*

## 一个容易写错的版本

```tsx
useEffect(() => {
  const id = setInterval(() => {
    setCount(count + 1);
  }, 1000);
}, []);
```

这个 Effect 只执行一次，但闭包捕获了第一次渲染的 `count`，所以每秒都把它加 1，页面可能永远停在 1。应该使用函数式更新：

```tsx
setCount((value) => value + 1);
```

或者把 `count` 放进依赖，让 Effect 每次拿到新的闭包。更稳的做法是用 `useEffectEvent` 读取最新值，第 19 章会展开。

## 用 Effect 连接外部系统

Effect 最适合“React 不拥有的东西”：

- 浏览器 API，例如标题、媒体查询、滚动位置。
- 第三方库实例，例如地图、编辑器、图表。
- 网络连接，例如 WebSocket、EventSource。
- 订阅，例如在线状态、系统主题。

判断标准是：React 已经负责的界面，不要用 Effect 重复管理；React 管不到的外部系统，才交给 Effect。

## Effect 不是生命周期改名

类组件时代的 `componentDidMount`、`componentDidUpdate` 和 `componentWillUnmount` 不能直接一一对应到 Effect。Effect 的核心是“同步”：

```text
当前 props/state -> 外部系统应该是什么状态
```

依赖变化时，React 先撤销上一次同步，再执行下一次同步。组件卸载时，撤销最后一次同步。你不需要在 Effect 里判断“这是首次挂载还是更新”，只需要把同步和清理写完整。

## 依赖变化会重新执行

依赖数组不是“监听哪些变量”，而是“这次 Effect 读取了哪些响应式值”。Effect 里读取了 `projectId`，它就应该出现在依赖里；没有读取的值不需要放进去。

如果依赖是一个每次渲染都新建的对象，Effect 会每次都执行：

```tsx
useEffect(() => {
  load(project);
}, [project]); // project 每次都是新对象
```

可以依赖对象的稳定字段，或者在父组件里保持对象引用稳定。不要用 `JSON.stringify(project)` 当依赖，字符串比较既慢又容易漏掉字段。

## Effect 里读取 DOM

Effect 在 commit 之后执行，所以可以读取已经更新的 DOM：

```tsx
useEffect(() => {
  const width = containerRef.current?.offsetWidth ?? 0;
  setWidth(width);
}, []);
```

但读取布局会触发浏览器重新计算样式和布局。不要在每次滚动、每次输入时都大量读取 `offsetWidth`、`getBoundingClientRect`，先用浏览器 Performance 面板确认是否真的卡顿。

需要监听尺寸变化时，用 `ResizeObserver`，并在清理函数里 `disconnect`。不要用轮询定时器反复测量。

## Effect 不是数据请求的默认答案

简单实验可以在 Effect 里 fetch，但真实应用要考虑缓存、重复请求、错误重试、取消、分页和失效。TanStack Query 或路由 loader 已经处理这些通用问题，不需要每个页面重写一遍。

如果只是为了把服务端数据放进 state，优先使用数据层。Effect 留给 React 和外部系统之间真正需要手动同步的部分。

## 不要用 Effect 同步两个 state

一个 state 变化后，用 Effect 再设置另一个 state，通常会让一次更新变成两轮渲染：

```tsx
useEffect(() => {
  setFilteredTasks(tasks.filter((task) => !task.done));
}, [tasks]);
```

`filteredTasks` 完全由 `tasks` 算出，直接在渲染时计算即可。只有目标值依赖浏览器测量、网络结果或第三方实例时，才需要额外的 state 和 Effect。判断标准仍然是：这次变化是否真的跨越了 React 与外部系统的边界。

## 在 Effect 里 setState 要小心循环

Effect 里更新 state 会触发重新渲染，重新渲染又可能让 Effect 再次执行：

```tsx
useEffect(() => {
  setCount(count + 1);
}, [count]);
```

这段代码会不断把 `count` 加一，形成无限循环。依赖数组里有 `count`，Effect 又修改 `count`，每次修改都让依赖变化。

不是所有 `setState` 都会循环。下面这段只在数据真正变化时更新，通常会稳定下来：

```tsx
useEffect(() => {
  setVisibleTasks(tasks.filter((task) => !task.done));
}, [tasks]);
```

但它仍然多了一轮渲染，而且 `visibleTasks` 和 `tasks` 可能不同步。能直接算的派生值不要放进 state，更不要用 Effect 去同步。

确实需要根据外部结果更新 state 时，确保更新后的值不会再次满足触发条件。例如请求成功后设置 `data`，依赖是请求参数而不是 `data` 本身：

```tsx
useEffect(() => {
  let ignore = false;

  fetchTask(taskId).then((next) => {
    if (!ignore) setTask(next);
  });

  return () => {
    ignore = true;
  };
}, [taskId]);
```

依赖是 `taskId`，写入的是 `task`，不会因为 `task` 变化重新请求。清理函数负责丢弃过期响应。

## Effect 和事件处理函数怎样分工

同一个功能里，两类代码经常同时出现：

| 工作 | 放在哪里 |
| --- | --- |
| 用户点击“保存” | 事件处理函数 |
| 保存成功后更新列表 | 事件处理函数或数据层 |
| 页面标题跟随当前任务 | Effect |
| 订阅窗口大小 | Effect |
| 根据输入过滤列表 | render 计算，必要时 `useDeferredValue` |

事件是“用户做了一件事”，只在动作发生时执行一次。Effect 是“当前界面需要和外部系统保持同步”，每次相关依赖变化都可能执行。把保存逻辑写进 Effect，靠一个 `saving` 状态触发，会让“点击一次”变成“状态变化一次、Effect 执行一次”，既绕又容易出现重复提交。

判断时问一句：这段代码是在响应一个明确动作，还是在维持某种持续同步？前者放事件，后者放 Effect。

下一章处理 Effect 的另一半：清理。没有清理，订阅和计时器会一直留在后台。
