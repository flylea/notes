<!-- status: verified -->

# Lane、位运算与更新优先级

先用 Node 验证位运算的表达方式：

```bash
node -e "
const Sync = 1, Input = 4, Default = 16, Transition = 128;
const lanes = Sync | Default | Transition;
console.log(lanes.toString(2));
console.log((lanes & -lanes).toString(2));
console.log((lanes & Default) !== 0);
console.log((lanes & ~Default).toString(2));
"
```

输出：

```text
10010001
1
true
10000001
```

一个整数就能表示“这一批更新包含哪些优先级”。取最高优先级就是取最低有效位，判断是否包含某类更新就是按位与。

![Lane 用位表示优先级与批次](../assets/源码与实验篇/ch-74/lane-bits-concept.svg)

*图 74-1：合并、取最高、判断与清除都通过位运算完成。*

## 为什么不用数字优先级

React 16 用 `expirationTime` 表示优先级：数字越小越紧急。这个模型能排序，但不擅长表示“一批更新”。

一次渲染可能同时包含多个来源的更新：用户输入、Transition、重试、水合。用单个数字只能选一个最高优先级，其他更新要么被丢弃，要么需要额外的数组记录。

Lane 用位表示集合。每个更新属于一个 Lane，多个 Lane 可以按位或合并成一组。渲染时可以只处理其中一部分，处理完再清除对应的位。

这不是单纯的“优先级数字”，而是“优先级集合 + 批次标记”。理解这一点，才能读懂 `lanes`、`childLanes`、`pendingLanes` 这些字段。

## Lane 的位布局

React 19 的 Lane 常量大致按优先级从低位到高位排列：

| Lane | 二进制位置 | 用途 |
| --- | --- | --- |
| `SyncLane` | 第 0 位 | 离散输入、必须同步 |
| `InputContinuousLane` | 第 2 位 | 连续输入，如滚动、拖拽 |
| `DefaultLane` | 第 4 位 | 普通更新 |
| `TransitionLane1` 到 `TransitionLane16` | 中间一段 | Transition 批次 |
| `RetryLane` | 靠后 | Suspense 重试 |
| `IdleLane` | 接近最高位 | 空闲任务 |
| `OffscreenLane` | 最高位之一 | 隐藏子树 |

中间还夹着 Hydration Lane、Deferred Lane 等。具体数值会随版本调整，读代码时以常量名为准。

低位数不代表一定先执行，但 React 的 `getHighestPriorityLane` 用 `lanes & -lanes` 取最低有效位，因此低位确实对应更高优先级。

## 四个基本操作

合并多个 Lane：

```ts
const nextLanes = root.pendingLanes | lane;
```

判断是否包含某个 Lane：

```ts
const hasDefault = (lanes & DefaultLane) !== 0;
```

取最高优先级：

```ts
const nextLane = lanes & -lanes;
```

移除已完成的 Lane：

```ts
const remaining = lanes & ~finishedLane;
```

`lanes & -lanes` 依赖补码：一个正数取负后，最低有效位保持不变，其余位取反。它与原数按位与，只剩最低有效位。

这些操作都是常数时间，不需要排序或遍历。React 在每次更新、每次渲染、每次提交时反复执行，位运算的开销可以忽略。

## Lane 组

单个 Lane 表示一类更新，Lane 组表示一组相关的 Lane：

```ts
const SyncLane = 0b0000000000000000000000000000001;
const InputContinuousLanes = InputContinuousLane | InputContinuousHydrationLane;
const DefaultLanes = DefaultLane | DefaultHydrationLane;
const TransitionLanes = TransitionLane1 | ... | TransitionLane16;
```

判断一组 Lane 是否有交集，用按位与：

```ts
if ((lanes & TransitionLanes) !== 0) {
  // 这次渲染包含 Transition
}
```

清除一组 Lane：

```ts
pendingLanes &= ~TransitionLanes;
```

组的存在让 React 可以整体处理一类更新，而不必逐个枚举。比如一次 Transition 渲染可能包含多个 TransitionLane，React 把它们当作同一批。

## pendingLanes 与 childLanes

根节点上的 `pendingLanes` 记录整棵树还有哪些更新没处理。每个 Fiber 上的 `childLanes` 记录子树里有哪些更新。

更新入队时，React 沿 `return` 向上遍历，把 Lane 合并到每个祖先的 `childLanes`，直到根节点：

```ts
function markUpdateLaneFromFiberToRoot(sourceFiber, lane) {
  sourceFiber.lanes |= lane;
  let node = sourceFiber.return;

  while (node !== null) {
    node.childLanes |= lane;
    node = node.return;
  }
}
```

