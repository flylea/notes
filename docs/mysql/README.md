# MySQL 笔记

独立成书，讲 MySQL 这个数据库本身的实现、运维和排障。SQL 语言本身看 [sql/](../sql/README.md)，这里只做必要复习。

写给会 JS/TS、写过 React、要在项目里真正跑一个 MySQL 的开发者。

## 版本基线

- 当前基线：**MySQL 9.7**。核实方式：`dev.mysql.com/doc/refman/9.7/` 可访问，页面标题为 `MySQL 9.7 Reference Manual`。
- 26.x 创新版的差异单独标注，不混在正文里。
- 默认字符集 `utf8mb4`，默认存储引擎 InnoDB。

## 章节

| 章 | 标题 | 状态 |
| --- | --- | --- |
| 01 | 什么是 MySQL：RDBMS、版本线与适用场景 | 待写 |
| 02 | 安装、连接与字符集（Docker 与安装包两条路） | 待写 |
| 03 | 数据库、表与数据类型（三种关系的 MySQL 落地） | 待写 |
| 04 | CRUD 与 MySQL 方言（含导出导入） | 待写 |
| 05 | 连接、聚合与子查询在 MySQL 里怎么写 | 待写 |
| 06 | 索引与 B+ 树：聚簇、回表、覆盖、最左前缀、索引下推 | 待写 |
| 07 | InnoDB 架构：Buffer Pool、redo、undo、binlog | 待写 |
| 08 | 事务、隔离级别与 MVCC（双连接实测） | 待写 |
| 09 | 锁：记录锁、间隙锁、Next-Key、死锁 | 待写 |
| 10 | EXPLAIN、优化器与慢查询 | 待写 |
| 11 | 账号权限、安全、脱敏与备份恢复 | 待写 |
| 12 | 复制、读写分离与高可用 | 待写 |
| 13 | 分区、分库分表与容量规划 | 待写 |
| 14 | 实战：Docker + Node 连接池 + 与 PG 对照 | 待写 |
| 15 | 生产运维：监控指标、参数、在线 DDL、归档与故障演练 | 待写 |
| 16 | 变更管理：迁移文件、SQL 评审、灰度与回滚 | 待写 |
| 附录 A | 术语表 | 待写 |
| 附录 B | 报错对照 30 条 | 待写 |
| 附录 C | 版本差异与升级检查清单 | 待写 |

## 边界

- 查询怎么写、JOIN 怎么选、索引原理 → [sql/](../sql/README.md)。
- PostgreSQL 的实现与对照 → [postgresql/](../postgresql/README.md)。
- 本书不写：数仓与 OLAP、K8s Operator、云厂商控制台操作、NoSQL、内核源码。

## 来源

MySQL 9.7 官方手册（章级目录 40 条全部进 `coverage.tsv`）、菜鸟教程 MySQL（41 个小节全部进覆盖表）、`jaywcjlove/mysql-tutorial`（结构参考）。默认值、参数、报错文案记录在 `evidence.tsv`。
