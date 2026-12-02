<!-- status: verified -->

# SSR 与 hydration：服务端 HTML 怎样变得可交互

纯客户端应用打开时，浏览器先拿到一个空的 `<div id="root"></div>`，再下载 JavaScript、执行 React、请求数据，最后才出现内容。网络慢时，用户会先看到白屏。

SSR 先在服务端把组件渲染成 HTML，浏览器立即显示内容，再下载脚本并“接管”这份 HTML。接管过程叫 hydration，它不是重新创建页面，而是给已有 DOM 绑定事件和状态。

## 服务端生成 HTML

```tsx
import { renderToString } from "react-dom/server";
import { App } from "./app";

export function renderPage() {
  const html = renderToString(<App />);

  return `<!doctype html>
    <html lang="zh-CN">
      <body>
        <div id="root">${html}</div>
        <script type="module" src="/src/main.tsx"></script>
      </body>
    </html>`;
}
```

`renderToString` 返回组件树的 HTML 字符串。服务端响应先带上这段 HTML，用户能立刻看到标题、导航和静态内容。

`renderToString` 适合理解最小链路，不适合作为现代生产 SSR 的默认选择。它不支持流式输出，也不能等待组件里的异步数据；页面越大，用户越要等整棵树渲染完才能收到第一个字节。

React 提供两套流式入口：

- Node.js 服务端用 `renderToPipeableStream`。
- Web Streams 环境用 `renderToReadableStream`。

流式 API 可以先发送页面外壳，再随着 Suspense 边界完成逐步补充内容。只有服务端环境无法使用流，或者页面非常简单时，才考虑 `renderToString`。下面先用它说明 hydration 的最小闭环，后面会给出流式写法。

浏览器端不能再用 `createRoot`，否则 React 会清空服务端 HTML 并重新渲染：

```tsx
import { hydrateRoot } from "react-dom/client";
import { App } from "./app";

hydrateRoot(document.getElementById("root")!, <App />);
```

`hydrateRoot` 会复用现有 DOM，把事件和组件状态接上。首屏内容已经存在，用户不会看到白屏。

## hydration 必须一致

服务端和浏览器第一次渲染的结果必须相同。下面这些值会不一致：

```tsx
<p>{Date.now()}</p>
<p>{Math.random()}</p>
<p>{window.innerWidth}px</p>
```

服务端执行时没有 `window`，时间也不同于浏览器。React 发现 HTML 和客户端结果不一致，会警告并可能丢弃部分 DOM，导致闪烁或事件失效。

依赖浏览器信息的界面，要等到挂载后再显示：

```tsx
const [mounted, setMounted] = useState(false);

useEffect(() => {
  setMounted(true);
}, []);

return <p>{mounted ? `${window.innerWidth}px` : "测量中"}</p>;
```

这样服务端和首次客户端渲染都输出“测量中”，挂载后 Effect 再更新。不要把 `suppressHydrationWarning` 当万能补丁，它只适合时间戳等极少数明确场景。

![服务端 HTML 到浏览器 hydration 的交接](../assets/工程化篇/ch-41/ssr-hydration-concept.svg)

*图 41-1：服务端先生成结构，浏览器接收 HTML，hydrateRoot 复用节点并接上事件。*

## 数据也要先送到客户端

服务端渲染用的数据，浏览器 hydration 时也要拿到同一份。常见做法是把可序列化数据嵌入 HTML：

```tsx
const serialized = JSON.stringify(data).replaceAll("<", "\\u003c");

return `
  <script id="app-data" type="application/json">${serialized}</script>
  <div id="root">${html}</div>
`;
```

把 `<` 转义，避免数据中的 `</script>` 提前结束标签。浏览器端读取 JSON，作为初始数据传给应用。

不要直接序列化数据库连接、类实例、函数或密钥。送到浏览器的数据用户可以查看，敏感字段必须在服务端删掉。

## 流式渲染

大页面不必等所有内容生成完再发送。`renderToPipeableStream` 可以先输出页面骨架，再随着 Suspense 边界完成逐步写入：