渲染时，父节点检查 `childLanes` 就能决定是否进入子树，不需要遍历所有后代。这是 React 能在大型组件树中快速定位更新点的关键。

提交完成后，对应的 Lane 从 `lanes` 和 `childLanes` 中清除。漏清会导致 React 反复认为子树有更新。

## 批次与纠缠

两个 Lane 可能被“纠缠”（entangle）。纠缠表示它们必须一起处理，否则界面会出现不一致。

典型场景是 `useTransition` 里同时更新多个状态。如果只提交其中一部分，用户会看到一半新、一半旧的界面。React 把相关 Lane 合并到同一个批次，保证一起渲染、一起提交。

```ts
function entangleTransitionUpdate(root, queueLanes, lane) {
  if (isTransitionLane(lane)) {
    queueLanes = intersectLanes(queueLanes, root.pendingLanes);
    queueLanes |= lane;
    root.entangledLanes |= lane;
    root.entanglements[lane] = queueLanes;
  }
}
```

`entanglements` 是一个数组，用 Lane 的位置查对应的批次。它不是位运算能直接表达的，所以需要额外存储。

## 事件优先级映射

不同事件产生不同 Lane：

| 事件 | Lane | 原因 |
| --- | --- | --- |
| `click`、`keydown` | `SyncLane` 或离散 Lane | 用户期待立即反馈 |
| `mousemove`、`scroll` | `InputContinuousLane` | 高频但可以合并 |
| 普通 `setState` | `DefaultLane` | 默认优先级 |
| `startTransition` | `TransitionLane` | 可以被打断 |
| Suspense 重试 | `RetryLane` | 数据就绪后重试 |

离散事件必须同步提交，否则输入框会出现“输入了但没显示”的延迟。连续事件可以合并，滚动时不需要每一帧都提交。

`getEventPriority` 根据事件类型返回 Lane，`dispatchSetState` 再用这个 Lane 创建更新。事件系统和调度系统在这里对接。

## 从一次点击到一条 Lane

把链路连起来看：

1. 浏览器在根容器触发 `click`，React 的委托监听器收到事件。
2. `getEventPriority("click")` 返回离散优先级，对应 `SyncLane`。
3. 事件处理函数调用 `setCount`，`dispatchSetState` 请求 Lane。
4. `requestUpdateLane` 读取当前事件优先级，返回 `SyncLane`。
5. 更新对象带着 Lane 进入 Hook 队列。
6. `markUpdateLaneFromFiberToRoot` 把 Lane 合并到祖先的 `childLanes`。
7. `ensureRootIsScheduled` 发现同步 Lane，安排同步渲染。

如果是 `startTransition` 里的更新，第 2 步换成 Transition 上下文，第 4 步返回一个 TransitionLane，第 7 步走 Scheduler 的普通优先级。

同一条链路，只改优先级来源，执行方式就从同步变成可中断。这就是 Lane 把“更新来源”和“调度策略”解耦的价值。

## 同步队列与并发队列

根节点上保存两类待办：

```ts
root.syncQueue = {
  lanes: NoLanes,
  queue: null,
};
root.callbackNode = null;
root.callbackPriority = NoLane;
```

同步更新进入 `syncQueue`，由 `flushSyncCallbacks` 在当前调用栈里执行。并发更新交给 Scheduler，`callbackNode` 保存任务句柄，`callbackPriority` 记录当前任务的最高优先级。

当更高优先级的更新到来时，React 可以取消旧的 `callbackNode`，用新优先级重新调度。低优先级任务不会丢失，它的 Lane 仍在 `pendingLanes` 里，等下一次机会。

同步队列不能在渲染过程中执行。如果当前已经在渲染，新的同步更新会排队，等当前渲染完成后再处理。

## 优先级反转

低优先级更新先开始，高优先级更新后到，会怎样？

React 会中断当前渲染，保存已完成的工作，先处理高优先级更新。高优先级提交后，再回到低优先级任务。低优先级树如果依赖的数据已经变化，可能整体重做。

这就是并发的代价：工作可能被浪费。React 通过 bailout、缓存和 Lane 复用减少重复，但不能保证一次渲染一定完成。

优先级反转也可能发生在 I/O 上。Transition 渲染等待数据时，用户输入触发同步更新，输入先提交，Transition 在后台继续等待。用户不会因为后台加载而无法打字。

## 过期时间与 Lane 的区别

React 16 的 `expirationTime` 是绝对时间戳，越大越不紧急。它适合单个任务排序，不适合表示集合。

