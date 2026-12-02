<!-- status: verified -->

# Context、ref 与 useSyncExternalStore 内部

这三个能力看起来无关，实际都在解决“React 状态之外的数据怎样进入渲染”。先定位外部 store 的实现：

```bash
grep -n "function mountSyncExternalStore\|function updateSyncExternalStore" \
  node_modules/.pnpm/react-dom@19.3.1_react@19.3.1/node_modules/react-dom/cjs/react-dom-client.development.js
```

输出：

```text
8491:    function mountSyncExternalStore(subscribe, getSnapshot, getServerSnapshot) {
8544:    function updateSyncExternalStore(subscribe, getSnapshot, getServerSnapshot) {
```

Context 把值沿组件树传下去，ref 把 DOM 或命令式接口交出来，`useSyncExternalStore` 把 React 之外的可变数据接进来。三者的共同点是：都不属于普通 props，却必须参与渲染和提交的时机管理。

## Context 对象是什么

`createContext(defaultValue)` 返回一个普通对象：

```ts
const ThemeContext = createContext("light");

ThemeContext._currentValue;   // "light"
ThemeContext.Provider;        // 特殊组件
ThemeContext.Consumer;        // 旧式消费组件
```

`_currentValue` 保存当前正在渲染的树里最近一次 Provider 的值。它不是全局变量，渲染时会随 Provider 入栈、出栈。

![Context 的读取与传播](../assets/源码与实验篇/ch-76/context-propagation-concept.svg)

*图 76-1：只有真正读取过 value 的组件才会被标记更新，中间层可以跳过。*

Provider 的 `value` 变化时，React 需要找到所有读取过这个 Context 的组件，把它们标记为需要更新。这个查找过程叫传播。

## Provider 怎样入栈

渲染到 `Context.Provider` 时，`beginWork` 进入 `updateContextProvider`：

```ts
function updateContextProvider(current, workInProgress, renderLanes) {
  const context = workInProgress.type._context;
  const newProps = workInProgress.pendingProps;
  const oldProps = workInProgress.memoizedProps;
  const newValue = newProps.value;

  pushProvider(workInProgress, context, newValue);

  if (oldProps !== null) {
    const oldValue = oldProps.value;
    if (objectIs(oldValue, newValue)) {
      // 值没变，继续处理子节点
    } else {
      propagateContextChange(workInProgress, context, renderLanes);
    }
  }

  return reconcileChildren(current, workInProgress, newProps.children, renderLanes);
}
```

`pushProvider` 把新值写入 `context._currentValue`，同时记录到 Provider Fiber 的栈结构里。嵌套 Provider 时，内层值覆盖外层，子组件读取到最近的一层。

值没变时，React 不会传播更新，但仍然会协调子节点。子节点可能因为其他原因需要更新。

## 读取 Context 时发生了什么

`useContext` 最终调用 `readContext`：

```ts
function readContext(context) {
  const value = context._currentValue;
  const contextItem = {
    context,
    memoizedValue: value,
    next: null,
  };

  if (lastContextDependency === null) {
    lastContextDependency = contextItem;
    currentlyRenderingFiber.dependencies = {
      lanes: NoLanes,
      firstContext: contextItem,
    };
  } else {
    lastContextDependency = lastContextDependency.next = contextItem;
  }

  return value;
}
```

每次读取都会在当前 Fiber 的 `dependencies` 链表上记录一个节点。链表保存 Context 对象和读取到的值，供后续比较。

读取发生在渲染阶段，所以 `_currentValue` 必须指向当前正在渲染的 Provider。React 通过栈的入栈和出栈保证这一点，而不是靠组件层级推导。

## Context 变化怎样传播

Provider 的值变化时，`propagateContextChange` 从 Provider 的子节点开始向下遍历：

1. 检查当前 Fiber 的 `dependencies` 是否包含这个 Context。
2. 如果包含且旧值不同，把 Provider 的 Lane 合并到该 Fiber 的 `lanes`。
3. 沿 `return` 向上把 Lane 合并到祖先的 `childLanes`。
4. 继续遍历兄弟节点和子树。

```ts
function propagateContextChange(workInProgress, context, renderLanes) {
  let fiber = workInProgress.child;

  while (fiber !== null) {
    const dependencies = fiber.dependencies;
    if (dependencies !== null) {
      let dependency = dependencies.firstContext;
      while (dependency !== null) {
        if (dependency.context === context) {
          fiber.lanes = mergeLanes(fiber.lanes, renderLanes);
          const alternate = fiber.alternate;
          if (alternate !== null) {
            alternate.lanes = mergeLanes(alternate.lanes, renderLanes);
          }
          scheduleContextWorkOnParentPath(fiber.return, renderLanes, workInProgress);
          dependencies.lanes = mergeLanes(dependencies.lanes, renderLanes);
          break;
        }
        dependency = dependency.next;
      }
    }

    fiber = fiber.child !== null ? fiber.child : fiber.sibling;
  }
}
```

