<!-- status: verified -->

# beginWork、completeWork 与协调

继续用开发构建定位两个核心函数：

```bash
grep -n "function beginWork\|function completeWork" \
  node_modules/.pnpm/react-dom@19.3.1_react@19.3.1/node_modules/react-dom/cjs/react-dom-client.development.js
```

输出：

```text
12052:    function beginWork(current, workInProgress, renderLanes) {
12883:    function completeWork(current, workInProgress, renderLanes) {
```

一次渲染就是反复调用这两个函数。向下时 `beginWork`，向上时 `completeWork`，直到回到根节点。

![一次深度优先的 render 遍历](../assets/源码与实验篇/ch-71/render-traversal-concept.svg)

*图 71-1：beginWork 向下，completeWork 向上，兄弟节点处理完再回到父节点。*

## 渲染循环

简化的循环：

```ts
function workLoopConcurrent() {
  while (workInProgress !== null && !shouldYield()) {
    performUnitOfWork(workInProgress);
  }
}

function performUnitOfWork(unit) {
  const next = beginWork(unit);
  unit.memoizedProps = unit.pendingProps;

  if (next === null) {
    completeUnitOfWork(unit);
  } else {
    workInProgress = next;
  }
}
```

`beginWork` 返回下一个要处理的子节点。返回 `null` 表示没有子节点，进入完成阶段。`completeUnitOfWork` 会调用 `completeWork`，然后尝试兄弟节点，没有兄弟就继续回到父节点。

同步渲染用 `workLoopSync`，不检查时间片；并发渲染用 `workLoopConcurrent`，每个节点后检查 `shouldYield()`。

## beginWork 做什么

`beginWork` 是一个大分支，根据 `tag` 调用不同更新函数：

| tag | 处理函数 | 主要工作 |
| --- | --- | --- |
| `FunctionComponent` | `updateFunctionComponent` | 执行组件，调用 Hooks |
| `ClassComponent` | `updateClassComponent` | 创建实例，调用生命周期 |
| `HostComponent` | `updateHostComponent` | 比较 DOM 属性 |
| `HostText` | `updateHostText` | 比较文本内容 |
| `Fragment` | `updateFragment` | 处理子节点列表 |
| `SuspenseComponent` | `updateSuspenseComponent` | 判断显示内容还是 fallback |

函数组件的核心是：

```ts
let nextChildren = renderWithHooks(
  current,
  workInProgress,
  Component,
  nextProps,
  context,
  renderLanes
);
```

`renderWithHooks` 会设置当前 Fiber、切换 Hooks Dispatcher、执行组件函数，最后返回新的子元素。组件返回的可以是元素、数组、字符串、`null`，协调阶段统一处理这些形态。

函数组件的完整分支可以简化成：

```ts
function updateFunctionComponent(current, workInProgress, Component, nextProps, renderLanes) {
  const nextChildren = renderWithHooks(
    current,
    workInProgress,
    Component,
    nextProps,
    context,
    renderLanes
  );

  reconcileChildren(current, workInProgress, nextChildren, renderLanes);
  return workInProgress.child;
}
```

`renderWithHooks` 执行组件函数时，`workInProgress` 已经挂到全局的 `currentlyRenderingFiber` 上。`useState`、`useEffect` 通过这些全局变量知道当前在渲染哪个组件。组件返回后，`reconcileChildren` 才根据返回值创建子 Fiber。

组件函数抛错时，`beginWork` 不会继续协调子节点，而是把错误交给上层错误边界处理。这就是为什么错误边界只能捕获渲染阶段抛出的错误，捕获不到事件回调和异步回调里的错误。

## 什么时候可以跳过

不是每次更新都要重新执行组件。满足以下条件时，`beginWork` 可以提前返回：

- 新旧 props 相同。
- 当前 Fiber 没有待处理的更新。
- Context 依赖没有变化。

这个判断叫 bailout。跳过组件执行后，如果子树也没有待处理更新，整棵子树都能复用：

```ts
if (current !== null && !includesSomeLane(renderLanes, workInProgress.childLanes)) {
  return null;
}
```

返回 `null` 后，渲染循环进入 `completeWork`，但不会重新创建 DOM。props 相同、state 没变、Context 没变，界面自然不会变。

`props` 相同用的是引用比较。父组件每次渲染都创建新对象或新函数时，子组件即使内容没变也会被判定为新 props，bailout 失效。这是 `memo` 和稳定引用存在的现实原因。

bailout 分两层。第一层在 `beginWork` 入口，判断当前 Fiber 自身有没有工作；第二层在协调子节点时，判断子树有没有工作。第一层通过后返回 `null`，循环进入 `completeWork`，但不会重新创建节点。

```ts
function bailoutOnAlreadyFinishedWork(current, workInProgress, renderLanes) {
  if (!includesSomeLane(renderLanes, workInProgress.childLanes)) {
    return null;
  }

  cloneChildFibers(current, workInProgress);
  return workInProgress.child;
}
```

