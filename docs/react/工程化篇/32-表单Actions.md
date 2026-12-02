<!-- status: verified -->

# 表单进阶：Actions、useActionState 与 useFormStatus

传统提交表单要自己维护三个状态：

```tsx
const [pending, setPending] = useState(false);
const [error, setError] = useState<string | null>(null);

async function handleSubmit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  setPending(true);
  try {
    await createTask(new FormData(event.currentTarget));
  } catch (cause) {
    setError("创建失败");
  } finally {
    setPending(false);
  }
}
```

这段代码没有错，但每个表单都要重复 pending、错误和结果处理。提交逻辑与组件状态混在一起，服务端 Action 也不容易接管。

React 19 的 Action 是一个接收 `FormData` 的异步函数，可以直接赋给 `<form action>`。React 会管理提交过程，配合 `useActionState` 和 `useFormStatus` 读取结果与等待状态。

## 用 useActionState 管理结果

```tsx
import { useActionState } from "react";

type FormState = {
  error?: string;
  createdId?: string;
};

async function createTaskAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const title = String(formData.get("title") ?? "").trim();

  if (!title) {
    return { error: "请输入任务名称" };
  }

  try {
    const task = await createTask({ title });
    return { createdId: task.id };
  } catch {
    return { error: "创建失败，请稍后重试" };
  }
}

function TaskCreateForm() {
  const [state, formAction, isPending] = useActionState(createTaskAction, {});

  return (
    <form action={formAction}>
      <label htmlFor="title">任务名称</label>
      <input id="title" name="title" aria-invalid={Boolean(state.error)} />
      {state.error ? <p role="alert">{state.error}</p> : null}
      <button type="submit" disabled={isPending}>
        {isPending ? "创建中..." : "创建任务"}
      </button>
    </form>
  );
}
```

action 的第一个参数是上一次结果，第二个是表单数据。返回值会成为下一次 `state`。组件不再手写 `preventDefault`，React 会把表单提交交给 action。

`isPending` 由 `useActionState` 提供，能直接控制按钮。表单字段仍然使用 `name`，action 通过 `FormData` 读取。这个约定和普通 HTML 表单一致，服务端 Action 也能复用。

![Action 提交、pending 与结果回写的闭环](../assets/工程化篇/ch-32/actions-forms-advanced-concept.svg)

*图 32-1：表单提交进入 action，React 管理等待，返回值驱动错误或成功界面。*

## useFormStatus 要放在表单内部

提交按钮拆成子组件时，可以用 `useFormStatus` 读取父表单状态：

```tsx
import { useFormStatus } from "react-dom";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}>
      {pending ? "保存中..." : "保存"}
    </button>
  );
}

function TaskForm() {
  return (
    <form action={saveTask}>
      <input name="title" />
      <SubmitButton />
    </form>
  );
}
```

`useFormStatus` 只读取最近的父表单，不能在定义表单的同一个组件里调用。它适合按钮、状态提示这类深层子组件，不适合替代 `useActionState` 的结果管理。

## 服务端 Action 的边界

在支持 Server Functions 的框架里，action 可以加 `"use server"` 在服务端执行：

```tsx
"use server";

export async function archiveTask(formData: FormData) {
  const id = String(formData.get("id"));
  await db.task.update({ where: { id }, data: { archived: true } });
  revalidatePath("/tasks");
}
```

服务端 action 可以直接访问数据库和密钥，但参数必须可序列化，返回值也不能是任意类实例。客户端调用它时，实际发生的是网络请求，不是普通函数调用。

不要在客户端 action 里读取 `process.env.DATABASE_URL`，也不要相信 `formData` 里的用户 id。权限必须在服务端根据登录会话判断，隐藏表单字段不能当作安全边界。

## 乐观提交

任务评论、点赞这类立即反馈，可以用 `useOptimistic`：

```tsx
const [optimisticTasks, addOptimisticTask] = useOptimistic(
  tasks,
  (current, title: string) => [
    ...current,
    { id: `temp-${crypto.randomUUID()}`, title, done: false },
  ],
);

async function action(formData: FormData) {
  const title = String(formData.get("title"));
  addOptimisticTask(title);
  await createTask({ title });
}
```

乐观值只在 action 或 transition 期间存在，真实数据返回后会回到传入的 `tasks`。如果 action 抛错，界面会恢复到原数组。它适合短暂等待，不替代服务端的冲突处理。

## 错误要靠近字段

表单级错误可以放在顶部，但字段错误应该贴近输入：

```tsx
<input
  id="title"
  name="title"
  aria-invalid={Boolean(state.error)}
  aria-describedby={state.error ? "title-error" : undefined}
/>
{state.error ? (
  <p id="title-error" role="alert">
    {state.error}
  </p>
) : null}
```

`aria-invalid` 让辅助技术知道字段有问题，`aria-describedby` 把错误和输入关联。不要只把边框变红，颜色不是唯一信息。

多个字段同时出错时，返回结构化的字段错误，而不是把所有消息拼成一个字符串：

```tsx
type FormState = {
  fieldErrors?: {
    title?: string;
    dueDate?: string;
  };
};
```

