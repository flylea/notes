# 第 25 章 React 中的 TypeScript

React 组件是函数，props 是参数，state 是带类型的值。TypeScript 在 React 里主要做三件事：约束 props、推断 hooks 的返回值、给事件对象标注类型。这一章先讲 JSX 怎么被编译，再按这三件事展开，最后补上 DOM 类型的来源。

## JSX 与 TSX

包含 JSX 的文件用 `.tsx` 扩展名：

```tsx
function Hello() {
  return <h1>hello</h1>;
}
```

`.ts` 文件不能写 JSX，因为 `<T>` 会和泛型语法冲突。`.tsx` 里想写泛型箭头函数，要写成 `<T,>` 或 `<T extends unknown>`，避免被当成标签。

JSX 表达式本身也有类型。`<Hello />` 会被检查器当成一次函数调用，props 对不上就报错。

## JSX 是怎么编译的

JSX 不是浏览器能执行的语法。检查器先做类型检查，再把它改写成普通函数调用。改写方式由 `jsx` 选项决定：

| 值 | 产物 |
| --- | --- |
| `preserve` | 保留 JSX，交给后面的工具处理 |
| `react` | 改写成 `React.createElement(...)` |
| `react-jsx` | 从 `react/jsx-runtime` 导入 `jsx` 或 `jsxs` |
| `react-jsxdev` | 从 `react/jsx-dev-runtime` 导入 `jsxDEV`，额外带上调试信息 |
| `react-native` | 保留 JSX，供 React Native 使用 |

React 17 以后用 `react-jsx`，不再要求每个文件导入 React：

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "react"
  }
}
```

`jsxImportSource` 决定运行时函数从哪个包导入，默认是 `react`。把源码编译一次，能看到改写结果：

```tsx
const view = <h1 className="title">hello</h1>;
```

```js
import { jsx as _jsx } from "react/jsx-runtime";

const view = _jsx("h1", { className: "title", children: "hello" });
```

上面示例中，标签名、属性和子节点变成了 `_jsx` 的三个参数。类型检查仍然按 JSX 的规则做，只是产物里没有 JSX 了。

老项目或非 React 库可能用经典运行时：

```json
{
  "compilerOptions": {
    "jsx": "react",
    "jsxFactory": "h",
    "jsxFragmentFactory": "Fragment"
  }
}
```

`jsxFactory` 指定创建元素的函数，`jsxFragmentFactory` 指定片段的写法。`h` 和 `Fragment` 必须在使用 JSX 的文件里可见，否则编译报错。

`preserve` 不做改写，只检查类型。它适合让 Babel、Vite 或框架自己的编译器接管 JSX 的场景；如果后面的工具也不处理，产物里的 JSX 就没法运行。

## 不用 React 也能写 JSX

JSX 的类型检查不绑定 React。只要提供工厂函数和 `JSX` 命名空间，任何库都能用这套语法：

```tsx
namespace JSX {
  export interface Element {
    kind: string;
  }

  export interface IntrinsicElements {
    [name: string]: Record<string, unknown>;
  }
}

function h(
  kind: string | ((props: unknown) => JSX.Element),
  props: unknown,
  ...children: unknown[]
): JSX.Element {
  return { kind: typeof kind === "string" ? kind : "component" };
}

const Fragment = "fragment";
const view = <div id="app">hello</div>;
```

配一份 `tsconfig`：

```json
{
  "compilerOptions": {
    "jsx": "react",
    "jsxFactory": "h",
    "jsxFragmentFactory": "Fragment"
  }
}
```

`JSX.Element` 决定表达式的类型，`JSX.IntrinsicElements` 决定哪些小写标签合法、每个标签接受什么属性。没有这两个声明，检查器会报 TS7026。

自动运行时也能换成别的库，用 `jsxImportSource` 指向包名。这个包要导出 `jsx`、`jsxs` 和 `Fragment`，并自带 `JSX` 命名空间：

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "preact"
  }
}
```

这段配置会让产物从 `preact/jsx-runtime` 导入函数。包没提供对应入口时，报 TS2875。

用自定义 JSX 时，标签名的大小写仍然有意义：小写按内置元素检查，大写按函数或类组件检查。`<T>` 在 `.tsx` 里仍会被当成标签，泛型箭头函数要写 `<T,>`。

## 组件与 props

函数组件的参数就是 props，先声明类型再解构：

