<!-- status: verified -->

# 创建第一个 React 19 项目

在一个空目录的终端里运行：

```bash
pnpm create vite my-react-app --template react-ts
```

终端会创建一个名为 `my-react-app` 的目录，里面包含 Vite、React 和 TypeScript 的基础文件。接着运行：

```bash
cd my-react-app
pnpm install
pnpm dev
```

开发服务器启动后，终端会显示一个本地地址，通常是 `http://localhost:5173/`。在浏览器打开这个地址，能看到 Vite 和 React 的欢迎页。

这一步验证了三件事：依赖安装成功、TypeScript 和 JSX 能被编译、浏览器能拿到开发服务器返回的页面。

## 现在常用的创建方式

React 18 之前，Create React App（CRA）是最常见的脚手架之一；它现在已经弃用，新项目不再从它开始。

React 官方文档把下面几种方式列为从零搭建的选项：

| 方式 | 特点 | 文档 |
| --- | --- | --- |
| Vite | 启动快、配置少，本教程使用 | [vite.dev](https://vite.dev/guide/) |
| Rsbuild | 底层使用 Rust（Rspack），配置风格接近 webpack | [rsbuild.dev](https://rsbuild.dev/) |
| Parcel | 零配置打包 | [parceljs.org](https://parceljs.org/) |

其中 Vite 是目前最常见的起点，也是本教程的选择。

官方说明见 [Creating a React App](https://react.dev/learn/creating-a-react-app) 和 [Build a React App from Scratch](https://react.dev/learn/build-a-react-app-from-scratch)，CRA 的弃用说明见 [Sunsetting Create React App](https://react.dev/blog/2025/02/14/sunsetting-create-react-app)。如果目标是生产全栈，官方还推荐 Next.js、React Router 和 Expo；入门篇先用 Vite 把 React 本身跑通。

## 固定 React 版本

模板可能安装比教程更新的 React。为了让示例和类型保持一致，可以显式安装基线版本：

```bash
pnpm add react@19.3.1 react-dom@19.3.1
pnpm add -D @types/react@19.2.7 @types/react-dom@19.2.3
```

再检查依赖：

```bash
pnpm list react react-dom
```

输出里应该能看到 `19.3.1`。`react` 和 `react-dom` 要使用同一版本，避免渲染器和核心包接口不一致。

版本号不是越新越好。升级前要看项目依赖、构建工具和团队约定。教程固定版本，是为了让每一个输出都能复现，不是要求所有项目永远停在同一个小版本。

## 先改一个页面

打开 `src/App.tsx`，把模板内容替换成：

```tsx
import { useState } from "react";

function App() {
  const [name, setName] = useState("小明");

  return (
    <main>
      <h1>我的第一个 React 页面</h1>
      <label>
        名字
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <p>你好，{name || "陌生人"}。</p>
    </main>
  );
}

export default App;
```

保存后，浏览器会自动刷新。输入框里默认是“小明”，把内容改成“小红”，下面的问候会立刻变化。

这段代码有两个数据方向：

- `name` 从 state 流向输入框和段落。
- 用户输入通过 `onChange` 流回 `setName`。

输入框显示 `name`，用户修改输入框时又更新 `name`。这种由 React 状态控制值的输入框叫受控输入，第 14 章会展开讲。

## 开发服务器做了什么

`pnpm dev` 启动的是 Vite 开发服务器。它不会先把整个项目打包成一个文件，而是浏览器请求哪个模块，就按需转换哪个模块。

当浏览器请求 `src/main.tsx` 时，Vite 会：

1. 读取 TypeScript 和 JSX。
2. 把 JSX 转换成 JavaScript。
3. 把模块依赖改写成浏览器能请求的地址。
4. 返回转换后的模块。

浏览器请求 `App.tsx` 时，Vite 再单独转换这个文件。开发环境不会先把整个项目打成一个包，而是按模块按需返回。这也是为什么 Network 面板里能看到很多条模块请求，而不是只有一个大的 JavaScript 文件。

开发服务器返回的代码仍然保留变量名、注释和 Source Map。浏览器报错时，你能在 Sources 面板里看到接近源文件的 TSX。生产构建会压缩变量名、删除注释，并把多个模块合并成 chunk，所以线上报错的位置不能直接对应源文件。

### 开发环境和生产环境差在哪

| 对比项 | 开发环境 | 生产构建 |
| --- | --- | --- |
| 模块形式 | 浏览器按需请求原生 ES 模块 | 打包、压缩、拆分后的静态资源 |
| 代码可读性 | 保留变量名和 Source Map | 变量名压缩，Source Map 可选 |
| 更新方式 | 热更新，尽量保留页面状态 | 重新部署整份资源 |
| 错误提示 | 浏览器覆盖层、完整堆栈 | 精简错误，需要 Source Map 还原 |
| 体积 | 包含调试代码，体积较大 | 删除死代码，体积较小 |
| 用途 | 本地修改和调试 | 交给用户下载 |

开发环境能跑，不代表生产构建能跑。类型检查、环境变量、资源路径和第三方依赖的副作用，都可能在构建时才暴露。每次准备部署前，至少完整执行一次 `pnpm build` 和 `pnpm preview`。

### 热更新能保留什么

修改一个只导出组件的文件时，Vite 的 React 插件会尝试做 Fast Refresh：替换组件实现，保留当前组件的 state。输入框里没提交的文字、展开的面板、当前选中的标签，通常都能留住。

下面这些情况容易触发整页刷新：

- 文件还导出了非组件的内容，例如常量、工具函数或普通对象。
- 修改了 Hook 的调用顺序，React 无法把旧状态对应到新组件。
- 改了 Vite 配置、环境变量或入口文件。
- 组件在模块顶层执行了无法安全替换的副作用。

热更新只是开发体验，不是运行时能力。生产环境没有 HMR，用户拿到的是构建后的静态文件。不要把“保存后页面自己变了”当成 React 的更新机制，它来自开发服务器。

## 构建一次生产版本

运行：

```bash
pnpm build
```

构建完成后会出现 `dist/` 目录。里面有压缩后的 JavaScript、CSS 和入口 HTML。再运行：

```bash
pnpm preview
```

浏览器打开终端显示的地址，就能预览生产构建。开发环境能跑，生产构建却失败，通常说明类型检查、路径配置或环境变量有问题。

打开 `dist/assets/`，会看到文件名里带一串哈希，例如 `index-B7x2kQ.js`。哈希由文件内容算出，内容变了文件名就变。服务器可以因此长时间缓存旧文件，新版本上线时又不会拿到旧缓存。

构建还会做三件事：

1. 删除没有被导入的代码，也就是 tree-shaking。
2. 把多个模块合并成 chunk，减少请求数量。
3. 压缩 JavaScript 和 CSS，去掉空格、注释和部分调试信息。

如果某个第三方库只在设置页使用，构建工具可能把它拆成单独的 chunk，等用户进入设置页再下载。拆得太碎会增加请求，拆得太粗会让首屏变大，具体策略要结合真实体积判断。

可以把两个命令的分工记成：

- `pnpm dev`：给你快速修改和调试。
- `pnpm build`：给浏览器和服务器交付最终资源。

### build 脚本里的 tsc 在做什么

模板的 `package.json` 通常写着：

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview"
  }
}
```

`tsc -b` 先按项目引用检查 TypeScript，再交给 `vite build` 打包。Vite 开发服务器为了速度，通常只转译、不做完整类型检查；所以类型错误可能在 `pnpm dev` 时毫无提示，直到 `pnpm build` 才暴露。

这不是 Vite 的问题，而是开发体验的取舍。编辑器里的 TypeScript 服务和构建时的 `tsc` 共同兜底，不要因为浏览器能打开页面就跳过构建。

`vite preview` 只是在本地把 `dist/` 当成静态目录提供服务，不是生产服务器。它不会处理真实域名、HTTPS、缓存头和反向代理。预览通过只说明静态资源能加载，不代表部署环境已经配置正确。

![从创建项目到浏览器显示页面的最小闭环](../assets/入门篇/ch-03/first-react-project-concept.svg)

*图 3-1：脚手架、安装、入口文件、根渲染和浏览器页面构成一个最小闭环。*

## StrictMode 是什么

模板的 `main.tsx` 通常会在 `<App />` 外面包一层 `<StrictMode>`：

```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

const container = document.getElementById("root");

if (!container) {
  throw new Error("找不到 #root");
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```

`StrictMode` 是开发阶段的检查工具。它会让组件函数和部分初始化逻辑多执行一次，用来暴露不纯的渲染和缺失的清理。生产构建不会重复执行。

第一次看到日志打印两次时，不要立刻删掉 `StrictMode`。先检查那段代码是否真的可以重复执行。第 17 章会专门解释纯渲染。

## 创建项目时最容易遇到的错误

### 模板参数写错

`--template react-ts` 表示 React + TypeScript。只写 `react` 会得到 JavaScript 模板。创建后才发现语言不对，重新建项目通常比手工改配置更快。

### 在错误目录运行命令

`pnpm dev` 必须在包含 `package.json` 的项目目录里运行。编辑器打开的是父目录时，终端不一定在项目根目录。

### 端口被占用

Vite 发现 5173 被占用时会自动选择下一个端口。以终端输出为准，不要一直刷新旧地址。

### 页面空白

先看浏览器 Console，再看终端。常见原因包括 `#root` 不存在、入口脚本路径错误、组件抛出异常。不要只盯着 CSS。

### 样式没有生效

检查 `index.css` 是否在入口文件里导入，Tailwind 插件是否注册，类名是否真的写对。第 10 章会从零配置样式。

## 判断项目是否真的跑起来

不要只看浏览器有没有显示一行文字，按三层确认：

1. 终端里开发服务器是否还在运行，有没有编译错误。
2. 浏览器 Network 面板里 `main.tsx` 是否成功返回，状态码是不是 200。
3. 页面 DOM 里 `#root` 内是否出现了 `App` 返回的标题。

三层都正常，说明从源文件到页面的链路已经接通。只有页面标题出现，不代表点击和状态也正常；只有终端没报错，也不代表浏览器拿到了最新模块。

如果修改代码后页面不变，先看终端是否提示 HMR 更新，再看浏览器是否连接了错误的端口。不要一开始就怀疑 React 的更新机制，大多数问题出在开发服务器、路径或缓存。

开发阶段可以频繁保存、刷新和查看 Console。生产构建只跑一次，所以要在本地把类型错误、资源路径和运行时异常都处理掉，再执行部署。

项目已经能运行。下一章把目录拆开看：`index.html`、`main.tsx`、`App.tsx` 和配置文件分别负责什么。
