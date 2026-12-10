# syncClip

Electron 桌面应用，使用 Electron Forge、Vite+、React、TypeScript、Tailwind CSS 和 shadcn/ui。

## 常用命令

| 命令             | 作用                                               |
| ---------------- | -------------------------------------------------- |
| `pnpm start`     | 启动开发环境                                       |
| `pnpm typecheck` | 检查 main/preload 和 renderer 两份 TypeScript 配置 |
| `pnpm lint`      | 检查代码和格式                                     |
| `pnpm package`   | 生成可直接运行的应用程序                           |
| `pnpm make`      | 生成安装包                                         |

## 目录

```text
src/
├── main/       主进程：入口、生命周期、窗口模块、IPC 处理
├── preload/    预加载脚本：通过 contextBridge 暴露受控 API
├── shared/     跨进程契约：通道名、API 类型
└── renderer/   渲染进程：React 页面
```

`main` 内部：

- `main.ts`：进程入口，只负责退出判断和触发初始化。
- `app.ts`：`initAppEvents()` 注册生命周期事件，`initApp()` 等待 `app.whenReady()` 后启动。
- `modules/`：按模块注册，`initModules()` 保证只执行一次；`winMain/` 管理主窗口的创建、显示和引用。
- `ipc/`：`initIpcHandlers()` 统一注册各领域的通道处理。
- `utils/`：主进程工具，例如平台判断。

`renderer` 内部：

- `pages/`：路由页面，页面内容直接写在页面目录，页面专属组件放 `pages/<name>/components/`。
- `layouts/`：整体布局，布局专用组件放 `layouts/components/`，例如 `Header`、`Sidebar`、`WindowControls`。
- `components/ui/`：只放 shadcn 生成的组件。
- `components/common/`：跨页面复用的通用组件。
- `hooks/`：通用 hooks，例如 `useIpc`、`useIpcEvent`。
- `lib/`：纯函数和工具，不依赖 React，例如 `window.api` 封装。
- `assets/`：由 Vite 打包的图片、字体、图标。
- `types/`：全局类型声明。

根目录 `resources/` 放不经过 Vite 的打包资源，例如应用图标和托盘图标。区别见 `resources/README.md`。

## 约定

- 渲染进程只导入 `@/` 和 `@shared/`，不要导入 `src/main` 或 `src/preload`。
- 页面内容直接放 `pages/<name>/index.tsx`，只有跨页面复用才提升到 `components/` 或 `hooks/`。
- 页面专属 hooks 放 `pages/<name>/hooks/`，通用 hooks 才放 `renderer/hooks/`。
- IPC 调用先包在 `lib/`，组件不直接写 `window.api`。
- 新增 IPC 通道时按顺序改四处：`shared/ipc.ts` 加通道和类型、`main/ipc/` 注册处理、`preload/api.ts` 暴露方法、`lib/` 包一层。
- 函数统一写成 `const fn = () => {}` 箭头函数；异步流程用 `async/await`，不要写 `.then` 链。
- 只有一条语句的 `if` / `return` 不写花括号，保持单行；多于一条语句再展开。
- 不写 `try/catch`：失败路径用 `Promise.allSettled` 分支或顶层 `.catch` 处理。
- 平台判断不散落在业务代码里，统一走 `src/main/utils/platform.ts`：底层是 `isPlatform(target)`，业务代码优先用 `isMac()` / `isWindows()` / `isLinux()`。
- 组件内部用相对导入，跨目录用别名，避免深层 `../../`。

## 主进程启动顺序

1. `main.ts` 先判断 `electron-squirrel-startup`，命中则直接 `quitApp()`。
2. `initAppEvents()` 注册 `before-quit`、`will-quit`、`window-all-closed` 和 `activate`。
3. `initApp()` 等待 `app.whenReady()`，然后 `initIpcHandlers()`。
4. `initModules()` 只执行一次，内部依次调用 `initWindow()`、`initTray()`、`initMenu()`。

## 托盘与菜单

- `modules/Tray/`：创建状态栏图标，菜单含“显示主窗口 / 隐藏主窗口 / 退出”。macOS 用 `resources/tray/trayTemplate.png` 模板图，其它平台用 `tray.png`。
- `modules/Menu/`：`initMenu()` 在 `app.whenReady()` 之后设置应用菜单；标准项直接用 `role`，自定义项写进同一个 `template`。
- 关闭窗口默认收进托盘：`win.on('close')` 拦截并 `hide()`；真正退出统一走 `app.quit()`，由 `before-quit` 打标记放行。
- 窗口是 `frame: false`，Windows / Linux 不显示原生菜单栏，菜单入口以托盘和页面按钮为主。

## Hooks 示例

```tsx
const { data, error, loading, execute } = useIpc(window.api.ping);
```

```tsx
useIpcEvent(window.api.window.onMaximizedChange, setMaximized);
```

```tsx
const { state, setRefState, getRefState } = useSetState({
  page: 1,
  keyword: '',
});

setRefState({ page: 2 });
```

- `useIpc`：`execute` 引用稳定；连续调用只有最后一次的结果会写入状态；失败会抛错，`data / error / loading` 自动更新。
- `useIpcEvent`：内部用 `useEffectEvent`，listener 每次渲染变化也不会重新订阅。
- `useSetState`：只传要改的字段，自动和旧状态合并；`getRefState()` 读取最近一次渲染后的状态。

## 资源

- `src/renderer/assets/`：用 `import logo from '@/assets/logo.svg'` 引入。
- `resources/`：应用图标、托盘图标等。开发和打包后的路径不同，读取时用 `app.isPackaged` 区分。
- 需要按 URL 访问的静态文件再加 `public/`，当前不需要。
