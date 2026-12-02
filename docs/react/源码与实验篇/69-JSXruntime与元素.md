<!-- status: verified -->

# JSX runtime、createElement 与 ReactElement

在仓库根目录执行：

```bash
cd apps/react_lab
node --input-type=module -e '
import React from "react";
const el = React.createElement("button", { className: "primary" }, "保存");
console.log(Object.keys(el));
console.log(el.$$typeof.toString());
console.log(JSON.stringify({ type: el.type, key: el.key, props: el.props }));
'
```

输出：

```text
[ '$$typeof', 'type', 'key', 'props', '_owner', '_store' ]
Symbol(react.transitional.element)
{"type":"button","key":null,"props":{"className":"primary","children":"保存"}}
```

这段输出说明三件事：JSX 最终得到的是普通对象；`children` 被放进了 `props`；React 19 用 `react.transitional.element` 标记元素类型。

## 编译器把标签变成函数调用

浏览器不认识 JSX。Vite、Babel、TypeScript 在构建时把标签改写成函数调用，这个过程叫编译。JSX 不是模板语言，运行时没有 HTML 解析器。

自动运行时下，这段代码：

```tsx
const view = <button className="primary">保存</button>;
```

会被编译成：

```ts
import { jsx as _jsx } from "react/jsx-runtime";
const view = _jsx("button", { className: "primary", children: "保存" });
```

开发模式下导入的是 `jsxDEV`，多传文件名、行号和列号，用于警告定位。生产构建会换成 `jsx`，减少参数和体积。

`jsx` 的签名是 `jsx(type, props, key)`。`key` 单独作为第三个参数，不放进 `props`，因为 React 用它判断列表项身份，而不是把它传给组件。

编译器的输出可以直接看。用项目里的 `tsc` 编译一个临时文件：

以下命令回到仓库根目录执行：

```bash
mkdir -p /tmp/jsxdemo
printf 'const view = <button className="primary">保存</button>;\n' > /tmp/jsxdemo/view.tsx
apps/react_lab/node_modules/.bin/tsc \
  --jsx react-jsx --target es2022 --module esnext \
  --outDir /tmp/jsxdemo/out /tmp/jsxdemo/view.tsx
```

【示例，未验证】单独编译一个不在项目里的文件时，`tsc` 会提示找不到 `JSX.IntrinsicElements` 和 `react/jsx-runtime`，但仍然会产出文件。产物内容：

```js
import { jsx as _jsx } from "react/jsx-runtime";
const view = _jsx("button", { className: "primary", children: "\u4FDD\u5B58" });
```

中文字符被转成 Unicode 转义，是编译器保留源码语义的常规输出，浏览器执行时会还原成原来的文字。

把 `jsx` 改成 `react-jsxdev`，输出会多出源码位置参数。Vite 在开发模式下使用 dev 版本，生产构建使用普通版本。

## children 怎样被归一化

JSX 的子节点形态很自由：

```tsx
<div>文本</div>
<div>{[1, 2, 3]}</div>
<div>
  <span>一</span>
  <span>二</span>
</div>
```

编译后分别得到字符串、数组和数组。`createElement` 处理可变参数时规则不同：

```ts
createElement("div", null, "文本");        // children: "文本"
createElement("div", null, "一", "二");    // children: ["一", "二"]
createElement("div", null, [1, 2, 3]);     // children: [[1, 2, 3]]
```

只有一个子节点时不会包成数组，多个子节点才变成数组。数组嵌套会保留层级，协调阶段再递归展开。这个差异会影响你对 `props.children` 的判断，写组件时不要假设它一定是数组。

需要统一处理时用 `Children.toArray(children)`，它会展开嵌套数组、过滤空值并补上 key。代价是每次调用都创建新数组，不要在渲染热路径里反复执行。

Fragment 会把多个子节点打包成一个元素，`props.children` 仍然是数组。`<></>` 是 Fragment 的简写，带 key 时必须写成 `<Fragment key={id}>`，因为简写形式不能接收属性。

`children` 不一定是节点。它可以是字符串、函数、Promise，甚至任意对象，取决于组件怎么使用。自定义组件收到函数类型的 children 时，需要自己调用它；React 不会自动执行。

```tsx
<Panel>{(close) => <button onClick={close}>关闭</button>}</Panel>
```

这种写法叫 render prop，用子节点传递渲染逻辑。它和普通 children 的区别是：普通 children 已经是元素，函数 children 要等组件内部调用后才产生元素。

## 元素符号不止一种

`$$typeof` 是元素的安全标记，常见值：

| 符号 | 对应对象 |
| --- | --- |
| `react.transitional.element` | React 19 的普通元素 |
| `react.element` | 旧版本元素，兼容读取 |
| `react.portal` | Portal 描述 |
| `react.fragment` | Fragment 元素 |
| `react.suspense` | Suspense 元素 |
| `react.client.reference` | 服务端组件里的客户端引用 |

