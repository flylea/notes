<!-- status: verified -->

# 从 JSX 到页面：元素树、虚拟 DOM、render 与 commit

把 `App.tsx` 改成：

```tsx
function App() {
  return <h1>任务清单</h1>;
}

export default App;
```

保存后，页面出现一个标题。你写的是 JSX，浏览器拿到的是 DOM。中间至少经过四种不同的东西：JSX 源码、React 元素、Fiber 和 DOM 节点。把它们混在一起，就会产生“组件是不是 DOM”“虚拟 DOM 是不是就是 Fiber”这类疑问。

## 先分清四个对象

| 名称 | 出现在哪 | 作用 | 会不会直接显示 |
| --- | --- | --- | --- |
| JSX 源码 | `.tsx` 文件 | 描述界面结构 | 不会，浏览器不认识 |
| React 元素 | 内存中的普通对象 | 描述这一次渲染应该长什么样 | 不会，只是数据 |
| Fiber | React 内部工作树 | 保存状态、优先级和待处理工作 | 不会，是调度用的结构 |
| DOM 节点 | 浏览器 | 真正参与布局和绘制 | 会 |

这张表先记住结论：元素是描述，Fiber 是工作记录，DOM 是最终结果。后面按顺序展开。

![元素、Fiber 与 DOM 分布在不同的层](../assets/入门篇/ch-06/element-fiber-dom-concept.svg)

*图 6-1：从源码到宿主结果，中间还有描述层和内部工作层。*

## JSX 先变成函数调用

下面这段 JSX：

```tsx
const element = (
  <button className="save" onClick={() => save()}>
    保存
  </button>
);
```

构建工具会把它转换成类似这样的 JavaScript：

```ts
import { jsx } from "react/jsx-runtime";

const element = jsx("button", {
  className: "save",
  onClick: () => save(),
  children: "保存",
});
```

`jsx()` 返回一个普通对象，大致包含：

```ts
{
  type: "button",
  props: {
    className: "save",
    onClick: () => save(),
    children: "保存"
  },
  key: null
}
```

`type` 表示元素类型。`"button"` 是字符串，React 会把它当成浏览器原生标签。`type` 如果是一个函数，例如 `TaskCard`，React 会把它当成组件。`props` 是传进去的属性，`key` 是列表身份，不进入组件的 `props`。

真实对象还有 `$$typeof` 等内部字段，用来帮助 React 判断这是一个合法元素。理解 `type`、`props` 和 `key` 已经足够读懂大部分渲染行为。

## React 元素：一次渲染的描述

执行这一行：

```tsx
const title = <h1>任务清单</h1>;
```

页面上不会立刻出现标题。`title` 只是一个对象，描述“这里应该有一个 `h1`，文字是任务清单”。

元素是不可变的。创建后不要修改 `element.props.title`，下一次渲染应该重新创建元素。React 依赖新旧元素的比较来决定页面怎样变化。直接改旧元素，会让“这一次渲染”和“上一次渲染”的边界变得模糊。

元素也不是组件实例。函数组件每次渲染都会重新执行，返回新的元素树。元素只是那一次执行的结果，不保存状态，也不带生命周期。

## 元素树就是常说的虚拟 DOM

组件返回的元素可以嵌套：

```tsx
const tree = (
  <main>
    <h1>任务清单</h1>
    <ul>
      <li>买牛奶</li>
      <li>写周报</li>
    </ul>
  </main>
);
```

这段 JSX 会变成一棵由普通对象组成的树。社区通常把这棵树叫作虚拟 DOM。React 文档更多使用“元素树”这个词，强调它只是描述，不是浏览器节点。

“虚拟”不是指它不存在，而是指它不是真实的 DOM。它记录了标签类型、属性和子节点关系，但没有布局、没有样式计算，也不能被浏览器直接绘制。

每次渲染都会产生一棵新的元素树。React 不会修改上一棵树，而是拿新旧两棵树比较。这正是它能把“界面应该是什么样”与“DOM 现在是什么样”分开的原因。

## createRoot 与 render：把树交给运行时

元素要交给一个根，才会进入页面：

```tsx
import { createRoot } from "react-dom/client";

const container = document.getElementById("root");

if (!container) {
  throw new Error("找不到 #root");
}

createRoot(container).render(<App />);
```

