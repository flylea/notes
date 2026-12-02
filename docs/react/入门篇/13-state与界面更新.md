<!-- status: verified -->

# state：让界面跟着数据变化

先看一个看起来应该能工作、实际却不会更新的按钮：

```tsx
function Counter() {
  let count = 0;

  function handleClick() {
    count = count + 1;
    console.log(count);
  }

  return (
    <button onClick={handleClick}>
      点击了 {count} 次
    </button>
  );
}
```

点击按钮，控制台会从 1 变成 2、3、4，但按钮上的文字一直是“点击了 0 次”。

代码明明改了 `count`，页面为什么不跟着变？

原因是这里有两个问题：

1. 每次组件重新执行时，`let count = 0` 都会重新把变量设成 0。
2. 修改普通变量不会通知 React 重新显示界面。

组件需要一种能跨多次渲染保存、并且修改后能触发更新的数据。React 把这种数据叫作 state。

## state 是什么

state 可以理解成组件自己的记忆。

一个按钮需要记住自己被点了几次；一个输入框需要记住用户输入了什么；一个任务列表需要记住当前有哪些任务。它们都属于“随着用户操作而变化，并且变化后界面要重新显示”的数据。

React 提供一个叫 `useState` 的 Hook 来保存这种数据。Hook 是 React 提供的特殊函数，用来让组件获得状态、副作用等能力。现在先只学 `useState`，其他 Hook 后面再遇到。

```tsx
import { useState } from "react";

function Counter() {
  const [count, setCount] = useState(0);

  return (
    <button onClick={() => setCount(count + 1)}>
      点击了 {count} 次
    </button>
  );
}
```

这段代码里出现了三个新东西：

- `useState(0)`：向 React 要一份状态，初始值是 `0`。
- `count`：当前这次渲染读到的状态值。
- `setCount`：修改状态的函数，调用后会请求 React 重新渲染组件。

`const [count, setCount] = useState(0)` 使用了 JavaScript 的数组解构。`useState` 返回一个包含两项的数组，第一项是当前值，第二项是更新函数。

名字可以自己取，但通常写成 `[值, set值]`：

```tsx
const [name, setName] = useState("小明");
const [done, setDone] = useState(false);
const [tasks, setTasks] = useState<Task[]>([]);
```

## 一次点击发生了什么

把计数器的过程拆开，顺序是这样的：

1. 第一次渲染，`useState(0)` 返回 `count = 0`。
2. 页面显示“点击了 0 次”。
3. 你点击按钮，执行 `setCount(count + 1)`。
4. React 记住新的状态值是 1，并安排一次新的渲染。
5. 组件函数再次执行，这次 `useState` 返回的 `count` 是 1。
6. 页面显示“点击了 1 次”。

注意，`setCount` 不会把当前这次函数里的 `count` 变量改成 1。它只是告诉 React：“下一次渲染请使用 1。”当前这次渲染已经拿到的 `count` 仍然是旧值。

这和普通变量赋值不同。普通赋值是“现在就改”，状态更新是“把新值交给 React，等下一次渲染再使用”。

![点击按钮后，setCount 安排新状态，React 重新渲染并更新页面](../assets/入门篇/ch-13/state-driven-ui-concept.svg)

*图 13-1：事件处理函数更新 state，React 用新状态重新计算界面。*

## setState 不是改 DOM，而是提交新的描述

同样把计数从 0 变到 1，命令式写法要自己改所有受影响的位置：

```ts
output.textContent = "1";
dec.disabled = true;
progress.style.width = "10%";
```

React 写法只提交数据：

```tsx
setCount(1);
```

后面的文字、禁用状态和进度条，都在组件返回的 JSX 里根据 `count` 算出来。React 重新执行组件，比较新旧描述，再由渲染器提交 DOM 变化。

