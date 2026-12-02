<!-- status: verified -->

# Zustand：全局客户端状态与选择器

侧栏展开、命令面板、当前工作区和通知中心都需要跨页面保存。用 Context 包住整个应用后，任意一个值变化都会让所有消费者重新渲染。值越多，Provider 越难拆。

Zustand 是一个轻量的外部状态容器。组件通过 selector 订阅自己需要的字段，store 变化时只有相关组件重渲染。它不要求 Provider，适合全局 UI 状态和跨页面操作。

## 创建 store

```bash
pnpm add zustand@5.1.0
```

```tsx
import { create } from "zustand";

type UiState = {
  sidebarOpen: boolean;
  commandOpen: boolean;
  toggleSidebar: () => void;
  setCommandOpen: (open: boolean) => void;
};

export const useUiStore = create<UiState>()((set) => ({
  sidebarOpen: true,
  commandOpen: false,
  toggleSidebar: () =>
    set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  setCommandOpen: (commandOpen) => set({ commandOpen }),
}));
```

`create<UiState>()(...)` 的双括号是 TypeScript 写法，第一个调用提供类型，第二个调用返回 store。操作函数和状态放在一起，调用方不需要自己拼 setter。

全局 store 不是越大越好。一个 store 只管理一组相关的客户端状态。任务、项目、通知各自一个 store，比一个巨型 `useAppStore` 更容易定位变化来源。

## 用 selector 订阅

```tsx
function SidebarToggle() {
  const open = useUiStore((state) => state.sidebarOpen);
  const toggle = useUiStore((state) => state.toggleSidebar);

  return (
    <button type="button" onClick={toggle} aria-pressed={open}>
      {open ? "收起侧栏" : "展开侧栏"}
    </button>
  );
}
```

selector 返回 `sidebarOpen`，其他字段变化不会让这个按钮重渲染。不要直接调用 `useUiStore()` 获取整个 store，否则任何字段变化都会触发更新。

需要一次取多个值时，使用 `useShallow`：

```tsx
import { useShallow } from "zustand/react/shallow";

const { sidebarOpen, commandOpen } = useUiStore(
  useShallow((state) => ({
    sidebarOpen: state.sidebarOpen,
    commandOpen: state.commandOpen,
  })),
);
```

selector 每次返回新对象时，Zustand 默认按引用比较，可能认为值一直变化。`useShallow` 对返回对象做浅比较，字段都没变就不重渲染。不要为了省一次渲染把所有字段塞进一个 selector 再手动比较。

返回新数组也一样：

```tsx
// 每次渲染都新建数组，可能触发无限重渲染
const ids = useUiStore((state) => state.selectedIds.filter(Boolean));
```

如果确实需要在 selector 里过滤，可以返回已有引用，或者用 `useShallow` 包住数组。更好的做法是把派生数据放到组件里计算，selector 只取原始字段：

```tsx
const selectedIds = useUiStore((state) => state.selectedIds);
const validIds = selectedIds.filter(Boolean);
```

selector 应该是廉价、稳定的读取，不要在里面对大数组排序、深拷贝或发请求。Zustand 每次状态变化都会重新执行 selector，昂贵逻辑会放大每次更新的成本。

![selector 决定组件订阅哪一段状态](../assets/工程化篇/ch-36/zustand-global-state-concept.svg)

*图 36-1：store 保存客户端状态，selector 只把需要的字段交给组件。*

## 在 React 外读取和操作

事件处理、路由 loader 或第三方回调里，可以不用 Hook：

```tsx
useUiStore.getState().setCommandOpen(true);
useUiStore.setState({ sidebarOpen: false });
```

`getState()` 读取当前快照，`setState()` 直接更新。它们适合命令式入口，但不要在组件渲染期间调用，否则会绕过订阅，界面可能不更新。

需要监听变化时，store 也提供 `subscribe`。这适合把状态同步到外部系统，例如根据主题更新 `document.documentElement`。不要把每次变化都再写回另一个 store。

## 不要保存服务端数据

任务列表、项目详情和用户资料来自服务端，应该留在 TanStack Query。Zustand 只保存“服务端数据之外的界面选择”：

- 侧栏是否展开。
- 当前打开的命令面板。
- 临时选中的任务 id。
- 用户偏好的列表密度。
- 尚未提交的跨页面草稿。

从 Query 复制任务到 Zustand，会让写入后的失效逻辑变成两套。需要跨页面共享服务端数据时，共享 queryKey 或把 id 放进 Zustand，让各页面自己查询。

## 持久化要显式选择字段

```tsx
import { persist } from "zustand/middleware";

export const usePreferenceStore = create<PreferenceState>()(
  persist(
    (set) => ({
      density: "comfortable",
      setDensity: (density) => set({ density }),
    }),
    {
      name: "task-preferences",
      partialize: (state) => ({ density: state.density }),
      version: 1,
    },
  ),
);
```

