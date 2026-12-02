<!-- status: verified -->

# Hooks 内部：链表、Dispatcher 与队列

先定位三个关键函数：

```bash
grep -n "function renderWithHooks\|function mountStateImpl\|function updateWorkInProgressHook" \
  node_modules/.pnpm/react-dom@19.3.1_react@19.3.1/node_modules/react-dom/cjs/react-dom-client.development.js
```

输出：

```text
7990:    function renderWithHooks(...)
8205:    function updateWorkInProgressHook() {
8646:    function mountStateImpl(initialState) {
```

`renderWithHooks` 负责进入组件，`mountStateImpl` 创建状态，`updateWorkInProgressHook` 在更新时找到对应的 Hook。三个函数连起来就是 Hooks 的主链路。

![Hooks 的四层结构](../assets/源码与实验篇/ch-75/hook-list-layers-concept.svg)

*图 75-1：调用顺序、Dispatcher、Hook 链表与更新队列共同决定状态归属。*

## Dispatcher 是什么

`useState` 本身不保存状态。它从当前 Dispatcher 上取实现：

```ts
function resolveDispatcher() {
  const dispatcher = ReactSharedInternals.H;
  if (dispatcher === null) {
    throw new Error("Invalid hook call.");
  }
  return dispatcher;
}

function useState(initialState) {
  return resolveDispatcher().useState(initialState);
}
```

`ReactSharedInternals.H` 是全局的当前 Dispatcher。渲染前，`renderWithHooks` 根据是挂载还是更新，切换到不同实现：

| Dispatcher | 使用时机 | `useState` 行为 |
| --- | --- | --- |
| `HooksDispatcherOnMount` | 首次挂载 | 创建 Hook 节点 |
| `HooksDispatcherOnUpdate` | 更新 | 复用 Hook 节点，处理队列 |
| `ContextOnlyDispatcher` | 渲染之外 | 调用即报错 |

在组件外调用 Hook，拿到的是 `ContextOnlyDispatcher`，它会抛出 “Invalid hook call”。这不是因为 React 找不到组件，而是因为当前没有渲染上下文。

Dispatcher 是全局单例，所以同一时间只能渲染一个组件。并发渲染通过保存和恢复 Dispatcher 来切换上下文，而不是让多个组件同时执行。

## Hook 链表

每个函数组件的 Hooks 存在 `fiber.memoizedState` 上，是一条单向链表：

```ts
type Hook = {
  memoizedState: any;
  baseState: any;
  baseQueue: Update<any> | null;
  queue: any;
  next: Hook | null;
};
```

`memoizedState` 是当前状态，`baseState` 是队列处理到一半时的基准，`baseQueue` 保存被跳过的更新，`queue` 保存待处理队列，`next` 指向下一个 Hook。

挂载时，每次调用 Hook 就创建一个节点，追加到链表尾部：

```ts
function mountWorkInProgressHook() {
  const hook = {
    memoizedState: null,
    baseState: null,
    baseQueue: null,
    queue: null,
    next: null,
  };

  if (workInProgressHook === null) {
    currentlyRenderingFiber.memoizedState = workInProgressHook = hook;
  } else {
    workInProgressHook = workInProgressHook.next = hook;
  }

  return workInProgressHook;
}
```

链表没有名字，也没有位置索引。React 只能按调用顺序逐个前进。

## 为什么顺序不能变

更新时，`updateWorkInProgressHook` 从链表头开始，每调用一个 Hook 就前进一格：

```ts
function updateWorkInProgressHook() {
  let nextCurrentHook;
  if (currentHook === null) {
    nextCurrentHook = currentlyRenderingFiber.alternate.memoizedState;
  } else {
    nextCurrentHook = currentHook.next;
  }

  const newHook = {
    memoizedState: nextCurrentHook.memoizedState,
    baseState: nextCurrentHook.baseState,
    baseQueue: nextCurrentHook.baseQueue,
    queue: nextCurrentHook.queue,
    next: null,
  };

  currentHook = nextCurrentHook;
  workInProgressHook = workInProgressHook === null
    ? currentlyRenderingFiber.memoizedState = newHook
    : workInProgressHook.next = newHook;

  return newHook;
}
```

如果某次渲染少调用了一个 Hook，后面的 Hook 就会错位：第二个 `useState` 拿到第一个的位置，状态类型和含义全部错乱。

条件调用 Hook 的报错“Rendered fewer hooks than expected”就是在这里检测到的。React 不知道你跳过了哪个 Hook，只能发现数量对不上。