如果子树还有更新，就不能直接返回 `null`，否则那些更新会丢失。此时 React 克隆子 Fiber 链表，保留结构，让循环继续向下找到真正需要更新的节点。

Context 变化也会让 bailout 失效。组件读取了 Context，Provider 的 value 变化后，`dependencies` 上的 Lane 会命中，即使 props 没变也必须重新执行。第 76 章会看依赖是怎样记录的。

## 协调子节点

组件返回新元素后，`reconcileChildren` 比较新旧子节点。入口根据新子节点形态分流：

| 新子节点 | 处理方式 |
| --- | --- |
| 单个元素 | `reconcileSingleElement` |
| 文本 | `reconcileSingleTextNode` |
| 数组 | `reconcileChildrenArray` |
| Fragment | `reconcileChildrenArray` 或单个处理 |
| `null` | 删除旧子节点 |

单节点比较先看 `key`，再看 `type`。都相同就复用 Fiber，只更新 `pendingProps`；不同就创建新 Fiber，并把旧节点标记删除。

数组比较更复杂。React 先按顺序对比，遇到 key 不匹配时建立剩余节点的 Map，再按 key 查找可复用项。最后统一处理移动和删除。

以 `[a, b, c]` 变成 `[b, a, c]` 为例：

1. 第一轮按位置比较，`a` 与 `b` 的 key 不同，第一轮提前结束。
2. 把旧树剩余的 `b`、`c` 放进 Map，键是 key。
3. 遍历新数组，`b` 命中 Map，标记复用；`a` 也命中；`c` 命中。
4. 比较新旧索引，位置变化的节点打上 `Placement`。
5. Map 里没有被消费的旧节点加入删除列表。

React 用 `lastPlacedIndex` 判断是否需要移动。新节点的旧索引小于 `lastPlacedIndex`，说明它需要往右移；否则只更新索引。这个算法不追求最少移动次数，而是用一次遍历得到稳定结果。

没有 key 时，Map 的键退化成索引，插入一项会让后面的节点全部错位。React 仍然能渲染，但组件状态会跟着错误的 Fiber 走。

## 宿主节点的属性比较

`completeWork` 更新宿主节点时，会调用 `updateProperties` 比较新旧 props：

```ts
if (current !== null && workInProgress.stateNode != null) {
  updateHostComponent(current, workInProgress, type, newProps);
}
```

属性比较只处理变化的部分：

- 事件监听器变化时，更新根容器上的委托记录。
- `style` 逐项比较，删除不再存在的字段。
- `dangerouslySetInnerHTML` 单独处理，避免和子节点冲突。
- 布尔属性、字符串属性按 DOM 规则写入。

文本节点比较更直接：新旧文本不同就标记 `Update`，提交时设置 `nodeValue`。文本内容不会创建子 Fiber。

属性比较在渲染阶段完成，真正的 `setAttribute`、`removeAttribute` 在提交阶段执行。这样即使渲染被中断，页面也不会出现属性只改了一半的节点。

协调只创建 Fiber 和打标记，不写 DOM。DOM 操作留到提交阶段。

## completeWork 做什么

`completeWork` 从叶子往上收口。宿主组件的主要步骤：

1. 根据 `type` 创建 DOM 节点，或复用已有节点。
2. 把子节点的 DOM 追加到当前节点。
3. 设置初始属性、事件和文本内容。
4. 把子树标记合并到 `subtreeFlags`。

创建顺序是自底向上：先完成 `li`，再完成 `ul`。父节点拿到子节点时，子节点的 DOM 已经存在，可以直接 `appendChild`。

```ts
if (current === null) {
  const instance = createInstance(type, newProps, rootContainer);
  appendAllChildren(instance, workInProgress);
  workInProgress.stateNode = instance;
  finalizeInitialChildren(instance, type, newProps);
}
```

更新时不再创建节点，只比较属性差异并标记 `Update`。文本节点直接比较 `memoizedProps` 和 `pendingProps`。

`completeWork` 末尾调用 `bubbleProperties`，把子节点的 `flags` 汇总到父节点的 `subtreeFlags`。这样提交阶段看到父节点没有子树标记，就能整棵跳过。

冒泡只传递“有副作用”的标记，不传递具体操作。父节点知道子树里有插入，但不知道是哪一个节点；提交阶段仍然要向下遍历，直到找到带 `Placement` 的 Fiber。

## Suspense 与错误边界在 beginWork 的分支

`SuspenseComponent` 的 `beginWork` 不直接执行子组件，而是先判断当前是否处于挂起状态：

- 有 `thenable` 未完成时，渲染 fallback。
- 数据已经就绪时，渲染主内容。
- 主内容再次挂起时，重新捕获并安排重试。

错误边界在类组件的 `updateClassComponent` 里处理。`getDerivedStateFromError` 和 `componentDidCatch` 让组件有机会把错误转成 UI。函数组件没有等价的生命周期，只能用外层类组件或框架提供的边界。

