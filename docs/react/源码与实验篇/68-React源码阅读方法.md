<!-- status: verified -->

# React 仓库结构、版本标签与源码阅读方法

```bash
node -p "require('./apps/react_lab/node_modules/react/package.json').version"
```

当前项目安装的版本输出：

```text
19.3.1
```

这个版本号来自 `node_modules` 里的构建产物。构建产物能告诉你 API 长什么样，却看不到完整的类型定义、开发分支和提交历史。想理解 `useState` 为什么必须按顺序调用、`beginWork` 什么时候跳过子树，需要读 React 仓库本身。

## npm 包不是源码仓库

`react` 包发布的是打包后的文件：`cjs/react.development.js`、`cjs/react.production.js` 和少量类型声明。仓库里则是 `packages/react/src` 下的源码，用 Flow 标注类型，再经过 Rollup 和 Babel 生成不同模块格式。

两者不能混着读。构建产物为了兼容和压缩，会把多个模块合并成一个文件；源码保留模块边界，函数名和注释也更完整。

拉取固定版本：

```bash
git clone --depth 1 --branch v19.3.1 https://github.com/facebook/react.git
cd react
pnpm install
```

【示例，未验证】仓库体积较大，首次安装依赖需要网络和较长时间。只想读代码时，可以不加 `--depth 1` 直接浏览 GitHub 的标签页面。

标签 `v19.3.1` 对应一次正式发布，`main` 分支则包含尚未发布的提交。写源码笔记要固定标签，否则今天看到的函数名，下个月可能已经拆成两个。

## 仓库的五层分工

![React 仓库的五层分工](../assets/源码与实验篇/ch-68/source-repo-layers-concept.svg)

*图 68-1：入口包、协调器、宿主实现、调度器和共享层各自负责一段链路。*

`packages` 下的目录很多，先记住五个位置：

| 目录 | 作用 | 典型文件 |
| --- | --- | --- |
| `packages/react` | 对外 API、元素、Hooks 的公开入口 | `ReactHooks.js`、`ReactElement.js` |
| `packages/react-dom` | 浏览器宿主实现与客户端入口 | `ReactDOMRoot.js`、`ReactDOMHostConfig.js` |
| `packages/react-reconciler` | Fiber 树、渲染循环、协调与提交 | `ReactFiberBeginWork.js`、`ReactFiberHooks.js` |
| `packages/scheduler` | 独立的任务队列与时间切片 | `Scheduler.js` |
| `packages/shared` | 跨包复用的常量与工具 | `ReactSymbols.js`、`shallowEqual.js` |

`react-server-dom-webpack`、`react-server-dom-turbopack` 属于服务端组件和 Flight 协议，`react-devtools` 是调试工具，`fixtures` 是可运行的示例工程。读主链路时先跳过它们，避免一开始就被外围代码淹没。

一个常见误解是“`react` 包负责渲染”。`react` 只提供元素创建、组件定义和 Hooks 接口；真正的渲染循环在 `react-reconciler`，把结果写到 DOM 的是 `react-dom`。三者通过 `react-reconciler` 的宿主配置对接。

## 版本标签与构建开关

源码里大量出现 `__DEV__`：

```ts
if (__DEV__) {
  checkIfStringCoercionIsUsed(props);
}
```

这是构建时替换的常量，不是运行时变量。开发构建保留警告和额外检查，生产构建会删掉整段分支。读源码时先判断当前代码属于哪一侧，不要把开发期的重复调用当成正式行为。

另一个开关是 `enableXxx` 形式的特性标志。它们由 `packages/shared/ReactFeatureFlags.js` 和构建配置决定，同一个标签在不同渠道可能表现不同。遇到“源码里明明有，运行却没有”的情况，先查特性标志，再怀疑版本。

选择标签时遵循两条：

1. 教程和项目锁定同一个版本，例如 19.3.1。
2. 读某个 PR 的改动时，切到对应提交，不要拿最新 `main` 解释旧行为。

## 从调用栈定位实现

最省时间的入口不是目录树，而是一条真实调用栈。当前项目里可以直接搜索开发构建：

```bash
grep -n "function beginWork" \
  node_modules/.pnpm/react-dom@19.3.1_react@19.3.1/node_modules/react-dom/cjs/react-dom-client.development.js
```

输出：

```text
12052:    function beginWork(current, workInProgress, renderLanes) {
```

同一份文件里还能找到：

```text
12883:    function completeWork(current, workInProgress, renderLanes) {
19522:    function commitRoot(root, finishedWork) {
```