```tsx
type GreetingProps = {
  name: string;
  age?: number;
};

function Greeting({ name, age }: GreetingProps) {
  return (
    <p>
      {name} {age}
    </p>
  );
}
```

`name` 必填，`age` 可选。使用时少传 `name` 或多传一个未声明的字段，都会在编译时报错：

```tsx
const ok = <Greeting name="Ada" />;
const bad = <Greeting age={36} />;
```

第一行合法，第二行报 TS2741，提示缺少 `name`。

组件返回值通常不用手写。让检查器推断，能得到更准确的 `JSX.Element` 或 `ReactNode`。需要显式标注时，用 `React.ReactNode` 表示“可以渲染的内容”。

## children 的类型

`children` 是普通 prop，需要自己声明：

```tsx
type PanelProps = {
  title: string;
  children?: React.ReactNode;
};

function Panel({ title, children }: PanelProps) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
```

`React.ReactNode` 覆盖字符串、数字、JSX、数组、`null` 和 `undefined`。只接受单个 JSX 元素时，可以用 `React.ReactElement`。

`React.FC` 在新版类型里不再自动带 `children`。用 `FC` 时仍然要显式写出 `children`，否则传入子元素会报错。新代码更推荐直接写函数签名，少一层类型包装。

## useState 与 useRef

`useState` 的类型通常能从初始值推断：

```tsx
const [count, setCount] = useState(0);
```

`count` 是 `number`，`setCount` 只接受数字或更新函数。初始值是 `null`、后面才赋对象时，要显式给类型参数：

```tsx
type User = { id: number; name: string };

const [user, setUser] = useState<User | null>(null);
```

不写 `<User | null>`，`user` 会被推断成 `null`，后面赋对象就报错。

`useRef` 有两种常见用法。存可变值时给初始值：

```tsx
const renders = useRef(0);
renders.current += 1;
```

`renders.current` 是 `number`，可以直接读写。引用 DOM 时给 `null` 和元素类型：

```tsx
const inputRef = useRef<HTMLInputElement>(null);

return <input ref={inputRef} />;
```

`inputRef.current` 可能是 `null`，访问前要判断。React 19 的类型把 `ref` 的初始值 `null` 保留在类型里，这样更接近真实运行时。

## 事件处理类型

事件对象由 React 提供类型，常用泛型指定目标元素：

```tsx
function Form() {
  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    console.log(event.currentTarget.value);
  }

  return <input onChange={handleChange} />;
}
```

`event.currentTarget` 是 `HTMLInputElement`，所以 `.value` 有类型。`event.target` 只保证是 `EventTarget`，要访问 `.value` 还得再收窄。

常见事件类型：

```tsx
type Change = React.ChangeEvent<HTMLInputElement>;
type Click = React.MouseEvent<HTMLButtonElement>;
type Submit = React.FormEvent<HTMLFormElement>;
type Key = React.KeyboardEvent<HTMLInputElement>;
```

直接在 JSX 里写内联函数时，参数类型可以省略，检查器会根据 `onChange` 的签名推断：

```tsx
<input onChange={(event) => console.log(event.currentTarget.value)} />
```

抽成独立函数时，必须自己标注，否则参数会变成隐式 `any`。

## DOM 类型从哪里来

浏览器相关的类型来自 TypeScript 自带的 `lib.dom.d.ts`。`document`、`window`、`HTMLInputElement` 都在里面，不需要安装额外包。

`querySelector` 的返回值可能是 `null`，默认类型也很宽：

```ts
const element = document.querySelector("#name");
```

`element` 是 `Element | null`。直接读 `.value` 会报错，因为 `Element` 没有这个属性。两种收窄方式：

```ts
const input = document.querySelector<HTMLInputElement>("#name");
input?.focus();

const element = document.querySelector("#name");
if (element instanceof HTMLInputElement) {
  element.value = "";
}
```

第一种用泛型参数告诉检查器“这个选择器会返回 input”，适合 ID 稳定、结构可控的页面。第二种用 `instanceof` 做运行时检查，类型和实际值都对得上，适合不确定 DOM 结构的场景。

`lib` 选项决定加载哪些内置声明：

```json
{
  "compilerOptions": {
    "lib": ["ES2022", "DOM", "DOM.Iterable"]
  }
}
```