渲染器先检查符号，再决定走哪个分支。用户输入如果被拼进 HTML 再解析，不会自动获得这些符号，因此不能被当成 React 元素执行。

React 19 把普通元素符号改成 `transitional.element`，同时保留对旧符号的识别，目的是让新旧版本的库可以共存。读第三方库代码时看到 `react.element` 不代表版本错误，可能只是兼容分支。

跨包传递元素时，符号检查比 `instanceof` 可靠，因为不同包可能各自打包了一份 React。

## 元素不能当状态保存

元素是不可变描述，每次渲染都会重新创建。把元素存进 state 通常没有意义：

```tsx
const [view, setView] = useState(<Counter />);

<button onClick={() => setView(<Counter />)}>重置</button>;
```

点击后新元素和旧元素的 `type`、`key`、`props` 都相同，协调器会复用同一个 Fiber，组件状态不会重置。想重置状态要用 `key`：

```tsx
<Counter key={version} />;
```

`key` 变化会让 React 卸载旧 Fiber、创建新 Fiber，state 才真正清空。元素本身不携带状态，它只是告诉渲染器“这里应该有一个 Counter”。

## cloneElement 与 isValidElement

`cloneElement` 复制一个元素并合并新 props：

```tsx
const base = <button className="primary">保存</button>;
const cloned = cloneElement(base, { disabled: true });
```

它保留原元素的 `key` 和 `ref`，只替换传入的字段。常见于给子元素批量注入属性的库，但会破坏显式数据流，业务代码优先用 props 或 Context。

`isValidElement` 判断一个值是不是 React 元素：

```ts
isValidElement(<div />);      // true
isValidElement({ type: "div" }); // false，缺少符号
```

判断不能只看 `type` 和 `props`，伪造的对象没有 `$$typeof`，渲染时会报错。跨包传递元素时，用这个函数做边界检查。

## 开发构建多做了什么

`jsxDEV` 除了创建元素，还会：

- 检查 `key` 是否重复、是否被展开运算符覆盖。
- 检查 `ref` 是否被当作普通 prop 传递。
- 记录 `owner` 和源码位置，供警告使用。
- 在开发模式下冻结 `props` 和元素本身。

这些检查不会出现在生产构建里。开发时看到“Each child in a list should have a unique key”，生产环境不会补上 key，也不会自动修复，只是不再提示。

## 元素与组件实例

元素、组件函数、Fiber、DOM 节点是四个不同对象：

| 名称 | 例子 | 生命周期 |
| --- | --- | --- |
| 元素 | `<Counter />` 的返回值 | 每次渲染新建 |
| 组件函数 | `function Counter() {}` | 模块加载时定义 |
| Fiber | 渲染器内部节点 | 挂载到卸载 |
| DOM 节点 | `<button>` | 插入到卸载 |

调用组件函数不会得到 DOM，返回元素也不代表已经渲染。只有渲染器把元素转成 Fiber 并提交后，DOM 才存在。理解这四层，调试时就不会把“组件执行了”误认为“页面更新了”。

## jsx 与 createElement 的分工

`createElement` 是更早的入口，签名是 `createElement(type, config, ...children)`。它从 `config` 里挑出 `key` 和 `ref`，其余字段放进 `props`，再把可变参数收进 `children`。

两者的结果都是元素对象，区别在调用方式：

| 项目 | `createElement` | `jsx` |
| --- | --- | --- |
| 出现时间 | React 早期 | 自动 JSX 运行时 |
| children 传递 | 可变参数 | 放在 `props.children` |
| key 位置 | `config.key` | 第三个参数 |
| 开发增强 | 手动传参 | `jsxDEV` 自动带位置 |
| 典型来源 | 手写或旧编译产物 | 现代编译器默认输出 |

手写 `createElement` 仍然有效，只是现代项目很少直接写。读旧代码或编写不依赖编译器的库时才会遇到。

## 元素对象里有什么

一个元素至少包含以下字段：

```ts
type ReactElement = {
  $$typeof: symbol;
  type: string | Function | symbol;
  key: string | null;
  props: Record<string, unknown>;
  _owner: Fiber | null;
  _store: { validated: boolean };
};
```

`type` 是标签名或组件函数。`props` 是传给它的属性，包含 `children`。`key` 用于列表匹配。`_owner` 记录创建它的组件，开发期警告会用到。`_store` 用于标记元素是否已经过校验，避免重复检查。

React 19 的元素类型符号是 `Symbol.for("react.transitional.element")`。服务端组件、客户端引用等还有各自的符号。渲染器先检查 `$$typeof`，再决定怎样处理。这个检查能挡住把用户输入当成元素注入的攻击。

元素在开发模式下会被冻结：

