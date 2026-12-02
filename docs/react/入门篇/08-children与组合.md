<!-- status: verified -->

# children 与组合：组件怎样包住另一块界面

写一个卡片组件时，最容易先写成这样：

```tsx
function Card({
  title,
  description,
  footer,
}: {
  title: string;
  description: string;
  footer: string;
}) {
  return (
    <article>
      <h3>{title}</h3>
      <p>{description}</p>
      <footer>{footer}</footer>
    </article>
  );
}
```

只要内容都是字符串，这个组件还能用。但如果卡片里要放按钮、列表、表单或另一张卡片，字符串类型的 props 就不够了。

此时不该继续加 `buttonText`、`listItems`、`formNode` 这样的 props。应该让卡片接收一块界面。

## children 是特殊的 prop

```tsx
import type { ReactNode } from "react";

function Card({ children }: { children: ReactNode }) {
  return <article className="card">{children}</article>;
}
```

使用时把内容写在标签中间：

```tsx
<Card>
  <h3>本周目标</h3>
  <p>先把任务看板的结构定下来。</p>
</Card>
```

`<Card>` 标签中间的内容会作为 `children` 传给组件。组件不需要知道里面是标题、段落还是按钮，只负责给这块内容一个外层容器。

`children` 的类型通常是 `ReactNode`。它可以包含元素、字符串、数字、数组、`null` 和布尔值，基本覆盖组件能渲染的内容。

## children 让组件负责布局，不负责内容

一个布局组件可以只定义位置：

```tsx
function SplitLayout({ children }: { children: ReactNode }) {
  return <div className="grid gap-6 md:grid-cols-[1fr_20rem]">{children}</div>;
}
```

使用时：

```tsx
<SplitLayout>
  <TaskList tasks={tasks} />
  <TaskDetail task={selectedTask} />
</SplitLayout>
```

`SplitLayout` 只管两栏布局，不知道左边是任务列表，右边是任务详情。内容和布局分开后，同一个布局可以复用到项目页、成员页和设置页。

这比给布局组件传 `left`、`right` 两个 props 更直接。`children` 让 JSX 保持嵌套形状，读起来接近最终页面的结构。

## 用 props 传槽位

有些组件需要多个命名区域，例如页头、主体和底部。可以通过普通 props 传元素：

```tsx
import type { ReactNode } from "react";

function Panel({
  header,
  children,
  footer,
}: {
  header?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section className="panel">
      {header ? <header>{header}</header> : null}
      <div>{children}</div>
      {footer ? <footer>{footer}</footer> : null}
    </section>
  );
}
```

使用：

```tsx
<Panel
  header={<h3>任务详情</h3>}
  footer={<button type="button">保存</button>}
>
  <p>负责人：林舟</p>
</Panel>
```

`children` 适合一个默认内容区，`header`、`footer` 这类 props 适合明确的命名槽位。两者都是组合，不是两套互相排斥的方案。

## 不要用 children 逃避所有 props

children 解决“包住一块界面”的问题，不解决数据传递问题。下面这种写法没有意义：

```tsx
<TaskList>
  {tasks}
</TaskList>
```

任务数组仍然应该通过明确的 `tasks` prop 传进去，因为组件需要用数组做 `map`、过滤和判断。children 适合结构，数据仍然用普通 props。

## 布尔开关会越加越多

卡片一开始只有标题和正文，后来要加“紧凑模式”，再加“显示底部操作”，再加“标题右侧放图标”：

```tsx
<Card
  title="任务详情"
  description="负责人：林舟"
  compact
  withFooter
  headerAction={<button type="button">编辑</button>}
/>
```

每来一个需求就加一个布尔 prop，组件内部会出现越来越多 `if`。调用方也很难从一串布尔值看出最终长什么样：

```tsx
<Card compact withFooter withBorder />
```

这三个开关组合起来是什么布局？只有打开组件源码才知道。把结构交给 children 和命名槽位，调用方看到的就是最终结构：

```tsx
<Card>
  <Card.Header action={<button type="button">编辑</button>}>
    任务详情
  </Card.Header>
  <Card.Body>负责人：林舟</Card.Body>
  <Card.Footer>
    <button type="button">保存</button>
  </Card.Footer>
</Card>
```

这不是说所有布尔 prop 都要消灭。`disabled`、`loading` 这类描述组件状态的开关仍然合理，因为它们只改变一个明确行为。判断标准是：这个开关是在描述“状态”，还是在拼装“结构”。前者可以用 prop，后者更适合组合。

## children 放在哪里，就在哪里渲染

组件可以把 children 放进任意容器，也可以渲染多次：

```tsx
function Preview({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-4">
      <div className="rounded border p-4">{children}</div>
      <div className="rounded border bg-slate-50 p-4">{children}</div>
    </div>
  );
}
```

