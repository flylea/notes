<!-- status: verified -->

# JSX 是什么：写法、特点和与 HTML 的区别

打开上一章创建的项目，找到 `src/App.tsx`。把文件内容改成下面这样：

```tsx
function App() {
  const name = "小明";

  return (
    <main>
      <h1>你好，{name}</h1>
      <p>今天从学习 JSX 开始。</p>
    </main>
  );
}

export default App;
```

保存后，浏览器会显示“你好，小明”和一行说明文字。这里出现了两件在普通 HTML 文件里不会同时出现的东西：页面结构 `<main>`、`<h1>`、`<p>` 写在了一个 JavaScript 函数里，标题中间还夹着一个变量 `{name}`。

这段看起来像 HTML 的代码，就是 JSX。

## JSX 是什么

JSX 是 JavaScript 的一种语法扩展。它允许你在 JavaScript 文件里写类似 HTML 的标记，用来描述页面结构。

“语法扩展”可以理解成：JavaScript 原本没有这种写法，构建工具额外认识它，并在打包时把它翻译成 JavaScript。浏览器最终执行的不是 JSX，而是翻译后的普通 JavaScript。

在 React 出现之前，页面结构通常写在 HTML 文件里，交互逻辑写在 JavaScript 文件里：

```html
<h1 id="title">你好</h1>
<button id="change">换一个名字</button>
```

```js
document.querySelector("#change").addEventListener("click", () => {
  document.querySelector("#title").textContent = "你好，小明";
});
```

结构在一个文件，逻辑在另一个文件。页面简单时很清楚，页面复杂后就要不停在两个文件之间跳转，还要靠 `id` 和选择器把两边连起来。

JSX 把结构和与结构直接相关的数据放在一起：

```tsx
function App() {
  const name = "小明";

  return <h1>你好，{name}</h1>;
}
```

读这段代码时，不需要再去别处找“这个标题是从哪里来的”。`name` 就在同一个函数里，标题怎样显示也一眼能看到。

JSX 和 React 不是同一个东西。JSX 是一种写法，React 是一个界面库。大多数 React 项目使用 JSX，是因为它适合描述组件返回的界面结构。

## 语法扩展和表达式

“语法扩展”意味着浏览器原本不认识这段写法，需要工具先翻译。JSX 不是一门独立语言，也没有自己的运行时；它最终会变成普通的 JavaScript 函数调用。

JSX 还有一个更重要的身份：它是表达式。表达式是能算出一个值的代码，例如 `1 + 2`、`name.toUpperCase()` 和 `done ? "完成" : "进行中"`。`if` 语句和 `for` 循环是语句，它们不直接产生值，所以不能塞进 JSX 的花括号里。

因为 JSX 是表达式，你可以把它赋给变量：

```tsx
const title = <h1>今日任务</h1>;
```

可以作为参数传出去：

```tsx
<Layout header={<h1>今日任务</h1>} />
```

也可以从函数返回，或者放进三元表达式：

```tsx
function renderStatus(done: boolean) {
  return done ? <span>已完成</span> : <span>进行中</span>;
}
```

这解释了 React 为什么不需要 `v-if` 和 `v-for`。条件和循环本来就是 JavaScript 的能力，JSX 只需要负责“在某个位置放一个值”。

## JSX 的基本写法

JSX 最像 HTML 的地方，是它使用尖括号表示元素：

```tsx
<h1>今日任务</h1>
<p>先完成最重要的一件。</p>
<button>添加任务</button>
```

但它在 JavaScript 函数里使用，所以需要遵守 JavaScript 的返回规则：

```tsx
function App() {
  return (
    <div>
      <h1>今日任务</h1>
      <p>先完成最重要的一件。</p>
    </div>
  );
}
```

`return` 后面换行时，通常用一对圆括号把 JSX 包起来。这样写只是为了让代码更容易阅读，不是因为 JSX 必须加括号。

一个 `return` 表达式只能返回一个值，所以不能把两个相邻元素直接并排写在 `return` 后面。下面这样写会报错：

```tsx
function App() {
  return (
    <h1>今日任务</h1>
    <p>先完成最重要的一件。</p>
  );
}
```

原因不在 React 要求“只能有一个 DOM 根节点”，而在 JavaScript 语法：`return` 后面必须是一个完整表达式，两个相邻元素无法组成一个值。

如果不想额外加一层 `div`，可以用 Fragment：

```tsx
function App() {
  return (
    <>
      <h1>今日任务</h1>
      <p>先完成最重要的一件。</p>
    </>
  );
}
```

`<>...</>` 是 Fragment 的简写。它把多个元素组成一组，但不会在页面上生成额外的 DOM 节点。

