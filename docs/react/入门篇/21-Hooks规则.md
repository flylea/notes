<!-- status: verified -->

# Hooks 规则与常用 Hooks 选择

组件需要记住状态、同步外部系统、读取 Context 或优化计算时，会使用 Hooks。Hooks 不是普通函数，它们依赖固定的调用顺序。

先看一条不能违反的规则：

```tsx
function App({ loggedIn }: { loggedIn: boolean }) {
  if (loggedIn) {
    const [name, setName] = useState("林舟");
  }
  // ...
}
```

这段代码在条件里调用 `useState`。第一次渲染 `loggedIn` 为 true，Hooks 顺序是 1；第二次为 false，这个 Hook 不存在，React 无法把状态对应回原来的位置。

Hooks 只能在组件函数或自定义 Hook 的顶层调用，不能放进条件、循环、嵌套函数或事件处理函数里。

## 常用 Hooks 地图

| Hook | 解决的问题 | 典型场景 |
| --- | --- | --- |
| `useState` | 保存组件状态 | 输入值、开关、列表 |
| `useReducer` | 管理复杂状态变化 | 上传流程、编辑器 |
| `useEffect` | 同步外部系统 | 标题、订阅、连接 |
| `useRef` | 保存可变值或 DOM 引用 | 聚焦、计时器 id |
| `useContext` | 读取 Context | 主题、当前用户 |
| `useMemo` | 缓存计算结果 | 昂贵计算 |
| `useCallback` | 稳定函数引用 | 传给 memo 子组件 |
| `useTransition` | 标记非紧急更新 | 搜索、页面切换 |
| `useDeferredValue` | 延迟显示某个值 | 大列表筛选 |
| `useOptimistic` | 先显示预期结果 | 点赞、添加评论 |
| `useActionState` | 管理 Action 结果 | 表单提交 |
| `useFormStatus` | 读取表单提交状态 | 提交按钮 pending |
| `useEffectEvent` | 在 Effect 中读取最新值 | 订阅回调、连接消息 |
| `use` | 读取 Promise 或 Context | 异步数据、深层 Context |
| `useId` | 生成稳定 id | label 与 input 关联 |

这张表不是要求每个项目全部使用。大多数页面只用 `useState`、`useEffect`、`useRef` 和少量 `useMemo` 就能完成。

## 先判断问题类型

遇到需求时，先问“这是哪类问题”，不要先想 Hook 名字：

### 需要记住数据

用 `useState`。如果多个字段必须一起变化，再考虑 `useReducer`。

### 需要和外部系统同步

用 `useEffect`。如果只是根据 props 算一个显示值，不需要 Effect。

### 需要访问 DOM

用 `useRef`。如果能用 state 和 props 描述，不要直接操作 DOM。

### 需要跨层传值

用 Context。Context 适合主题、语言、当前用户这类树级信息，不适合所有数据都塞进去。

### 需要优化计算

先用 Profiler 或实际卡顿确认。React Compiler 能自动处理很多缓存，手动 `useMemo` 和 `useCallback` 只在有证据时使用。

### 需要处理异步提交

先用 Actions 和 `useActionState`。它们把 pending、结果和错误收进 React 的提交模型，比手写多个布尔状态更清楚。

### 需要订阅外部数据源

浏览器 API、第三方 store 这类 React 之外的数据源，可以用 `useSyncExternalStore` 订阅。它保证服务端渲染和客户端水合读到一致的快照，不需要自己用 Effect 维护一份镜像 state。

![从问题类型选择常用 Hook](../assets/入门篇/ch-21/hooks-overview-concept.svg)

*图 21-1：先判断是状态、外部同步、DOM、跨层数据还是异步提交，再选择对应 Hook。*

## Hooks 的调用顺序

React 不靠变量名识别 Hook，而靠调用顺序。每个组件实例在 Fiber 里有一条 Hook 链表，可以把它想成一排编号的槽位。

第一次渲染时，React 按调用顺序往链表上追加节点：

```text
第 1 个 useState  -> 槽位 1：count
第 1 个 useEffect  -> 槽位 2：标题同步
第 1 个 useRef     -> 槽位 3：计时器 id
```

第二次渲染时，React 不重新按名字查找，而是让一个游标从头往后走：第 1 个 Hook 调用读槽位 1，第 2 个读槽位 2，第 3 个读槽位 3。

```tsx
function Counter() {
  const [count, setCount] = useState(0);   // 槽位 1
  const ref = useRef(0);                    // 槽位 2
  useEffect(() => {                         // 槽位 3
    document.title = String(count);
  }, [count]);
}
```

只要每次渲染的调用顺序一致，槽位就能和变量对应上。顺序一变，游标就会读错位置。

![Hook 按调用顺序对应状态槽位，条件调用会让后续槽位错位](../assets/入门篇/ch-21/hook-slots-concept.svg)

*图 21-2：React 依靠固定顺序把 Hook 调用映射到组件实例的状态槽位。*

所以下面这些写法都不行：

```tsx
if (visible) {
  useEffect(() => {}, []);
}

items.map((item) => {
  const [open, setOpen] = useState(false);
});

function handleClick() {
  useState(0);
}
```