`partialize` 只保存需要跨刷新保留的字段，避免把弹窗开关、临时错误和函数写进 localStorage。`version` 为以后数据结构变化提供迁移入口。敏感信息和 token 不应该放进持久化 store。

持久化恢复是异步的。首次渲染时，store 可能还是默认值，稍后才从 localStorage 读出用户偏好。依赖主题或语言的界面会先闪一下默认值。

Zustand 的 persist 中间件在 store 上提供 `persist.hasHydrated()` 和 `persist.onFinishHydration()`。可以用它们决定何时渲染依赖持久化值的界面：

```tsx
import { useEffect, useState } from "react";

function usePreferencesHydrated() {
  const [hydrated, setHydrated] = useState(() =>
    usePreferenceStore.persist.hasHydrated(),
  );

  useEffect(() => {
    return usePreferenceStore.persist.onFinishHydration(() => {
      setHydrated(true);
    });
  }, []);

  return hydrated;
}
```

恢复完成前可以显示骨架，避免主题先亮后暗。不要在每个组件里各写一遍订阅，抽成一个小 Hook 或放在应用启动层统一处理。

服务端没有 localStorage，更不能在模块初始化时直接读取。把持久化限制在客户端，或者由服务端把初始偏好序列化到 HTML，再让客户端接管。

## store 边界看生命周期

只在单个页面使用的展开状态，用组件 state 就够了。需要跨路由、跨远房组件共享，并且变化频繁时，Zustand 才值得引入。

判断 store 边界时，看数据的生命周期：

| 数据 | 更合适的位置 |
| --- | --- |
| 输入框草稿、弹窗开关 | 组件 state |
| 当前用户、主题 | Context 或 Zustand |
| 跨页面筛选、命令面板 | Zustand |
| 服务端任务列表 | TanStack Query |
| 可分享的筛选条件 | URL |

同一份数据只放一个地方。把筛选条件同时存进 URL 和 Zustand，刷新后两边可能不一致。需要持久分享就用 URL，需要跨页面临时保留再用 store。

## 重置和分片

退出登录时，全局 UI store 可能还保留上一个用户的面板状态和筛选条件。为 store 提供 reset：

```tsx
const initialUiState = {
  sidebarOpen: true,
  commandOpen: false,
};

export const useUiStore = create<UiState>()((set) => ({
  ...initialUiState,
  toggleSidebar: () =>
    set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  setCommandOpen: (commandOpen) => set({ commandOpen }),
  reset: () => set(initialUiState),
}));
```

登出流程显式调用 `reset()`，不要指望页面刷新。持久化 store 还要清除 localStorage 中与用户相关的键。把所有字段放进一个 store，会让重置和订阅都变得粗放；按生命周期拆成 UI、偏好和草稿，更容易控制。

## action 放在 store 里

`set` 只应该通过 store 暴露的语义 action 调用。组件直接 `useUiStore.setState({ ... })` 会绕过校验和联动逻辑，时间一长就没人知道状态从哪里改变。

```tsx
type PanelState = {
  activePanel: "none" | "filters" | "members";
  openPanel: (panel: PanelState["activePanel"]) => void;
  closePanel: () => void;
};

export const usePanelStore = create<PanelState>()((set) => ({
  activePanel: "none",
  openPanel: (activePanel) => set({ activePanel }),
  closePanel: () => set({ activePanel: "none" }),
}));
```

组件只表达“打开筛选”或“关闭面板”，不关心内部还有哪些字段要一起改。action 命名使用业务语言，和 reducer 的 action 一样，读代码时能看出用户做了什么。

不要在组件里解构整个 store：

```tsx
// 任何字段变化都会重渲染
const { sidebarOpen, commandOpen, toggleSidebar } = useUiStore();
```

需要多个值时逐个 selector，或者用 `useShallow` 明确比较字段。解构看起来方便，实际上让组件订阅了整个 store，和引入全局状态的初衷相反。

store 里的对象和数组也要不可变更新。直接 `state.tasks.push(task)` 不会改变顶层引用，selector 可能认为状态没变。使用 `set((state) => ({ tasks: [...state.tasks, task] }))` 或专门的数组库，保持每次更新产生新引用。

使用持久化中间件时，浏览器首次读取 localStorage 可能晚于第一次渲染。服务端渲染场景还会遇到没有 localStorage 的问题。需要避免主题闪烁时，把初始值从服务端传入，或者等持久化恢复完成后再渲染依赖该值的界面。

持久化数据要有版本号，旧结构升级时先迁移再使用，避免页面读到不完整字段。

不要把 Zustand 当成“更快的 Context”。Context 适合低频依赖注入，Zustand 适合外部状态订阅。两者都能管理客户端状态，选择依据是更新频率、消费者范围和是否需要 React 外访问。下一章讨论性能：先测量，再决定 memo 和 Compiler。