## useState 就是 useReducer

`useState` 内部调用 `useReducer`，reducer 是：

```ts
function basicStateReducer(state, action) {
  return typeof action === "function" ? action(state) : action;
}
```

所以 `setState` 既接受新值，也接受更新函数。传入函数时，React 用当前状态调用它，避免闭包里的旧值。

挂载时 `mountStateImpl` 处理初始值：

```ts
function mountStateImpl(initialState) {
  const hook = mountWorkInProgressHook();
  const initialStateValue =
    typeof initialState === "function" ? initialState() : initialState;

  hook.memoizedState = hook.baseState = initialStateValue;
  hook.queue = {
    pending: null,
    lanes: NoLanes,
    dispatch: null,
    lastRenderedReducer: basicStateReducer,
    lastRenderedState: initialStateValue,
  };

  return hook;
}
```

初始值只在挂载时计算一次。传入函数形式时，函数不会在每次渲染执行。

## 更新队列

队列是环形链表：

```ts
type Update = {
  lane: Lane;
  action: any;
  hasEagerState: boolean;
  eagerState: any;
  next: Update | null;
};
```

`dispatchSetState` 创建更新，挂到队列尾部，然后标记根节点有更新。简化逻辑：

```ts
function dispatchSetState(fiber, queue, action) {
  const lane = requestUpdateLane(fiber, queue);
  const update = { lane, action, hasEagerState: false, eagerState: null, next: null };

  if (isRenderPhaseUpdate(fiber)) {
    enqueueRenderPhaseUpdate(queue, update);
  } else {
    enqueueConcurrentHookUpdate(fiber, queue, update, lane);
    const root = scheduleUpdateOnFiber(fiber, lane);
  }
}
```

渲染阶段更新不经过调度，直接进入队列，当前组件执行完后立即重渲染。事件处理里的更新才需要标记根节点。

## 急切状态

如果队列为空，`dispatchSetState` 可以提前算出新状态：

```ts
if (fiber.lanes === NoLanes && (fiber.alternate === null || fiber.alternate.lanes === NoLanes)) {
  const currentState = queue.lastRenderedState;
  const eagerState = lastRenderedReducer(currentState, action);
  update.hasEagerState = true;
  update.eagerState = eagerState;

  if (objectIs(eagerState, currentState)) {
    return;
  }
}
```

新状态与当前状态相同时，React 直接跳过调度。这就是 `setCount(count)` 不触发重渲染的原因。`Object.is` 比较的是值，不是深度相等。

急切状态只在队列为空时计算。队列里已有待处理更新时，必须按顺序计算，不能提前合并。

## 更新阶段怎样处理队列

渲染时，`updateReducer` 遍历队列：

1. 跳过 Lane 不匹配的更新，保留到 `baseQueue`。
2. 依次执行 `reducer(state, action)`。
3. 记录 `hasEagerState` 的结果，避免重复计算。
4. 把新状态写入 `hook.memoizedState`。

被跳过的更新不会丢。它们留在 `baseQueue` 里，等对应 Lane 的渲染到来时继续处理。这就是低优先级更新不会覆盖高优先级结果的原因。

## useReducer 的实现

`useState` 只是 `useReducer` 的包装。`useReducer` 的挂载逻辑：

```ts
function mountReducer(reducer, initialArg, init) {
  const hook = mountWorkInProgressHook();
  const initialState = init !== undefined ? init(initialArg) : initialArg;

  hook.memoizedState = hook.baseState = initialState;
  const queue = {
    pending: null,
    lanes: NoLanes,
    dispatch: null,
    lastRenderedReducer: reducer,
    lastRenderedState: initialState,
  };
  hook.queue = queue;
  queue.dispatch = dispatchReducerAction.bind(null, currentlyRenderingFiber, queue);
  return [hook.memoizedState, queue.dispatch];
}
```

`dispatch` 在创建时绑定了当前 Fiber 和队列。之后即使组件重新渲染，旧的 `dispatch` 仍然指向同一个队列，不会因为闭包过期而丢失更新。

`useReducer` 适合状态转换复杂、下一个状态依赖多个字段的场景。把所有 action 收进 reducer，状态变化集中在一处，组件里只负责派发。

## renderWithHooks 的完整流程

`renderWithHooks` 做五件事：

1. 保存当前 Dispatcher 和当前 Fiber。
2. 把 `currentlyRenderingFiber` 设为当前 `workInProgress`。
3. 根据 `current` 是否为空选择挂载或更新 Dispatcher。
4. 执行组件函数。
5. 恢复 Dispatcher 和当前 Fiber，返回子元素。

