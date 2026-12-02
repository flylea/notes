<!-- status: verified -->

# Context：跨层传值与重渲染边界

主题值从页面传到工具栏，再传到菜单，再传到图标按钮：

```tsx
<Page theme={theme}>
  <Toolbar theme={theme}>
    <Menu theme={theme}>
      <IconButton theme={theme} />
    </Menu>
  </Toolbar>
</Page>
```

中间组件根本不使用 `theme`，却必须接收并继续往下传。每增加一个全局值，所有中间层都要改 props。这种传递叫 props drilling，问题不是层数多，而是中间组件被迫知道与自己无关的数据。

Context 提供一条跨层通道：上层放入值，任意深度的后代直接读取，不需要中间组件转发。

## 创建和读取 Context

```tsx
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type Theme = "light" | "dark";

type ThemeContextValue = {
  theme: Theme;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light");

  const toggleTheme = useCallback(() => {
    setTheme((current) => (current === "light" ? "dark" : "light"));
  }, []);

  return (
    <ThemeContext value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext>
  );
}

function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme 必须在 ThemeProvider 内使用");
  return value;
}
```

React 19 允许直接把 `<ThemeContext>` 当 Provider，不再写 `<ThemeContext.Provider>`。旧写法仍能工作，新代码可以更短。

`createContext(null)` 的默认值表示“没有 Provider 时的占位”。自定义 Hook 检查 null，可以把错误提前到开发阶段，而不是让组件在运行时读到空对象。

## 拆分读取和修改

一个 Context 同时提供状态和操作时，任何状态变化都会让所有消费者重渲染：

```tsx
const TaskStateContext = createContext<Task[] | null>(null);
const TaskActionsContext = createContext<TaskActions | null>(null);
```

列表组件只订阅任务状态，操作按钮只订阅 actions。`actions` 由稳定的函数组成，更新任务不会让按钮重新渲染。拆成两个 Provider 后，消费者只订阅自己需要的部分。

不要把每个字段都拆一个 Context。拆分依据是更新频率和消费者范围，不是字段数量。主题和语言很少变化，合成一个 Context 通常足够；高频变化的草稿和稳定的操作函数应该分开。

一个完整的任务筛选例子：

```tsx
import {
  createContext,
  useContext,
  useReducer,
  type Dispatch,
  type ReactNode,
} from "react";

type FilterState = { status: "all" | "active" | "done" };
type FilterAction = { type: "setStatus"; status: FilterState["status"] };

const FilterStateContext = createContext<FilterState | null>(null);
const FilterDispatchContext = createContext<Dispatch<FilterAction> | null>(null);

function filterReducer(state: FilterState, action: FilterAction): FilterState {
  if (action.type === "setStatus") {
    return { status: action.status };
  }
  return state;
}

function FilterProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(filterReducer, { status: "all" });

  return (
    <FilterStateContext value={state}>
      <FilterDispatchContext value={dispatch}>
        {children}
      </FilterDispatchContext>
    </FilterStateContext>
  );
}
```

列表只订阅状态：

```tsx
function TaskList() {
  const { status } = useContext(FilterStateContext)!;
  return <p>当前筛选：{status}</p>;
}
```

筛选按钮只订阅 dispatch：

```tsx
function FilterButtons() {
  const dispatch = useContext(FilterDispatchContext)!;

  return (
    <button
      type="button"
      onClick={() => dispatch({ type: "setStatus", status: "active" })}
    >
      只看进行中
    </button>
  );
}
```

`dispatch` 的引用稳定，筛选状态变化时按钮组件不会因为 Context 更新而重渲染。列表仍然会更新，因为它读取了状态。拆分的收益来自“订阅不同的 Context”，不是魔法。

如果读写放在同一个 Context 里，每次状态变化都会创建新 value，所有消费者一起重渲染。任务量大时，这种差别会很明显。

![Provider 向下提供值，消费者按边界重渲染](../assets/工程化篇/ch-35/context-state-sharing-concept.svg)

*图 35-1：Context 省掉中间层转发，但值变化仍会通知所有消费者。*

## value 对象要保持稳定

```tsx
<ThemeContext value={{ theme, toggleTheme }}>
  {children}
</ThemeContext>
```

每次 Provider 渲染都会创建新对象。即使 `theme` 没变，消费者也会收到新 value 并重渲染。React Compiler 能自动处理一部分记忆化；没有 Compiler 时，可以手动稳定：

```tsx
const value = useMemo(
  () => ({ theme, toggleTheme }),
  [theme, toggleTheme],
);
```

`toggleTheme` 在示例中每次渲染都会新建，所以它也应该被稳定，或者改用函数式更新后放到组件外。不要为了让对象相等而省略真正会变化的字段，稳定 value 的前提是内部函数和状态都稳定。

## Context 不是服务端数据缓存

Context 适合低频、跨层的客户端值：主题、当前用户摘要、语言、权限能力、设计令牌。任务列表、项目详情这类服务端数据应该留在 TanStack Query。

把 Query 数据复制进 Context，会重新制造两份状态。Context 可以只保存“当前选中项目 id”，让多个查询读取这个 id；真正的数据仍由 Query 管理。

## 什么时候不该用 Context

