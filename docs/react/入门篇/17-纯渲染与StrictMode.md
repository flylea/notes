<!-- status: verified -->

# 纯渲染与 StrictMode：render 里为什么不能写副作用

下面这个组件每次渲染都会写一次 localStorage：

```tsx
function Counter() {
  const [count, setCount] = useState(0);
  localStorage.setItem("count", String(count));

  return (
    <button onClick={() => setCount(count + 1)}>
      {count}
    </button>
  );
}
```

在开发环境打开 StrictMode，组件函数可能执行两次，`localStorage` 也会写两次。更麻烦的是，某次渲染可能没有提交，存储里却已经写进了一个没有出现在页面上的值。

render 应该只计算界面，不修改外部世界。

## 纯函数是什么

纯函数有两个条件：

1. 相同输入得到相同输出。
2. 不修改函数外部的东西。

```tsx
function formatPrice(price: number) {
  return `¥${price.toFixed(2)}`;
}
```

给定 `12`，永远返回 `¥12.00`。它不写数据库，不发请求，也不改全局变量。

组件函数也应该尽量纯：

```tsx
function TaskCard({ title, done }: { title: string; done: boolean }) {
  const label = done ? "已完成" : "进行中";
  return (
    <li>
      {title}（{label}）
    </li>
  );
}
```

同样的 `title` 和 `done`，返回同样的界面描述。它不依赖 `Date.now()`、随机数或外部可变变量。

## render 里不要做什么

不要在组件函数体里：

- 发请求。
- 写 localStorage 或 cookie。
- 直接修改 DOM。
- 修改 props 或 state。
- 修改模块级变量。
- 订阅事件却不清理。
- 调用会改变外部状态的函数。

这些工作要么放到事件处理函数里，要么放到 Effect 里。事件负责“用户做了什么”，Effect 负责“页面提交后同步外部系统”。

## render、commit、Effect 是三段不同的工作

把一次更新拆开，会看到三种职责：

| 阶段 | 做什么 | 能不能重复 | 能不能改外部 |
| --- | --- | --- | --- |
| render | 调用组件，算出界面描述 | 可以重复，也可以被放弃 | 不可以 |
| commit | 把差异写进 DOM | 一次更新只提交一次 | 可以，由渲染器执行 |
| Effect | 提交后同步外部系统 | 依赖变化时可能再次执行 | 可以，但要负责清理 |

render 是声明式的计算：给同样的 props 和 state，算出同样的界面描述。commit 是命令式的写入：创建节点、改属性、插入和删除。Effect 则是在提交之后，把 React 之外的东西（标题、订阅、连接、日志）调整到与当前界面一致。

```tsx
useEffect(() => {
  document.title = `${count} 次点击`;

  return () => {
    document.title = "React 教程";
  };
}, [count]);
```

这段 Effect 读取 `count`，修改浏览器标题，并在下一次执行或卸载前恢复。它不参与界面计算，所以不应该写进 render。

分清三段，才能回答“这段代码该放哪”：纯计算放 render，用户操作放事件，外部同步放 Effect，需要跨渲染保存但不显示的值放 ref。

## 派生数据直接算

很多副作用其实只是派生数据：

```tsx
const [tasks, setTasks] = useState<Task[]>([]);
const remaining = tasks.filter((task) => !task.done).length;
```

不需要为 `remaining` 建 state，也不需要 Effect 监听 `tasks` 再更新计数。每次渲染直接算，逻辑更短，也不会出现两份数据不同步。

同理，下面这些都可以在 render 里算：

- 格式化日期。
- 过滤列表。
- 计算总价。
- 判断按钮是否禁用。
- 根据状态选择类名。

计算真的很重时，再用 `useMemo` 或 React Compiler。不要为了“看起来优化”把所有计算都包进缓存。

## StrictMode 为什么执行两次

`StrictMode` 是开发阶段的检查工具：

```tsx
<StrictMode>
  <App />
</StrictMode>
```

它会让组件函数、初始化函数和部分 Effect 多执行一次，用来暴露：

- render 里藏着副作用。
- Effect 缺少清理。
- 代码依赖“只执行一次”的假设。

生产构建不会故意重复执行。开发环境看到两次日志，不是让你删 StrictMode，而是提醒你检查那段代码能不能安全地重复执行。

可以在组件函数顶部加一行日志观察：

```tsx
function TaskList({ tasks }: { tasks: Task[] }) {
  console.log("render TaskList", tasks.length);
  return <ul>{tasks.map((task) => <li key={task.id}>{task.title}</li>)}</ul>;
}
```

