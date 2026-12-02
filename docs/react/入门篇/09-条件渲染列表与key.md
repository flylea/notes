<!-- status: verified -->

# 条件渲染、列表与 key

一个任务列表通常有四种状态：

- 正在加载。
- 加载失败。
- 没有任务。
- 有任务。

如果每种状态都写一套页面，代码很快会重复。React 允许你直接用 JavaScript 的 `if`、三元表达式和 `map` 决定显示什么。

## 用 if 提前返回

整块内容不显示时，可以在组件里提前返回：

```tsx
type Task = {
  id: string;
  title: string;
};

function TaskList({ tasks }: { tasks: Task[] }) {
  if (tasks.length === 0) {
    return <p>还没有任务。</p>;
  }

  return (
    <ul>
      {tasks.map((task) => (
        <li key={task.id}>{task.title}</li>
      ))}
    </ul>
  );
}
```

`if` 在 `return` 之前执行，适合处理“加载中”“空列表”“无权限”这类整块分支。不要在 JSX 的花括号里直接写 `if` 语句，因为花括号需要的是表达式。

把四种状态放在一起，结构会更清楚：

```tsx
function TaskSection({
  loading,
  error,
  tasks,
}: {
  loading: boolean;
  error: string | null;
  tasks: Task[];
}) {
  if (loading) return <p>正在加载任务……</p>;
  if (error) return <p role="alert">{error}</p>;
  if (tasks.length === 0) return <p>还没有任务，先添加一条。</p>;

  return <TaskList tasks={tasks} />;
}
```

四个分支互斥，从上往下读就是优先级：加载中不显示旧数据，有错误不显示空状态，确实没有任务才显示空列表。不要把四个条件塞进一个嵌套三元表达式，那会让优先级难以检查。

注意顺序会改变结果。如果先判断 `tasks.length === 0`，那么请求失败时任务数组也是空的，页面会显示“还没有任务”，把错误吞掉。先处理加载和失败，再处理空数据。

## 用三元表达式二选一

需要在两个结果中选一个时，用三元表达式：

```tsx
<span>{done ? "已完成" : "进行中"}</span>
```

也可以包住整块界面：

```tsx
{loading ? (
  <p>正在加载任务……</p>
) : (
  <TaskList tasks={tasks} />
)}
```

嵌套三元超过两层时，先抽成变量或提前返回。JSX 里堆太多 `? :`，读起来会像压缩过的代码。

## 用逻辑与显示附加内容

只有条件成立才显示一小段内容时，可以写成：

```tsx
{error ? <p role="alert">{error}</p> : null}
```

也可以用逻辑与：

```tsx
{error && <p role="alert">{error}</p>}
```

但不要直接对可能为 `0` 的数字使用：

```tsx
{tasks.length && <p>有任务</p>}
```

`tasks.length` 为 `0` 时，表达式结果是 `0`，React 会把 `0` 显示到页面上。写成 `tasks.length > 0 && ...` 更稳。

## 用 map 生成列表

数组转列表通常用 `map`：

```tsx
const tasks = [
  { id: "t1", title: "梳理权限" },
  { id: "t2", title: "补监控" },
];

<ul>
  {tasks.map((task) => (
    <li key={task.id}>{task.title}</li>
  ))}
</ul>
```

`map` 会返回一个新数组，里面的每一项都是 JSX 元素。React 接受元素数组作为子内容。

不要用 `forEach` 生成列表。`forEach` 返回 `undefined`，JSX 拿不到元素数组。也不要把 `map` 写在页面外层却忘了 `return`。

## key 是列表项的身份

每个列表项都应该有 `key`：

```tsx
tasks.map((task) => (
  <li key={task.id}>{task.title}</li>
))
```

`key` 帮助 React 判断“这一项还是不是原来那一项”。它不传给子组件，也不应该拿来当业务数据。

当列表只追加、不排序、不删除时，用数组下标可能看不出问题。一旦列表会重排，下标 key 就会把身份弄错。

`key` 必须写在 `map` 返回的最外层元素上：

```tsx
tasks.map((task) => (
  <li key={task.id}>
    <TaskTitle title={task.title} />
  </li>
))
```

写在里面的 `TaskTitle` 上不算数。React 比较的是同一层兄弟节点，`li` 才是这里的兄弟。把 key 写进子组件内部，React 会继续用下标识别 `li`，问题照旧。

如果 `map` 返回的是一个自定义组件，key 要写在这个组件上：

```tsx
tasks.map((task) => <TaskRow key={task.id} task={task} />)
```

组件内部不需要再接收 `key`，它也拿不到。React 在创建元素时把 key 单独保存，不会作为 props 传进去。需要业务 id 时，显式再传一个 `taskId`。

下面是一个没有 state 也能观察到的例子。每个列表项有一个非受控输入框：

```tsx
function TaskRows({ tasks }: { tasks: Task[] }) {
  return tasks.map((task, index) => (
    <label key={index}>
      {task.title}
      <input defaultValue={task.title} />
    </label>
  ));
}
```