所以准确的说法是：一个返回表达式只能返回一个值；这个值可以是一个元素、一个组件、一个 Fragment，或者一个由数组生成的元素列表。并不存在“页面永远只能有一个 DOM 根节点”的限制。Fragment 内部可以有多个兄弟节点，组件也可以返回数组（需要给每项 key），最终 DOM 里完全可能出现多个并列节点。

## 花括号：在 JSX 里使用 JavaScript

JSX 最常用的能力，是在页面结构里插入 JavaScript 值。插入位置用一对花括号表示：

```tsx
function App() {
  const name = "小明";
  const count = 3;

  return (
    <main>
      <h1>你好，{name}</h1>
      <p>今天有 {count} 项任务。</p>
    </main>
  );
}
```

花括号里可以放变量、运算、函数调用和三元表达式：

```tsx
const done = true;
const tasks = ["买牛奶", "写周报"];

<p>{done ? "今天已完成" : "今天还没完成"}</p>
<p>任务数量：{tasks.length}</p>
<p>{tasks.map((task) => task).join("、")}</p>
```

但花括号不是“随便写一段 JavaScript”。它需要的是一个表达式，也就是能算出一个值的代码。`if` 语句、`for` 循环这类语句不能直接塞进 JSX 的花括号里。

想在 JSX 里做条件判断，通常用三元表达式：

```tsx
<span>{done ? "已完成" : "进行中"}</span>
```

想显示一组数据，通常用 `map`：

```tsx
<ul>
  {tasks.map((task) => (
    <li key={task}>{task}</li>
  ))}
</ul>
```

这里的 `map` 会把数组变成一组 JSX 元素。`key` 是给 React 辨认列表项身份用的，第 9 章会详细解释。

## JSX 不是字符串拼接

不用 JSX，也可以拼出一段 HTML 字符串：

```ts
const name = "小明";
const html = "<h1>你好，" + name + "</h1>";
```

这段代码得到的是一个字符串。要把它显示到页面上，还得找容器、设置 `innerHTML`，并处理转义和安全问题。如果 `name` 来自用户输入，直接拼进 HTML 还可能引入脚本注入。

JSX 得到的是元素描述，不是字符串：

```tsx
const element = <h1>你好，{name}</h1>;
```

React 会把文本作为文本节点处理，不会把 `name` 里的内容当成可执行 HTML。只有显式使用 `dangerouslySetInnerHTML` 时，字符串才会作为 HTML 插入。这个 API 的名字就是在提醒你：内容必须可信或经过清洗。

两者的差别可以先用一句话记住：**字符串拼接是在造一段文本，JSX 是在描述一棵元素树。**

## 复杂表达式先算出来

花括号里可以写表达式，但不意味着所有计算都要塞在 JSX 里。复杂逻辑先放到变量里，读起来更清楚：

```tsx
function App() {
  const tasks = [
    { id: 1, title: "买牛奶", done: false },
    { id: 2, title: "写周报", done: true },
  ];

  const remaining = tasks.filter((task) => !task.done).length;
  const empty = tasks.length === 0;
  const summary = empty ? "还没有任务" : `还剩 ${remaining} 项`;

  return (
    <main>
      <h1>今日任务</h1>
      <p>{summary}</p>
    </main>
  );
}
```

不要在 JSX 里堆一长串嵌套三元表达式。先把结果算成 `summary`、`statusText` 或 `visibleTasks`，再放进页面。JSX 负责“放在哪里”，JavaScript 负责“算出什么”。

## 条件渲染的常见写法

JSX 没有 `v-if` 这样的指令，条件直接使用 JavaScript。

提前返回适合整块页面都不显示的情况：

```tsx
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

三元表达式适合二选一：

```tsx
<span>{done ? "已完成" : "进行中"}</span>
```

逻辑与适合“条件成立才显示”：

```tsx
{error ? <p role="alert">{error}</p> : null}
```

使用逻辑与时，不要直接用可能为 `0` 的数字：

```tsx
{tasks.length && <p>有任务</p>}
```

当 `tasks.length` 是 `0` 时，这个表达式会得到 `0`，React 会把 `0` 显示到页面上。更稳妥的写法是：

```tsx
{tasks.length > 0 && <p>有任务</p>}
```

## JSX 里的样式

普通 CSS 类名使用 `className`：

```tsx
<button className="rounded bg-black px-3 py-2 text-white">
  保存
</button>
```

需要根据状态切换类名时，可以先用 JavaScript 算出字符串：

```tsx
const className = done
  ? "task done text-gray-400 line-through"
  : "task text-gray-900";