| 对比项 | 直接改 DOM | 更新 state |
| --- | --- | --- |
| 改什么 | 每个具体的节点和属性 | 一份数据 |
| 谁计算差异 | 你，逐个事件维护 | React |
| 新增显示位置 | 所有相关事件都要补 | 在 JSX 里加一处 |
| 状态来源 | 常散落在 DOM 中 | 组件 state |

所以不要把 `setCount` 理解成“给数字加一”。它的含义是“提交一个新的界面描述所需的数据”。真正改 DOM 的是后面的 commit 阶段，不是这一行调用。

## 为什么不能直接改 state

下面的任务是直接修改数组：

```tsx
const [tasks, setTasks] = useState<Task[]>(initialTasks);

function addTask(title: string) {
  tasks.push({ id: crypto.randomUUID(), title, done: false });
}
```

这段代码确实改了 `tasks` 指向的数组，但没有调用 `setTasks`。React 不知道数据变了，因此不会重新渲染。

正确写法是创建一个新数组，再交给更新函数：

```tsx
function addTask(title: string) {
  setTasks([
    ...tasks,
    { id: crypto.randomUUID(), title, done: false },
  ]);
}
```

`...tasks` 把旧任务复制到新数组里，后面再追加一项。旧数组保持不变，新数组成为下一次渲染的状态。

对象也一样：

```tsx
function toggleTask(id: string) {
  setTasks(
    tasks.map((task) =>
      task.id === id
        ? { ...task, done: !task.done }
        : task
    )
  );
}
```

这里用 `map` 创建新数组，用 `{ ...task, done: ... }` 创建新的任务对象。没有直接写 `task.done = true`。

这不是 React 故意刁难，而是为了让每次渲染都有一份可比较的数据快照。旧状态不被悄悄改掉，React 才能判断界面哪里发生了变化。

## 状态更新是异步显示，不是异步计算

点击按钮后，页面不会在 `setCount` 这一行立刻变成新值。React 会先把更新排进队列，再在合适的时机重新渲染。

```tsx
function handleClick() {
  setCount(count + 1);
  console.log(count);
}
```

这里的 `console.log(count)` 仍然打印旧值。原因不是 `console.log` 有问题，而是当前这次事件处理函数读到的 `count` 仍然是这次渲染的快照。

需要基于上一次的值继续计算时，可以给更新函数传一个函数：

```tsx
setCount((value) => value + 1);
```

React 会把队列里的前一个值传给你。连续调用三次：

```tsx
setCount((value) => value + 1);
setCount((value) => value + 1);
setCount((value) => value + 1);
```

最终会得到加 3 的结果。写成 `setCount(count + 1)` 三次，三次读到的都是同一个旧 `count`，最终只会加 1。

现在可以先记住一条实用规则：

- 新值不依赖旧值，直接传值，例如 `setName("小明")`、`setDone(true)`。
- 新值依赖旧值，传函数，例如 `setCount((value) => value + 1)`。

## state 属于组件自己

同一个组件被使用两次，两份 state 是独立的：

```tsx
function Counter() {
  const [count, setCount] = useState(0);

  return (
    <button onClick={() => setCount(count + 1)}>
      {count}
    </button>
  );
}

function App() {
  return (
    <div>
      <Counter />
      <Counter />
    </div>
  );
}
```

点击第一个按钮，只有第一个数字变化。第二个 `Counter` 有自己的一份 `count`。这也是组件可以重复使用的原因：每个组件实例保存自己的局部数据，不会互相覆盖。

如果两个组件需要共享同一份数据，就要把状态放到它们最近的共同父组件里，再通过 props 传下去。这个做法叫状态提升，第 15 章会完整展开。

## 普通变量、props 和 state 的区别

这三个东西经常一起出现，但职责不同：

| 数据 | 从哪里来 | 能不能变 | 变化后会不会重新渲染 |
| --- | --- | --- | --- |
| 普通变量 | 当前函数内部计算 | 可以重新赋值 | 不会 |
| props | 父组件传入 | 子组件不能直接改 | 父组件重新渲染时可能变化 |
| state | 组件通过 `useState` 保存 | 通过更新函数修改 | 会安排重新渲染 |