React 18 引入 Lane 后，优先级不再是单一数字，而是一组位。过期时间仍然存在，但只用于 Scheduler 的任务排序，不再直接决定 React 更新的批次。

两者关系：

| 概念 | 作用域 | 表示 |
| --- | --- | --- |
| Lane | React 更新 | 位集合 |
| expirationTime | Scheduler 任务 | 毫秒时间戳 |
| priorityLevel | Scheduler 队列 | 1 到 5 |

读旧文章时看到 `expirationTime` 参与 React 优先级判断，要意识到那是 React 17 及以前的模型。

## 选择正确的 Lane

大多数业务代码不需要直接选 Lane，调用 `setState`、`startTransition`、`useDeferredValue` 就够了。需要自定义时，问三个问题：

1. 这次更新是否必须立刻反映到界面？是就用同步 Lane。
2. 这次更新能否被用户的下一次输入打断？能就用 Transition Lane。
3. 这次更新是否由 Suspense 重试触发？是就用 Retry Lane。

选错 Lane 的典型症状：输入框打字卡顿，说明普通更新被放进了同步 Lane；加载状态一直不显示，说明更新被放进了过低的优先级，长期得不到执行。

调试时先看 React DevTools 的 Profiler，确认是渲染次数多还是单次渲染慢，再决定调优先级还是减少工作。

## Transition 批次怎样分配

每次调用 `startTransition`，React 从 Transition Lane 池里取一个空闲位：

```ts
function claimNextTransitionLane() {
  const lane = nextTransitionLane;
  nextTransitionLane <<= 1;
  if ((nextTransitionLane & TransitionLanes) === NoLanes) {
    nextTransitionLane = TransitionLane1;
  }
  return lane;
}
```

取完后指针左移，循环使用 16 个 Transition Lane。不同批次的 Transition 用不同位，避免互相覆盖。

同一批次里的多个更新共享一个 Lane，一起渲染、一起提交。两个独立的 Transition 可能拿到不同 Lane，优先级相同但批次不同。

批次不同意味着 React 可以只提交其中一批，而不会把另一批的半成品带上去。代价是批次越多，需要追踪的 Lane 越多，调度也越复杂。

当 Transition Lane 用完时，指针回到起点。旧批次如果还没完成，新的批次可能复用它的 Lane，React 通过 `entangledLanes` 和 `pendingLanes` 判断是否冲突。

## 重试与挂起

Suspense 捕获到未完成的 Promise 后，会给边界安排一个重试 Lane。重试不是普通更新，它要等 Promise 完成或超时后才触发。

```ts
pingSuspendedRoot(root, wakeable, pingedLanes);
```

`pingedLanes` 记录是哪个 Lane 触发了挂起。Promise resolve 时，React 只清除对应的 Lane，不会把其他更新一起重做。

如果边界内有多个 Suspense，重试会按 Lane 分别进行。一个数据源就绪不代表所有数据源就绪，React 需要知道每个边界各自等待什么。

重试 Lane 通常比普通更新低，但比空闲任务高。它不能无限重试，否则数据一直失败会让页面反复渲染。React 通过 `retryQueue` 和过期时间限制重试频率。

批次越多，需要追踪的 Lane 状态越多，调度成本也越高。

## 常见错误

把 Lane 当成普通数字比较大小。Lane 是位集合，`lanes > DefaultLane` 没有意义。要判断包含关系用按位与，要取最高优先级用 `lanes & -lanes`。

用 32 位有符号整数做位运算时，最高位是符号位。React 把 Lane 控制在 31 位以内，避免负数问题。自定义位标记时要注意这个边界。

忘记清除 Lane。更新完成后没有从 `pendingLanes` 移除，根节点会一直被标记为有工作，调度器反复安排渲染，表现为空转。

把所有更新都放进 `SyncLane`。同步更新不经过时间切片，连续触发会阻塞主线程。只有必须立刻反映到界面的输入才用同步优先级。

## 调试 Lane

React DevTools 的 Profiler 会显示每次渲染的原因，但不直接显示 Lane。需要在源码里打日志：

```ts
console.log("lanes", lanes.toString(2), "priority", getHighestPriorityLane(lanes));
```

【示例，未验证】需要修改本地 React 构建。二进制输出能直观看到哪些位被置上，比十进制数字容易对照常量。

生产环境不要保留这类日志。它会拖慢每次更新，也会暴露内部实现细节。

Lane 解决“这次渲染包含哪些更新、谁更急、哪些必须一起提交”。下一章看 Hooks 怎样把状态挂到 Fiber 上，并按顺序处理更新队列。
