<!-- status: verified -->

# 复杂状态：useReducer 与状态机

一个上传流程可能有四种状态：

- 空闲。
- 上传中。
- 成功。
- 失败。

如果用多个 `useState`，很容易出现“上传中为 true，同时又显示成功”的组合。`useReducer` 把这些状态收成一个对象和一组明确动作。

## useReducer 的基本写法

```tsx
import { useReducer } from "react";

type State =
  | { status: "idle" }
  | { status: "uploading"; progress: number }
  | { status: "success"; url: string }
  | { status: "error"; message: string };

type Action =
  | { type: "start" }
  | { type: "progress"; value: number }
  | { type: "success"; url: string }
  | { type: "fail"; message: string }
  | { type: "reset" };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "start":
      return { status: "uploading", progress: 0 };
    case "progress":
      return { status: "uploading", progress: action.value };
    case "success":
      return { status: "success", url: action.url };
    case "fail":
      return { status: "error", message: action.message };
    case "reset":
      return { status: "idle" };
  }
}
```

组件里使用：

```tsx
const [state, dispatch] = useReducer(reducer, { status: "idle" });
```

`state` 是当前状态，`dispatch` 用来发送动作：

```tsx
dispatch({ type: "start" });
dispatch({ type: "progress", value: 40 });
dispatch({ type: "success", url: "/files/report.pdf" });
```

组件只说“发生了什么”，reducer 决定“状态怎样变”。

如果初始状态需要根据 props 计算，可以传第三个参数：

```tsx
function createInitialState(initialTitle: string): State {
  return initialTitle
    ? { status: "idle" }
    : { status: "error", message: "缺少任务标题" };
}

const [state, dispatch] = useReducer(
  reducer,
  initialTitle,
  createInitialState,
);
```

`useReducer(reducer, initialArg, init)` 会调用 `init(initialArg)` 得到初始状态。这样初始化逻辑有名字，也不会在每次渲染时重复执行。直接把对象传给第二个参数也可以，但它只适合静态初始值。

## reducer 必须是纯函数

同一个输入必须得到同一个输出，不能在里面发请求、写 localStorage 或修改外部变量：

```tsx
function reducer(state: State, action: Action): State {
  if (action.type === "save") {
    localStorage.setItem("draft", JSON.stringify(state));
  }
  return state;
}
```

这不是 reducer 的工作。需要持久化时，在事件处理函数或 Effect 里做。reducer 只负责计算下一个状态。

也不要直接修改旧 state：

```tsx
state.tasks.push(action.task);
return state;
```

应返回新对象：

```tsx
return {
  ...state,
  tasks: [...state.tasks, action.task],
};
```

## 什么时候用 useReducer

适合的情况：

- 多个字段必须一起变化。
- 状态有明确的状态机和合法转换。
- 更新逻辑复杂，放在组件里太长。
- 需要把动作记录下来，便于调试。
- 多个事件都在修改同一组状态。

不适合的情况：

- 只是一个布尔开关。
- 一个输入框对应一个字符串。
- 更新逻辑只有一行。
- 团队还没有建立 action 命名约定，reducer 反而增加阅读成本。

`useReducer` 不是“高级版 useState”。它适合把复杂变化集中起来，不适合把所有小组件都改造成 reducer。

![事件发送 action，reducer 计算新状态，组件重新渲染](../assets/入门篇/ch-16/usereducer-complex-state-concept.svg)

*图 16-1：dispatch 发送动作，reducer 返回完整的新状态，组件只负责显示。*

## 把 action 设计成业务语言

不推荐把 action 写成底层赋值：

```tsx
dispatch({ type: "setTasks", tasks: newTasks });
```

更推荐写业务动作：

```tsx
dispatch({ type: "taskAdded", title: "补监控" });
dispatch({ type: "taskToggled", id: "t1" });
dispatch({ type: "completedCleared" });
```

