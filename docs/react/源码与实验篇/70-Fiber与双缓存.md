<!-- status: verified -->

# Fiber：节点、树与双缓存

在开发构建里定位 Fiber 构造函数：

```bash
grep -n "function FiberNode\|function createFiber(" \
  node_modules/.pnpm/react-dom@19.3.1_react@19.3.1/node_modules/react-dom/cjs/react-dom-client.development.js
```

输出：

```text
95:    function createFiber(tag, pendingProps, key, mode) {
5064:    function FiberNode(tag, pendingProps, key, mode) {
```

`FiberNode` 是节点结构，`createFiber` 是带缓存的工厂。理解这两个函数，就理解了 React 为什么能把渲染拆开。

## Fiber 解决什么问题

早期渲染器递归调用组件，一旦开始就停不下来。组件树很深时，主线程被长时间占用，输入、动画和滚动都会卡住。

Fiber 把递归改成可遍历的链表。每个节点知道自己父节点、子节点和兄弟节点，渲染循环可以处理一个节点后暂停，下一次从保存的位置继续。

这也是“可中断渲染”的基础。中断不是终止，React 会保留当前进度，等主线程空闲后接着做；优先级更高的更新到来时，也可以丢弃草稿重新开始。

## 一个 Fiber 保存什么

字段很多，可以按职责分成五组：

| 分组 | 字段 | 用途 |
| --- | --- | --- |
| 身份 | `tag`、`key`、`elementType`、`type` | 判断节点种类与复用条件 |
| 树结构 | `return`、`child`、`sibling`、`index` | 遍历父子与兄弟 |
| 状态 | `memoizedProps`、`pendingProps`、`memoizedState`、`updateQueue` | 保存已提交数据与待处理更新 |
| 调度 | `lanes`、`childLanes` | 标记自身与子树有哪些待处理更新 |
| 提交 | `flags`、`subtreeFlags`、`deletions` | 记录插入、更新、删除等副作用 |

`tag` 是数字常量，表示函数组件、类组件、宿主组件、Fragment 等。`type` 是元素里的类型，函数组件就是那个函数。`stateNode` 保存宿主节点或类实例，函数组件通常为 `null`。

`memoizedState` 在函数组件上指向 Hooks 链表，在类组件上指向 state，在宿主组件上通常是 `null`。同一个字段在不同 `tag` 下含义不同，读代码前先确认节点类型。

构造函数的核心赋值可以简化成：

```ts
function FiberNode(tag, pendingProps, key, mode) {
  this.tag = tag;
  this.key = key;
  this.elementType = null;
  this.type = null;
  this.stateNode = null;

  this.return = null;
  this.child = null;
  this.sibling = null;
  this.index = 0;

  this.ref = null;
  this.refCleanup = null;

  this.pendingProps = pendingProps;
  this.memoizedProps = null;
  this.updateQueue = null;
  this.memoizedState = null;
  this.dependencies = null;

  this.mode = mode;
  this.flags = NoFlags;
  this.subtreeFlags = NoFlags;
  this.deletions = null;

  this.lanes = NoLanes;
  this.childLanes = NoLanes;
  this.alternate = null;
}
```

`refCleanup` 是 React 19 新增的字段，用来保存 ref 回调返回的清理函数。`dependencies` 记录 Context 依赖。`mode` 记录这棵子树是否处于并发、严格模式等环境。字段按创建顺序赋值，后面再由协调过程补齐。

`elementType` 和 `type` 大多数时候相同。使用 `memo`、`lazy` 包装后，`elementType` 保留外层对象，`type` 指向解析后的真实组件，协调时用前者判断是否需要重新解析。

## 节点怎样被创建

创建入口分几类：

| 来源 | 函数 | 说明 |
| --- | --- | --- |
| 元素 | `createFiberFromElement` | 读取 `type` 与 `key` |
| 文本 | `createFiberFromText` | 纯文本节点 |
| Fragment | `createFiberFromFragment` | 多个子节点 |
| Portal | `createFiberFromPortal` | 渲染到其他容器 |
| 类型与属性 | `createFiberFromTypeAndProps` | 根据函数、类、字符串判断 tag |

`createFiberFromElement` 不直接执行组件，只根据元素信息造节点：

```ts
function createFiberFromElement(element, mode, lanes) {
  const fiber = createFiberFromTypeAndProps(
    element.type,
    element.key,
    element.props,
    element._owner,
    mode,
    lanes
  );
  return fiber;
}
```

`lanes` 是创建时已知的优先级。后续更新会通过 `pendingProps` 和 `lanes` 写入这个节点。

## 复用与重置

更新时优先复用旧节点：

