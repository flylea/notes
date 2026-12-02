<!-- status: verified -->

# Scheduler：时间切片与任务队列

Scheduler 是一个独立包，可以单独读。先看它的两个关键常量：

```bash
grep -n "frameInterval = 5\|MessageChannel\|shouldYieldToHost" \
  node_modules/.pnpm/scheduler@0.28.0/node_modules/scheduler/cjs/scheduler.development.js
```

输出：

```text
166:    function shouldYieldToHost() {
214:        frameInterval = 5,
220:    else if ("undefined" !== typeof MessageChannel) {
221:      var channel = new MessageChannel(),
```

`frameInterval` 是 5 毫秒，`MessageChannel` 负责把工作切成多个消息。React 的并发渲染就建立在这套机制上。

![Scheduler 的一轮工作循环](../assets/源码与实验篇/ch-73/scheduler-loop-concept.svg)

*图 73-1：任务按过期时间排序，时间片用完就保存进度，下一条消息继续。*

## 为什么需要调度器

浏览器主线程同时负责 JavaScript、样式计算、布局和绘制。一段 JavaScript 连续执行 200 毫秒，用户在这段时间里点击按钮没有反应，输入框也不更新。

浏览器的性能指标通常把超过 50 毫秒的任务称为长任务。长任务不只会让交互变慢，还会推迟下一帧的绘制，造成掉帧。

调度器要做的不是让任务变快，而是把长任务拆成小段，在段与段之间把主线程还给浏览器。输入事件、布局和绘制先执行，剩下的计算下一段继续。

这和 Web Worker 不同。Web Worker 是真正的并行线程，不能直接访问 DOM；Scheduler 仍在主线程，只是主动让出执行权。

## 两个队列

Scheduler 维护两个最小堆：

| 队列 | 保存什么 | 排序依据 |
| --- | --- | --- |
| `taskQueue` | 可以立即执行的任务 | `expirationTime` |
| `timerQueue` | 设置了延迟的任务 | `startTime` |

延迟任务到期后从 `timerQueue` 移到 `taskQueue`。最小堆让取最早到期的任务只需看堆顶，不需要每次排序整个数组。

每个任务至少包含：

```ts
type Task = {
  id: number;
  callback: (didTimeout: boolean) => boolean;
  priorityLevel: number;
  startTime: number;
  expirationTime: number;
  sortIndex: number;
};
```

`callback` 返回 `true` 表示任务还没做完，需要再次排队。React 的渲染循环就利用这个返回值：时间片用完时保存进度并返回 `true`。

## 优先级与过期时间

Scheduler 暴露五个优先级：

| 优先级 | 值 | 超时时间 | 典型用途 |
| --- | --- | --- | --- |
| `ImmediatePriority` | 1 | -1 毫秒 | 必须立刻执行 |
| `UserBlockingPriority` | 2 | 250 毫秒 | 用户输入 |
| `NormalPriority` | 3 | 5000 毫秒 | 普通更新 |
| `LowPriority` | 4 | 10000 毫秒 | 可以延后 |
| `IdlePriority` | 5 | 1073741823 毫秒 | 空闲时执行 |

超时时间不是“等这么久才执行”，而是“最晚多久必须开始”。任务入队时计算：

```ts
expirationTime = startTime + timeout;
```

过期时间越早，优先级越高。已经过期的任务会忽略时间片，连续执行到完成，避免低优先级任务永远轮不到。

Immediate 的超时是 -1，意味着入队时就已经过期。它用于必须同步完成的工作，例如离散输入触发的更新。

## 工作循环

简化后的循环：

```ts
function workLoop(hasTimeRemaining, currentTime) {
  let currentTask = peek(taskQueue);

  while (currentTask !== null) {
    const expired = currentTask.expirationTime <= currentTime;
    if (!expired && !hasTimeRemaining) {
      break;
    }

    const callback = currentTask.callback;
    currentTask.callback = null;
    const didContinue = callback(expired);

    if (didContinue) {
      currentTask.callback = callback;
      break;
    }

    pop(taskQueue);
    currentTask = peek(taskQueue);
  }
}
```

每一轮取出堆顶任务，判断是否过期或还有时间。任务返回 `true` 就保留在堆里，等下一个消息继续；返回 `false` 就弹出，处理下一个任务。

`hasTimeRemaining` 由宿主环境提供。浏览器里由 `shouldYieldToHost` 判断，Node 环境里可以总是返回 `true`。