<li className={className}>{title}</li>
```

行内样式要用对象，属性名使用驼峰命名：

```tsx
<div style={{ backgroundColor: "black", color: "white" }}>
  夜间模式
</div>
```

JSX 里的 `style` 不是一段 CSS 字符串，而是 JavaScript 对象。日常项目更推荐用类名管理样式，行内样式只适合少量动态值。

## JSX 的属性和 HTML 不完全一样

JSX 的属性写法大多和 HTML 相似：

```tsx
<img src="/avatar.png" alt="用户头像" />
<input type="text" placeholder="请输入任务" />
```

但有些属性名必须改：

| HTML | JSX | 原因 |
| --- | --- | --- |
| `class` | `className` | `class` 是 JavaScript 保留字 |
| `for` | `htmlFor` | `for` 是 JavaScript 循环关键字 |
| `tabindex` | `tabIndex` | React 属性使用驼峰命名 |
| `onclick` | `onClick` | 事件属性使用驼峰命名 |

属性值也分两种写法。

字符串直接写在引号里：

```tsx
<img src="/avatar.png" alt="用户头像" />
```

JavaScript 值放在花括号里：

```tsx
const avatar = "/avatar.png";
const description = "用户头像";

<img src={avatar} alt={description} />
```

不要写成 `src="{avatar}"`。加了引号以后，React 会把它当成一段普通字符串，而不是变量。

## JSX 和 HTML 的主要区别

把 JSX 当成 HTML 来写，最容易遇到下面这些差异。

第一，标签必须闭合。

HTML 允许这样写：

```html
<img src="/avatar.png">
<input type="text">
```

JSX 必须写成：

```tsx
<img src="/avatar.png" />
<input type="text" />
```

第二，组件名和 HTML 标签名有大小写区别。

```tsx
<button>保存</button>
```

这里的小写 `button` 会被当成浏览器原生按钮。下面这种写法则会被当成一个名为 `Button` 的组件：

```tsx
<Button>保存</Button>
```

React 用首字母大小写区分“原生标签”和“组件”。这也是组件名通常以大写字母开头的原因。

第三，JSX 里的注释要放在花括号中：

```tsx
{/* 这是一段 JSX 注释 */}
```

直接写 `<!-- 注释 -->` 会被当成页面文本。

第四，JSX 对空白和换行更敏感。多个元素之间如果需要文字空格，要明确写出来。比如两个 `span` 之间想留一个空格，可以写成：

```tsx
<span>你好</span> <span>小明</span>
```

这些规则看起来琐碎，但目标只有一个：让页面结构和 JavaScript 表达式能稳定地组合在一起。

## JSX 最终变成了什么

浏览器不认识 JSX，构建工具会先把这段：

```tsx
const element = <h1 className="title">你好</h1>;
```

转换成类似这样的函数调用：

```ts
const element = jsx("h1", {
  className: "title",
  children: "你好",
});
```

`jsx()` 会返回一个普通 JavaScript 对象，里面记录元素类型、属性和子内容。这个对象叫 React 元素。

React 元素不是 DOM 节点。创建元素不会立刻在页面上插入一个 `h1`，它只是告诉 React：“这里应该有一个标题，文字是‘你好’，类名是 `title`。”

真正的 DOM 创建发生在后面的渲染和提交阶段。这条链路可以简单表示成：

```text
JSX 源码
  -> 构建工具转换
  -> React 元素对象
  -> React 计算页面变化
  -> 浏览器 DOM
```

开发环境和生产环境生成的调用略有不同。开发环境可能调用 `jsxDEV()`，附带文件名、行号和列号，方便定位问题；生产环境调用更精简的 `jsx()`，减少运行时代码。你写的 JSX 不变，变化的是构建工具的产物。

执行转换的可能是 esbuild、SWC 或 Babel，取决于构建工具和插件配置。它们都遵循同一套 JSX 运行时约定，所以换工具通常不需要改业务代码。

![JSX 从源码转换成元素对象，再渲染成页面](../assets/入门篇/ch-05/jsx-what-is-concept.svg)

*图 5-1：JSX 只是源代码写法，浏览器最终拿到的是转换后的 JavaScript 和 DOM 操作。*

你不需要手写 `jsx()`。日常开发仍然写 JSX，构建工具会处理转换。理解这一层，主要是为了知道“元素”和“DOM 节点”不是同一个东西。

## 一个稍微完整的例子

下面这段代码把数据、条件和列表都放进了 JSX。它仍然只是一个页面，不涉及点击和状态：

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
  const remaining = tasks.filter((task) => !task.done).length;

  return (
    <main>
      <h1>我的任务</h1>
      <p>还剩 {remaining} 项</p>

      {remaining > 0 ? (
        <ul>
          {tasks.map((task) => (
            <li key={task.id}>
              {task.title}
              <span>{task.done ? "已完成" : "进行中"}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p>今天的任务都完成了。</p>
      )}
    </main>
  );
}
```