输入第一项，把内容改成“临时备注”，然后删除第一项。因为 key 是下标，React 会认为原来的第 2 项还在第 2 个位置，只是内容变了。输入框的 DOM 节点可能被复用，原来第一项的输入内容会跑到第二项上。

换成稳定 id：

```tsx
function TaskRows({ tasks }: { tasks: Task[] }) {
  return tasks.map((task) => (
    <label key={task.id}>
      {task.title}
      <input defaultValue={task.title} />
    </label>
  ));
}
```

删除第一项时，React 按 `task.id` 找到对应节点，其他项仍然保持自己的身份。输入内容不会错位。

![index key 与稳定 id 在删除和重排时的不同结果](../assets/入门篇/ch-09/conditional-lists-keys-concept.svg)

*图 9-1：key 不是给循环消警告，而是决定列表项的身份。*

## key 只要求兄弟之间唯一

key 不需要全局唯一，只要在同一个父节点的兄弟之间唯一。两个不同列表可以使用相同的 key 值，因为它们不在同一层比较。

key 也不应该用随机数：

```tsx
<li key={Math.random()}>{task.title}</li>
```

每次渲染随机数都变，React 会认为所有项都是新的，频繁卸载和重建。用数据库 id、稳定的业务 id 或创建时生成的 `crypto.randomUUID()`。

## 列表、条件和身份一起看

条件渲染决定一块界面出不出现在树里，key 决定同一层列表项谁是谁。两者都会影响组件状态：

- 条件从 `false` 变成 `true`，子树重新挂载。
- 列表项 key 改变，旧项卸载，新项挂载。
- 列表项 key 稳定，React 才能复用对应节点和状态。

## 什么时候可以用 index

如果列表是静态的，永远不排序、不删除、不插入，只按固定顺序显示，index 作为 key 通常能工作。例如一份固定字段说明：

```tsx
const steps = ["安装依赖", "启动项目", "修改页面"];

steps.map((step, index) => (
  <li key={index}>{step}</li>
))
```

但需求一旦加入“拖动排序”“删除中间项”“从头部插入”，index 就不再是身份。它只是位置，位置会变，身份不应该跟着变。

判断时不要看现在的数据量，而要看这个列表未来会不会重排。任务、评论、搜索结果、通知和可编辑表格，都应该使用稳定 id。

## 条件分支也会改变组件身份

key 不只用于列表。条件渲染切换组件类型时，React 也会卸载旧组件：

```tsx
{mode === "edit" ? <Editor /> : <Preview />}
```

从编辑切到预览，`Editor` 的状态会被丢弃。如果两个模式需要共享草稿，把草稿提升到父组件，或者让两个模式都接收同一份数据。不要期待切换回来后 `Editor` 还记得上次的局部 state。

如果希望两个状态共用同一个组件实例，只是传入不同 props，就保持组件类型不变：

```tsx
<Editor readOnly={mode === "preview"} />
```

这时类型没变，组件身份保留，内部状态也不会因为模式切换而清空。

## 列表不要边过滤边丢 key

过滤后的列表仍然要保留原始 id：

```tsx
const visible = tasks
  .filter((task) => !task.done)
  .map((task) => <li key={task.id}>{task.title}</li>);
```

不要先 `map` 成元素，再过滤元素数组。元素对象里虽然有 key，但业务代码不应该靠读取元素内部字段来做筛选。先处理数据，再生成 JSX，逻辑更清楚。

## 嵌套列表的 key 各管一层

分组任务时会出现两层列表：

```tsx
groups.map((group) => (
  <section key={group.id}>
    <h3>{group.name}</h3>
    <ul>
      {group.tasks.map((task) => (
        <li key={task.id}>{task.title}</li>
      ))}
    </ul>
  </section>
))
```

外层的 `group.id` 只负责分组之间的身份，内层的 `task.id` 只负责组内任务之间的身份。两层 key 不需要全局唯一，也不会互相替代。

如果任务会在分组之间拖动，`task.id` 仍然要稳定，但任务所在的父节点变了。React 会把任务当成“从旧分组卸载、在新分组挂载”，组件内部状态通常不会跟着搬过去。需要保留草稿或展开状态时，把状态提升到分组之上，或者给任务一个跨分组稳定的容器。

## 条件渲染不要用 key 强行重置

有人为了让输入框“重新开始”，给组件加一个随机 key：

```tsx
<TaskEditor key={Math.random()} />
```

每次父组件渲染，key 都变，编辑器被卸载再挂载，输入内容确实清空了。但输入框的焦点、滚动位置、未提交的草稿也一起丢失，性能还会变差。

需要按任务切换编辑器时，用任务 id 做 key：

```tsx
<TaskEditor key={selectedTask.id} defaultTitle={selectedTask.title} />
```

这样只有在切换到另一条任务时才重置，同一条任务重新渲染不会清空。需要用户主动清空时，提供一个明确的“重置”动作，不要把随机 key 当成重置按钮。

下一章给这些结构加样式。先学会把状态映射成类名，再考虑设计令牌和组件变体。