普通变量适合保存一次渲染中临时使用的值：

```tsx
const remaining = tasks.filter((task) => !task.done).length;
```

`remaining` 每次渲染都重新计算，不需要跨渲染保存，也不需要一个 setter。

props 是外部输入。子组件只负责读取，不直接修改：

```tsx
function TaskCard({ title }: { title: string }) {
  return <li>{title}</li>;
}
```

如果任务标题要变化，应该由拥有任务数据的父组件更新，再把新的 `title` 传下来。

state 是组件自己的记忆。它既能在多次渲染之间保留，又能在更新后触发界面刷新：

```tsx
const [draft, setDraft] = useState("");
```

判断时可以先问：这份数据是父组件给的，还是组件自己需要记住的？是每次都能算出来的，还是必须跨渲染保存的？

## 哪些数据应该放进 state

不是所有变量都需要 state。只把“会变化，并且变化后需要重新显示”的数据放进去。

下面这些通常适合放进 state：

- 输入框里正在编辑的内容。
- 当前选中的任务。
- 加载中、成功或失败的状态。
- 用户添加、删除、修改后的列表。

下面这些通常不需要：

- 可以由已有 state 算出来的值。
- 组件重新渲染时重新创建也没关系的普通变量。
- 只用于保存定时器 id、DOM 节点等不需要触发界面的值。

比如任务数量不需要单独存一份：

```tsx
const [tasks, setTasks] = useState<Task[]>(initialTasks);
const remaining = tasks.filter((task) => !task.done).length;
```

`remaining` 每次渲染都从 `tasks` 算出来。如果把它也放进 state，就需要在添加、删除、完成、撤销时手动同步，反而容易出错。

### 初始值只在首次渲染使用

`useState(initialValue)` 的参数在每次渲染时都会被执行，但 React 只采用第一次的结果：

```tsx
const [tasks, setTasks] = useState(loadTasksFromStorage());
```

每次组件重新渲染，`loadTasksFromStorage()` 都会被调用一次，结果却被丢掉。读取 localStorage、解析 JSON 或做复杂计算时，这会白白浪费性能。

改成惰性初始化：

```tsx
const [tasks, setTasks] = useState<Task[]>(() => loadTasksFromStorage());
```

传入函数后，React 只在首次挂载时调用它。后续渲染不会重复执行。注意这里传的是函数本身，不是 `loadTasksFromStorage()` 的调用结果。

惰性初始化只影响初始值，不会让后续更新变懒。`setTasks(next)` 仍然直接使用新值；需要基于旧值计算时，再用 `setTasks((current) => ...)`。

## 用 state 控制显示和隐藏

state 不一定是数字或数组，也可以是一个布尔值：

```tsx
import { useState } from "react";

function HelpPanel() {
  const [open, setOpen] = useState(false);

  return (
    <section>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        {open ? "收起说明" : "展开说明"}
      </button>

      {open ? (
        <p>先创建任务，再拖动卡片改变状态。</p>
      ) : null}
    </section>
  );
}
```

点击按钮时，`open` 在 `true` 和 `false` 之间切换。`aria-expanded` 告诉辅助技术当前区域是否展开。这里没有直接隐藏 DOM 节点，也没有手动改按钮文字，显示内容完全由 `open` 决定。

这类“开关型”状态很适合用函数式更新。它不依赖当前渲染里的旧值，React 会在队列里把上一次结果传进来。

## 状态应该放在哪里

一个状态可以放在组件自己里，也可以放在父组件里。选择原则是：**放在需要读取它的组件最近的共同父级。**

如果只有搜索框自己使用输入内容，就放在搜索框里：

```tsx
function SearchBox() {
  const [keyword, setKeyword] = useState("");

  return (
    <input
      value={keyword}
      onChange={(event) => setKeyword(event.target.value)}
    />
  );
}
```

如果搜索框的内容还要控制下方列表，两个组件都需要这份数据，就提升到它们的父组件：