这段代码里有四个动作：

1. 用 `filter` 算出未完成数量。
2. 用三元表达式决定显示列表还是完成提示。
3. 用 `map` 把任务数组变成一组 `li`。
4. 用 `key` 给每个列表项一个稳定身份。

你现在不需要记住所有细节，只要先看懂 JSX 的表达方式：**结构还是结构，数据用花括号插进去，JavaScript 负责计算结果。**

## 常见错误

### 1. 把 `className` 写成 `class`

这是从 HTML 复制代码时最常见的错误：

```tsx
<div class="card">任务</div>
```

应改成：

```tsx
<div className="card">任务</div>
```

### 2. 忘记闭合标签

```tsx
<img src="/avatar.png">
```

应改成：

```tsx
<img src="/avatar.png" />
```

### 3. 在 JSX 里直接写 `if`

下面这种写法不合法：

```tsx
<div>{if (done) { "已完成" }}</div>
```

可以在函数体里提前判断，或者使用三元表达式：

```tsx
<div>{done ? "已完成" : "进行中"}</div>
```

### 4. 忘记给列表加 `key`

```tsx
tasks.map((task) => <li>{task.title}</li>)
```

React 会在开发环境提示缺少 `key`。如果列表会增删或排序，应该使用稳定 id：

```tsx
tasks.map((task) => <li key={task.id}>{task.title}</li>)
```

### 5. 把组件当成普通 HTML 标签

```tsx
<taskCard />
```

小写开头会被当成未知 HTML 标签。组件应该写成：

```tsx
<TaskCard />
```

## 模板的工作原理

Vue 常用模板写页面：

```vue
<ul>
  <li v-for="task in tasks" :key="task.id">
    {{ task.title }}
  </li>
</ul>
```

模板不是 HTML 字符串，也不是浏览器直接执行的语法。它是一门受限的声明式语言，由编译器在构建时处理。编译器大致做四步：

1. 把模板解析成抽象语法树，记录标签、属性和文本。
2. 识别 `v-for`、`v-if`、插值等指令，转换成对应的逻辑节点。
3. 生成渲染函数，运行时调用它得到界面描述。
4. 标记静态节点和动态绑定，减少运行时的比较工作。

因为模板语法是封闭的，编译器能确定哪些部分是静态的、哪些绑定会变化。它可以把不变的节点提升到渲染函数外，也可以给动态节点打补丁标记，让运行时只检查真正会变的地方。

React 的 JSX 走的是另一条路。JSX 没有独立的模板解析器，本身就是 JavaScript 表达式。构建工具只做一层较薄的转换，把标签变成 `jsx()` 调用。条件和循环由 JavaScript 自己处理，编译器不会先解析一套指令语法。

这不等于 React 完全不做编译优化。React Compiler 可以在构建时分析组件，自动插入缓存，减少重复计算。但它分析的是 JavaScript 和 React 的规则，不是一套模板指令。JSX 转换和模板编译的目标相似，机制并不相同。

两者的共同点是：最终都会得到一棵描述界面的树，再由运行时比较新旧树、更新宿主节点。差别主要在语法边界、优化时机和错误发现的位置。

| 对比项 | Vue 模板 | React JSX |
| --- | --- | --- |
| 语法基础 | 受限的模板 DSL | JavaScript 表达式 |
| 编译产物 | 渲染函数与优化标记 | `jsx()` 函数调用 |
| 条件与循环 | 指令，如 `v-if`、`v-for` | 三元表达式、`map` |
| 编译期优化 | 静态提升、补丁标记 | JSX 转换较薄，另有 React Compiler |
| 灵活性 | 受模板语法约束 | 可使用完整 JavaScript |
| 常见错误 | 指令拼写、模板结构 | 表达式类型、组件导入 |

![Vue 模板与 React JSX 的编译路线对比](../assets/入门篇/ch-05/template-vs-jsx-concept.svg)

*图 5-2：两条路线都产出界面描述，但模板在编译期掌握了更多结构信息。*

模板把可选写法收窄，团队更容易保持一致；JSX 把能力交给 JavaScript，代码更灵活，也更依赖开发者对表达式的理解。两者都能完成同样的界面，不存在谁天然更先进。

下一章会回答一个更底层的问题：你写的 JSX 元素，究竟怎样经过 `createRoot` 和 `render`，变成浏览器里的真实节点。
