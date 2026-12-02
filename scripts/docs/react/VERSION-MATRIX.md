# 版本矩阵

基线日期：2026-12-02。

| 组件 | 版本 | 用途 |
| --- | --- | --- |
| Node.js | 26.14.0 | 本地和 CI |
| pnpm | 12.23.0 | workspace 和锁文件 |
| React | 19.3.1 | 运行时 |
| React DOM | 19.3.1 | Web 渲染 |
| Vite | 8.4.1 | 构建 |
| @vitejs/plugin-react | 6.3.0 | React 转换 |
| TypeScript | 7.0.2 | 类型检查 |
| React Router | 8.5.3 | 路由 |
| @tanstack/react-query | 5.108.4 | 服务端状态 |
| Zustand | 5.1.0 | 全局客户端状态 |
| @preact/signals-react | 3.12.0 | 细粒度实验 |
| @preact/signals-react-transform | 0.8.3 | 隔离实验转换 |
| babel-plugin-react-compiler | 1.0.0 | React Compiler |
| @rolldown/plugin-babel | 0.3.2 | Babel 桥接 |
| @babel/core | 8.1.4 | Babel |
| Tailwind CSS | 4.3.5 | 样式 |
| @tailwindcss/vite | 4.3.5 | Tailwind Vite 插件 |
| tailwind-variants | 4.1.0 | 组件变体 |
| tailwind-merge | 3.7.3 | 类名合并 |
| clsx | 2.1.1 | 条件类名 |
| Next.js | 16.4.6 | RSC 衔接 |
| @supabase/supabase-js | 2.120.0 | Supabase 客户端 |
| @supabase/ssr | 0.12.7 | 服务端认证 |
| Better Auth | 1.7.29 | 认证变体 |
| @better-auth/oauth-provider | 1.7.29 | OIDC Provider |
| Vitest | 5.1.2 | 单元测试 |
| @testing-library/react | 16.3.3 | 组件测试 |
| MSW | 3.0.8 | 网络模拟 |
| @playwright/test | 1.65.2 | E2E |
| Storybook | 11.0.0 | 组件文档 |
| Motion | 14.14.0 | 动画 |
| @react-three/fiber | 9.8.2 | React 3D |
| three | 0.187.0 | 3D 运行时 |
| @xyflow/react | 13.0.3 | 节点编辑器 |
| @dnd-kit/core | 6.3.1 | 拖拽 |
| @dnd-kit/sortable | 10.0.0 | 排序 |
| @tanstack/react-virtual | 3.14.31 | 虚拟列表 |
| recharts | 3.11.3 | 图表 |
| @monaco-editor/react | 4.7.0 | 代码编辑器 |
| @babel/standalone | 8.1.4 | Playground 编译 |
| react-hook-form | 7.92.0 | 表单 |
| zod | 4.6.7 | 校验 |

## 规则

- `react-router-dom` 不安装，统一使用 `react-router`。
- 名为 `react-compiler` 的 npm 包不是 React Compiler，禁止安装。
- 依赖升级先改本文件，再更新锁文件并重跑门禁。
- 未列入本文件的运行时依赖不得进入主项目。