```tsx
import { renderToPipeableStream } from "react-dom/server";

const { pipe } = renderToPipeableStream(<App />, {
  onShellReady() {
    response.setHeader("content-type", "text/html");
    pipe(response);
  },
  onError(error) {
    console.error(error);
  },
});
```

浏览器先看到 shell，较慢的评论区或报表区域稍后填充。流式 SSR 需要服务器和框架支持，不是客户端单独能开启的功能。

Web Streams 环境使用另一套入口：

```tsx
import { renderToReadableStream } from "react-dom/server";

const stream = await renderToReadableStream(<App />, {
  onError(error) {
    console.error(error);
  },
});

return new Response(stream, {
  headers: { "content-type": "text/html" },
});
```

两种 API 的核心相同：先发送能发送的部分，慢区域用 Suspense 标记，等数据准备好再补。选择哪一个取决于运行时，不是框架偏好。部署到 Node.js、Bun、Deno 或边缘函数时，要确认所用运行时支持对应的流类型。

流式渲染也改变了错误处理。外壳已经发送后，不能再返回一个全新的 500 页面；错误只能在流中替换对应区域，或者让客户端接管。`onError` 要记录错误，同时决定是否让整个响应失败。不要等所有内容都渲染完才统一处理异常，那时响应头已经发出去了。

## 浏览器 API 放到 Effect

SSR 期间组件函数会在 Node.js 运行，不能访问 `window`、`document` 和 `localStorage`。第三方库如果只在浏览器可用，应在 Effect 中初始化，或动态导入。

```tsx
useEffect(() => {
  const editor = createEditor(containerRef.current!);
  return () => editor.destroy();
}, []);
```

Effect 不会在服务端执行，因此可以安全访问 DOM。渲染阶段仍然只能使用 props、state 和服务端也能运行的数据。

## SSR 不自动解决数据请求

SSR 只负责把 HTML 生成出来。服务端怎样取数据、缓存多久、认证信息怎样传递，需要框架或自定义服务器处理。React Router 的 loader、Next.js 的 Server Components 都在不同层面解决这些问题。

## hydration 报错怎样排查

先看报错给出的 HTML 片段，找到服务端和客户端第一次渲染不同的位置。常见原因有：时间、随机数、浏览器宽度、用户语言、登录状态和第三方脚本修改 DOM。

排查时可以临时把可疑组件替换成静态文本，确认问题消失后，再逐步加回逻辑。不要第一反应就加 `suppressHydrationWarning`，它只会让 React 不再警告，节点仍然可能被错误复用。

第三方脚本如果会在 hydration 前修改 DOM，应调整加载顺序，或者给受影响的容器加 `suppressHydrationWarning`。范围要尽可能小，并记录原因，避免以后有人把它当成万能开关。

## 认证数据按请求隔离

SSR 服务器可能同时处理多个用户请求。当前用户不能保存在模块级变量里，否则一个请求的数据会泄漏给另一个请求。认证信息应该从每个请求的 cookie 或 header 读取，放进本次渲染的上下文。

```tsx
import { renderToReadableStream } from "react-dom/server";

export async function renderForRequest(request: Request) {
  const user = await getCurrentUser(request);
  return renderToReadableStream(
    <AuthProvider user={user}>
      <App />
    </AuthProvider>,
  );
}
```

客户端 hydration 时也要拿到同一份用户摘要，否则服务端渲染了登录后的导航，客户端首次渲染却认为未登录，立刻产生不一致。敏感字段只保留展示所需的最小信息，完整会话留在服务端。

SSR 响应如果包含用户数据，缓存层必须按 cookie 或用户区分。把登录后的 HTML 缓存在公共 CDN，下一个访客可能看到别人的任务。不能确定缓存隔离时，宁可让页面按请求渲染。

浏览器扩展和第三方脚本可能在 hydration 前修改 DOM，例如注入翻译、广告或密码管理器图标。排查时用无痕窗口禁用扩展，确认问题是否仍存在。不要把所有第三方修改都归因于 React。

下一章进入 RSC：不是“把组件放到服务端渲染一次”，而是让一部分组件永远留在服务端，只把可交互部分送到浏览器。
