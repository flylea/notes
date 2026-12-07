# 06.11 为什么这套教程只用 PostgreSQL

数据库只选一个，学习路线会短很多。

这套教程后面的 SQL、Prisma、Drizzle 和部署，都围绕 PostgreSQL 17。

这一节说明为什么选它，以及后面会用到哪些能力。

![](./assets/0611-1-one-database.svg)

## 一个主库，减少来回切换

MySQL、PostgreSQL、SQLite 都能存关系数据。

入门阶段同时学两套，语法、类型、事务和运维都会分叉。

这套教程的主线是会议室预订系统。

只需要一个能写 SQL、能跑事务、能和 Nest 集成的数据库。

PostgreSQL 满足这三件事。

所以后面不再展开 MySQL 的写法。

这不是说 MySQL 不能用。

团队已经有成熟的 MySQL 运维体系，继续用 MySQL 完全合理。

这套教程只是不把两条线混在一起。

## 类型更严格，错误更早出现

PostgreSQL 不会把字符串偷偷转成数字。

```sql
SELECT '1' = 1;
```

这段 SQL 会直接触发类型错误。

【预期输出】

```text
ERROR: operator does not exist: text = integer
```

这个报错会逼着应用把类型写对。

前端传来的 `"1"` 要先转成数字，再查数据库。

问题在接口层暴露，不会等到报表统计时才发现。

布尔值也有独立类型：

```sql
CREATE TABLE rooms (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true
);
```

这段建表语句里，`boolean` 只接受 `true`、`false` 和 `NULL`。

不需要用 `0` 和 `1` 模拟。

## 后面会用到的几个能力

**JSONB**

会议室有一些不固定的配置，比如设备列表。

放进 `jsonb` 字段，可以按内部键查询，也可以建 GIN 索引。

**数组**

标签、角色这类小列表，可以直接存成数组。

不急着拆成关联表时，数组够用。

**窗口函数**

统计每个会议室的使用次数和排名时，窗口函数可以少写一层子查询。

**CTE**

复杂查询可以拆成几个命名步骤，读起来比嵌套子查询清楚。

**扩展**

地理位置、模糊匹配、向量检索，都有成熟扩展。

后面的项目不一定全用上。

需要时不用换数据库。

## 自增 id 怎么写

PostgreSQL 现在推荐 `identity`：

```sql
CREATE TABLE users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL UNIQUE
);
```

这段建表语句让数据库负责生成递增 id。

应用不需要查最大值再加一。

这和后面 Prisma 的 `autoincrement()` 是同一类能力。

## 事务怎么写

预订会议室要同时写预订记录和占用时间段。

两步必须一起成功。

```sql
BEGIN;

INSERT INTO bookings (id, room_id, start_at, end_at)
VALUES ('bk_01', 'room_01', '2026-12-08 09:00', '2026-12-08 10:00');

INSERT INTO room_usage (booking_id, room_id)
VALUES ('bk_01', 'room_01');

COMMIT;
```

这段事务里，中间任何一步失败都执行 `ROLLBACK`。

PostgreSQL 默认隔离级别是 `READ COMMITTED`。

遇到同一间会议室的并发预订，还要加行锁或唯一约束。

这部分放到事务和 Prisma 章节展开。

## 前端需要关心什么

前端不需要知道数据库品牌。

前端需要知道接口契约：

- 字段类型
- 空值怎么表示
- 时间用什么格式
- 错误码是什么

数据库换了，接口契约不能跟着变。

这也是这套教程把 DTO 和数据库实体分开的原因。

## 你现在能做什么

你知道这套教程为什么只选 PostgreSQL，也知道后面会用到 JSONB、数组、窗口函数和事务。

下一节用 Prisma 8 连上 PostgreSQL，跑通第一张表。

## 参考链接

- [PostgreSQL 数据类型](https://www.postgresql.org/docs/17/datatype.html)：类型和取值范围。
- [PostgreSQL JSONB](https://www.postgresql.org/docs/17/datatype-json.html)：JSON 与 JSONB 的差异。
- [PostgreSQL 事务隔离](https://www.postgresql.org/docs/17/transaction-iso.html)：隔离级别和并发行为。

<!-- chapter-nav:start -->
---

← [06.10 数据库选型：为什么公司里选择 PostgreSQL 作为主库](./057-数据库选型.md) · [返回教程目录](./README.md) · [07.01 Prisma 8 的最小工作流](./059-快速掌握Prisma8.md) →
<!-- chapter-nav:end -->