`createRoot` 把容器交给 React DOM 管理，返回一个根对象。`render` 接收根元素，React 会调用组件、展开元素树、比较新旧结果，最后把变化写进 DOM。

第一次渲染时没有旧树，React 需要创建整棵宿主树。第二次传入新的 `<App />` 元素时，React 会尽量复用已有的组件和 DOM，只更新变化的部分。它不是每次都把整个页面推倒重建。

`root.render` 可以多次调用。每次调用都相当于提交一份新的界面描述。

![JSX 从函数调用变成元素对象，再提交为 DOM](../assets/入门篇/ch-06/jsx-render-concept.svg)

*图 6-2：JSX、元素、render 和 DOM 是四层不同的东西。*

## render 阶段：算出新的树

React 把更新界面拆成几个阶段。第一个阶段通常叫 render，也叫协调计算。

在这个阶段，React 会：

1. 找到需要更新的组件。
2. 调用组件函数，执行 Hooks，拿到返回的 JSX。
3. 把 JSX 展开成新的元素树。
4. 和上一次的元素树比较，标记需要新增、更新或删除的节点。

render 阶段应该只做计算。读取 props、组合数据、返回 JSX 都可以。不要在这里发请求、写 localStorage 或直接改 DOM。React 可能在开发环境重复执行 render，也可能因为更高优先级的更新而放弃一次渲染。

这里的 render 不是“浏览器绘制”。浏览器绘制发生在最后；React 的 render 只负责算出界面应该是什么样。

## reconciliation：新旧树怎样比较

比较过程叫 reconciliation，中文常译作协调。React 不会做完整的树编辑距离计算，那太慢。它用几条启发式规则把复杂度压到可接受的范围：

- 类型相同，复用同一个组件或 DOM 节点，更新 props。
- 类型不同，卸载旧子树，创建新子树。
- 列表里 key 不同，按 key 匹配身份，而不是按位置。

```tsx
{editing ? <Editor /> : <Preview />}
```

从 `Editor` 切到 `Preview`，类型变了，Editor 的状态会被卸载。切回来时，Editor 重新挂载，内部状态回到初始值。

这也是组件名必须大写开头的原因。小写 `<taskCard />` 会被当成未知 HTML 标签，React 不会调用你的函数。

## commit 阶段：把变化写进宿主

算出差异后，React 进入 commit 阶段。这个阶段才会真正操作 DOM。

commit 大致分三段：

1. 提交前：读取还需要从旧 DOM 获取的信息。
2. 提交中：插入、更新、删除 DOM 节点。
3. 提交后：挂载 `ref`，执行 `useLayoutEffect`，再让浏览器绘制。

`useEffect` 通常在浏览器绘制之后执行，适合同步不需要阻塞绘制的逻辑。`useLayoutEffect` 在绘制前执行，适合读取布局并同步调整界面。第 18 和 19 章会展开 Effect 的时机和清理。

commit 是命令式的：创建节点、设置属性、插入子节点，都是一个接一个的宿主操作。你不需要写这些操作，是因为渲染器代你执行。

## 渲染器：React 和宿主之间的适配层

React 核心不直接认识 `document`。它定义“有哪些元素、哪些组件、发生了什么更新”，具体怎样创建节点由渲染器实现。

`react-dom` 实现了一组宿主操作，例如：

- 创建 DOM 元素和文本节点。
- 插入、移动和删除子节点。
- 更新属性、样式和事件。
- 读取布局信息。

React 核心调用这些操作，把元素树落到浏览器里。换一个渲染器，同一棵元素树可以落到别的地方：

- `react-dom` 渲染成浏览器 DOM。
- `react-native` 渲染成 iOS 和 Android 原生视图。
- `react-three-fiber` 渲染成 Three.js 场景。

这就是为什么 `createRoot` 要从 `react-dom/client` 导入，而不是从 `react` 导入。核心提供组件模型，渲染器提供宿主能力。

## Fiber：React 的工作树

Fiber 是 React 内部的工作结构。每个组件或宿主节点在 Fiber 树里都有对应节点，记录：

- 组件类型和当前 props。
- 对应的 state 和 Hook 链表。
- 父、子、兄弟节点。
- 优先级和待处理的更新。
- 这次渲染需要执行的副作用标记。