```ts
function createWorkInProgress(current, pendingProps) {
  let workInProgress = current.alternate;

  if (workInProgress === null) {
    workInProgress = createFiber(current.tag, pendingProps, current.key, current.mode);
    workInProgress.stateNode = current.stateNode;
    workInProgress.alternate = current;
    current.alternate = workInProgress;
  } else {
    workInProgress.pendingProps = pendingProps;
    workInProgress.flags = NoFlags;
    workInProgress.subtreeFlags = NoFlags;
    workInProgress.deletions = null;
  }

  workInProgress.lanes = current.lanes;
  workInProgress.child = current.child;
  workInProgress.memoizedProps = current.memoizedProps;
  workInProgress.memoizedState = current.memoizedState;
  workInProgress.updateQueue = current.updateQueue;
  return workInProgress;
}
```

复用不是简单克隆。`stateNode`、Hooks 链表、更新队列直接从旧树继承，`flags` 和 `deletions` 必须清空，因为它们是“本次提交”的临时记录。

如果不清空 `flags`，上一次已经提交的插入标记会被再次执行，DOM 出现重复节点。这类问题在自定义渲染器里很常见。

## 双缓存的生命周期

一次更新的完整过程：

| 步骤 | current | workInProgress |
| --- | --- | --- |
| 开始 | 屏幕上显示的树 | 由 `createWorkInProgress` 创建 |
| 渲染 | 保持不变 | 逐节点构建 |
| 中断 | 保持不变 | 保留进度或丢弃重建 |
| 提交 | 保持不变 | 执行 DOM 变更 |
| 切换 | 变成旧树 | 变成新的 current |

提交完成后，`root.current` 指向新树，旧树通过 `alternate` 保留。下一次更新时，旧树又成为草稿的基础。两棵树轮流扮演角色，所以叫双缓存。

首次挂载时没有旧树，`current` 为 `null`，所有节点都是新建。卸载时整棵树被移除，`root.current` 置空，双缓存结束。

切换发生在 mutation 之后、layout 之前。此时 DOM 已经是新界面，但 `root.current` 还指向旧树。layout 阶段的 Effect 和 ref 通过新树的 Fiber 执行，读取 `root.current` 时才能拿到最新结果。

如果提交过程抛错，切换可能不会发生。旧树仍然是 current，React 需要在恢复时重新计算。这就是提交阶段必须记录错误、不能假装成功的原因。

## lanes 与 childLanes

`lanes` 记录当前节点自身有哪些待处理更新，`childLanes` 记录子树里有哪些更新。父节点不需要遍历所有后代，只检查 `childLanes` 就能知道这棵子树是否还有工作。

```ts
if (!includesSomeLane(renderLanes, workInProgress.childLanes)) {
  return null; // 整个子树都可以跳过
}
```

这就是优先级渲染能快速跳过大量节点的原因。每个 Fiber 像一个索引，把“哪里有更新”逐层汇总到根。

更新完成后，对应的 Lane 会从 `lanes` 和 `childLanes` 中清除。忘记清除会导致 React 反复渲染同一棵子树，表现为 CPU 占用高但界面不变。

## 在浏览器里观察 Fiber

开发构建会把 Fiber 挂到 DOM 节点上：

```js
const button = document.querySelector("button");
const key = Object.keys(button).find((name) => name.startsWith("__reactFiber"));
const fiber = button[key];

console.log(fiber.tag, fiber.type, fiber.memoizedProps);
console.log(fiber.return?.type, fiber.child?.type, fiber.sibling?.type);
```

【示例，未验证】需要在开发构建的页面控制台执行。`tag` 是数字，`type` 是标签名或组件函数，`return`、`child`、`sibling` 就是树指针。生产构建的键名会变，不保证可访问。

用这段代码可以从一个按钮向上找到它所在的组件，向下找到子节点。调试“这个节点为什么被重建”时，比只看 React DevTools 的树更直接。

## tag 与 mode

`tag` 是数字常量，决定 `beginWork` 进入哪个分支。常见值：

| tag | 节点类型 | 典型 `stateNode` |
| --- | --- | --- |
| `FunctionComponent` | 函数组件 | `null` |
| `ClassComponent` | 类组件 | 类实例 |
| `HostRoot` | 根节点 | `FiberRootNode` |
| `HostComponent` | DOM 元素 | DOM 节点 |
| `HostText` | 文本节点 | 文本节点 |
| `Fragment` | 片段 | `null` |
| `SuspenseComponent` | 挂起边界 | `null` |
| `OffscreenComponent` | 隐藏或恢复子树 | `null` |

数字值随版本可能调整，读代码时用常量名而不是数字。`tag` 决定 Fiber 能做什么，`type` 决定它渲染什么，两者不要混用。

`mode` 是一组位标记，记录这棵子树是否处于并发渲染、严格模式或服务端渲染环境。子 Fiber 创建时继承父节点的 `mode`，所以模式是整棵子树共享的。

一个 Fiber 的完整生命周期：

1. 创建：`createFiberFromElement` 根据元素造节点。
2. 挂载：`beginWork` 执行组件，`completeWork` 创建 DOM。
3. 提交：插入 DOM，挂载 ref，执行 Effect。
4. 更新：复用 `alternate`，比较 props 与 state。
5. 卸载：加入 `deletions`，清理 Effect、ref 和 DOM。