真实实现还要处理子树、Portal、Offscreen 和中断恢复，但核心就是“查依赖、标 Lane、向上汇总”。

没有被任何组件读取的 Context，变化时不会触发渲染。Provider 本身可能重渲染，但子树可以 bailout。

## value 为什么要求稳定

```tsx
<ThemeContext.Provider value={{ color: "red" }}>
  <Toolbar />
</ThemeContext.Provider>
```

每次父组件渲染都会创建新对象，`objectIs(oldValue, newValue)` 为 `false`，Provider 会认为值变了，向所有消费者传播更新。

即使 `color` 没变，消费者也会重新渲染。正确做法是缓存对象：

```tsx
const theme = useMemo(() => ({ color }), [color]);

<ThemeContext.Provider value={theme}>
  <Toolbar />
</ThemeContext.Provider>
```

这不是 Context 独有的问题，而是引用比较的通用规则。传给 Context 的值应该被视为不可变数据，变化时创建新对象，稳定时复用旧对象。

## ref 是普通 prop

React 19 里，`ref` 不再需要 `forwardRef` 转发。函数组件可以直接接收：

```tsx
function Input({ ref, ...props }: { ref?: React.Ref<HTMLInputElement> }) {
  return <input ref={ref} {...props} />;
}
```

元素对象上的 `ref` 会被协调器提取。宿主组件的 ref 指向 DOM 节点，类组件的 ref 指向实例，函数组件默认没有实例。

提交阶段，`commitAttachRef` 在 layout 阶段挂载 ref：

```ts
function commitAttachRef(finishedWork) {
  const ref = finishedWork.ref;
  if (ref !== null) {
    const instance = finishedWork.stateNode;
    if (typeof ref === "function") {
      const cleanup = ref(instance);
      finishedWork.refCleanup = typeof cleanup === "function" ? cleanup : null;
    } else {
      ref.current = instance;
    }
  }
}
```

卸载或 ref 变化时，`commitDetachRef` 先执行清理函数，再把 `ref.current` 置空。清理发生在 DOM 移除前，节点仍然可访问。

## useImperativeHandle

函数组件想把内部 DOM 或方法暴露给父组件，用 `useImperativeHandle`：

```tsx
function FancyInput({ ref }: { ref?: React.Ref<{ focus: () => void }> }) {
  const inputRef = useRef<HTMLInputElement>(null);

  useImperativeHandle(ref, () => ({
    focus() {
      inputRef.current?.focus();
    },
  }), []);

  return <input ref={inputRef} />;
}
```

它本质上是把 `ref` 当成一个 Effect：挂载时把对象赋给父组件的 ref，卸载时清理。不要用它暴露整个 DOM，接口越窄，组件越容易维护。

## useSyncExternalStore 的快照

外部 store 的共同问题是：数据在 React 之外变化，React 不知道什么时候该重新渲染。`useSyncExternalStore` 通过两个函数接入：

```ts
const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
```

- `subscribe` 注册监听器，store 变化时调用回调。
- `getSnapshot` 返回当前快照，必须是稳定值。
- `getServerSnapshot` 用于服务端渲染和水合。

挂载时，React 先读取快照，保存到 Hook 的 `memoizedState`，然后在 Effect 里订阅。订阅回调触发时，React 重新读取快照，与当前值比较，不同就强制同步渲染。

## 撕裂是什么

并发渲染可能把一次渲染拆成多段。如果外部 store 在渲染中途变化，不同组件可能读到不同版本的数据，界面出现“一半新、一半旧”，这叫撕裂。

`useSyncExternalStore` 的对策是：

1. 渲染阶段读取快照，记录到 Fiber。
2. 提交前再次读取，比较是否变化。
3. 变化则放弃本次提交，重新渲染。

它牺牲了一部分并发能力，换取一致性。React 自己的状态通过 Lane 管理，不需要这套检查；外部 store 不受 Lane 控制，只能靠快照校验。

## getSnapshot 必须缓存

```ts
// 错误：每次返回新对象
const snapshot = useSyncExternalStore(subscribe, () => ({
  count: store.count,
}));
```

每次调用都创建新对象，React 认为快照一直在变，触发无限重渲染。开发模式会警告 “The result of getSnapshot should be cached”。

正确做法是返回稳定引用：

```ts
const snapshot = useSyncExternalStore(
  store.subscribe,
  () => store.getState(),
  () => store.getInitialState()
);
```

`store.getState()` 返回同一个对象，直到状态真正变化。Zustand、Redux 等库都遵循这个约定。

## 常见错误

Context 的 value 每次新建对象，导致所有消费者重渲染。用 `useMemo` 或把状态拆成多个 Context。

在 Context 里放频繁变化的值，例如鼠标位置、滚动偏移。每次变化都传播到整棵子树，应该用外部 store 或 ref。

ref 回调里执行副作用，却没有返回清理函数。组件卸载后定时器、订阅仍然存在，严格模式下会重复执行。

`getSnapshot` 返回新数组或新对象，造成无限循环。快照必须是不可变引用，变化时整体替换。

