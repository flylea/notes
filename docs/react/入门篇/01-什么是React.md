<!-- status: verified -->

# 什么是 React：简介、特点、起源与第一个实例

React 是一个用 JavaScript 构建用户界面的库。你用“当前数据应该显示成什么样”来描述页面，React 组织这份描述，`react-dom` 等渲染器负责把它变成宿主节点。按钮、输入框、列表、弹窗和页面切换，都可以拆成组件，再由组件拼成完整界面。官方文档在 [react.dev](https://react.dev/)。

先看一个最小例子：

```tsx
function App() {
  return <h1>你好，React</h1>;
}
```

这个函数就是一个组件：不查找 DOM，也不手动插入节点，只返回“页面应该显示什么”。把变量放进去，页面就能直接使用这份数据：

```tsx
function App() {
  const name = "小明";

  return (
    <h1>你好，{name}</h1>
  );
}
```

这两段代码没有 `querySelector`，没有 `appendChild`，也没有“先找到标题，再改文字”。它们只声明一件事：当前数据对应的页面应该是什么样。

## React 到底是什么

React 常被称为框架，更准确的说法是 UI 库。它负责组件、状态和界面更新，不负责路由、请求、数据库和部署。

| 能力 | React 核心 | 常见配套 |
| --- | --- | --- |
| 页面结构 | 组件与 JSX | 无 |
| 页面跳转 | 不提供 | React Router |
| 服务端数据 | 不提供 | TanStack Query、路由 loader |
| 全局状态 | Context、useReducer 等基础能力 | Zustand 等外部库 |
| 样式 | 不规定写法 | Tailwind CSS、普通 CSS |
| 项目构建 | 不提供 | Vite、Next.js |
| 移动端界面 | 核心不直接提供 | React Native |

这张表的重点不是记住配套，而是理解分工：核心只做界面，路由、请求、状态、构建各自有方案。好处是按需组合，代价是团队要做技术选型。

还有一个容易混淆的地方：`react` 和 `react-dom` 不是同一个包。`react` 提供组件、元素和 Hooks 等核心能力；`react-dom` 是浏览器渲染器，负责把 React 的描述变成 DOM。后面会看到，换一个渲染器，同一套组件模型可以落到原生视图或 Canvas 上。

## 从一个总是漏掉一处的页面开始

假设一张任务卡从“进行中”变成“已完成”。页面上同时有三处要改：

1. 卡片上的状态文字。
2. 卡片所在的列。
3. 页面顶部的剩余数量。

手写 DOM 时，代码可能是这样：

```ts
const card = document.querySelector(`[data-task="${id}"]`);
const status = card.querySelector(".status");
const doneColumn = document.querySelector("#done");
const remaining = document.querySelector("#remaining");

status.textContent = "已完成";
doneColumn.append(card);
remaining.textContent = String(Number(remaining.textContent) - 1);
```

只有一张卡时，这段代码没有问题。等页面加上筛选标签的计数、卡片的无障碍描述、顶部的完成进度，同一个状态变化就要改五六处。漏掉任何一处，页面就会出现两个互相矛盾的结果：卡片已经进了“已完成”列，顶部却还说剩三项。

问题不在某一行代码写错了，而在于“当前状态”被分散在多个 DOM 节点里，每次变化都要靠人记得同步。

## 命令式：把每一步都写出来

先用原生 DOM 写一个计数器：

```html
<button id="dec">-</button>
<output id="count">0</output>
<button id="inc">+</button>
```

```ts
const output = document.querySelector("#count");
const dec = document.querySelector("#dec");
const inc = document.querySelector("#inc");

inc.addEventListener("click", () => {
  const next = Number(output.textContent) + 1;
  output.textContent = String(next);
  dec.disabled = next === 0;
});

dec.addEventListener("click", () => {
  const next = Number(output.textContent) - 1;
  output.textContent = String(next);
  dec.disabled = next === 0;
});
```

这段代码关心的是“怎么做”：先读当前文字，再算出下一个数，再写回文字，再决定减号按钮是否禁用。步骤、判断和更新位置都由你安排。

这种写法叫命令式。它直接、可控，适合节点很少的交互。代价是每个会变化的位置都要单独维护。加一个“清零”按钮，就要再写一遍读取和写入；加一行“当前是奇数还是偶数”，又要记得在两个事件里同步。

## 声明式：只描述当前数据对应的界面

同样一个计数器，用 React 写：

```tsx
import { useState } from "react";

function Counter() {
  const [count, setCount] = useState(0);

  return (
    <div>
      <button type="button" onClick={() => setCount(count - 1)} disabled={count === 0}>
        -
      </button>
      <output>{count}</output>
      <button type="button" onClick={() => setCount(count + 1)}>
        +
      </button>
    </div>
  );
}
```

这里没有“先读文字，再改文字”。`count` 是唯一的数据来源，按钮文字、禁用状态和输出内容都从它算出来。点击时只做一件事：提交一个新的 `count`。

这种写法叫声明式。你描述“数据是 3 时，界面应该是什么样”，而不是列出“从 2 变到 3 时，先改哪个节点，再改哪个属性”。

`useState` 是第 13 章的主角，这里先把它当成组件自己的记忆。

可以把两种写法想成导航：

- 命令式：你坐在副驾，一路说“前面左转、直行 300 米、看到便利店右转”。
- 声明式：你只输入目的地，导航根据当前位置重新规划路线。

`count` 变化就像起点变了。你不需要重新背一遍每一步，只要给出新的数据，React 重新算出界面。类比有边界：导航会自己选路线，React 不会替你想界面；state 和渲染逻辑写错，它只会忠实地算出错误结果。

| 对比项 | 命令式 | 声明式 |
| --- | --- | --- |
| 关注点 | 每一步怎样改 | 当前应该显示什么 |
| 状态放在哪 | 常散落在 DOM 和变量里 | 集中在组件的 state |
| 新增显示位置 | 每个事件都要补同步 | 在返回的界面里加一处 |
| 出错方式 | 漏改某处，页面互相矛盾 | 描述写错，局部显示不对 |
| 性能特征 | 小范围更新开销低 | 有比较和调度成本 |
| 学习成本 | 低，但要自己管同步 | 高，要先理解状态和渲染 |
| 适合场景 | 少量节点、一次性脚本 | 状态多、交互多、长期维护 |

表里的性能对比，比较的是手写 DOM 和 React 这类运行时方案，不是说所有声明式实现都更慢。

![命令式逐步修改节点，声明式提交数据后由 React 计算变化](../assets/入门篇/ch-01/imperative-vs-declarative-concept.svg)

*图 1-1：两种写法面对同一个状态变化时，关注点和维护成本不同。*

声明式不是说 React 不操作 DOM。React 在内部仍然会创建节点、改文字、插入和删除元素，只是这些命令式操作由渲染器统一执行。你写的是“结果”，React 负责把结果翻译成“步骤”。

## 命令式和声明式不是框架二分法

多数框架的公开写法偏声明式，内部仍然执行命令式操作。把常见方案放在一起，能看到它们各自把“更新”交给了谁：

| 方案 | 你主要写什么 | 谁负责更新 | 备注 |
| --- | --- | --- | --- |
| 原生 DOM、jQuery | 选择和修改节点 | 你 | 最直接，状态容易散落 |
| D3 | 选择、数据连接、过渡 | 你 | 可视化常用，常配合 React ref |
| Three.js、Canvas、WebGL | 场景、材质、相机、绘制调用 | 你 | 3D 和游戏常用，React 多负责外层 UI |
| React | 组件、state、JSX | React 运行时 | 公开 API 声明式，commit 命令式 |
| Vue | 模板、响应式状态 | Vue 运行时和编译器 | 模板声明式，指令有约束 |
| Svelte | 声明式组件语法 | 编译器生成命令式更新 | 编译时优化明显 |
| Angular | 模板、服务、RxJS | 变更检测 | 模板声明式，业务代码可命令式 |
| Solid | JSX、signals | 细粒度响应式运行时 | 没有虚拟 DOM |

这张表不用背。它只说明一件事：**声明式描述的是你写代码的接口，不是框架内部每一步都声明式。** Svelte 的源码是声明式，编译产物仍是命令式 DOM 操作；React 的 JSX 是声明式，commit 阶段仍然逐项写入宿主。

React 也保留命令式入口：`ref` 可以直接访问 DOM，Effect 用来同步第三方库，Canvas、WebGL、地图和 D3 仍然按命令式 API 工作。声明式不是把命令式消灭，而是把它收进更小的边界。

## 组件：从输入到界面描述的函数

组件是 React 的基本单位。一个函数组件接收 props，返回一段界面描述：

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

`TaskCard` 本身是一个函数。调用它、拿到返回值，才会得到这次渲染的界面描述。它不创建 DOM，也不保存数据；数据和状态由 React 在组件树中的位置管理。

组件化的好处是每块有自己的输入和职责，修改任务卡样式时不必翻遍整个页面；代价是拆分边界要自己设计，抽得太细会增加跳转成本。

下面四个东西经常被混为一谈：

| 名称 | 例子 | 是什么 | 不是什么 |
| --- | --- | --- | --- |
| 组件类型 | `TaskCard` | 一个函数 | 不是元素，也不是 DOM 节点 |
| 元素对象 | `<TaskCard title="写周报" done={false} />` | 一次渲染的界面描述 | 不是组件实例，也不是 DOM |
| 组件实例 | 树中某个位置的 `TaskCard` | React 保存的状态与生命周期位置 | 不是函数对象上的属性 |
| DOM 节点 | 浏览器里的 `<li>` | 最终宿主节点 | 不是 React 元素 |

把 `<Counter />` 写两次，会得到两个独立的 `count`。React 按组件在树中的位置保存状态，不把状态挂在函数对象上。所以不能用模块级变量给组件“记数据”，那会被所有实例共享。

```tsx
function Counter() {
  const [count, setCount] = useState(0);

  return (
    <button type="button" onClick={() => setCount(count + 1)}>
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

点击左边按钮，只有左边的数字变化。两个 `Counter` 共享同一份函数代码，却各自拥有一份状态。组件类型是函数定义，组件实例是 React 在树中保存状态的位置；函数组件没有可以直接访问的实例对象，状态保存在 Fiber 里。

父组件通过 props 把数据传给子组件，子组件不直接改 props；需要变更时，调用父组件传下来的回调。方向固定，排查能沿着来源往回找；代价是深层组件要一层层传递，跨层级共享需要另做设计。

组件还应当尽量纯：相同的 props 得到相同的界面描述，不在渲染过程中写 localStorage、发请求或修改外部变量。纯组件才能被安全地重复执行、暂停或放弃。

## JSX：界面表达式，不是模板字符串

React 用 JSX 描述界面。它看起来像 HTML，但本质是 JavaScript 的语法扩展：

```tsx
const title = <h1 className="title">你好</h1>;
```

构建工具会把它转换成一次函数调用：

```ts
import { jsx } from "react/jsx-runtime";

const title = jsx("h1", {
  className: "title",
  children: "你好",
});
```

`jsx()` 返回一个普通对象，记录类型、属性和子内容。这个对象叫 React 元素。创建元素不会立刻插入 DOM，它只是描述“这里应该有一个标题”。

因为 JSX 是表达式，所以它能赋值给变量、作为参数传递、从函数返回，也能放进三元表达式：

```tsx
const content = done ? <span>已完成</span> : <span>进行中</span>;
```

字符串模板做不到这一点。`"<span>已完成</span>"` 只是一段文本，要变成界面还得再解析、再插入，组件和事件处理函数也无法直接放进去。JSX 不需要先拼字符串再解析，它直接参与 JavaScript 的求值。

## 编译时与运行时

一段 TSX 从源文件到页面，会经过两个明显不同的阶段。

| 阶段 | 在哪发生 | 做什么 | 产物 |
| --- | --- | --- | --- |
| 编译时 | 你的电脑，Node.js 里的 Vite | 去掉类型、转换 JSX、打包模块 | 浏览器能执行的 JavaScript |
| 运行时 | 用户的浏览器 | 调用组件、生成元素树、比较变化、提交 DOM | 页面上的真实节点 |

编译时能发现语法错误和类型错误，比如标签没闭合、props 少了必填字段。运行时才会发现空值访问、接口失败和组件抛出的异常。排查问题时先分清阶段，能少走很多弯路。

React 本身是运行时库，不是编译器。它不需要编译也能工作，只是现代项目会用构建工具把 JSX 转成普通 JavaScript。React Compiler 是另一层可选的构建期优化，用来减少手动缓存；它不是 React 运行的必要条件。

## 虚拟 DOM：一棵描述树，不是更快的保证

组件每次渲染都会返回一棵元素树。这棵树由普通对象组成，社区通常把它叫作虚拟 DOM。React 文档更多使用“元素”这个词，强调它只是描述，不是浏览器节点。

状态变化时，React 会重新执行组件，得到一棵新树，再和旧树比较，找出需要新增、更新和删除的部分，最后统一提交到 DOM。这个比较和提交的过程，是 React 保持界面与数据一致的核心。

虚拟 DOM 的价值不在于“一定比手写 DOM 快”。创建对象要花内存，比较新旧树也要花时间。节点很少时，直接改 DOM 往往更快。它的价值在于：你只需要写一份“数据对应的界面”，不必为每个操作维护一组更新步骤；界面越复杂，这种可预测性越值钱。

还要区分三个东西：

- 元素树是“这次渲染应该长什么样”的描述。
- Fiber 是 React 内部的工作树，记录组件状态、优先级和待处理工作。
- DOM 是浏览器最终拥有的节点。

元素树不等于 Fiber，Fiber 也不等于 DOM。把三者混在一起，就很难理解 React 为什么能暂停、恢复和丢弃一次渲染。

## 渲染器：把同一棵元素树交给不同宿主

React 核心不直接认识 `document`。它定义“有哪些元素、哪些组件、发生了什么更新”，具体怎样创建节点由渲染器实现。

- `react-dom` 把元素树渲染成浏览器 DOM。
- `react-native` 把元素树渲染成 iOS 和 Android 的原生视图。
- `@react-three/fiber` 把元素树渲染成 Three.js 场景。

这就是为什么 `react` 和 `react-dom` 要分开安装。核心提供组件模型和更新机制，渲染器负责某一种宿主环境。换宿主时，组件、props 和 state 的写法基本不变。

## 一次点击，从 state 到页面

把前面几个概念串起来，看点击“+”之后发生了什么：

1. `onClick` 调用 `setCount(count + 1)`，提交一个新状态。
2. React 把这次更新记录到对应的 Fiber 节点上，并安排一次渲染。
3. render 阶段重新调用 `Counter`，得到一棵新的元素树。
4. React 比较新旧元素树，算出哪些节点需要更新。
5. commit 阶段由 `react-dom` 执行真实的 DOM 操作。
6. 浏览器绘制更新后的页面。

render 阶段只负责计算，可能被重复执行，也可能因为更高优先级的更新而中途放弃。commit 阶段才会写入 DOM，所以 `ref` 和 Effect 都要等到提交之后才有意义。把这条链路记住，后面遇到“组件执行了两次”“Effect 执行顺序不对”“ref 还是 null”时，就知道该看哪一段。

![一次状态更新经过调度、render、比较和 commit](../assets/入门篇/ch-01/update-pipeline-concept.svg)

*图 1-2：声明式的更新请求，最终仍由渲染器落实成命令式的宿主操作。*

## 模板的工作原理

Vue 常用模板写页面：

```vue
<ul>
  <li v-for="task in tasks" :key="task.id">
    {{ task.title }}
  </li>
</ul>
```

模板是一种受限的声明式语言。它的语法是封闭的，编译器能明确知道 `v-for`、`v-if` 和插值的含义，于是在构建时把整段模板解析成渲染函数，并顺带做静态提升、补丁标记等优化。浏览器运行时执行的是编译后的渲染函数，不是模板字符串。

JSX 走的是另一条路。它没有独立的模板解析器，本身就是 JavaScript 表达式，构建工具只做一层较薄的转换，把标签变成 `jsx()` 调用。条件和循环直接用 JavaScript 写，灵活度更高，但编译器能做的结构性优化也更少。

两者也有共同点：最终都会生成一棵描述界面的树，再由各自的运行时比较新旧树、更新宿主节点。模板和 JSX 是两种写法，不是两种完全不同的渲染原理。

## React 的起源

React 来自 Facebook 内部越来越复杂的界面。

2011 年前后，Facebook 的动态消息、评论、点赞和广告界面由同一份数据驱动。一个数字变化，可能同时影响列表、计数、按钮状态和提示文字。当时常见的做法是服务端输出一段 HTML，再用脚本局部替换。界面越大，数据来源越多，局部替换就越难保证一致。

React 的思路不是“再写一套更快的 DOM 操作”，而是让组件根据当前数据重新描述整个界面，再由 React 比较新旧描述，只提交必要的 DOM 变化。这样开发者只需要维护数据，不必维护每个更新步骤。

2013 年 5 月，React 在 JSConf US 上开源。之后的版本继续扩展这套模型：

- 2017 年，React 16 引入 Fiber 架构，为可中断渲染打基础。
- 2019 年，React 16.8 发布 Hooks，函数组件可以保存状态和副作用。
- 2022 年，React 18 带来并发渲染、Transition 和新的 Suspense 能力。
- 2024 年，React 19 加入 Actions、`use`、`useOptimistic` 和服务端组件支持。
- 2026 年，本教程固定在 React 19.3.1。

![React 从 2013 年开源到 19.3 的六个关键节点](../assets/入门篇/ch-01/what-is-react-concept.svg)

*图 1-3：React 的版本演进。每个节点都扩展了组件或渲染能力。*

## React 的使用量

截至 2026 年 12 月 2 日，npm 上 `react` 包最近一周（2026-11-24 至 2026-11-30）的下载量是 252,477,519 次；GitHub 仓库 `facebook/react` 有 253,031 个 star、51,927 个 fork。数据来自 [npm registry](https://api.npmjs.org/downloads/point/last-week/react) 和 [GitHub API](https://api.github.com/repos/facebook/react)。

这些数字说明生态规模和活跃度，不等于“有 2.5 亿个项目在用 React”。npm 下载包含 CI、镜像、重复安装和依赖树；star 只代表关注度，不代表生产采用。

React 常见于后台管理、编辑器、数据看板、内容社区、电商和跨端应用。Meta 的 Facebook、Instagram 是它的起点，Next.js、React Router、TanStack Query 和 React Native 则把它扩展到服务端渲染、数据请求和移动端。

## 适合什么，不适合什么

适合使用 React 的情况：

- 页面交互多，数据变化频繁。
- 同一类界面需要反复复用，例如表格、卡片、弹窗和表单。
- 多人协作，需要清楚拆分组件和数据边界。
- 需要路由、服务端渲染或跨平台方案，并且愿意选择配套工具。

不一定适合使用 React 的情况：

- 只有几段静态文字和图片的展示页。直接写 HTML 和 CSS 更轻。
- 只需要一个小脚本完成点击切换。引入完整构建链可能不划算。
- 团队还没有掌握 JavaScript 的函数、数组、对象和模块。React 不会自动补这些基础。

## 入门篇的终点：一张任务板

下面是一张静态任务清单。它要挂到入口文件、由 `createRoot` 渲染后才会显示；`key` 先照写，第 9 章会解释。

```tsx
type Task = {
  id: number;
  title: string;
  done: boolean;
};

const tasks: Task[] = [
  { id: 1, title: "买牛奶", done: false },
  { id: 2, title: "写周报", done: true },
];

function App() {
  return (
    <main>
      <h1>我的任务清单</h1>
      <p>共 {tasks.length} 项任务</p>
      <ul>
        {tasks.map((task) => (
          <li key={task.id}>
            {task.title}（{task.done ? "已完成" : "进行中"}）
          </li>
        ))}
      </ul>
    </main>
  );
}
```

浏览器会显示一个标题、一行任务总数，以及两条带状态的任务。`tasks` 是写在模块里的固定数组，修改源码并保存，开发服务器才会刷新页面；运行时要让列表变化，需要 state，第 13 章会讲。这里还没有点击按钮、输入框和状态保存，但已经能看出 React 的基本工作方式：数据决定界面，界面由组件返回。

![任务板运行界面，包含输入框、剩余计数和两条任务](../assets/入门篇/ch-01/task-board.png)

*图 1-4：入门篇最后会完成一张可添加、可勾选的任务板。*

这张任务板会用到后面几乎所有基础：组件拆分、props、事件、state、表单、列表、key 和样式。现在不用急着写完整版本，先知道终点是什么样。

## 读之前需要会什么

不需要先成为 JavaScript 专家，但下面这些基础会影响学习速度：

- HTML：知道标题、列表、表单、按钮和图片怎么写。
- CSS：知道选择器、颜色、间距和简单的 Flexbox。
- JavaScript：知道变量、函数、数组、对象、解构、模块和 `async/await`。
- TypeScript：知道基础类型和函数参数类型。不会也可以边写边学。
- 终端：能在项目目录里运行命令。

教程使用 TypeScript 和 pnpm。命令统一写成 `pnpm ...`，不混用 npm、yarn 或 bun。

## 本教程的学习路线

入门篇先建立完整的基础闭环：

| 阶段 | 章节 | 解决什么 |
| --- | --- | --- |
| 认识与准备 | 1 到 4 | React 是什么，环境怎样装，第一个项目怎样跑起来 |
| 页面与组件 | 5 到 10 | JSX、渲染、组件、props、条件、列表、key 和样式 |
| 交互与状态 | 11 到 17 | 事件、表单、state、状态结构、reducer 和纯渲染 |
| 外部世界 | 18 到 20 | Effect、清理、ref 和 DOM |
| 复用与收口 | 21 到 25 | Hooks、自定义 Hook、组件分类、复用模式和任务板 |

工程化篇进入工程实践：TypeScript 类型、目录切片、路由、服务端数据、表单 Actions、Context、Zustand、性能、样式体系、可访问性、SSR、RSC 和部署。

实战篇用这些能力完成一个多人项目协作台。源码与实验篇再进入 React 源码和 Mini React。

下一章先把开发环境装好：Node.js、pnpm、编辑器和浏览器。装完会用一个最小的检查确认整条工具链真的能工作。
