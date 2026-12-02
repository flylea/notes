# React 教程技术规范

本文件规定版本、目录、代码、数据、样式和验收口径。叙事规则以 `WRITING-RULES.md` 为准。

## 1. 版本基线

版本从 `_meta/VERSION-MATRIX.md` 读取。正文不写“最新版”，只写矩阵中的精确版本。

Node.js 使用 26.14.0，pnpm 使用 12.23.0。项目统一使用 pnpm workspace。

## 2. 目录

```text
docs/react/
  README.md
  WRITING-RULES.md
  STYLE-GUIDE.md
  _meta/
  入门篇/
  工程化篇/
  实战篇/
  源码与实验篇/
  assets/
  apps/react_collab/
  apps/react_lab/
  apps/auth_lab/
  packages/react_ui/
  packages/mini_react/
  supabase/
```

章节文件使用 `NN-中文短名.md`。篇章目录只放章节和篇章 README，不放图片或其他资源。

图片按篇章放在与章节目录同级的 `assets/篇章名/ch-NN/`，正文用相对路径 `../assets/篇章名/ch-NN/文件名` 引用。`assets/` 只存图片，不写 Markdown 文件；复用参考图片时保存到 `assets/reference/`，并在 `_meta/images.tsv` 记录出处。

## 3. React

- 使用 React 19.3.1 和 React DOM 19.3.1。
- 新组件使用函数组件。
- 透传 ref 时使用 ref as prop，不使用 `forwardRef`。
- 表单提交优先使用 Actions、`useActionState`、`useFormStatus` 和 `useOptimistic`。
- 事件与 Effect 分离使用 `useEffectEvent`。
- 异步读取 Context 或 Promise 使用 `use`。
- 隐藏和恢复界面使用 `Activity`。
- 页面过渡使用 `ViewTransition`。
- 手动 memo 只在 React Compiler 无法覆盖、外部库要求或 Profiler 证明有收益时出现。

## 4. 状态

| 状态类型 | 方案 |
| --- | --- |
| 服务端数据 | TanStack Query |
| 全局 UI 状态 | Zustand |
| 组件局部状态 | React state |
| 筛选、排序、分页 | URL search params |
| 高频细粒度状态 | `@preact/signals-react`，仅限实验室 |

Zustand store 不复制 TanStack Query 中的服务端数据。

Signals 默认使用 `useSignals()`。`@preact/signals-react-transform` 只允许出现在独立实验配置中，不能与 React Compiler 混在同一 Vite 配置。

## 5. 样式

- 主应用和组件库只使用 Tailwind CSS 4。
- 使用 `@tailwindcss/vite`。
- 设计令牌写在 `@theme`。
- 组件变体使用 `tailwind-variants`。
- 类名合并使用 `tailwind-merge` 和 `clsx`。
- 不创建 CSS Modules、styled-components 或 Emotion 文件。

## 6. 路由和数据

- React Router 8 使用 `createBrowserRouter` 和 data router。
- 路由模块按功能切片。
- Supabase 客户端只使用 publishable key。
- service role key 只允许在本地验证脚本和 CI 安全环境中出现。
- 所有 public 表启用 RLS。
- 私有 helper 放在 `private` schema。
- `SECURITY DEFINER` 函数必须设置 `search_path = ''`。
- 更新策略同时检查 `USING` 和 `WITH CHECK`。
- 前端不读取或暴露 `auth.users` 的敏感字段。

## 7. 数据库

- 主键使用 UUID。
- 时间字段使用 `timestamptz`。
- 枚举使用 PostgreSQL enum。
- 迁移文件放在 `supabase/migrations/`。
- 生成类型放在 `apps/react_collab/src/lib/database.types.ts`。
- 活动日志由触发器追加，客户端不能直接插入。
- 任务排序使用事务 RPC 和 `version` 乐观锁。

## 8. TypeScript

- `strict` 开启。
- 不使用 `any`。
- 不用 `as` 掩盖类型错误。确需使用时写清原因。
- 公共 API 显式声明返回类型。
- 组件 props 使用 `type`，需要扩展原生属性时使用 `ComponentProps`。

## 9. 当前验收口径

当前阶段正文不引入自动化验证工具。界面行为用浏览器操作和截图核对，工程结果用类型检查、构建输出和内容门禁核对。仓库里已有的验证设施不写入章节正文。

每篇结束运行 `pnpm check`、`pnpm typecheck` 和 `pnpm build`。

## 10. 内容门禁

- `check:sources`：来源数量、哈希、重复项、图片清单和覆盖映射。
- `check:chapters`：90 章、4 篇、编号、标题、文件和篇章 README。
- `check:writing`：禁用句式、代码围栏、输出标记和篇幅。
- `check:figures`：图片存在、替代文字、题注和本地路径。
- `check:links`：Markdown 相对链接可解析。
- `check:policy`：禁用依赖、CSS Modules、`forwardRef` 和错误的 Signals 配置。
