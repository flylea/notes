<!-- status: verified -->

# ref 与 DOM：焦点、滚动和命令式操作

点击“聚焦搜索框”按钮时，输入框应该获得焦点。这个动作无法只靠 props 和 state 描述，因为“焦点”是浏览器 DOM 的状态。此时需要 ref。

ref 可以理解成一条通往 DOM 节点或可变值的窄通道。它不参与渲染，也不会因为变化自动刷新界面。

## useRef 保存 DOM 引用

```tsx
import { useRef } from "react";

function SearchBox() {
  const inputRef = useRef<HTMLInputElement>(null);

  function focusInput() {
    inputRef.current?.focus();
  }

  return (
    <div>
      <input ref={inputRef} type="search" />
      <button type="button" onClick={focusInput}>
        聚焦搜索框
      </button>
    </div>
  );
}
```

`useRef<HTMLInputElement>(null)` 创建一个对象，结构大致是 `{ current: null }`。React 在提交 DOM 后，把 input 节点赋给 `inputRef.current`。

点击按钮时，`focusInput` 读取 `current`，调用 DOM 的 `focus()`。如果节点还没挂载，`current` 可能为 `null`，所以用可选链。

## ref 不是 state

修改 `ref.current` 不会触发重新渲染：

```tsx
inputRef.current?.focus();
```

页面不会因为 focus 调用而重新执行组件。ref 适合保存“值变了，但界面不需要跟着显示”的东西：

- DOM 节点。
- 定时器 id。
- 上一次渲染的某个值。
- 第三方库实例。
- 不需要展示的可变标记。

需要显示在页面上的数据，仍然放 state。

## React 19 的 ref as prop

React 19 允许函数组件把 `ref` 当普通 prop 接收，不再需要 `forwardRef`：

```tsx
import type { Ref } from "react";

function SearchInput({
  ref,
  placeholder,
}: {
  ref?: Ref<HTMLInputElement>;
  placeholder?: string;
}) {
  return <input ref={ref} type="search" placeholder={placeholder} />;
}
```

父组件可以这样使用：

```tsx
function Page() {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <SearchInput ref={inputRef} placeholder="搜索任务" />
      <button type="button" onClick={() => inputRef.current?.focus()}>
        搜索
      </button>
    </>
  );
}
```

`SearchInput` 不需要知道父组件为什么需要这个节点，只负责把 ref 挂到真正的 input 上。这就是 ref as prop。

## 什么时候需要 DOM

适合直接操作 DOM 的情况：

- 聚焦、选中文本。
- 滚动到某个位置。
- 读取元素尺寸和位置。
- 播放或暂停媒体。
- 接入只接受真实 DOM 节点的第三方库。

不适合用 DOM 绕过 React 的情况：

- 修改文字内容。
- 添加或删除列表项。
- 根据 state 改类名。
- 手动显示或隐藏元素。

这些都应该由 state 和 props 驱动。直接改 DOM 会让 React 下一次渲染覆盖你的修改。

## 不要在 render 中读取 current

组件函数执行时，DOM 可能还没提交：

```tsx
function Box() {
  const ref = useRef<HTMLDivElement>(null);
  const width = ref.current?.offsetWidth;
  return <div ref={ref}>{width}</div>;
}
```

第一次渲染时 `ref.current` 是 `null`，后面的渲染也不一定拿到刚提交的尺寸。读取布局应该在 Effect 或布局 Effect 中做：

```tsx
useEffect(() => {
  if (!ref.current) return;
  setWidth(ref.current.offsetWidth);
}, []);
```

读取尺寸后写 state 会再触发一次渲染。对频繁变化的尺寸，考虑 `ResizeObserver` 或测量库，不要在每次渲染里反复读取布局。

![父组件通过 ref prop 把 DOM 节点交给子组件](../assets/入门篇/ch-20/refs-dom-concept.svg)

*图 20-1：ref 从父组件传到宿主节点，提交后才能读写 current。*

## 回调 ref

除了对象 ref，还可以传函数：

```tsx
function MeasuredBox() {
  const [height, setHeight] = useState(0);

  return (
    <div
      ref={(node) => {
        if (node) setHeight(node.offsetHeight);
      }}
    >
      内容
    </div>
  );
}
```

React 在节点挂载时调用回调，传入 DOM。React 19 还允许回调返回一个清理函数：

```tsx
<div
  ref={(node) => {
    if (!node) return;

    const observer = new ResizeObserver(() => {
      console.log(node.offsetHeight);
    });
    observer.observe(node);

    return () => {
      observer.disconnect();
    };
  }}
>
  内容
</div>
```

节点卸载或 ref 指向另一个节点时，React 会调用这个清理函数。它和 Effect 的清理思路一致：建立观察，就在同一个位置撤销观察。

没有返回清理函数时，React 仍会在卸载时调用一次回调并传入 `null`。这是为了兼容旧写法，但不应把它当成唯一的长期方案。新代码如果需要清理，优先返回函数；这样建立和撤销写在同一个闭包里，不会漏掉。

回调 ref 适合需要在节点出现或消失时执行某段逻辑的场景。

注意不要在回调 ref 里无条件更新 state，否则可能触发额外渲染。先判断值是否真的变化，或者把测量放到 Effect 里。

## ref 不要保存渲染数据

下面这种写法会让界面和 ref 脱节：

