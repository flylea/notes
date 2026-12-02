<!-- status: verified -->

# TypeScript 组件类型：props、事件与公共 API

任务卡最初可能这样写：

```tsx
function TaskCard({ task, onToggle }: any) {
  return <button onClick={() => onToggle(task.id, !task.done)}>{task.title}</button>;
}
```

页面能显示，但调用方传错字段、漏掉回调、把字符串传给 `onToggle`，TypeScript 都不会提醒。`any` 让类型检查在这段代码上失效，组件越多人使用，错误越晚才暴露。

组件的 props 类型就是它的输入合同。合同写清楚，调用方能在编辑器里看到需要什么，组件内部也能安全地读取字段。

## 先描述任务，再描述组件

```tsx
type Task = {
  id: string;
  title: string;
  done: boolean;
};

type TaskCardProps = {
  task: Task;
  onToggle: (id: string, done: boolean) => void;
};

function TaskCard({ task, onToggle }: TaskCardProps) {
  return (
    <article>
      <h3>{task.title}</h3>
      <button type="button" onClick={() => onToggle(task.id, !task.done)}>
        {task.done ? "标记未完成" : "标记完成"}
      </button>
    </article>
  );
}
```

`Task` 是业务数据形状，`TaskCardProps` 是组件对外接收的值。把两者分开，任务数据以后增加截止日期，不会自动把新字段暴露给每个组件。组件只声明自己真正读取的字段。

如果组件只显示标题和状态，可以收窄输入：

```tsx
type TaskSummary = Pick<Task, "id" | "title" | "done">;

type TaskBadgeProps = {
  task: TaskSummary;
};
```

`Pick` 从已有类型中挑字段。这样任务卡不需要知道负责人、创建时间和权限，也不会因为数据库多一列就跟着改变。

## children 和可选内容

需要包住界面时，children 也要写进类型：

```tsx
import type { ReactNode } from "react";

type PanelProps = {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
};
```

`ReactNode` 包含元素、字符串、数字、数组、`null` 和布尔值，适合描述可渲染内容。不要用 `JSX.Element` 接收所有 children，因为它不接受字符串和 `null`，调用方会被类型限制得比 React 实际能力更窄。

可选 props 用 `?` 表示，组件内部仍然要处理 `undefined`。`footer?: ReactNode` 不代表可以直接渲染，条件分支和默认值必须写清楚。

## 复用原生元素的类型

按钮组件不应该重新声明 `onClick`、`disabled`、`type` 和 `aria-label`。从原生元素类型扩展：

```tsx
import type { ComponentPropsWithRef } from "react";

type IconButtonProps = ComponentPropsWithRef<"button"> & {
  label: string;
};

function IconButton({ label, children, ...props }: IconButtonProps) {
  return (
    <button aria-label={label} {...props}>
      {children}
    </button>
  );
}
```

`ComponentPropsWithRef<"button">` 包含 button 的原生属性和 ref。React 19 允许 ref 作为普通 prop 传下去，不需要 `forwardRef`。`...props` 把 `onClick`、`disabled` 和 ref 继续交给真实按钮。

需要去掉某个原生属性时用 `Omit`：

```tsx
type SubmitButtonProps = Omit<ComponentPropsWithRef<"button">, "type">;
```

这比手写十几个属性更稳，原生元素新增能力时组件也能同步获得。

## 事件类型从哪里来

大多数事件处理函数不需要手写类型。写在 JSX 上时，TypeScript 能从属性位置推断：

```tsx
<input onChange={(event) => setTitle(event.target.value)} />
```

需要把处理函数提到外面时，再写类型：

```tsx
import type { ChangeEvent, FormEvent } from "react";

function handleTitleChange(event: ChangeEvent<HTMLInputElement>) {
  setTitle(event.target.value);
}

function handleSubmit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
}
```

`ChangeEvent<HTMLInputElement>` 表示这个事件来自 input，`event.target` 因此有 `value`。如果写成通用的 `Event`，读取 `target.value` 就会报错。不要用 `as HTMLInputElement` 强行绕过，先确认事件来源是否正确。

## 用联合类型约束互斥 props

一个按钮有时是链接，有时是按钮。下面这种类型允许两者同时出现：

```tsx
type ActionProps = {
  href?: string;
  onClick?: () => void;
};
```

调用方可以同时传 `href` 和 `onClick`，组件内部很难决定用哪一种。改成可辨识联合：

```tsx
type ActionProps =
  | { kind: "link"; href: string }
  | { kind: "button"; onClick: () => void };
```

`kind` 决定哪些字段合法。`kind: "link"` 时没有 `onClick`，`kind: "button"` 时没有 `href`。组件里用 `switch` 分支，TypeScript 会收窄类型。这比在运行时猜哪个字段存在更清楚。

