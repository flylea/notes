<!-- status: verified -->

# Transition 与 Deferred：让慢更新不阻塞输入

任务搜索框直接过滤一个大列表：

```tsx
function TaskSearch({ tasks }: { tasks: Task[] }) {
  const [query, setQuery] = useState("");
  const visible = tasks.filter((task) => task.title.includes(query));

  return (
    <>
      <input value={query} onChange={(event) => setQuery(event.target.value)} />
      <TaskList tasks={visible} />
    </>
  );
}
```

任务只有几十条时感觉不到问题。任务上千条、每行还要计算状态和权限时，每次按键都会同步过滤整张列表。输入框的值虽然已经更新，浏览器却要等 React 渲染完才能把字符画出来，用户看到的是卡顿。

React 把更新分成两类：输入、点击、勾选这类必须立即反馈的更新是紧急更新；搜索结果、筛选列表、预览面板可以稍后完成的是非紧急更新。Transition 和 Deferred 都用来标记非紧急工作。

## useDeferredValue 延迟一个值

```tsx
import { useDeferredValue, useState } from "react";

function TaskSearch({ tasks }: { tasks: Task[] }) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);

  const visible = tasks.filter((task) =>
    task.title.toLowerCase().includes(deferredQuery.toLowerCase()),
  );

  return (
    <>
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="搜索任务"
      />
      {query !== deferredQuery ? <p>正在筛选...</p> : null}
      <TaskList tasks={visible} />
    </>
  );
}
```

输入框继续绑定 `query`，所以按键立即显示。列表使用 `deferredQuery`，React 可以先渲染输入框，再在空闲时用新值重算列表。`query !== deferredQuery` 表示列表还在追赶当前输入，可以用来显示轻量提示。

`useDeferredValue` 不会减少总计算量，只是调整优先级。列表本身非常重时，还要配合分页、虚拟列表或服务端搜索。React 19 的 `useDeferredValue(value, initialValue)` 还能为首次渲染提供初始值，适合首屏不希望出现空列表的场景。

![紧急输入与延迟结果的时间线](../assets/工程化篇/ch-34/transition-deferred-concept.svg)

*图 34-1：输入先提交，列表在后台追赶，旧结果可以暂时保留。*

## useTransition 标记状态更新

切换任务视图时，整个看板都要重排：

```tsx
import { useTransition, useState } from "react";

function TaskBoard({ tasks }: { tasks: Task[] }) {
  const [view, setView] = useState<"board" | "list">("board");
  const [isPending, startTransition] = useTransition();

  function changeView(next: "board" | "list") {
    startTransition(() => {
      setView(next);
    });
  }

  return (
    <>
      <button type="button" onClick={() => changeView("board")}>
        看板
      </button>
      <button type="button" onClick={() => changeView("list")}>
        列表
      </button>
      <div className={isPending ? "opacity-60" : ""}>
        {view === "board" ? <Board tasks={tasks} /> : <List tasks={tasks} />}
      </div>
    </>
  );
}
```

`startTransition` 把 `setView` 标记为非紧急。按钮点击本身仍然立即响应，React 可以在渲染新视图时保持旧界面可见。`isPending` 表示过渡还没完成。

Transition 不会让更新变快，只允许 React 中断和延后。渲染期间如果有新的紧急更新，例如用户继续输入，React 会优先处理输入，再回来完成过渡。

## 不要延迟输入框自己的值

下面这种写法会让输入变慢：

```tsx
const [query, setQuery] = useState("");
const [isPending, startTransition] = useTransition();

<input
  value={query}
  onChange={(event) => {
    startTransition(() => setQuery(event.target.value));
  }}
/>
```

输入框的值被放进非紧急更新，React 可能先保留旧字符，用户会觉得键盘有延迟。正确做法是让输入值保持紧急，把依赖它的列表计算放进 defer 或 transition。

## Deferred 和 Transition 怎样选

`useDeferredValue` 适合“我拿到一个值，想让使用它的部分慢一点更新”。它不需要包裹 setter，调用方仍然正常更新 state。

`useTransition` 适合“我要执行一次状态更新，并希望这次更新整体作为非紧急任务”。它提供 `isPending`，适合切换视图、提交筛选和导航。

两者都不应该替代数据请求。服务端搜索需要防抖、取消和缓存，不能只靠前端延迟。`useDeferredValue` 减少的是渲染优先级，不会阻止旧请求返回。

## 过渡期间保留旧界面

过渡时直接把旧内容清空，会让页面闪烁。可以保留旧数据，等新内容准备好再替换：