开发环境下，一次挂载可能看到两次 `render TaskList`。如果页面没有变化，控制台却出现了两次“任务已保存”这类业务日志，说明日志写在了 render 阶段：

```tsx
// 错误：每次渲染都上报
analytics.track("task_saved");
```

正确做法是把上报放进真正发生保存的事件处理函数，或者放进带清理的 Effect。判断标准不是“日志会不会重复”，而是“这段代码被重复执行会不会产生额外后果”。

StrictMode 还会在开发环境重新执行 Effect：先执行一次，立刻清理，再执行一次。看到“连接、断开、连接”是正常的；看到“连接、连接”而没有断开，才是需要修的泄漏。

![render 负责计算，commit 负责写 DOM，Effect 负责同步外部系统](../assets/入门篇/ch-17/pure-render-strictmode-concept.svg)

*图 17-1：render 可以重复执行，外部写入集中到 commit 之后的 Effect。*

## 一个常见的不纯例子

```tsx
function UserCard() {
  const user = {
    id: crypto.randomUUID(),
    name: "林舟",
  };

  return <p>{user.id}</p>;
}
```

每次渲染都生成新 id，页面上的 id 会跟着变化。如果这个 id 还要用于请求或缓存，就会出现无法定位的资源。

把 id 放到数据层，或者用 `useId` 生成稳定的界面 id：

```tsx
const id = useId();
return (
  <>
    <label htmlFor={id}>任务名称</label>
    <input id={id} />
  </>
);
```

`useId` 适合表单可访问性属性，不适合数据库主键。业务 id 应该由创建数据的地方生成。

## 纯渲染让更新可预测

render 不依赖执行次数，不修改外部状态，React 才能安全地重复、暂停或放弃一次渲染。你不需要记住“这次组件函数到底跑了几次”，只需要保证同样的输入得到同样的描述。

## 外部依赖要显式传进来

组件读取模块级可变变量，也会让渲染不纯：

```tsx
let currentUser = "林舟";

function Profile() {
  return <p>{currentUser}</p>;
}
```

变量什么时候被改、改后组件什么时候重渲染，都没有明确来源。正确做法是把用户作为 props、Context 或数据层的结果传进来。

时间、随机数和浏览器尺寸也不是不能读，而是不能在 render 里直接读后期待界面自动更新。需要实时变化的值用 state + 订阅；只需要一个稳定 id 时用 `useId`；需要当前时间时，在事件或 Effect 里读取，再写入 state。

## StrictMode 不是生产行为

开发环境重复执行，不等于生产环境也会重复执行。不要用 `if (process.env.NODE_ENV === "production")` 绕过检查，也不要用全局标记假装只执行一次。把代码改成可重复执行，才是长期正确的做法。

如果重复执行导致请求发两次、日志打印两次或动画启动两次，说明副作用放错了位置。先把它们移到事件或 Effect，再检查 Effect 的清理是否完整。

不要用“生产环境不会这样”来安慰自己。StrictMode 暴露的是代码对执行次数的假设，而这些假设在并发渲染、快速切换路由或组件被放弃时同样可能失效。开发阶段修掉，比线上偶发重复提交更容易排查。

## 纯函数不等于不能调用函数

render 里可以调用纯函数、格式化函数和数组方法：

```tsx
const label = formatStatus(task.status);
const visible = tasks.filter((task) => !task.done);
```

纯不纯看函数有没有修改外部状态，不看它是不是“自己写的”。`formatStatus` 只根据输入返回字符串，就可以在 render 里调用。一个看起来普通的函数如果内部写 localStorage、改全局变量或发请求，就不适合放在 render 里。

把计算抽成纯函数，还能让组件更容易阅读。组件负责组织界面，纯函数负责数据转换，副作用集中在事件和 Effect 中。

## 不要用缓存掩盖不纯

`useMemo` 只缓存计算结果，不会让有副作用的函数变纯。把请求、日志或 DOM 写入放进 `useMemo`，只是让它们在某些渲染中少执行几次，仍然会在其他渲染中执行。

先判断代码属于哪一类：

- 计算：放 render 或纯函数。
- 用户操作：放事件处理函数。
- 外部同步：放 Effect。
- 需要跨渲染保存但不显示：放 ref。

分类清楚，比加缓存更重要。

下一章开始处理真正的外部同步：什么时候需要 Effect，什么时候不需要。