如果 `lib` 只写 `"ES2022"`，就不会加载 DOM，代码里写 `document` 会报 TS2584。Node 项目常这样配置，避免把浏览器全局当成可用。反过来，浏览器项目也不要把 `@types/node` 的全局类型随意打开，两套全局声明可能对 `fetch`、`AbortController` 这类名字给出不同定义。需要同时写服务端和浏览器代码时，按目录拆 `tsconfig`，比在一个配置里混用更稳。

React 事件里的 `currentTarget` 已经带好元素类型，普通 DOM 代码没有这层包装，需要自己收窄。`event.target` 只保证是 `EventTarget`，要读具体属性时同样先判断。

## 常用 React 类型

几个高频类型：

```tsx
type Props = {
  children: React.ReactNode;
  style: React.CSSProperties;
  onClick: React.MouseEventHandler<HTMLButtonElement>;
};
```

`ReactNode` 表示可渲染内容，`CSSProperties` 表示样式对象，`MouseEventHandler` 表示鼠标事件处理函数。

需要复用原生元素的 props 时，用 `ComponentProps`：

```tsx
type ButtonProps = React.ComponentProps<"button"> & {
  variant: "primary" | "secondary";
};

function Button({ variant, ...rest }: ButtonProps) {
  return <button data-variant={variant} {...rest} />;
}
```

`ButtonProps` 自动带上 `onClick`、`disabled`、`type` 等原生属性，再加自己的 `variant`。这比自己抄一遍属性可靠。

## 泛型组件

组件可以带类型参数，适合列表和选择器：

```tsx
type ListProps<T> = {
  items: T[];
  render: (item: T) => React.ReactNode;
};

function List<T>({ items, render }: ListProps<T>) {
  return <ul>{items.map((item) => <li key={String(item)}>{render(item)}</li>)}</ul>;
}
```

调用时 `T` 从 `items` 推断：

```tsx
<List items={[1, 2, 3]} render={(item) => item.toFixed(2)} />
```

`item` 是 `number`，调用 `toFixed` 不会报错。传字符串数组时，`item` 又变成 `string`。

泛型组件的类型参数写在函数名后面，不要写在箭头函数的参数上。React 的 JSX 转换对箭头泛型支持有限，函数声明最稳。

## 常见错误

可选 prop 没有处理 `undefined`，报 TS18048：

```tsx
type Props = { name?: string };

function Hello({ name }: Props) {
  return <p>{name.toUpperCase()}</p>;
}
```

`name` 可能是 `undefined`。加默认值，或者先判断。

事件目标类型写错，报 TS2339：

```tsx
function handle(event: React.MouseEvent<HTMLButtonElement>) {
  console.log(event.currentTarget.value);
}
```

`HTMLButtonElement` 没有 `value`。改成 `HTMLInputElement`，或者访问按钮真正存在的属性。

`useRef` 泛型漏写，报 TS2322：

```tsx
const inputRef = useRef(null);

return <input ref={inputRef} />;
```

`inputRef` 被推断成 `RefObject<null>`，不能接收 input 元素。写成 `useRef<HTMLInputElement>(null)`。

`FC` 没声明 `children`，传子元素会报 props 不匹配：

```tsx
const Panel: React.FC = ({ children }) => <section>{children}</section>;
```

新版 `React.FC` 的 props 里没有 `children`。给 `FC` 加泛型，或者直接声明 props 类型。

## 你现在能做什么

- 在 `.tsx` 文件里声明组件和 props。
- 解释 `jsx`、`jsxFactory`、`jsxImportSource` 如何决定 JSX 产物。
- 正确标注 `children`、`useState` 和 `useRef`。
- 给表单、点击和提交事件写类型。
- 从 `lib.dom` 取 DOM 类型，并在 `Element | null` 上正确收窄。
- 用 `ComponentProps` 复用原生元素属性。
- 写泛型组件，让 props 跟着数据类型走。
- 看懂 TS2741、TS18048、TS2322 这几个报错，以及 `children` 不在 props 里的类型错误。

下一步进入第 26 章，做一轮类型编程实战。

参考资料：

- [React TypeScript Cheatsheets](https://react-typescript-cheatsheet.netlify.app/)：React 与 TypeScript 的常见模式。
- [TypeScript Handbook：JSX](https://www.typescriptlang.org/docs/handbook/jsx.html)：JSX 的类型检查规则。
- [React 官方文档：TypeScript](https://react.dev/learn/typescript)：组件、hooks 与事件类型。