```tsx
const countRef = useRef(0);

function handleClick() {
  countRef.current += 1;
}

return <p>{countRef.current}</p>;
```

点击后 ref 变了，但组件不会重新渲染，页面仍然显示旧值。需要显示在页面上的数据用 state；ref 适合保存“不需要显示，但事件或 Effect 要读取”的值。

常见合法用途包括：

- 保存定时器 id。
- 保存上一次的值。
- 保存第三方实例。
- 记录是否已经初始化。
- 保存 DOM 节点。

## ref 和 DOM 的时机

`ref.current` 在 commit 之后才指向节点。组件函数第一次执行时，它仍然是 `null`。所以不要在 render 里调用 `ref.current.focus()`，也不要在 render 里读取 `offsetWidth`。

需要在节点挂载后操作时，用 Effect：

```tsx
useEffect(() => {
  inputRef.current?.focus();
}, []);
```

如果操作会影响布局，并且必须在浏览器绘制前完成，可以使用 `useLayoutEffect`。普通焦点、滚动和媒体控制先用 `useEffect`，不要因为“看起来更早”就默认上布局 Effect。

## 组件库里的 ref

组件库经常把 ref 暴露给调用方。React 19 的新写法是直接把 ref 当 prop 继续传给底层节点：

```tsx
import type { Ref } from "react";

function TextInput({
  ref,
  ...props
}: React.ComponentPropsWithRef<"input">) {
  return <input ref={ref} {...props} />;
}
```

`ComponentPropsWithRef<"input">` 会包含 input 的原生属性和 ref 类型。调用方拿到的仍然是真实 input 节点，不需要猜组件内部包了几层。

如果组件返回的是复合结构，例如一个带图标的搜索框，ref 指向输入框还是外层容器，要在文档里写清楚。不要随便把 ref 转到最外层 div，调用方会以为它能调用 input 的 `focus()`。

## 需要受限命令式 API 时用 useImperativeHandle

直接把真实 DOM 暴露给调用方，意味着对方可以修改任何属性。组件只想提供“聚焦”和“全选”两个动作时，可以暴露一个自定义句柄：

```tsx
import {
  useImperativeHandle,
  useRef,
  type Ref,
} from "react";

type SearchHandle = {
  focus: () => void;
  selectAll: () => void;
};

function SearchInput({ ref }: { ref?: Ref<SearchHandle> }) {
  const inputRef = useRef<HTMLInputElement>(null);

  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
    selectAll: () => inputRef.current?.select(),
  }), []);

  return <input ref={inputRef} type="search" />;
}
```

调用方拿到的不是 DOM，而是 `SearchHandle`：

```tsx
const searchRef = useRef<SearchHandle>(null);

<SearchInput ref={searchRef} />
<button type="button" onClick={() => searchRef.current?.selectAll()}>
  全选搜索词
</button>
```

`useImperativeHandle` 适合封装少量必要动作，例如聚焦、滚动、播放、打开原生选择器。不要用它暴露整个组件内部状态，更不要把本可以用 props 表达的行为改成命令式方法。

句柄的依赖数组要包含创建函数读取的值。句柄方法读取了某个 prop，却没有放进依赖，调用方可能拿到旧值。句柄 API 一旦公开，也要像组件 props 一样考虑兼容性。

## 条件渲染会让 ref 变成 null

节点没有挂载时，`ref.current` 是 `null`：

```tsx
function Panel({ open }: { open: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div>
      <button type="button" onClick={() => inputRef.current?.focus()}>
        聚焦
      </button>
      {open ? <input ref={inputRef} /> : null}
    </div>
  );
}
```

面板关闭时点击“聚焦”，可选链会静默什么都不做。用户不知道按钮为什么没反应。要么在关闭时禁用按钮，要么在打开后再执行聚焦。

需要“打开后自动聚焦”时，用 Effect 监听 `open`：

```tsx
useEffect(() => {
  if (open) {
    inputRef.current?.focus();
  }
}, [open]);
```

不要在 render 里调用 `focus()`。节点还没提交，ref 仍然是 null；而且渲染期间产生副作用，会在 StrictMode 下重复执行。

## 多个节点用多个 ref

一个组件里需要操作多个 DOM 节点时，分别为它们命名，不要把所有节点塞进一个对象再猜下标：

```tsx
const titleRef = useRef<HTMLInputElement>(null);
const descriptionRef = useRef<HTMLTextAreaElement>(null);

function focusTitle() {
  titleRef.current?.focus();
}
```

列表项的 ref 更适合用回调 ref 存进 `Map`，并在节点卸载时删除。这样不会依赖数组位置，也能避免删除中间项后索引整体错位。不要用 ref 数组保存业务数据；它只负责引用节点或外部实例。

回调 ref 必须处理 `null`。节点卸载时 React 会再调用一次，如果只写 `map.set(id, node)`，表里可能留下空值。先判断节点是否存在，再分别执行保存或删除，才能让引用表和页面结构保持一致。

## 不要用 ref 逃避状态设计

ref 很方便，但容易把 React 变成手写 DOM 应用。遇到“显示/隐藏”“切换类名”“添加列表项”时，先想 state 和 props。只有浏览器自身状态或第三方实例，才需要 ref。

下一章把常用 Hooks 放在一张地图上：遇到不同问题，先判断该用哪一类 Hook。