这三个位置把一次更新切成三段：计算新树、收口宿主节点、提交变更。先读这三个函数，再顺着它们调用的 `reconcileChildren`、`commitMutationEffectsOnFiber` 往下走，比从 `packages` 根目录逐个文件翻快得多。

构建产物里的行号只对当前版本有效，但函数名稳定。用函数名定位，再用源码仓库读完整实现。

## 一条可复用的阅读路线

以“点击按钮后文字变化”为例，调用链大致是：

1. `dispatchSetState` 创建更新，标记 Lane。
2. `ensureRootIsScheduled` 安排一次渲染。
3. `performWorkOnRoot` 进入 `renderRoot`。
4. `workLoopSync` 或 `workLoopConcurrent` 逐个处理 Fiber。
5. `beginWork` 执行函数组件，`renderWithHooks` 取出新状态。
6. `completeWork` 创建或更新 DOM 节点。
7. `commitRoot` 把变更写入页面。

每一步只回答一个问题：更新从哪里来、挂在谁身上、什么时候执行、结果写到哪里。读的时候把这条链记在纸上，遇到新函数就标注它属于哪一步。

## 三种容易走偏的读法

第一种是从 `ReactFiberReconciler.js` 的第一个导出开始顺序读。这个文件是装配层，字段和依赖最多，适合查配置，不适合入门。

第二种是只看开发构建。开发构建有大量警告、重复调用和兼容分支，容易把 `StrictMode` 的行为当成常规路径。

第三种是背 Fiber 字段。字段会随版本增减，理解“为什么需要这个字段”比记住名字更耐用。比如 `alternate` 存在，是因为需要双缓存；`lanes` 存在，是因为更新要分批和排序。

## 用构建产物做索引

源码仓库文件多，构建产物却是单文件，适合先用函数名建立索引。下面几条命令都能在当前项目直接执行：

```bash
grep -n "function renderWithHooks\|function dispatchSetState\|function performUnitOfWork" \
  node_modules/.pnpm/react-dom@19.3.1_react@19.3.1/node_modules/react-dom/cjs/react-dom-client.development.js
```

输出：

```text
7990:    function renderWithHooks(current, workInProgress, Component, props, secondArg, nextRenderLanes) {
9506:    function dispatchSetState(fiber, queue, action) {
10446:    function performUnitOfWork(unitOfWork) {
```

得到行号后，用编辑器跳到对应位置，向上读调用者，向下读被调用者。构建产物把模块合并了，但函数边界和变量名仍然可读。

一个实用的对照表：

| 构建产物里的名字 | 源码文件 | 负责什么 |
| --- | --- | --- |
| `renderWithHooks` | `ReactFiberHooks.js` | 切换 Dispatcher，执行组件 |
| `dispatchSetState` | `ReactFiberHooks.js` | 创建 state 更新并入队 |
| `performUnitOfWork` | `ReactFiberWorkLoop.js` | 驱动单个 Fiber 的处理 |
| `commitRoot` | `ReactFiberWorkLoop.js` | 启动提交阶段 |
| `reconcileChildFibers` | `ReactChildFiber.js` | 比较新旧子节点 |

构建产物的行号会随版本变化，函数名相对稳定。先搜名字，再回到源码看完整上下文，比死记行号可靠。

## Flow 类型怎么读

React 源码用 Flow 标注类型，常见写法：

```ts
function updateFunctionComponent(
  current: Fiber | null,
  workInProgress: Fiber,
  Component: FunctionComponent<any>,
  nextProps: any,
  renderLanes: Lanes,
): Fiber | null {
  // ...
}
```

`Fiber | null` 表示可能为空，`Lanes` 是数字别名。类型名通常能提示参数的角色：`current` 是旧树，`workInProgress` 是新树，`renderLanes` 是本次渲染包含的优先级集合。

遇到 `$FlowFixMe` 不要跳过，它通常标记了历史遗留或跨包类型不匹配的位置。读到类型断言时，先确认运行时数据真的符合假设。

跨包引用看导入路径：

```ts
import { REACT_ELEMENT_TYPE } from "shared/ReactSymbols";
import type { Fiber } from "./ReactInternalTypes";
```

`shared/` 这种不带相对路径的导入由构建配置映射到 `packages/shared`。看到它就知道这个常量被多个包共用，改动会影响渲染器、服务端和 DevTools。

## 用最小实验验证理解

读源码最怕“看懂了但没验证”。每读一个结论，尽量找一个能观察的结果。比如读完元素结构，可以打印元素的键：

```bash
node --input-type=module -e "
import { jsx } from 'react/jsx-runtime';
const el = jsx('div', { id: 'a', children: 'hi' }, 'k1');
console.log(Object.keys(el));
console.log(el.key, Object.keys(el.props));
"
```