```ts
function renderWithHooks(current, workInProgress, Component, props, secondArg, nextRenderLanes) {
  renderLanes = nextRenderLanes;
  currentlyRenderingFiber = workInProgress;
  workInProgress.memoizedState = null;
  workInProgress.updateQueue = null;
  workInProgress.lanes = NoLanes;

  ReactSharedInternals.H =
    current === null || current.memoizedState === null
      ? HooksDispatcherOnMount
      : HooksDispatcherOnUpdate;

  let children = Component(props, secondArg);

  if (didScheduleRenderPhaseUpdate) {
    do {
      didScheduleRenderPhaseUpdateDuringThisPass = false;
      children = renderWithHooksAgain(workInProgress, Component, props, secondArg);
    } while (didScheduleRenderPhaseUpdateDuringThisPass);
  }

  ReactSharedInternals.H = ContextOnlyDispatcher;
  currentlyRenderingFiber = null;
  return children;
}
```

执行前清空 `memoizedState` 和 `updateQueue`，是为了让本次渲染重新建链表。旧链表通过 `alternate` 读取，不会被破坏。

执行后必须恢复 `ContextOnlyDispatcher`。否则组件外继续调用 Hook 会误用上一次的渲染上下文，产生难以追踪的错误。

## 严格模式下的双调用

开发模式下，`StrictMode` 会再次执行组件函数：

```ts
shouldDoubleInvokeUserFnsInHooksDEV =
  (workInProgress.mode & StrictLegacyMode) !== NoMode;

if (shouldDoubleInvokeUserFnsInHooksDEV) {
  children = renderWithHooksAgain(workInProgress, Component, props, secondArg);
}
```

第二次执行复用同一份 Hook 状态，但会重新跑一遍组件体。它只在 `StrictLegacyMode` 下发生，用来发现渲染期的副作用，例如在函数里修改外部变量、发起请求、写 `localStorage`。

两次执行的结果必须一致。依赖随机数、当前时间或全局计数器的渲染逻辑，会在严格模式下表现出差异。正确做法是把这些副作用移到 Effect 或事件处理里。

`useMemo` 和 `useCallback` 在开发模式下也可能重新计算，不能依赖“只执行一次”来保证正确性。它们只是性能优化，不是语义保证。

## 多个组件的 Hook 归属

每个函数组件有独立的 `memoizedState` 链表，互不干扰。React 通过 `currentlyRenderingFiber` 判断当前 Hook 属于哪个组件。

组件 A 渲染时调用 `useState`，Hook 挂到 A 的 Fiber；组件 A 返回后，React 恢复上下文，再渲染组件 B，B 的 Hook 挂到 B 的 Fiber。

嵌套组件不会共享 Hook 链表。父组件调用 `useState`，子组件也调用 `useState`，它们是两条独立的链。

自定义 Hook 只是把多次 Hook 调用打包：

```ts
function useToggle(initial = false) {
  const [on, setOn] = useState(initial);
  const toggle = useCallback(() => setOn((value) => !value), []);
  return [on, toggle] as const;
}
```

`useToggle` 内部的两个 Hook 仍然挂在调用它的组件上，顺序按调用位置排列。自定义 Hook 没有独立的存储空间。

## 调试 Hook 链表

在浏览器里可以通过 Fiber 查看 Hook：

```js
const node = document.querySelector("button");
const fiber = node[Object.keys(node).find((key) => key.startsWith("__reactFiber"))];
let hook = fiber.return.memoizedState;
while (hook) {
  console.log(hook.memoizedState);
  hook = hook.next;
}
```

【示例，未验证】需要开发构建，并且从函数组件 Fiber 开始遍历。输出顺序就是 Hook 的调用顺序，可以用来确认状态属于哪一个 Hook。

生产环境不要依赖内部字段。调试优先用 React DevTools 的 Hooks 面板，它把链表翻译成可读的 Hook 列表。

## 状态相同为什么还会渲染

`setState` 传入相同值时，React 通常会跳过渲染，但这不是绝对保证：

- 队列里已有其他更新时，不能提前判断最终结果。
- 更新来自不同 Lane 时，可能需要分别处理。
- 父组件重新渲染时，子组件仍可能被带动。
- 使用了 `useReducer`，reducer 每次返回新对象时，引用不同。

```tsx
const [user, setUser] = useState({ name: "小明" });

<button onClick={() => setUser({ name: "小明" })}>更新</button>;
```