```tsx
{isPending ? <p>正在切换视图...</p> : null}
<Board tasks={tasks} />
```

如果新视图需要不同数据，旧数据可能不适用。此时应显示明确的占位，而不是把旧任务硬塞进新布局。过渡的目标是让交互不阻塞，不是掩盖所有等待。

`useDeferredValue` 的第二个参数可以为首次渲染提供初始值：

```tsx
const deferredQuery = useDeferredValue(query, "");
```

首屏没有历史结果时，用空字符串或默认筛选值，列表可以先显示全部任务，再在后台应用真实搜索。这个初始值只在首次渲染使用，后续仍然跟着 `query` 更新。

不要给初始值传一个会触发大量计算的对象。它的作用是避免首屏空等，不是把服务端数据提前塞进渲染。

## Transition 和 Suspense 的关系

Transition 中的更新如果触发 Suspense，React 会尽量保留已经显示的内容，而不是立刻退回 fallback。用户切换标签页时，旧内容可以继续可见，直到新内容准备好。这是 Transition 适合导航和视图切换的原因之一。

但这个行为依赖边界位置。如果 Suspense 包住了整个页面，旧内容也在边界内部，React 没有可保留的区域，仍然会显示 fallback。把 Suspense 放在内容区，外层导航和标题留在边界外，切换体验会更稳定。

不要在 Transition 里执行会立刻抛错的同步操作。错误仍然会进入错误边界，Transition 只影响调度优先级，不改变错误处理。

## 用 React DevTools 看谁在慢

输入卡顿时，先打开 React DevTools 的 Profiler，记录一次输入交互：

1. 点击开始录制。
2. 在输入框里连续输入几个字符。
3. 停止录制。
4. 看哪个组件的渲染时间最长，以及是否每次按键都重渲染整张列表。

如果耗时集中在列表项，先检查是否每一项都在做昂贵计算、是否缺少稳定 key、是否把整个列表塞进了一个组件。Transition 只能把工作推后，不能消除工作。

如果 Profiler 显示组件渲染很快，但页面仍然卡，问题可能在浏览器布局、图片解码或 CSS 动画。用 Performance 面板看主线程，不要把所有卡顿都归因于 React。

## 测量是否真的需要

先用浏览器 Performance 面板确认卡顿来自 React 渲染，还是来自图片解码、布局抖动或网络。输入本身已经很快，列表只有二十项，加 Transition 只会增加复杂度。

## Deferred 不是防抖

防抖会设置一个定时器，等用户停止输入几百毫秒后才更新值。`useDeferredValue` 不等待固定时间，它会在浏览器有空时尽快追赶当前值。输入间隔较长时，延迟值可能每次都追上，不会丢失中间结果。

服务端搜索仍然需要防抖和请求取消。每按一个键就发请求，即使界面用了 deferred，网络也会被大量无用请求占满。前端 defer 解决渲染优先级，防抖解决请求频率，两者不是替代关系。

`startTransition` 的 action 可以是同步函数，也可以是异步函数。action 里被 `await` 的异步调用会进入 Transition，但当前版本有一个已知限制：`await` 之后的状态更新还需要再包一层 `startTransition`，才会继续被当作 Transition 处理。

```tsx
startTransition(async () => {
  const result = await searchTasks(query);

  startTransition(() => {
    setResults(result);
  });
});
```

这不是“异步 action 不合法”，而是 await 之后丢失了 Transition 上下文。官方文档把它列为当前限制，未来版本可能调整。写代码时不要依赖“await 之后的 set 自动属于同一个 Transition”。

用 `setTimeout` 延迟执行的状态更新也不会被标记为 Transition，因为 action 已经返回。需要延迟时，先确认是否真的需要定时器；大多数搜索场景用防抖处理请求频率，再用 `useDeferredValue` 处理渲染优先级。

Transition 不能用来控制文本输入。输入框的值必须保持紧急更新，否则用户会看到字符延迟。可以把输入框的值留在普通 state，把由它派生出的列表更新放进 Transition。

路由导航本身已经是 transition，不需要再手动包一层。用户点击链接后，React Router 会处理导航和加载状态；自己再延迟导航，反而会让页面显得迟钝。先确认框架已经提供的能力，再决定是否手动加 Transition。

筛选面板的展开可以保持紧急，结果列表用 deferred。用户点击“只看进行中”时，按钮的按下状态应该立即变化，列表可以稍后更新。把点击和列表更新都塞进同一个 transition，会让人以为按钮没响应。

性能优化应该由可观察的问题驱动。下一章先处理跨层传值，再在 37 章系统讲测量和缓存。