条件调用为什么危险，可以看一个具体例子：

```tsx
function App({ loggedIn }: { loggedIn: boolean }) {
  if (loggedIn) {
    const [name, setName] = useState("林舟");  // 有时是槽位 1
  }
  const [count, setCount] = useState(0);       // 有时是槽位 1，有时是槽位 2
}
```

`loggedIn` 为 true 时，`name` 占槽位 1，`count` 占槽位 2。下一次变成 false，`count` 去读槽位 1，拿到的是上一次的 `name`。类型可能不匹配，值也可能完全错位。React 宁愿在开发环境直接报错，也不让这种错误悄悄发生。

需要条件逻辑时，把条件放在 Hook 内部：

```tsx
useEffect(() => {
  if (!visible) return;
  // ...
}, [visible]);
```

提前 `return` 也会造成同样的问题：

```tsx
function Panel({ open }: { open: boolean }) {
  if (!open) return null;          // 后面的 Hook 被跳过
  const [width, setWidth] = useState(0);
}
```

`open` 变化时，Hook 数量跟着变，槽位无法对应。正确做法是把 Hook 放在提前返回之前，或者把需要条件执行的逻辑拆进子组件。

## 自定义 Hook 也遵守规则

自定义 Hook 必须以 `use` 开头：

```tsx
function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
```

它本质上仍是在组件渲染期间调用其他 Hooks，所以也必须在顶层调用。普通工具函数不要叫 `useSomething`，否则 ESLint 会按 Hook 规则检查它。

自定义 Hook 没有自己的状态槽位。`useDocumentTitle` 里的 `useEffect` 使用的是调用它的那个组件的槽位。两个组件调用同一个自定义 Hook，会各自拥有一份状态，不会共享。

## 不要用手写缓存替代测量

`useMemo` 和 `useCallback` 不是默认配置。它们自身也要保存依赖、比较值，滥用会让代码更难读：

```tsx
const total = useMemo(
  () => items.reduce((sum, item) => sum + item.price, 0),
  [items],
);
```

只有计算确实昂贵，或者引用稳定会影响子组件、Effect 依赖时，才需要这层缓存。React Compiler 能自动处理一部分记忆化，手动缓存应该由 Profiler 或明确的行为问题驱动。

## Hooks 规则靠工具检查

配置 `eslint-plugin-react-hooks`，让编辑器在保存时提示：

- Hook 是否在条件或循环里调用。
- Effect 依赖是否缺失。
- 是否在 Effect 里直接更新 state 导致额外渲染。

规则不是装饰。条件调用 Hook 造成的错误很难在运行时定位，提前在编辑器里拦住，成本最低。

## 自定义 Hook 不是越多越好

只有当一组 Hook 逻辑在多个地方重复，或者单独命名能明显降低组件阅读成本时，才抽自定义 Hook。一个只在单处使用、没有任何复用的 Hook，可能只是把代码搬到了另一个文件。

## Context 不是状态管理库

`useContext` 只负责读取祖先提供的值，不负责更新、缓存、选择器或持久化。用 Context 保存全局状态时，提供值的组件仍然要用 `useState` 或 `useReducer` 管理变化。

Context 的值一变，所有读取它的组件都会重新渲染。频繁变化的大对象不适合直接放进 Context；可以拆分读写 Context、缩小 Provider 范围，或者改用带选择器的 Zustand。第 35、36 章会展开这两条路。

## Hook 不是越新越好

`useActionState`、`useOptimistic` 和 `use` 解决的是特定问题，不是 `useState` 的替代品。一个简单的开关仍然用 `useState`，一个只在提交时读取的搜索框仍然可以用 `FormData`。

选择 Hook 时先看数据流：值从哪里来、谁修改、需不需要触发渲染、失败时怎样恢复。工具只是最后一步。把新 Hook 当成流行写法堆进组件，通常会让状态更难追踪。

## 不要在循环里生成独立状态

下面这种写法不合法：

```tsx
items.map((item) => {
  const [open, setOpen] = useState(false);
});
```

Hooks 数量必须在每次渲染中保持一致。正确做法是把每一项拆成独立组件：

```tsx
function TaskRow({ task }: { task: Task }) {
  const [open, setOpen] = useState(false);
  return <li>{task.title}</li>;
}
```

每个 `TaskRow` 有自己的 state，列表只负责渲染组件。需要记录哪一项展开时，把展开 id 放到父级 state，或者使用受控展开。

## 先在浏览器里验证

Hook 选择没有统一答案。写完先确认：

- 页面是否按预期更新。
- 切换数据后有没有残留状态。
- 快速操作时有没有旧请求覆盖新结果。
- 卸载组件后是否还有日志或错误。

这些问题在浏览器里观察得到，不一定要先写测试。等行为稳定，再把关键路径交给自动化验证。

选 Hook 之前先问“这个值需不需要触发渲染”。需要，就考虑 state 或 reducer；不需要，但要在多次渲染间保留，就用 ref。这个判断能排除不少过度设计，也能避免把 DOM 引用写进 state 后引发无意义的更新。

下一章把重复的状态逻辑抽成自定义 Hook，并解释为什么两个组件调用同一个 Hook 不会共享状态。
