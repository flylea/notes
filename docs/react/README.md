# React 19 通关笔记

四个篇章 90 章，覆盖 React 19.3 基础、工程化、Supabase 项目实战、React 源码和 Mini React。起点是“什么是 React”，终点是能读懂渲染链路并实现一个可运行的 Mini 版本。

当前进度：76 章已验收，0 章待验收，0 章草稿，14 章计划中。

## 阅读入口

- [入门篇：从什么是 React 到第一个小项目](入门篇/README.md)（1 到 25 章）
- [工程化篇：现代 React 工程实践](工程化篇/README.md)（26 到 45 章）
- [实战篇：多用户项目协作台](实战篇/README.md)（46 到 67 章）
- [源码与实验篇：React 内部机制与扩展](源码与实验篇/README.md)（68 到 90 章）

## 附录

- 附录 A：hydration、RLS、Realtime、Storage、Vercel 故障索引（计划）
- 附录 B：来源、图片出处、GitHub 提交号与许可证（计划）
- 附录 C：按基础、工程化、面试、源码拆分的阅读路径（计划）
- 附录 D：术语、Hook、组件与 DOM API 索引（计划）

## 技术基线

- React 与 React DOM 19.3.1，Vite 8.4.1，TypeScript 7.0.2。
- 状态管理按职责分层：TanStack Query 管服务端状态，Zustand 管全局客户端状态，React state 管组件局部状态，URL 管筛选和分页，Signals 只用于隔离实验。
- 样式统一使用 Tailwind CSS 4，不写 CSS Modules 或 CSS-in-JS。
- 路由统一从 `react-router` 导入，不安装 `react-router-dom`。
- 所有命令使用 pnpm。

## 规范

- [写作规则](WRITING-RULES.md)
- [技术规范](STYLE-GUIDE.md)
- [版本矩阵](../../scripts/docs/react/VERSION-MATRIX.md)
- [来源审计](../../scripts/docs/react/sources.tsv)
- [来源审计说明](../../scripts/docs/react/source-audit.md)
- [章节计划](../../scripts/docs/react/chapters.tsv)

## 验证

```bash
pnpm install
pnpm docs:react:build
pnpm docs:react:check
pnpm typecheck
pnpm build
```
