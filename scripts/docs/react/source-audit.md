# React 教程来源审计

审计日期：2026-12-02。审计对象是两套本地掘金材料、React 官方文档、20 个 GitHub 仓库和 React 19.3.1 固定标签。审计过程没有按目录抽样，所有文件都进入哈希、计数、解析或树枚举。

## 掘金材料

| 项目 | 数量 |
| --- | --- |
| 原始 Markdown | 141 篇 |
| 按 SHA-256 去重 | 138 篇 |
| 重复文件 | 3 组 |
| 总行数 | 67,823 行 |
| 总字节 | 2,511,097 字节 |
| 代码围栏 | 3,802 个 |
| 图片引用 | 3,397 条 |
| 唯一图片目标 | 3,229 条 |
| HTTP 可访问图片 | 3,228 条 |
| 不可访问图片 | 1 条，私有链接返回 403 |
| 有尺寸元数据的图片 | 2,630 条 |
| 无尺寸元数据的图片 | 599 条 |
| 图片声明体积 | 762,615,241 字节，约 763 MB |

逐文件行数、字节数和代码围栏数记录在 `_meta/audit/per-file.tsv`。逐文件哈希记录在 `_meta/audit/reference-sha.tsv`。图片逐条状态记录在 `_meta/images.tsv`。

两套材料按原文件名保留主题顺序。`React 通关秘籍`覆盖基础、组件实战、工程化、Playground 和低代码；`React 进阶实践指南`覆盖 Hooks 实践、性能优化和 React 源码。旧 API 只作为来源审计记录，正文统一改写为 React 19.3 写法。

## React 官方文档

| 项目 | 数量 |
| --- | --- |
| 抓取页面 | 181 页 |
| 总字节 | 3,169,442 字节 |
| 许可 | CC-BY-4.0 |

页面路径和标题记录在 `_meta/audit/official-doc-titles.tsv`。正文引用时使用 `https://react.dev/` 下的对应路径，官方文档优先于 GitHub 教程和掘金材料。

## GitHub 仓库

| 项目 | 数量 |
| --- | --- |
| 仓库 | 20 个 |
| Markdown 文件 | 8,441 个 |
| Markdown 行数 | 1,113,539 行 |
| Markdown 字节 | 45,537,558 字节 |

仓库、固定 commit、Markdown 文件数和许可证记录在 `_meta/audit/repo-doc-stats.tsv` 与 `_meta/sources.tsv`。大型仓库不逐行阅读全部源码，源码章节按 React 固定标签检查相关包和调用链。

许可证需要单独注意：

- `awesome-react`、`30-Days-Of-React`、`big-react` 未找到许可证文件。
- `kentcdodds/react-fundamentals` 和 `kentcdodds/advanced-react-patterns` 是私人非商业许可。
- `react.dev` 使用 CC-BY-4.0，`supabase/supabase` 使用 Apache-2.0。
- 其余仓库以 MIT 为主，具体行记录在 `_meta/sources.tsv`。

## React 源码

| 项目 | 值 |
| --- | --- |
| 标签 | `v19.3.1` |
| Commit | `61aa00df822d0eb76d0362eb8b6fdd3527693efe` |
| 源文件数 | 7,222 |

源码章节固定读取这个标签，不使用 `main` 分支的漂移代码。Mini React 的实现是教学代码，不声称与真实 React 等价。

## 覆盖规则

`_meta/coverage.tsv` 把每个来源映射到至少一章，并保证 90 章都有来源。映射依据是文件标题、正文关键词、官方文档路径和仓库主题。一个来源可以支撑多章，但正文不能整段照搬。

覆盖优先级：

1. React 19.3 官方文档。
2. React GitHub 固定标签。
3. 维护中的 GitHub 教程。
4. 两套掘金材料。

图片默认不直接热链。需要复用时先下载到 `assets/reference/`，再在 `_meta/images.tsv` 写入本地路径和来源。