```tsx
function SearchPage() {
  const [keyword, setKeyword] = useState("");

  return (
    <>
      <SearchBox keyword={keyword} onChange={setKeyword} />
      <ResultList keyword={keyword} />
    </>
  );
}
```

状态放得太低，兄弟组件拿不到；放得太高，所有子组件都被迫接收无关数据。先找“谁需要读”，再决定“谁负责存”。

## 更新状态前先检查三件事

写下一行状态更新前，可以先检查：

1. 这份数据是否真的需要跨渲染保存？
2. 它是否能从已有 state 或 props 算出来？
3. 这次更新是否依赖旧值？

例如，任务总数、完成率、是否为空都能从任务数组算出来，不必单独存。计数、追加列表、切换布尔值依赖旧值，应该使用函数式更新。把这三个问题养成习惯，很多“页面不更新”和“数据不同步”的问题会在写代码时就消失。

## 一个完整的任务输入例子

下面把输入框和任务列表接起来：

```tsx
import { useState } from "react";

type Task = {
  id: string;
  title: string;
  done: boolean;
};

function App() {
  const [draft, setDraft] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);

  function addTask() {
    const title = draft.trim();
    if (!title) return;

    setTasks([
      ...tasks,
      { id: crypto.randomUUID(), title, done: false },
    ]);
    setDraft("");
  }

  function toggleTask(id: string) {
    setTasks(
      tasks.map((task) =>
        task.id === id
          ? { ...task, done: !task.done }
          : task
      )
    );
  }

  return (
    <main>
      <h1>我的任务</h1>

      <input
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder="输入任务"
      />
      <button onClick={addTask}>添加</button>

      <ul>
        {tasks.map((task) => (
          <li key={task.id}>
            <button
              type="button"
              onClick={() => toggleTask(task.id)}
            >
              {task.title}
            </button>
            <span>{task.done ? "已完成" : "进行中"}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}

export default App;
```

输入文字时，`draft` 变化，输入框显示新内容。点击“添加”时，`tasks` 变成一个新数组，列表多一项，同时 `draft` 清空。点击任务时，对应任务的 `done` 取反，状态文字跟着变化。

整个过程中没有一行 `document.querySelector`。你只改了 state，页面由 React 根据 state 重新算出来。

## 常见错误

### 1. 直接修改对象或数组

```tsx
tasks.push(newTask);
```

应改成创建新数组：

```tsx
setTasks([...tasks, newTask]);
```

### 2. 把能算出来的值也放进 state

```tsx
const [tasks, setTasks] = useState<Task[]>([]);
const [count, setCount] = useState(0);
```

添加或删除任务时，两份数据很容易不同步。数量、是否为空、完成率这类值直接从 `tasks` 计算即可。

### 3. 在渲染过程中更新 state

```tsx
function App() {
  const [count, setCount] = useState(0);
  setCount(count + 1);
  return <p>{count}</p>;
}
```

组件每次渲染都会调用 `setCount`，又触发下一次渲染，容易形成无限循环。状态更新应该由事件、Effect 或用户操作触发，不要直接写在组件函数体里。

### 4. 连续更新时读取旧值

```tsx
setCount(count + 1);
setCount(count + 1);
```

这两行都基于同一个旧 `count`。需要累加时用函数式更新：

```tsx
setCount((value) => value + 1);
setCount((value) => value + 1);
```

### 5. 以为 `setState` 会立刻改变当前变量

```tsx
setCount(count + 1);
console.log(count);
```

这里打印的仍然是旧值。需要在新渲染后读取新值，就用新一次渲染里的 `count`，不要期待当前函数里的变量被改写。

## state 让界面有了一致的来源

没有 state 时，数据散落在 DOM 和普通变量里，改一处就要记得同步另一处。有了 state，组件只维护当前数据，界面由数据计算出来。点击、输入、添加和删除，最终都变成一次状态更新。

下一章会把输入框单独拿出来，讲清楚受控表单、非受控表单和 `FormData` 的区别。