输出：

```text
[ '$$typeof', 'type', 'key', 'props', '_owner', '_store' ]
k1 [ 'id', 'children' ]
```

`key` 出现在元素顶层，不在 `props` 里，这与前面读到的 `jsx(type, props, key)` 签名一致。一次小实验就能确认记忆是否正确。

再比如验证双缓存，可以在浏览器里选中一个 DOM 节点，查看它的 React 内部键：

```js
const node = document.querySelector("button");
Object.keys(node).filter((key) => key.startsWith("__react"));
```

【示例，未验证】开发构建通常会看到 `__reactFiber$...` 和 `__reactProps$...` 两个属性。前者指向该节点对应的 Fiber，后者保存当前 props。生产构建的键名会变化。

这类实验不能替代读源码，但能把你从“名词记忆”拉回到可观察的事实。

## 读源码时该记什么

一份有效的笔记至少包含四列：

| 列 | 例子 |
| --- | --- |
| 问题 | 为什么连续两次 `setState` 只渲染一次 |
| 入口 | `dispatchSetState` → `scheduleUpdateOnFiber` |
| 关键判断 | 同一事件优先级下合并 Lane |
| 版本 | v19.3.1，开发构建第 9506 行 |

只记函数名很快会忘，记“问题 → 入口 → 判断 → 结论”才能在下一次遇到类似问题时复用。

读到一个复杂函数，先写三句话：它接收什么、它改变什么、它把工作交给谁。写不出来说明还没读懂，继续往上找调用者。

## 不要一次读完

React 仓库有上千个文件，任何人都不可能一次读完。有效的做法是按问题切一条窄路径：

1. 选一个能观察的行为，例如“点击后为什么只更新一个组件”。
2. 找到这条行为的起点，例如事件处理里的 `setState`。
3. 只读这条路径上的函数，遇到分支先记下来，不展开。
4. 跑一个最小例子验证结论。
5. 把这条路径画成图，再读相邻分支。

每读完一条路径，源码就从“陌生目录”变成“走过一遍的地图”。下一次读相邻功能时，大部分函数已经认识。

## 搜不到函数时怎么办

常见原因有四个：

1. 搜的是生产构建，函数名已经被压缩。改用 `react-dom-client.development.js`。
2. 函数在源码里叫另一个名字，构建时被重命名。搜调用它的上层函数，再向下找。
3. 代码在特性分支里，当前标签没有启用。查 `ReactFeatureFlags` 和构建配置。
4. 搜的是旧版本的名字。用 `git log -S "functionName"` 找改名或删除的提交。

`git log -S` 按内容变化搜索，适合追踪一个函数何时出现、何时被拆开：

```bash
git log --oneline -S "beginWork" -- packages/react-reconciler/src
```

【示例，未验证】需要在完整克隆的仓库里执行。浅克隆没有历史，搜不到早期提交。

读源码时不要害怕旧版本。很多设计文档和博客基于 React 16 或 17，函数名和字段已经变化，但“为什么要双缓存”“为什么要 Lane”这些问题没有变。先理解问题，再对照当前实现。

判断自己读懂的标准不是记住多少函数，而是能回答三个问题：这个机制解决什么问题、它在调用链的哪一步、去掉它会出现什么现象。三个问题都能用自己的话回答，才算真正理解。

每次只读一条链路，读完写一段能复述的结论，比一次翻完整个目录更有效。

## 源码地图

| 想弄清的问题 | 先看 |
| --- | --- |
| JSX 编译成什么 | `packages/react/src/jsx/ReactJSXElement.js` |
| Fiber 节点有哪些字段 | `packages/react-reconciler/src/ReactFiber.js` |
| 组件怎样进入渲染 | `packages/react-reconciler/src/ReactFiberBeginWork.js` |
| DOM 什么时候创建 | `packages/react-reconciler/src/ReactFiberCompleteWork.js` |
| 变更怎样提交 | `packages/react-reconciler/src/ReactFiberCommitWork.js` |
| Hooks 存在哪里 | `packages/react-reconciler/src/ReactFiberHooks.js` |
| 优先级怎样表示 | `packages/react-reconciler/src/ReactFiberLane.js` |
| 时间切片怎样实现 | `packages/scheduler/src/forks/Scheduler.js` |

目录名和文件位置会随版本调整，函数职责相对稳定。先把这张表用熟，再去读具体的实现细节。

下一章从整条链路的最前端开始：一段 JSX 到底被编译成什么，元素对象又保存了哪些信息。