## 时间片怎么算

```ts
function shouldYieldToHost() {
  return getCurrentTime() - startTime >= frameInterval;
}
```

默认 `frameInterval` 是 5 毫秒。

帧率可以配置：

```ts
Scheduler.unstable_forceFrameRate(60);
```

60 帧对应约 16.7 毫秒一帧，为什么只给 5 毫秒？因为一帧里还要留时间做样式计算、布局、绘制和浏览器自身的工作。JavaScript 用掉全部 16 毫秒，其他阶段就没有余量。

5 毫秒是启发式值，不是硬性保证。机器慢、任务重时，单段仍可能超过 5 毫秒，因为检查只在任务边界发生，不能在函数中间强行暂停。

## 为什么用 MessageChannel

常见疑问是：为什么不用 `setTimeout(fn, 0)`？

浏览器对嵌套的 `setTimeout` 有最小延迟限制，通常至少 4 毫秒。连续切片会产生大量额外延迟。后台标签页还会进一步节流，定时器可能几百毫秒才执行一次。

`requestAnimationFrame` 也不合适。它只在下一帧绘制前调用，如果标签页不可见就停止；而且它适合做动画，不适合在帧内切分计算。

`MessageChannel` 产生的是宏任务，浏览器处理完当前任务和渲染后就会派发，不会被 4 毫秒限制。React 用它实现 `schedulePerformWorkUntilDeadline`：

```ts
const channel = new MessageChannel();
channel.port1.onmessage = performWorkUntilDeadline;
channel.port2.postMessage(null);
```

在不支持 `MessageChannel` 的环境里，调度器退回 `setTimeout`。这也是 Node 和旧浏览器里切片精度较差的原因。

## 与 Lane 的关系

Scheduler 管“任务什么时候执行”，Lane 管“哪次更新更重要”。两者不是同一层：

| 层 | 负责 | 例子 |
| --- | --- | --- |
| Lane | 更新分类、批次、优先级 | `SyncLane`、`DefaultLane` |
| Scheduler | 任务排队、时间切片 | `NormalPriority`、`UserBlockingPriority` |

React 把 Lane 映射成 Scheduler 优先级：

- 同步 Lane 走同步队列，不经过 Scheduler。
- 连续输入对应的 Lane 使用 `UserBlockingPriority`。
- 普通更新使用 `NormalPriority`。
- Transition 使用更低优先级，允许被输入打断。

映射表在 `ReactEventPriorities.js` 和 `ReactFiberRootScheduler.js` 里。Lane 决定“先算谁”，Scheduler 决定“什么时候算、算多久让出”。

## 过期与饥饿

低优先级任务一直被打断，会不会永远不执行？

不会。每个任务都有过期时间，等待越久优先级越高。超过过期时间后，`expired` 为真，调度器不再检查时间片，连续执行到完成。

这带来另一个问题：一批任务同时过期，会连续占用主线程，页面又变卡。React 通过限制批量大小、拆分 Lane、在提交后让出等方式缓解，但不能完全消除。

调度器不是实时系统，不能保证“250 毫秒内一定响应”。它只提供尽力而为的顺序和切片。

## 延迟任务与取消

`scheduleCallback` 的第三个参数可以指定延迟：

```ts
Scheduler.unstable_scheduleCallback(
  Scheduler.unstable_NormalPriority,
  callback,
  { delay: 2000 }
);
```

带延迟的任务先进入 `timerQueue`，按开始时间排序。`advanceTimers` 在主循环前后检查，把已经到期的任务移到 `taskQueue`。延迟任务不会被提前执行，即使主线程空闲。

取消任务用返回的 task 对象：

```ts
const task = Scheduler.unstable_scheduleCallback(priority, callback);
Scheduler.unstable_cancelCallback(task);
```

取消只是把 `callback` 置空，任务对象仍留在堆里，等轮到时跳过。频繁创建和取消会产生垃圾，React 会尽量复用自己的任务句柄。

## 调度器与事件循环

浏览器的一轮事件循环大致是：

1. 执行一个宏任务。
2. 执行所有微任务。
3. 必要时进行样式计算和布局。
4. 绘制。
5. 进入下一轮。

Scheduler 的消息是宏任务。它在当前宏任务和微任务结束后执行，执行一段时间后主动 `postMessage` 安排下一段。浏览器在这两段之间有机会处理输入和绘制。

