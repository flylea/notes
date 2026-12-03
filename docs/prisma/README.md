# Prisma 笔记

> 从 schema 到查询、迁移、性能。目标是能独立设计一套 schema，并看懂 Prisma 生成的 SQL。

## 版本基线
- **Prisma 8（RC）**：`prisma@8.0.0-rc.34` + `@prisma/orm-postgres@8.0.0-rc.24`，两包版本必须配对。
- 现有长文 `prisma-comprehensive-guide.md` 写于 Prisma 7.x，作为查询 API 的参考仍然有效；涉及 8.0 的 contract 语法、`prisma contract emit`、迁移命令时，以本目录后续章节和官方 8.0 文档为准。

## 现有内容
| 文件 | 说明 | 状态 |
| --- | --- | --- |
| [prisma-comprehensive-guide.md](prisma-comprehensive-guide.md) | Prisma 7.x 综合指南：schema、关系、CRUD、分页、性能 | 待按 8.0 校对 |

## 计划章节
按需拆分，优先补齐 8.0 的变化：

1. Prisma 8 的 contract 模型与 `contract emit`
2. schema 设计：一对一、一对多、多对多
3. 迁移工作流：`migration plan` / `migrate` / `db push` 的边界
4. 查询性能：`include` vs `select`、N+1、游标分页
5. 在应用里封装 Prisma Client

## 边界
- SQL 本身怎么写 → [sql/](../sql/README.md)。
- 数据库调优、索引、执行计划 → [postgresql/](../postgresql/README.md)。