元素树是“这次应该长什么样”的不可变描述；Fiber 是“渲染进行到哪、还有哪些工作”的可变记录。React 可以在 Fiber 树上暂停、恢复和放弃工作，元素树本身做不到这些。

所以“虚拟 DOM 就是 Fiber”是不准确的。虚拟 DOM 更接近元素树，Fiber 是 React 为了调度和状态管理额外建立的一层。

## 为什么虚拟 DOM 不保证更快

虚拟 DOM 有成本：每次渲染要创建一批对象，比较新旧树也要时间。节点很少时，直接改 DOM 往往更快。

它真正解决的是复杂界面的同步问题。你只需要写一份“数据对应的界面”，不必为每个操作维护一组更新步骤。界面越大、状态越多，这种可预测性越有价值。

“虚拟 DOM 一定比手写 DOM 快”是一个常见误解。框架能做的是减少不必要的宿主操作、把更新批量处理，但对象分配和比较本身也要花钱。性能问题要用 Profiler 和真实数据判断，不能靠名词下结论。

## 元素对象和组件实例

函数组件没有可以直接访问的“实例对象”。每次渲染，React 调用组件函数，拿到一份新的元素树。组件的状态保存在 React 内部的 Fiber 节点里，不挂在你写的函数对象上。

所以不要给函数组件挂属性来保存数据：

```tsx
function Counter() {
  // 不推荐：模块级变量不会触发渲染
}

Counter.count = 0;
```

需要跨渲染保存的数据用 state，需要保存但不触发渲染的值用 ref。元素对象只是渲染结果，不是组件的长期存储。

## 同一个元素树，不同入口

浏览器里通常用 `createRoot` 从空容器开始渲染：

```tsx
createRoot(container).render(<App />);
```

如果容器里已经有服务端生成的 HTML，就不应该再调用 `createRoot`，而要用 `hydrateRoot`：

```tsx
hydrateRoot(container, <App />);
```

`hydrateRoot` 不会重新创建整棵 DOM，而是尽量复用服务端已有的节点，再绑定事件和状态。它要求服务端和客户端首次渲染的结果一致，否则会出现 hydration 不匹配。第 41 章会展开。

服务端还可以把同一棵元素树渲染成字符串或流：

```tsx
renderToString(<App />);
renderToPipeableStream(<App />, { onShellReady() {} });
```

入口不同，元素树的含义相同：它描述“这次应该渲染什么”。渲染器决定把这些描述变成浏览器 DOM、服务端 HTML 还是原生视图。

## key 改变会重置整棵子树

协调不只比较元素类型，也比较 key：

```tsx
<Counter key="a" />
<Counter key="b" />
```

把 key 从 `"a"` 改成 `"b"`，React 会认为这是两个不同的位置，卸载旧 `Counter`，创建新的 `Counter`。计数会回到 0，输入框里的草稿也会丢失。

这不是 bug，而是身份变化。列表删除、排序、切换编辑对象时，key 决定了 React 应该保留谁的 state。第 9 章会用列表例子展开，但这里先记住：key 不是给循环消警告的附属品，它参与协调。

如果只想更新 props，不要改 key：

```tsx
<Counter step={2} />
```

类型不变、位置不变、key 不变，React 会复用同一个组件实例，只把新的 `step` 传进去。

## 怎样观察这几层

在开发环境打印一个元素：

```tsx
const element = <button type="button">保存</button>;
console.log(element);
```

控制台里会看到 `type`、`props` 和 `key` 等字段。`type` 是字符串 `"button"`，说明它是宿主元素；如果打印 `<TaskCard />`，`type` 会是函数引用。

不要对整棵元素树做 `JSON.stringify`。元素里有函数、循环引用和内部字段，序列化结果通常不可读。想看组件树，用 React DevTools；想看真实 DOM，用 Elements 面板；想看元素在哪里创建，在组件函数或 `jsx()` 调用上打断点。

把整条链路记成一句话：**JSX 经构建工具变成 `jsx()` 调用，调用返回元素树；render 阶段计算新树并协调差异，commit 阶段由渲染器写入宿主。** 下一章把镜头拉近，看看组件本身到底是什么。