业务动作让 reducer 掌握“怎样改”，调用方不需要提前拼好整个状态。动作名也更容易出现在日志和调试记录里。

把状态机写成一张转换表，能提前发现非法路径：

| 当前状态 | 动作 | 下一个状态 |
| --- | --- | --- |
| `idle` | `start` | `uploading` |
| `uploading` | `progress` | `uploading` |
| `uploading` | `success` | `success` |
| `uploading` | `fail` | `error` |
| `success` / `error` | `reset` | `idle` |
| `idle` | `progress` | 忽略，保持 `idle` |

最后一行很重要。空闲状态收到进度事件，说明调用顺序有问题或者旧请求迟到了。reducer 不应该把 `idle` 直接变成 `uploading`，否则一个过期的进度回调就能让界面重新显示上传中。

```tsx
function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "start":
      return state.status === "idle"
        ? { status: "uploading", progress: 0 }
        : state;
    case "progress":
      return state.status === "uploading"
        ? { ...state, progress: action.value }
        : state;
    case "success":
      return state.status === "uploading"
        ? { status: "success", url: action.url }
        : state;
    case "fail":
      return state.status === "uploading"
        ? { status: "error", message: action.message }
        : state;
    case "reset":
      return { status: "idle" };
    default: {
      const exhaustive: never = action;
      return exhaustive;
    }
  }
}
```

每个分支都先检查当前状态，非法动作直接返回原状态。这样旧请求、重复点击和乱序回调不会把界面带进不存在的组合。

不是所有 reducer 都要写得这么严格。一个简单的计数器收到未知 action 时返回原状态就够了。状态之间存在明确业务顺序时，才值得把转换表写进代码。转换表越复杂，越应该用测试或类型把每条边固定下来。

## reducer 不等于事件日志

reducer 接收 action，但不自动保存历史。需要撤销、重放或审计时，要额外设计：

- 保存哪些 action。
- action 是否包含完整数据。
- 撤销时是否要发新的补偿 action。
- 历史记录保留多久。

不要把每次 dispatch 都直接写进 localStorage。action 里可能有用户输入、token 或大对象。先定义可记录的事件结构，再决定存储位置和脱敏规则。

如果只是调试，可以在开发环境打印 action 和下一个状态。生产环境不要长期打印完整状态，任务描述和用户信息可能进入控制台。

## 状态机让非法状态无法表示

上传状态用联合类型表示：

```ts
type State =
  | { status: "idle" }
  | { status: "uploading"; progress: number }
  | { status: "success"; url: string }
  | { status: "error"; message: string };
```

`success` 状态没有 `progress`，`uploading` 状态没有 `url`。TypeScript 会检查你有没有在错误状态下读取不存在的字段。

这比下面这种写法更安全：

```ts
type State = {
  loading: boolean;
  success: boolean;
  error: string | null;
  progress: number;
  url: string | null;
};
```

后一种写法允许 `loading` 和 `success` 同时为 true。状态机把非法组合从类型层面排除掉。

## reducer 和 useState 怎样选

一个输入框、一个开关、一个选中 id，用 `useState` 最直接。上传流程、编辑器的撤销重做、多人权限变更，状态之间存在合法转换，才适合 `useReducer`。

不要因为 reducer 看起来“更工程化”就把所有状态都搬进去。一个只有 `setOpen(true)` 的弹窗，写 reducer 需要 action 类型、switch 和 dispatch，阅读成本明显更高。

判断标准是：更新逻辑是否复杂到值得单独命名。只要组件里的多个 `setState` 开始互相约束，或者同一个动作要同时改三四个字段，就可以考虑 reducer。

## dispatch 不会立刻返回新状态

`dispatch` 只是发送动作，当前事件处理函数里的 `state` 仍然是这次渲染的快照：

```tsx
dispatch({ type: "start" });
console.log(state.status); // 仍然是旧状态
```

