<!-- status: verified -->

# 组件与 props：把页面拆成可复用的块

页面里有三张任务卡，直接复制三遍可以工作：

```tsx
<li>
  <strong>梳理权限</strong>
  <span>进行中</span>
</li>
<li>
  <strong>补监控</strong>
  <span>已完成</span>
</li>
<li>
  <strong>写周报</strong>
  <span>进行中</span>
</li>
```

第四张、第五张继续复制，结构就开始重复。更麻烦的是，任务卡样式一改，你要同时改很多份；以后要给每张卡加一个“展开详情”的开关，也得在每个副本里各写一份状态。

组件不只是把重复的 HTML 收成一个“片段”。它把结构、输入和后续的状态边界一起收了起来。

## 组件是函数，不是 HTML 片段

先把任务卡写成一个函数：

```tsx
type TaskCardProps = {
  title: string;
  done: boolean;
};

function TaskCard({ title, done }: TaskCardProps) {
  return (
    <li>
      <strong>{title}</strong>
      <span>{done ? "已完成" : "进行中"}</span>
    </li>
  );
}
```

`TaskCard` 是一个函数。它接收一个对象，里面是 `title` 和 `done`，返回一段 JSX。用类型语言说，它大致是这样一个函数：

```ts
function TaskCard(props: TaskCardProps): ReactElement;
```

输入是 props，输出是这一轮渲染的界面描述。函数本身不创建 DOM，也不保存数据。

使用组件时写成标签：

```tsx
function TaskList() {
  return (
    <ul>
      <TaskCard title="梳理权限" done={false} />
      <TaskCard title="补监控" done />
      <TaskCard title="写周报" done={false} />
    </ul>
  );
}
```

`<TaskCard title="梳理权限" done={false} />` 会被 React 转换成组件调用。`TaskCard` 接收到的对象大致是：

```ts
{ title: "梳理权限", done: false }
```

这个对象就是 props。

## 四种东西不要混

| 名称 | 例子 | 是什么 | 不是什么 |
| --- | --- | --- | --- |
| 组件类型 | `TaskCard` | 接收 props 的函数 | 不是元素，也不是 DOM |
| 元素对象 | `<TaskCard title="写周报" done={false} />` | 一次渲染的描述 | 不是组件实例 |
| 组件实例 | 树中某个位置的 `TaskCard` | React 保存状态的位置 | 不是函数对象上的属性 |
| DOM 节点 | 浏览器里的 `<li>` | 最终的宿主节点 | 不是 React 元素 |

把 `<TaskCard />` 写两次，会得到两个独立的组件实例。以后在 `TaskCard` 里加一个 `useState`，两份状态互不影响。React 按组件在树中的位置保存状态，不把状态挂在函数对象上。

所以下面这种写法是错的：

```tsx
function TaskCard() {
  // 所有实例共享，修改也不会触发渲染
}

TaskCard.open = false;
```

需要跨渲染保存的数据用 state，需要保存但不触发界面的值用 ref。组件函数本身不是数据容器。

![同一个组件接收不同 props，显示不同任务](../assets/入门篇/ch-07/components-props-concept.svg)

*图 7-1：同一个组件类型，被调用多次后形成多个独立的组件实例。*

## props 是组件的输入

props 可以理解为“父组件传给子组件的数据”。它让同一个组件显示不同内容：

```tsx
<TaskCard title="设计评审" done={false} />
<TaskCard title="发布上线" done={true} />
```

同一个 `TaskCard`，因为输入不同，显示出的标题和状态不同。组件只负责“拿到输入后怎样显示”，不负责决定任务从哪里来。

props 是只读的。子组件不能写：

```tsx
function TaskCard({ title }: { title: string }) {
  title = "新标题";
  return <li>{title}</li>;
}
```

如果标题需要变化，应该由拥有数据的父组件更新，再把新的 `title` 传下来。子组件改 props，会让数据来源变得不可追踪。

## TypeScript 给 props 加边界

```tsx
type TaskCardProps = {
  title: string;
  done: boolean;
  onToggle?: () => void;
};

function TaskCard({ title, done, onToggle }: TaskCardProps) {
  return (
    <li>
      <button type="button" onClick={onToggle}>
        {title}
      </button>
      <span>{done ? "已完成" : "进行中"}</span>
    </li>
  );
}
```