![宽泛的 props 与明确的组件 API](../assets/工程化篇/ch-26/typescript-component-types-concept.svg)

*图 26-1：类型把调用约定写进编辑器，组件内部不再靠猜字段。*

## 不要把所有内部类型都导出

组件库只需要公开调用方必须知道的类型：

```tsx
export type { ButtonProps, ButtonVariant };
```

内部状态、请求响应和私有 helper 不需要导出。导出越多，以后重构越难，因为调用方可能依赖了本不该稳定的实现细节。

公共组件的 props 类型应尽量使用业务语言。`variant: "primary" | "danger"` 比 `color: string` 更能约束设计系统；`onSelectTask: (id: string) => void` 比 `onChange: (value: unknown) => void` 更能说明动作。

## 泛型组件只在第二个类型出现时抽象

列表组件很容易被写成泛型：

```tsx
type ListProps<T> = {
  items: T[];
  getKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
};

function List<T>({ items, getKey, renderItem }: ListProps<T>) {
  return (
    <ul>
      {items.map((item) => (
        <li key={getKey(item)}>{renderItem(item)}</li>
      ))}
    </ul>
  );
}
```

调用时 TypeScript 能从 `items` 推断 `T`，`renderItem` 的参数也就有了类型：

```tsx
<List
  items={tasks}
  getKey={(task) => task.id}
  renderItem={(task) => <TaskCard task={task} />}
/>
```

泛型适合真正与业务无关、结构稳定的组件。只有一个调用点，或者每个使用方都要传不同的 `getKey` 和 `renderItem`，不如直接写 `TaskList`。泛型不是“更高级”，它增加了声明和推断成本，只有在第二个真实类型出现时才值得。

泛型组件也不要滥用 `any` 兜底。`T` 推断失败时，先检查 `items` 和回调的用法是否一致，不要把类型参数改成 `any` 让错误消失。

## 用 satisfies 保留字面量类型

状态到样式的映射经常需要既检查完整性，又保留具体的键：

```tsx
type TaskStatus = "todo" | "doing" | "done";

const statusLabel = {
  todo: "待处理",
  doing: "进行中",
  done: "已完成",
} satisfies Record<TaskStatus, string>;
```

`satisfies` 会检查对象是否覆盖所有状态，同时保留 `todo`、`doing`、`done` 这些字面量键。写成 `: Record<TaskStatus, string>` 也能检查完整性，但键的类型会变成宽泛的 `string`，以后从对象推导联合类型时就不精确。

类型断言 `as` 会跳过检查，`satisfies` 不会。能用 `satisfies` 表达“这个值必须符合某个形状”时，优先用它，而不是先写一个宽类型再断言。

## 类型收窄要覆盖所有分支

联合类型收窄后，记得处理不可能分支：

```tsx
function statusText(status: TaskStatus): string {
  switch (status) {
    case "todo":
      return "待处理";
    case "doing":
      return "进行中";
    case "done":
      return "已完成";
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}
```

新增一个状态而忘记补分支时，`never` 会在编译时报错。比运行时返回 `undefined` 更早发现问题。

## 类型不等于运行时校验

TypeScript 只检查编译阶段。接口返回的 JSON 仍可能是错误结构，用户输入也可能是空字符串。类型断言 `as Task` 不会验证真实数据，只告诉编译器“相信我”。

外部数据进入应用时，先用运行时校验得到可信结构，再交给组件。表单字段用 `FormData` 读取后本来就是字符串，需要自己 trim、判空和转换。类型负责组件之间的合同，运行时校验负责边界上的未知数据。

## 返回值让 TypeScript 推断

函数组件通常不需要手写返回类型。返回 JSX 时，TypeScript 能推断出 `JSX.Element` 或 `ReactNode`，写死返回类型反而会在组件以后允许返回 `null` 时造成不必要的修改。

公共 Hook 和工具函数更适合显式返回类型。例如 `useTaskFilter` 返回 `{ visibleTasks, remaining }`，调用方需要知道字段名和类型，显式声明能防止内部重构悄悄改变 API。

泛型组件也不要一开始就设计。一个 `Select<T>` 需要选项、值、回调和渲染函数都保持同一类型，类型参数一多，调用方很难阅读。先写具体组件，出现第二个真实类型需求时再抽象。类型的目标是让调用更清楚，不是让声明看起来更高级。

类型文件可以按领域放在功能目录里。`Task` 属于任务领域，放在 `features/tasks/types.ts`；按钮变体属于组件库，跟组件放在一起。不要把所有类型塞进一个全局 `types.ts`，那会变成第二个按文件类型堆叠的目录，删除功能时也很难判断哪些类型可以一起删除。

下一章处理项目变大后的目录问题：类型已经能约束单个组件，文件之间还需要依赖方向。