Context 不是所有共享状态的默认答案。下面这些情况先考虑别的工具：

| 情况 | 更合适的选择 |
| --- | --- |
| 只有父子两层传值 | 普通 props |
| 一个页面内的局部状态 | 组件 state 或提升到局部父级 |
| 服务端任务列表、项目详情 | TanStack Query |
| 高频变化的全局 UI 状态 | Zustand selector |
| 可分享的筛选、分页 | URL search params |
| 主题、当前用户、语言 | Context |

Context 的优势是“后代不需要中间层转发”，代价是“value 变化会通知所有消费者”。如果只有一个子组件使用，直接传 props 更容易追踪；如果数据每秒变化多次，Zustand 的细粒度订阅通常更合适。

一个常见误用是把表单草稿放进全局 Context。用户在输入框每敲一个字，Provider 就更新，所有读取该 Context 的组件都重渲染。草稿应该留在表单组件或局部 reducer 里，提交时再写服务端。

另一个误用是用 Context 保存“当前打开的弹窗类型”。这类状态变化频繁、消费者很少，用页面级 state 或 Zustand 更直接。Context 更适合生命周期长、变化不频繁的依赖。

## 默认值不要当真实数据

`createContext(defaultValue)` 的默认值只在没有 Provider 时生效。它不应该被当成业务兜底数据：

```tsx
const UserContext = createContext<User | null>(null);
```

如果默认值写成一个假的用户对象，组件忘记包 Provider 时不会报错，而是安静地显示“游客”或空权限。真实项目更难发现，因为页面看起来能用，只是数据不对。

更稳的做法是默认 `null`，自定义 Hook 在缺失时抛错：

```tsx
function useCurrentUser() {
  const user = useContext(UserContext);
  if (!user) {
    throw new Error("useCurrentUser 必须在 UserProvider 内使用");
  }
  return user;
}
```

错误在开发阶段立刻暴露，而不是等到线上发现权限判断失效。默认值只用于“确实允许没有 Provider”的场景，例如主题默认跟随系统。

## 多个 Provider 的组合

应用根部经常需要同时提供认证、主题、Query 和路由。不要把所有逻辑写进一个巨大的 `AppProviders` 组件，也不要在每个页面重复嵌套：

```tsx
function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ThemeProvider>
          {children}
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
```

每个 Provider 只负责一类能力。顺序有意义：需要读取认证的 Provider 要放在 `AuthProvider` 内部；Query 的请求函数如果依赖认证，也要能拿到当前会话。不要把顺序当成随意的嵌套。

Provider 不要包住整个应用，除非它真的全局。任务草稿的 Provider 应该只包住任务编辑区域，设置页不需要为它重渲染。范围越小，状态变化的影响越可控。

## 用 use 读取 Context

React 19 的 `use` 可以读取 Promise 和 Context，并且允许在条件分支中调用：

```tsx
import { use } from "react";

function TaskBadge({ show }: { show: boolean }) {
  if (!show) return null;
  const { theme } = use(ThemeContext)!;
  return <span data-theme={theme}>任务</span>;
}
```

`use` 的调用规则比 Hooks 宽松，但仍要在组件或 Hook 内使用。日常读取 Context 仍然可以用 `useContext`，两者语义相近；`use` 更适合需要条件读取或同时读取 Promise 的场景。

## Provider 放在哪一层

Provider 应该包住所有需要它的消费者，但不要无脑包在应用最外层。主题、认证这类全局能力放在根；任务草稿只包住任务编辑区域。范围越小，值变化影响越少。

## Context 不承担事件总线

Context 可以传函数，但不要把所有点击、通知和跨模块命令都塞进一个 `EventContext`。调用方会不知道谁监听、何时触发，数据流也变成隐式广播。明确的回调和状态管理更容易追踪。

Provider 的值应该和它的生命周期一致。登录 Provider 在退出时重置，任务草稿 Provider 在切换任务时重置。不要用一个永远挂载的 Provider 保存所有临时数据，否则用户切换页面后，旧状态会悄悄残留。

Context 的值变化会通知所有消费者，即使某个组件只读取其中一个字段。需要按字段精细订阅时，Zustand 的 selector 更合适；Context 更适合一组总是一起变化的值。不要把两者对立起来，一个应用可以同时使用。

Provider 组件本身也会重渲染。把 Provider 放在频繁更新的父组件里，每次父组件变化都会重新创建 value。可以把 Provider 移到更稳定的层级，或者让 Provider 自己拥有状态，避免外部无关更新影响消费者。

SSR 时，主题值要由服务端传入初始值，否则服务端渲染浅色、客户端首次渲染深色，会产生 hydration 不一致。可以在根节点写入 `data-theme`，再让 Provider 从 DOM 或序列化数据读取初始主题。

Context 的消费者应尽量靠近叶子组件。把一个读取任务的组件放在卡片内部，只让卡片重渲染；放在整个页面顶部，任务变化会让页面所有区域一起更新。Context 是传值工具，不负责自动优化，组件边界仍然要自己设计。

Provider 嵌套过深也会让数据来源难追踪。打开 DevTools 时，应该能沿着组件树找到值的提供者。下一章用 Zustand 管理不适合放进 Context 的全局客户端状态。