`onToggle` 后面的 `?` 表示可选。组件调用时如果忘了传必填的 `title` 或 `done`，TypeScript 会直接报错，不必等到浏览器里才发现。

可选 props 要处理 `undefined`。`onClick={onToggle}` 在 `onToggle` 不存在时不会崩溃，因为 React 允许事件处理函数为空。但如果你在组件内部直接调用 `onToggle()`，就要先判断。

## 默认值写在参数里

React 19 新代码不使用 `defaultProps`。需要默认值时，直接在解构参数里写：

```tsx
function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "success";
  children: ReactNode;
}) {
  return <span data-tone={tone}>{children}</span>;
}
```

默认值只在传入 `undefined` 时生效。传 `null` 或空字符串不会触发默认值。

## 组件必须纯

同样的 props，应该得到同样的界面描述。这是组件能被重复执行、缓存和测试的前提。

```tsx
function TaskCard({ title, done }: TaskCardProps) {
  return <li>{done ? `已完成：${title}` : title}</li>;
}
```

这个组件只读 props，返回结果完全由输入决定，是纯的。

下面这些会让组件变不纯：

- 在渲染过程中修改 props 或外部变量。
- 在渲染过程中发请求、写 localStorage 或直接改 DOM。
- 依赖 `Date.now()`、随机数或可变的模块级变量，却期待界面自动更新。

不纯的组件在开发环境重复渲染时会出现两次日志、两次请求，甚至两个不同的随机结果。React 无法安全地暂停或放弃这样的渲染。

需要发请求或同步外部系统时，把逻辑放到事件处理函数或 Effect 中。第 17 到 19 章会详细讲这条边界。

## 组合，而不是继承

React 不提供“让一个组件继承另一个组件”的写法。复用靠组合：把一块界面作为 `children` 或普通 prop 传进去。

```tsx
function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function TaskPanel() {
  return (
    <Panel title="今日任务">
      <TaskList />
    </Panel>
  );
}
```

`Panel` 负责外框和标题，内容由调用方决定。想换成统计卡片或设置表单，只换 `children`，不改 `Panel`。继承会把父类的实现细节绑进子类，组合只暴露约定好的输入。

第 8 章会专门展开 `children` 和组合。

## 组件拆分到什么程度

一个按钮、一个任务卡、一个页面都可以是组件。拆分的标准不是行数，而是职责和变化原因。

适合拆开的情况：

- 同一段结构在多个地方重复。
- 一块界面有独立的输入和显示逻辑。
- 一块界面经常单独变化。
- 一块界面需要单独复用。

不需要拆开的情况：

- 只出现一次，结构很短。
- 拆开后需要传十个 props，阅读反而更累。
- 子组件没有任何独立职责，只是把父组件的 JSX 原样搬走。

组件拆得太碎，会在文件之间来回跳；拆得太粗，一个组件会同时负责数据、布局和交互。先按真实重复和职责边界拆，不要为了“看起来组件化”而拆。

## props 是每次渲染的快照

父组件每次渲染，都会重新创建传给子组件的 props：

```tsx
function TaskList({ tasks }: { tasks: Task[] }) {
  return (
    <ul>
      {tasks.map((task) => (
        <TaskCard key={task.id} title={task.title} done={task.done} />
      ))}
    </ul>
  );
}
```

任务数组变化后，父组件重新渲染，子组件收到新的 `title` 和 `done`。子组件不需要监听任务数组，也不需要手动刷新。它只读取这一次渲染拿到的 props。

不要把 props 复制到 state：

```tsx
function TaskCard({ title }: { title: string }) {
  const [localTitle, setLocalTitle] = useState(title);
  // 父组件传入新 title 时，localTitle 不会自动更新
}
```

只有确实需要在子组件里编辑草稿时，才考虑复制到 state，并明确什么时候同步。大多数展示型 props 直接使用即可。

## 组件命名和文件组织

组件名使用大驼峰，例如 `TaskCard`、`ProjectHeader`、`InviteDialog`。文件名可以和组件同名：

```text
src/
├── components/
│   ├── TaskCard.tsx
│   └── StatusBadge.tsx
└── App.tsx
```

一个文件可以放多个小组件，但超过几百行后要考虑拆分。拆文件时按职责拆，不要按“所有按钮一个文件、所有标题一个文件”机械分层。