页面上会出现两份内容。如果 children 里有输入框，两个输入框是各自独立的 DOM 节点，但它们的 JSX 来自同一个元素描述。React 渲染两次时，会分别创建实例；这不等同于“同一份 state 被复制”。

更常见的问题是组件忘了渲染 children：

```tsx
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article>
      <h3>{title}</h3>
    </article>
  );
}
```

调用方写进去的正文会消失，但类型检查不会报错，因为 `children` 确实被接收了，只是没被使用。排查“内容不显示”时，先搜组件里有没有 `{children}`，再看它是否被条件分支挡住。

## children 不显示时的排查顺序

遇到“明明传了内容，页面却没有”的情况，按下面的顺序查：

1. 组件参数里有没有接收 `children`，有没有把它渲染出来。
2. 渲染 `{children}` 的外层是不是被 `hidden`、`display: none` 或条件分支挡住。
3. 调用方是不是把内容写成了属性，例如 `<Card children="正文" />`，而不是写在标签中间。
4. 组件是不是只渲染了 `header`、`footer`，漏掉了默认内容区。
5. children 本身是不是 `null`，例如条件表达式在本次渲染返回了空值。

这五步能覆盖大多数组合问题。不要一上来怀疑 React 没有更新，先确认内容有没有进入组件、有没有被渲染到 DOM。

![卡片组件通过 children 接收标题、正文和按钮](../assets/入门篇/ch-08/children-composition-concept.svg)

*图 8-1：布局组件负责外层，children 负责填入内容，数据和结构各归其位。*

## 组合优于继承

React 不推荐通过组件继承来复用界面。组合更直接：

- 用 props 传数据。
- 用 children 传结构。
- 用普通组件嵌套组合页面。
- 用自定义 Hook 复用有状态逻辑。

继承会把父子组件的实现绑在一起，组合只依赖输入和输出。第 24 章会比较组合、headless、render props 和 HOC，现在先把 children 用熟。

## children 不保证只有一个节点

`children` 可以是单个元素，也可以是数组：

```tsx
<Panel>
  <h3>标题</h3>
  <p>说明</p>
  <button type="button">保存</button>
</Panel>
```

组件里直接渲染 `{children}` 时，React 会按顺序显示全部内容。只有需要遍历、计数或改写 children 时，才要处理数组情况。不要假设 `children` 永远是字符串或单个元素。

如果组件只接受特定结构，应该在类型和文档里写清楚。例如表格组件要求 `TableRow` 作为子节点，就不要默默接受任意 `div` 再在运行时猜。

## children 和可访问性

布局组件经常包住标题、说明和操作按钮。外层容器要使用合适的语义标签：

```tsx
function Dialog({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section role="dialog" aria-labelledby="dialog-title">
      <h2 id="dialog-title">{title}</h2>
      {children}
    </section>
  );
}
```

`children` 负责内容，`role`、`aria-labelledby` 和标题仍然由组件提供。不要因为内容可以自由传入，就把所有语义都交给调用方。一个对话框如果缺少标题关联，视觉上可能正常，屏幕阅读器用户却不知道它是什么。

组合的边界是“结构可以自由，语义和关键交互由组件保证”。第 39 章会系统讲焦点、键盘和 ARIA。

## 条件 children 和空内容

`children` 可能是 `null`，也可能是一个条件表达式的结果：

```tsx
<Panel>
  {error ? <p role="alert">{error}</p> : null}
</Panel>
```

组件不需要假设 children 一定有内容。外层布局可以保留，内容区域为空也没关系。如果空内容需要显示占位，应该由调用方或组件明确处理：

```tsx
function Panel({ children }: { children: ReactNode }) {
  return <section>{children ?? <p>暂无内容</p>}</section>;
}
```

`children ?? ...` 只在 `null` 或 `undefined` 时生效，空字符串和 `0` 不会被替换。不要用 `children || ...`，否则合法的 `0` 也会被当成空值。

## children 变化不等于重新挂载

父组件每次渲染，写在标签里的 children 都会重新创建。React 会比对新旧元素，能复用就复用 DOM，不会因为传入了新的 JSX 对象就把整块内容销毁。只有元素类型、位置或 key 改变，才可能重新挂载。

因此不要用 `useMemo` 包住 children 来“防止重建”。如果子组件内部有输入框草稿，而父组件切换了外层分支，真正决定是否保留状态的是元素在树中的位置和 key，不是 children 这个对象是否相同。先确认挂载边界，再考虑缓存。

children 的数量和顺序由调用方决定，组件不要用索引去猜它们的身份。如果 children 是一个会增删的列表，稳定身份仍要由调用方通过 key 提供。布局组件只负责摆放，不替列表决定谁是第一项。

下一章处理条件、列表和 key。它们决定了同一块界面在不同数据和不同身份下怎样出现。