不要在 dispatch 后立刻读取 state 期待新值。需要基于新状态做下一步时，把逻辑放进 reducer 的返回值，或者在 Effect 里观察状态变化。把 dispatch 当成“向 reducer 发消息”，不是“对变量赋值”。

## switch 要有兜底分支

下面这个 reducer 少写了 default：

```tsx
function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "start":
      return { status: "uploading", progress: 0 };
    case "success":
      return { status: "success", url: action.url };
  }
}
```

当 action 是 `reset` 时，函数走到末尾没有 return，结果是 `undefined`。下一次渲染读 `state.status` 就会直接崩溃。

两种处理方式：

```tsx
default:
  return state;
```

或者用 `never` 做穷尽检查：

```tsx
default: {
  const exhaustive: never = action;
  return exhaustive;
}
```

前者适合允许未知 action 的场景，后者适合要求所有 action 都被处理的封闭状态机。新增 action 而忘记写分支时，`never` 会在编译时报错，比运行时才发现 `undefined` 更早。

## dispatch 的引用是稳定的

React 保证同一个 `useReducer` 返回的 `dispatch` 在多次渲染之间保持不变。把 `dispatch` 放进 Effect 依赖数组通常不会造成重复执行，也不需要再包一层 `useCallback`。

稳定不代表可以忽略语义。`dispatch` 只负责发送动作，不负责执行顺序之外的副作用。需要“上传成功后跳转”时，不要在 reducer 里调用导航，也不要在 dispatch 后立刻假设状态已经更新。让 reducer 返回 `success`，再在组件里根据 `state.status` 决定显示结果或触发下一步。

如果多个组件都要 dispatch，优先把动作函数包成语义化的回调，而不是把裸 `dispatch` 传到很远。例如 `onRetry={() => dispatch({ type: "retry" })}` 比让子组件知道 action 结构更容易维护。

## reducer 可以放到组件外

纯 reducer 不依赖组件内部变量，可以放到单独文件：

```text
features/upload/
├── UploadPanel.tsx
└── upload-reducer.ts
```

组件文件只保留 JSX 和事件，reducer 单独导出 `State`、`Action` 和 `reducer`。这样更新逻辑可以单独阅读，也方便在多个组件里复用。

不要把 reducer 写成一个巨大的 switch，把所有业务都塞进去。一个 reducer 只管理一个状态机。任务状态和上传状态是两套变化，不要合并成一个“全局 reducer”。

## action 要有明确的所有者

`{ type: "update" }` 这种 action 太模糊，不知道更新什么。`{ type: "taskCompleted", id }` 更明确地表达业务事件。

action 类型可以用可辨识联合：

```ts
type Action =
  | { type: "taskAdded"; title: string }
  | { type: "taskCompleted"; id: string }
  | { type: "taskDeleted"; id: string };
```

TypeScript 会根据 `type` 收窄 payload，reducer 里写错字段会直接报错。action 是业务语言，不是数据库命令，尽量让调用方传意图，而不是提前拼好整个新状态。

## 派生值不要塞进状态机

能由现有状态算出来的值，不要另存一份。例如任务列表已经在 state 里，`remaining` 和 `visibleTasks` 就应该在渲染时计算：

```tsx
const remaining = tasks.filter((task) => !task.done).length;
const visibleTasks = tasks.filter((task) => matchesFilter(task, filter));
```

如果把 `remaining` 也放进 reducer，每次添加、完成和删除都要记得同步更新。漏掉一处，页面上的数字就会和列表对不上。派生值只在计算确实昂贵时再考虑缓存，而不是先复制成第二份状态。

真正需要放进状态机的是无法从其他数据推导的信息，例如当前步骤、错误原因和上传进度。判断时可以问一句：删掉这个字段后，能否从其余状态重新算出来？能算出来，就优先保留单一数据源。

下一章解释 render 为什么必须是纯的，以及 StrictMode 为什么会让你看到两次执行。