每次更新都会重置 `flags`、`subtreeFlags`、`deletions`，但保留 `stateNode`、`memoizedState`、`updateQueue`。前者记录“本次提交要做什么”，后者保存“跨渲染要保留什么”。把字段分成这两类，读源码时就不容易被大量赋值绕晕。

## 树指针与遍历

一棵 Fiber 树只有三个方向：

- `child` 指向第一个子节点。
- `sibling` 指向下一个兄弟节点。
- `return` 指向父节点。

没有 `children` 数组。兄弟节点用链表串起来，插入和删除只需要改几个指针，不需要移动数组元素。

遍历规则是深度优先：

1. 有 `child` 就向下。
2. 没有子节点就完成当前节点。
3. 有 `sibling` 就转向兄弟。
4. 没有兄弟就回到 `return`，继续完成父节点。

`beginWork` 和 `completeWork` 就是围绕这套指针工作的。`beginWork` 向下创建或复用节点，`completeWork` 在叶子节点收口，再沿 `return` 向上冒泡标记。

## 双缓存

![current 树与 workInProgress 树](../assets/源码与实验篇/ch-70/fiber-double-buffer-concept.svg)

*图 70-1：两棵树通过 alternate 互相引用，提交时整体切换。*

屏幕上正在使用的树叫 `current`。渲染阶段构建的草稿叫 `workInProgress`。每个 Fiber 通过 `alternate` 指向另一棵树上的对应节点。

首次挂载时 `current` 为空，React 创建整棵 `workInProgress`。更新时，React 尽量复用 `current` 上的节点，把新结果写进对应的 `alternate`。提交完成后执行：

```ts
root.current = finishedWork;
```

两棵树交换角色。旧树不删除，留作下一次更新的草稿。这样浏览器始终有一棵完整的树可以显示，不会看到构建到一半的界面。

复用逻辑在 `createWorkInProgress` 里：如果 `alternate` 存在，就重置字段继续用；不存在才新建。频繁更新的页面能少分配大量对象。

## flags 与删除

渲染阶段不能直接改 DOM，只能记录“提交时要做什么”。这些记录写在 `flags` 上：

| 标志 | 含义 |
| --- | --- |
| `Placement` | 插入新节点或移动位置 |
| `Update` | 更新属性或文本 |
| `ChildDeletion` | 删除子节点 |
| `Passive` | 有 `useEffect` 待执行 |
| `Ref` | 需要挂载或解绑 ref |

子节点的标记会向上合并到 `subtreeFlags`。提交时如果父节点的 `subtreeFlags` 为 0，整棵子树可以跳过，不需要逐层检查。

删除的节点放在父 Fiber 的 `deletions` 数组里。提交阶段先处理删除，再处理插入和更新，避免新旧节点同时留在页面上。

## Fiber 的内存成本

每个挂载组件至少对应一个 Fiber 对象，字段有几十个。一个上万节点的页面，Fiber 树本身就占不少内存。双缓存还会多保留一棵结构相同的树，虽然宿主节点共享，节点对象仍然成对存在。

React 通过复用 `alternate` 控制分配，避免每次更新都创建整棵树。卸载时整棵子树被移除，引用断开后由垃圾回收处理。

如果页面滚动时不断挂载新的 Fiber 而不卸载旧的，内存会持续上涨。长列表要用虚拟滚动，把同时挂载的节点数量控制在可视区域附近。

内存分析工具里，Fiber 通常显示为普通对象，不容易直接识别。可以通过 DOM 节点上的 `__reactFiber` 引用反查，确认它为什么没有被回收。

生产环境不要依赖这些内部字段做业务判断。

## Fiber 与元素的区别

| 项目 | 元素 | Fiber |
| --- | --- | --- |
| 生命周期 | 每次渲染重新创建 | 跨渲染复用 |
| 内容 | `type`、`key`、`props` | 树指针、状态、优先级、副作用 |
| 数量 | 每次描述一份 | 每个挂载实例一份 |
| 是否可变 | 开发期冻结 | 渲染期间可写 |

元素回答“应该显示什么”，Fiber 回答“这份描述对应哪个实例、上次是什么、这次要改什么”。两者不能互相替代。

## 常见误解

“Fiber 就是虚拟 DOM”不准确。虚拟 DOM 通常指元素树这份描述；Fiber 是渲染器内部的工作节点，带有状态、优先级和副作用。可以说 Fiber 树是 React 对组件树的内部表示。

“每个组件都有一个 Fiber”也不完全对。Fragment、Suspense、Offscreen 等也有 Fiber，它们不对应真实组件。文本节点同样有 Fiber。

“双缓存会保留两份 DOM”同样不对。两棵树共享大部分宿主节点，只有需要变更的部分才创建新节点。DOM 始终只有一份。

理解节点和树之后，下一步看 React 怎样沿着这棵树走完一次渲染。