微任务（`Promise.then`、`queueMicrotask`）会在当前宏任务结束前全部清空。用微任务做切片没有意义，因为浏览器没有机会插进来。

这也是为什么调度器不能用 `Promise.resolve().then` 实现让出。它必须把控制权交回事件循环。

## 任务队列的堆操作

最小堆只保证堆顶最小，不保证整个数组有序。插入和删除的复杂度是 `O(log n)`，取最小值是 `O(1)`。

核心操作：

```ts
function push(queue, task) {
  const index = queue.length;
  queue.push(task);
  siftUp(queue, index);
}

function pop(queue) {
  const last = queue.pop();
  if (queue.length > 0) {
    queue[0] = last;
    siftDown(queue, 0);
  }
}
```

`sortIndex` 决定堆中的顺序：`timerQueue` 用开始时间，`taskQueue` 用过期时间。相同时间时按 id 排序，保证先入先出。

React 的调度器没有使用优先队列库，而是手写堆，减少依赖和分配。读源码时看到 `push`、`pop`、`peek` 就是这套结构。

## 宿主环境的差异

浏览器、Node、React Native 的调度能力不同：

| 环境 | 让出方式 | 精度 |
| --- | --- | --- |
| 浏览器 | `MessageChannel` | 较高 |
| 旧浏览器 | `setTimeout` | 受 4 毫秒限制 |
| Node | `setImmediate` 或 `setTimeout` | 取决于实现 |
| React Native | 宿主提供的调度接口 | 由运行时应答 |

Scheduler 通过 `schedulePerformWorkUntilDeadline` 做环境适配。React 核心不直接依赖 `window` 或 `document`，这样同一套协调器可以跑在服务端和原生端。

在服务端渲染时没有时间切片，所有工作同步完成。服务端不需要响应输入，切片反而增加复杂度。

## 切片与批量更新

时间切片解决“长任务阻塞”，批量更新解决“多次更新重复渲染”。两者经常一起出现，但不是同一件事。

一次事件里连续调用三次 `setState`，React 会把它们合并成一个 Lane 批次，只渲染一次。这个合并发生在调度之前，不依赖时间切片。

如果三次更新分别来自不同事件，React 可能安排多次渲染。Scheduler 只能决定这些渲染谁先执行、每次执行多久，不能把它们自动合并。

理解分工后，优化方向就清楚了：减少不必要的更新用批量和 memo，缩短单次渲染用切片和虚拟化。

## 调度器的开销

每个任务都要创建对象、入堆、出堆、计算过期时间。更新非常频繁时，调度本身也会成为开销。

React 对同步更新走单独的同步队列，绕过 Scheduler；对连续输入做优先级合并；对相同 Lane 的更新复用已有任务。这些优化都是为了避免“调度比工作还贵”。

不要在小程序里手动调用 Scheduler。它是 React 的内部依赖，版本和 API 都不稳定。需要切片时，用 `startTransition` 或 `useDeferredValue` 表达意图，让 React 决定怎么调度。

调度器的行为也会受浏览器省电模式、后台标签页和低电量策略影响，不能把它当成精确的定时器。

需要稳定帧率时，应该在动画层使用 `requestAnimationFrame`，而不是依赖调度器的 5 毫秒假设。

不同浏览器对后台标签页的节流策略不同，这类差异只能在目标环境实测。

## 不能切片的地方

渲染阶段可以切片，提交阶段不能。DOM 变更必须一次性完成，否则用户会看到半成品。布局读取、同步测量、`flushSync` 也会强制回到同步执行。

所以优化并发应用时，重点是把工作留在 render 阶段，减少提交阶段的同步操作。把大量计算塞进 `useLayoutEffect`，等于主动放弃时间切片。

## 调试调度行为

React DevTools 的 Profiler 能显示每次提交的耗时，但看不到 Scheduler 的排队过程。需要观察切片时，可以在开发构建里给 `performWorkUntilDeadline` 打断点，或者用 Performance 面板看长任务是否被切成了多段。

【示例，未验证】Performance 面板里，一段被切片的渲染会显示为多个短任务，中间夹着浏览器处理输入或绘制的任务。没有切片时是一个明显超过 50 毫秒的长条。

切片的目标不是让总时间变短，而是让主线程有机会处理更紧急的事。理解这一点，就不会把 Scheduler 当成性能优化银弹。

下一章看 Lane：React 怎样用一个整数同时表示优先级、批次和挂起状态。
