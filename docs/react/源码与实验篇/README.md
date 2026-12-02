# 源码与实验篇：React 内部机制与扩展

沿着 React 19.3.1 的固定标签阅读渲染、调度和 Hooks，再实现一个可测试的 Mini React 与三个扩展实验。

覆盖第 68 到 90 章，定位：源码与实验。

| 章 | 标题 | 状态 |
| --- | --- | --- |
| 68 | [React 仓库结构、版本标签与源码阅读方法](68-React源码阅读方法.md) | verified |
| 69 | [JSX runtime、createElement 与 ReactElement](69-JSXruntime与元素.md) | verified |
| 70 | [Fiber：节点、树与双缓存](70-Fiber与双缓存.md) | verified |
| 71 | [beginWork、completeWork 与协调](71-beginWork与completeWork.md) | verified |
| 72 | [commit：副作用、DOM 与布局](72-commit与DOM副作用.md) | verified |
| 73 | [Scheduler：时间切片与任务队列](73-Scheduler时间切片.md) | verified |
| 74 | [Lane、位运算与更新优先级](74-Lane与更新优先级.md) | verified |
| 75 | [Hooks 内部：链表、Dispatcher 与队列](75-Hooks内部.md) | verified |
| 76 | [Context、ref 与 useSyncExternalStore 内部](76-Context与ref内部.md) | verified |
| 77 | Suspense、Offscreen 与 Activity 内部 | planned |
| 78 | React 事件系统 | planned |
| 79 | Concurrent、Transition 与 Actions 内部 | planned |
| 80 | RSC、Flight、cache 与流式协议 | planned |
| 81 | Mini React 设计：最小机制 | planned |
| 82 | Mini React：createElement、render 与 Fiber | planned |
| 83 | Mini React：reconcile、commit 与 key | planned |
| 84 | Mini React：Hooks 与更新队列 | planned |
| 85 | Mini React：Scheduler 与 concurrent | planned |
| 86 | Mini React 与 React 19.3 对照 | planned |
| 87 | Playground：编辑器、编译与沙箱 | planned |
| 88 | 低代码编辑器：JSON、拖拽与属性面板 | planned |
| 89 | React Flow 与 Web Audio | planned |
| 90 | Three.js 与 React Three Fiber | planned |

状态说明：`planned` 表示目录已固定、正文未写；`draft` 表示有初稿；`review` 表示内容完整、正在验收；`verified` 表示内容门禁和构建检查通过。