```ts
const el = <div>hello</div>;
el.props.children = "changed";
```

【预期输出】开发构建抛出 `TypeError: Cannot assign to read only property 'children'`。生产构建可能不做冻结，但修改元素仍然不可依赖。

元素是“某一时刻界面应该是什么样”的描述。它不持有 DOM，也不持有组件实例，每次渲染都会重新创建。真正被复用和更新的是 Fiber。

## JSX 的编译时与运行时

“JSX 是语法糖”这句话只对了一半。标签到函数调用的转换发生在编译时，元素对象到 DOM 的转换发生在运行时。

| 阶段 | 输入 | 输出 | 谁负责 |
| --- | --- | --- | --- |
| 编译时 | `.tsx` 文件 | `jsx()` 调用 | Vite、Babel、TypeScript |
| 运行时创建 | `jsx()` 调用 | 元素对象 | `react/jsx-runtime` |
| 运行时渲染 | 元素对象 | Fiber 与 DOM | `react-dom` |

编译器不做组件求值，也不执行 `useState`。它只改写语法。组件函数什么时候执行、执行几次，由渲染器决定。

这也解释了为什么不能在 JSX 标签里写语句：

```tsx
// 语法错误：if 是语句，不是表达式
<div>{if (ok) "yes"}</div>
```

大括号里只能放表达式。需要条件分支时用三元表达式、逻辑与，或者提前算出变量。

## JSX 与模板语言的不同

Vue 的模板、Angular 的模板、Handlebars 都是模板语言：模板字符串在运行时或编译时被解析，框架按指令生成更新代码。JSX 没有独立的模板语法，它本身就是 JavaScript 表达式。

这带来三个直接差异：

| 项目 | JSX | 模板语言 |
| --- | --- | --- |
| 条件与循环 | 普通表达式、`map` | 指令，如 `v-if`、`v-for` |
| 类型检查 | 由 TypeScript 检查表达式 | 模板需要额外工具 |
| 运行时解析 | 不需要 | 部分框架需要编译或解析 |
| 灵活性 | 可以写任意表达式 | 受模板语法限制 |

JSX 的代价是表达式写多了会显得杂。列表渲染要手写 `map`，条件分支要手写三元表达式，没有模板指令那么短。收益是它就是 JavaScript，重构、类型推断和调试都沿用同一套工具。

这也是 React 编译器存在的原因。编译器分析组件里的表达式，自动缓存可以复用的计算，减少手写 `useMemo`。它优化的是 JavaScript 数据流，不是模板语法。

## key 在编译后去了哪里

列表里的 key 会被编译器提取成第三个参数：

```tsx
items.map((item) => <Row key={item.id} data={item} />);
```

编译结果近似：

```js
items.map((item) => _jsx(Row, { data: item }, item.id));
```

`key` 没有进入 `props`，`Row` 组件里读不到 `props.key`。需要把 id 传给组件时，必须再写一个普通属性：

```tsx
<Row key={item.id} id={item.id} data={item} />
```

这个设计避免组件把 key 当成业务数据。key 只服务于协调器，用来判断“这个元素还是不是上一次的那个”。滥用 key 传递数据，会在组件内部读不到值，也会让列表语义混乱。

## 从元素到 Fiber

![从 JSX 到元素对象](../assets/jsx-to-element-concept.svg)

*图 69-1：编译器产出 jsx 调用，运行时生成元素对象，渲染器再把元素转成 Fiber。*

渲染器拿到元素后，会调用 `createFiberFromElement`。它读取 `element.type` 决定 Fiber 的 `tag`：

- 字符串类型创建宿主 Fiber，例如 `div`、`button`。
- 函数类型创建函数组件 Fiber。
- Fragment、Suspense、Portal 等符号创建对应特殊 Fiber。

元素对象本身不会被修改。更新时创建新元素，协调阶段比较新旧元素的 `type` 和 `key`，决定复用还是重建 Fiber。

## 常见错误

把 HTML 属性原样搬进 JSX：

```tsx
<div class="card" for="name">内容</div>
```

【预期输出】控制台警告 `Invalid DOM property 'class'. Did you mean 'className'?`，`for` 应写成 `htmlFor`。

内联样式必须是对象：

```tsx
<div style="color: red">内容</div>
```

【预期输出】运行时报错，`style` 期望对象而不是字符串。正确写法是 `style={{ color: "red" }}`。

组件名必须大写：

```tsx
function card() {
  return <div>卡片</div>;
}

<card />;
```

小写标签会被当成宿主元素，React 尝试创建 `<card>` 标签，而不是调用函数。首字母大写是编译器和运行时区分组件与标签的约定。

元素对象看起来简单，真正的复杂度在它进入渲染器之后。下一章看 Fiber：一个元素为什么会变成可中断、可复用、可排序的节点。