```tsx
<input
  id="due-date"
  name="dueDate"
  aria-invalid={Boolean(state.fieldErrors?.dueDate)}
  aria-describedby={
    state.fieldErrors?.dueDate ? "due-date-error" : undefined
  }
/>
{state.fieldErrors?.dueDate ? (
  <p id="due-date-error" role="alert">
    {state.fieldErrors.dueDate}
  </p>
) : null}
```

字段错误由同一个 `state` 返回，界面能逐项对应。不要用 `document.querySelector` 去找输入框，也不要在 action 里操作 DOM。React 负责把状态映射到界面。

提交失败后，焦点可以移到第一个出错字段：

```tsx
useEffect(() => {
  if (state.fieldErrors?.title) {
    document.getElementById("title")?.focus();
  }
}, [state]);
```

这段 Effect 只在错误状态变化时执行。不要每次渲染都抢焦点，否则用户无法继续输入。焦点的目标是帮助用户找到问题，不是打断输入。

## 表单要先能不用 JavaScript 提交

如果表单使用原生 `action` 指向服务端接口，关闭 JavaScript 时仍然可以提交。React 19 的 `<form action={fn}>` 在没有 hydration 前也可能有降级行为，但具体取决于框架。

一个稳的做法是让字段都有 `name`，提交目标是一个真实端点：

```tsx
<form action="/api/tasks" method="post">
  <input name="title" required />
  <button type="submit">创建</button>
</form>
```

客户端可以在此基础上拦截提交、显示 pending 和局部错误。不要为了动画和即时反馈，把表单做成只有 JavaScript 才能工作的自定义控件。

渐进增强不是要求所有交互都在无脚本下可用。拖拽排序、富文本编辑这类复杂交互可以依赖 JavaScript；创建、登录、搜索这类基础表单，应该尽量保留原生提交路径。

服务端 action 收到 `FormData` 后要重新校验所有字段。浏览器端的 `required`、`maxLength` 和 `pattern` 只是体验优化，用户可以绕过，脚本也可以直接发请求。权限和业务规则必须在服务端检查。

## 成功后的导航交给调用方

`useActionState` 只知道结果，不应该在 action 里直接调用 `navigate`。把导航放在页面组件里，根据 action 返回的状态决定：

```tsx
useEffect(() => {
  if (state.createdId) {
    navigate(`/tasks/${state.createdId}`);
  }
}, [state.createdId, navigate]);
```

这样 action 仍然是可复用的提交函数，页面决定提交成功后去哪里。副作用集中在组件层，测试和 Storybook 也更容易替换导航。

如果使用的是框架级 Server Action，重定向可以在服务端完成。此时不要在客户端再写一次导航，否则会重复跳转。先确认 action 运行在浏览器、Node 服务端还是框架的 RSC 环境，再决定导航位置。

## Action 不负责导航后的全部状态

提交成功后可以返回 id，由客户端 Effect 或 action 内部跳转。React 19 的 action 还支持在导航前保留表单状态，但具体行为依赖框架。项目里要明确：成功后是关闭弹窗、跳到详情，还是原地清空。

## 返回错误对象，不要只抛异常

表单校验失败是可预期结果，不应该让 action 抛出异常。返回结构化错误，界面才能把提示放到对应字段：

```tsx
type FormState = {
  error?: string;
  fieldErrors?: Partial<Record<"title" | "dueDate", string>>;
};

async function createTaskAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const title = String(formData.get("title") ?? "").trim();

  if (!title) {
    return { fieldErrors: { title: "请输入任务名称" } };
  }

  return {};
}
```

网络中断、数据库不可用这类意外仍然可以抛出，由错误边界或全局监听处理。用户输入不合法是正常流程，应该返回错误状态并保留已输入内容。

## 表单成功后的重置

新建成功后，输入框应该清空；编辑成功后，表单应保留当前值或关闭弹窗。两种行为不能靠“重新渲染就自动清空”来实现。受控输入需要在 action 成功后显式 `setDraft("")`，非受控表单可以调用 `form.reset()`。

```tsx
const formRef = useRef<HTMLFormElement>(null);

async function action(formData: FormData) {
  await createTask(formData);
  formRef.current?.reset();
}
```

重置会清空所有字段，包括用户可能想保留的选项。多步骤表单要回到第一步，编辑表单要保留 id。先明确成功后的产品行为，再决定重置范围。

如果 action 返回字段错误，不要重置表单，否则用户刚输入的内容会丢失。错误提示出现时，焦点可以移到第一个出错字段，但不要抢走用户正在输入的焦点。

一个页面有多个提交动作时，可以用 `formAction` 区分。例如“保存草稿”和“发布”都提交同一张表单，但进入不同 action。按钮上的 `formAction` 只覆盖这次提交，不需要写两个完全独立的表单。

提交按钮在 pending 时禁用可以防止重复创建，但客户端禁用不是唯一保障。网络重试、用户多标签页和脚本仍可能发出重复请求，创建接口要有幂等键或数据库唯一约束。

## Action 和导航分开

提交成功后是清空表单、关闭弹窗还是跳到详情，要在 action 之外明确决定。`useActionState` 只负责结果，不会自动导航。需要跳转时，在 effect 或提交成功回调中执行，并避免每次渲染都触发。

不要同时在 action 和 `onSubmit` 里处理同一件事。`<form action>` 已经接管提交，再写 `onSubmit` 容易重复调用。下一章处理异步加载和渲染失败：等待中的数据怎样显示，出错后又由谁接住。