## 组件本身也可以作为 prop

props 不只能传字符串和数字，也可以传组件类型或已经渲染好的元素：

```tsx
import type { ComponentType, ReactNode } from "react";

function EmptyState({
  icon: Icon,
  title,
  action,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  action?: ReactNode;
}) {
  return (
    <section className="text-center">
      <Icon className="mx-auto size-8" />
      <h3>{title}</h3>
      {action}
    </section>
  );
}
```

使用时传入组件类型：

```tsx
<EmptyState icon={InboxIcon} title="还没有任务" action={<button>新建</button>} />
```

`icon={InboxIcon}` 和 `icon={<InboxIcon />}` 不一样。前者传的是组件类型，`EmptyState` 可以在内部决定尺寸和位置；后者传的是已经创建的元素，调用方已经把 props 定死了。需要组件控制渲染方式时传类型，需要调用方完全控制时传元素。

这种写法适合图标、布局槽位和可替换的渲染器。不要把所有内容都做成组件 prop，普通数据和 `children` 通常更直接。

## 解构 props 时保留原生属性

包装原生元素时，可以把剩余属性继续传下去：

```tsx
import type { ComponentProps } from "react";

type TextInputProps = ComponentProps<"input"> & {
  label: string;
};

function TextInput({ label, id, ...props }: TextInputProps) {
  return (
    <label>
      {label}
      <input id={id} {...props} />
    </label>
  );
}
```

调用方可以传 `type`、`placeholder`、`disabled`、`onChange` 等原生属性，组件不用逐个声明。`ComponentProps<"input">` 从 React 的类型里取出 input 支持的属性，比手写一长串更稳。

剩余属性要放在显式属性之后，避免覆盖关键值：

```tsx
<input id={id} {...props} />
```

如果反过来写 `<input {...props} id={id} />`，调用方传的 `id` 会被组件覆盖。哪些属性允许调用方改，哪些由组件保证，要在展开顺序上写清楚。

## 一个列表加空状态的完整例子

把 props、组件类型和条件渲染放在一起：

```tsx
type Task = {
  id: string;
  title: string;
  done: boolean;
};

function TaskList({ tasks }: { tasks: Task[] }) {
  if (tasks.length === 0) {
    return <p>还没有任务。</p>;
  }

  return (
    <ul className="space-y-2">
      {tasks.map((task) => (
        <TaskCard key={task.id} title={task.title} done={task.done} />
      ))}
    </ul>
  );
}
```

`TaskList` 接收数据并决定空状态，`TaskCard` 只负责一张卡。列表项的身份由 `task.id` 提供，卡片不需要知道自己在数组里的位置。

如果把空状态判断塞进 `TaskCard`，每张卡都要判断一次，而且列表为空时根本不会渲染任何卡片，空状态永远不会出现。条件应该放在拥有列表数据的组件里。

## props 变化时组件会重新执行

父组件重新渲染，子组件默认也会重新执行。子组件收到的 props 可能是同一个对象，也可能是新对象，但组件函数仍然会按新的输入计算界面。

```tsx
<TaskCard title={task.title} done={task.done} />
```

`task.title` 变化后，`TaskCard` 会在下一次渲染里读到新标题。它不需要 `useEffect` 监听 props，也不需要在子组件里复制一份标题。React 的渲染本身就是“用当前输入重新算一次”。

如果子组件渲染很重，先测量，再考虑 `memo` 或 React Compiler。不要因为“父组件会重新渲染”就把所有子组件都包上缓存。大多数组件重新执行的成本很低，提前优化反而增加比较和调试成本。

## 回调 props 也是输入

父组件传下来的函数，和普通数据一样属于 props：

```tsx
<TaskCard
  title={task.title}
  done={task.done}
  onToggle={() => toggleTask(task.id)}
/>
```

每次父组件渲染，箭头函数都会重新创建。子组件只要求在点击时调用它，不要求函数引用永远不变。只有把函数传给 `memo` 子组件或作为 Effect 依赖时，函数引用变化才需要重点处理。

不要在子组件里把回调存进 state。回调应该直接使用当前 props，或者通过事件触发。把函数存进 state 会让它停留在旧闭包里，读不到父组件的新数据。

下一章讲 children：组件除了接收字符串和布尔值，还可以接收另一块界面。