每次点击都会创建新对象，`Object.is` 比较为 `false`，组件重新渲染。想让相同内容不触发更新，要么复用原对象，要么在 reducer 里显式比较字段。

## 并发渲染中的 Hook

并发渲染可能同时存在两棵树的 Hook 链表：当前树的 `memoizedState` 和草稿树的 `memoizedState`。`updateWorkInProgressHook` 通过 `alternate` 读取当前树，把新节点写到草稿树。

渲染被中断时，草稿树的 Hook 链表保留在 Fiber 上。下一次恢复，React 从保存的 Hook 指针继续，不会重新执行已经完成的组件。

高优先级更新插队时，草稿树可能被丢弃。被丢弃的 Hook 节点不再被引用，等垃圾回收处理。当前树不受影响，因为它从未被修改。

这就是 Hooks 必须挂在 Fiber 上、不能存在组件闭包里的原因。闭包属于某一次执行，Fiber 属于跨渲染的实例。

## Hook 与组件身份

Hook 状态跟着 Fiber 走。Fiber 被复用，状态保留；Fiber 被重建，状态清空。

以下情况会重建 Fiber：

- `key` 变化。
- 元素类型变化，例如从 `<Counter>` 换成 `<Chart>`。
- 条件渲染中分支切换，旧节点被删除。
- 父节点位置变化且没有稳定 key。

```tsx
{isOpen ? <Panel key="open" /> : <Panel key="closed" />}
```

两个分支的 key 不同，切换时 Panel 会卸载再挂载，内部 state 和 Effect 全部重置。想保留状态，就使用相同的 key 和相同的组件类型。

这不是 Hooks 的特性，而是协调器的身份判断。理解 Fiber 复用规则，才能预测状态什么时候保留。

## useEffectEvent 的定位

React 19 的 `useEffectEvent` 用来读取最新值，而不把值加入依赖：

```tsx
const onVisit = useEffectEvent((url: string) => {
  logVisit(url, theme);
});

useEffect(() => {
  onVisit(pathname);
}, [pathname]);
```

`theme` 变化不会重新执行 Effect，但事件回调里读到的是最新 `theme`。它解决的是“Effect 依赖了不希望触发重跑的值”这类问题。

`useEffectEvent` 返回的函数只能在 Effect 内部调用。在渲染或事件处理里调用会破坏它的语义，React 会在开发模式给出警告。

它不能替代依赖数组。Effect 仍然要声明真正决定“何时执行”的值，只是把“读取最新值”与“触发时机”分开。

## Hooks 的性能边界

每个 Hook 都会创建节点、入队、比较依赖。几十个 Hook 的组件不会因此变慢，真正的开销来自渲染和提交。

常见误区是用 `useMemo` 包住所有计算。依赖不稳定时，缓存每次都失效，反而多了一次比较和内存分配。只缓存确实昂贵、依赖稳定的计算。

另一个误区是把所有状态塞进一个 `useReducer`。状态集中后，任何字段变化都会让读取整个对象的组件重渲染。按更新频率拆分状态，比追求“单一状态树”更实际。

衡量 Hook 优化是否有效，要看 Profiler 里的实际渲染次数和耗时。凭感觉加缓存，通常只是把代码变复杂。

## Effect 也是 Hook

`useEffect` 和 `useLayoutEffect` 共用一套结构：

```ts
const effect = {
  tag: HookHasEffect | HookPassive,
  create: () => {
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  },
  destroy: undefined,
  deps: [delay],
  next: null,
};
```

挂载时，Effect 被追加到函数组件 Fiber 的更新队列上，形成另一个环形链表。提交阶段再按标记执行创建或销毁。

依赖比较发生在渲染阶段。`areHookInputsEqual` 用 `Object.is` 逐项比较，全部相同就不打 `HookHasEffect` 标记，提交时跳过。

## 常见错误

在条件分支里调用 Hook。顺序错位后，状态会串到别的 Hook 上，报错信息通常只显示数量不一致。

在循环里调用 Hook。循环次数变化时同样会改变顺序，React 无法识别每个 Hook 的业务含义。

把 Hook 放在普通函数里调用。没有渲染上下文，Dispatcher 是 `ContextOnlyDispatcher`，直接报错。

依赖数组写错。少写依赖会读到旧闭包，多写依赖会导致每次渲染都执行。依赖应该由代码实际读取的值决定，不能靠猜。

Hooks 的链表结构解释了很多规则：顺序固定、不能在条件里调用、更新要排队。下一章看 Context、ref 和外部 store 怎样接入这套结构。