## Context 不是全局状态

很多人把 Context 当成“React 自带的全局变量”，这个理解会带来两个问题。

第一，Context 的值来自最近的 Provider。同一棵组件树里可以有多层 Provider，不同子树读到不同的值。全局变量只有一个值，Context 不是。

第二，Context 没有选择器。Provider 的 value 变化时，所有读取过它的组件都会收到更新，无法只通知其中一部分。全局状态库通常支持按字段订阅，Context 不支持。

所以 Context 适合变化不频繁、读取范围明确的数据：主题、语言、当前用户、权限、依赖注入。鼠标位置、滚动偏移、输入框草稿这类高频数据不适合放进 Context。

需要高频更新时，可以用“Context 保存 store 实例，组件订阅 store 字段”的组合。Context 只负责把实例传下去，具体更新由外部 store 处理。

多个 Context 嵌套时，不要把所有字段塞进一个对象。按变化频率拆分，主题变化时不会连带语言、用户一起更新。

## ref 的时机与严格模式

ref 在 layout 阶段挂载，此时 DOM 已经插入文档，但浏览器还没绘制。可以在 ref 回调里读取尺寸、调用 `focus`、初始化第三方库。

内联 ref 回调有一个常见陷阱：

```tsx
<div ref={(node) => console.log(node)} />
```

每次渲染都会创建新函数，React 会先解绑旧 ref，再挂载新 ref。日志会重复出现，第三方库可能被反复初始化。

需要稳定回调时，用 `useCallback` 包住，或者把逻辑写进 `useEffect`。React 19 支持 ref 回调返回清理函数，适合处理“挂载时创建、卸载时销毁”的资源。

严格模式下，ref 可能经历挂载、清理、再挂载。清理函数必须能重复执行，且不依赖只执行一次的假设。没有清理的 ref 回调会在开发模式留下重复的监听器。

ref 不是 props 的替代品。它应该用于命令式操作：聚焦、滚动、播放、测量、集成非 React 库。能用 props 表达的交互，不要用 ref 绕过数据流。

把 ref 当成“逃生舱”而不是常规通道，组件的数据流才会保持可读。

## useSyncExternalStore 与状态库

Zustand 的核心订阅就建立在 `useSyncExternalStore` 上。组件调用 `useStore(selector)` 时，实际是订阅 store，并在快照变化时比较选择器的结果。

选择器让组件只关心自己用到的字段。store 更新时，Zustand 重新执行选择器，结果相同就跳过渲染。这个比较由库完成，React 只负责在快照变化时安排更新。

服务端渲染时，`getServerSnapshot` 必须返回初始状态。否则服务端和客户端读到不同的快照，水合时会出现内容不一致。

外部 store 的更新不受 React 事件系统管理。在 Promise、定时器、WebSocket 回调里修改 store，React 仍能通过订阅收到通知，但不会自动批处理。需要合并多次更新时，用库提供的批量接口或 `unstable_batchedUpdates`。

订阅数量很多时，每次 store 更新都要逐个通知，成本不可忽略。按页面或功能拆分 store，比维护一个巨大的全局对象更容易控制影响范围。

拆分的边界应该跟业务模块一致，而不是按字段数量机械切分。

## 三者怎么选

| 需求 | 首选 | 原因 |
| --- | --- | --- |
| 父子传递数据 | props | 显式、可追踪 |
| 跨多层传递低频数据 | Context | 不需要逐层透传 |
| 高频、按字段订阅 | 外部 store | 支持选择器和细粒度更新 |
| 访问 DOM 或命令式 API | ref | 提交后才有节点 |
| 集成非 React 数据源 | useSyncExternalStore | 快照一致、支持订阅 |

选择顺序不是固定的。数据只在两层之间传递时，props 最清楚；跨多层但变化很少时，Context 足够；更新频繁、消费者很多时，再引入外部 store。

不要因为“以后可能变大”就提前上全局状态。状态方案应该跟着实际痛点走，而不是跟着想象中的规模走。

## 排查 Context 引发的重渲染

消费者大面积重渲染时，先确认 Provider 的 value 是否每次新建。可以在 Provider 外层打印引用，或者在 React DevTools 的 Profiler 里查看每次提交的原因。

如果 value 稳定，消费者仍然更新，检查它是否读取了多个 Context，其中一个确实变化。Context 的依赖按对象记录，读取了就会订阅，不能只订阅其中一部分字段。

子树很大时，把不变的部分用 `children` 传进 Provider，避免它跟着 Provider 一起重新创建。Provider 只包住真正需要读取值的组件，范围越小，传播成本越低。

不要用 `React.memo` 包住消费者来“解决” Context 更新。memo 只比较 props，Context 变化会绕过它。真正的办法是让 value 稳定，或者把消费点拆得更细。

这三个能力都在处理“React 之外的数据”。Context 是树内的显式传递，ref 是提交后的命令式接口，外部 store 是跨渲染的一致性快照。下一章看 Suspense 和 Activity 怎样在挂起与隐藏时保留状态。