两者都依赖 `beginWork` 的返回值。返回 fallback 或错误 UI 后，协调器继续处理新的子树，旧子树被隐藏或删除。

## 打印遍历顺序

想确认遍历顺序，可以在开发构建里给 `beginWork` 和 `completeWork` 加日志：

```js
const name = (fiber) =>
  typeof fiber.type === "string" ? fiber.type : fiber.type?.name ?? fiber.tag;

console.log("begin", name(workInProgress));
```

【示例，未验证】需要修改本地 React 构建或在调试器里打断点。输出会按深度优先顺序出现，和前面那张结构图的顺序一致。

不要在生产依赖里改 React 源码。想观察行为，优先用 React DevTools 的组件树和 Profiler，或者在自己的组件里打日志。

## appendAllChildren 与 Portal

`appendAllChildren` 并不是只遍历直接子节点。它会跳过不是宿主节点的 Fiber，一直向下找到最近的 DOM 节点：

```ts
function appendAllChildren(parent, workInProgress) {
  let node = workInProgress.child;
  while (node !== null) {
    if (node.tag === HostComponent || node.tag === HostText) {
      appendInitialChild(parent, node.stateNode);
    } else if (node.child !== null) {
      node.child.return = node;
      node = node.child;
      continue;
    }
    if (node === workInProgress) return;
    while (node.sibling === null) {
      if (node.return === null || node.return === workInProgress) return;
      node = node.return;
    }
    node.sibling.return = node.return;
    node = node.sibling;
  }
}
```

函数组件、Context、Fragment 没有 DOM，必须穿透它们继续找真正的宿主节点。这就是组件层级和 DOM 层级不一致时，React 仍能正确插入节点的原因。

Portal 是例外。Portal 的子树渲染到另一个容器，不能追加到当前父节点。`completeWork` 遇到 `HostPortal` 时保留自己的容器引用，提交阶段把子节点插入那个容器。

## 协调阶段的状态提升

`beginWork` 里还有一个容易忽略的分支：渲染阶段更新。

```tsx
function List({ items }: { items: string[] }) {
  const [query, setQuery] = useState("");

  if (query === "" && items.length > 0) {
    setQuery(items[0]);
  }

  return <div>{query}</div>;
}
```

在渲染过程中调用 `setState`，React 不会立刻重渲染，而是把更新放进队列，等当前组件执行完后重新执行一次。这叫渲染阶段更新，只允许更新当前正在渲染的组件。

更新其他组件会在开发模式报错，因为协调器无法在构建一棵树的过程中安全地修改另一棵子树。需要联动时，用事件处理或 Effect，而不是在 render 里改别人的状态。

## 协调出错时先看什么

列表顺序错乱，先检查 key 是否稳定，再看是否在列表中间插入。组件状态串位，通常是 key 用了下标或随机数。

组件不更新，先确认 props 是否每次都是新对象，再检查是否被 `memo` 包住但比较函数永远返回 `true`。Context 不更新，检查 Provider 的 value 是否每次新建，以及消费组件是否真的读取了它。

DOM 属性和预期不符，检查是否同时写了受控属性和 `defaultValue`，或者自定义组件把未知属性透传到了 DOM。协调器只负责比较，属性语义由宿主实现决定。

子树整段不更新，检查父组件是否总是返回相同引用。比如把 `children` 存在 `useRef` 里、或者用 `useMemo` 缓存了一个永远不失效的元素，协调器会认为整棵子树没有变化。

确认这一点，可以在组件函数里打日志，观察它到底有没有重新执行。

## 一棵树的遍历顺序

以这个结构为例：

```tsx
<div>
  <h1>标题</h1>
  <ul>
    <li>一</li>
    <li>二</li>
  </ul>
</div>
```

遍历顺序：

```text
begin div
  begin h1
  complete h1
  begin ul
    begin li 一
    complete li 一
    begin li 二
    complete li 二
  complete ul
complete div
```

`h1` 完成后不会立刻完成 `div`，而是转向 `ul`。只有所有子节点和兄弟节点都完成，父节点才进入 `completeWork`。

## 边界与故障

在 `beginWork` 或组件函数里读取 `offsetHeight`、`getBoundingClientRect` 会触发强制同步布局。此时 DOM 还没提交，读到的是旧值，而且会打断渲染节奏。需要测量时放到 `useLayoutEffect`。

在协调阶段修改外部变量、发请求、订阅事件同样不合适。组件函数可能执行两次、被丢弃或重做，重复副作用会累积。

列表使用数组下标作为 key，会在插入时把后续项全部判定为更新。状态保存在 Fiber 上时，错误复用会让输入框内容串行。第 9 章已经讨论过 key，这里看到的是它在协调器里的具体后果。

`beginWork` 决定“新树长什么样”，`completeWork` 决定“宿主节点怎样拼起来”。两者都完成后，才轮到 commit 把变化写到页面。
