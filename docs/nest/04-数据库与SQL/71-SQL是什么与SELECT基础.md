# 第 71 章 SQL 分类、标识符、结果表与 SELECT 基础

SQL 不是“给数据库的普通函数调用”。
它是一门声明式查询语言：你描述想要的结果，数据库的解析器和优化器决定怎样扫描表、连接索引和执行排序。
学习 SQL 第一步不是背所有关键字，而是分清语句类别、看懂一个查询的形状，并知道 `SELECT` 返回的是一张新的结果表。

本章使用第 70 章创建的 `meeting_app` 数据库。
为了先专注 `SELECT` 的语义，先在当前 psql 会话中创建一张临时练习表并插入几行数据；临时表只在当前会话存在，退出 psql 后自动消失，第 72 章再创建正式的会议室、用户和预订表。

```sql
CREATE TEMP TABLE rooms (
  id BIGINT PRIMARY KEY,
  name TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  status TEXT NOT NULL
);

INSERT INTO rooms (id, name, capacity, status) VALUES
  (1, '青松', 6, 'AVAILABLE'),
  (2, '白桦', 10, 'AVAILABLE'),
  (3, '红枫', 8, 'MAINTENANCE');
```

![SELECT 的逻辑步骤与结果表示意](../assets/18-sql-select.png)

*图 1：先确定数据来源并过滤，再选择列和排序；实际执行顺序由优化器决定，但逻辑语义按 SQL 规则判断。*

## SQL 语句分成哪几类

SQL 按作用常被分为几组，名字不同但关键字要能认出来：

| 分类 | 典型语句 | 作用 |
| --- | --- | --- |
| DDL | `CREATE`、`ALTER`、`DROP`、`TRUNCATE` | 定义或修改表、索引、视图等结构 |
| DML | `INSERT`、`UPDATE`、`DELETE`、`MERGE` | 修改表里的行 |
| DQL / 查询 | `SELECT`、`WITH ... SELECT` | 读取并组合结果表 |
| TCL | `BEGIN`、`COMMIT`、`ROLLBACK`、`SAVEPOINT` | 管理事务边界 |
| DCL | `GRANT`、`REVOKE` | 授予或撤销权限 |

PostgreSQL 还提供大量管理命令和扩展语法。
分类不是考试标签，它帮助你判断一条语句的风险：`SELECT` 通常不改数据，`UPDATE/DELETE` 可能影响多行，`DROP/TRUNCATE` 会破坏结构或数据。
执行任何写语句前，先看 `WHERE`、事务和影响范围。

## PostgreSQL 的标识符和字面量

SQL 中标识符（表名、列名、别名）和字符串字面量是两套语法。
常见规则是：

- 不加双引号的标识符在 PostgreSQL 中会折叠成小写：`Rooms`、`ROOMS` 通常指向同一个 `rooms`；
- 加双引号后大小写和字符完全按写出的形式保存，`"Rooms"` 与 `rooms` 是两个不同的名字；
- SQL 字符串使用单引号，例如 `'AVAILABLE'`，不要用双引号 `"AVAILABLE"`；
- 字符串里的单引号用两个单引号表示：`'O''Reilly'`；
- 注释可以用 `-- 行注释` 或 `/* 块注释 */`。

建议统一使用小写蛇形命名：`room_id`、`start_time`、`created_at`。
这样不用双引号，ORM 生成和手写 SQL 都少一层大小写陷阱。
应用代码里的 TypeScript 字段可以按约定转成 camelCase，数据库列名通过映射保持稳定。

## 一条 SELECT 的逻辑形状

最小查询可以只计算一个值：

```sql
SELECT 1 + 1 AS result;
```

这里 `AS result` 是输出列的别名。
查询真实表时：

```sql
SELECT id, name, capacity
FROM rooms
WHERE status = 'AVAILABLE'
ORDER BY capacity DESC
LIMIT 5;
```

从语义上理解这条语句，可以分成四步：

1. `FROM rooms` 先确定行来源；
2. `WHERE status = 'AVAILABLE'` 按条件过滤行；
3. `SELECT id, name, capacity` 决定结果包含哪些列、顺序和别名；
4. `ORDER BY capacity DESC` 按容量降序排列，`LIMIT 5` 只取前五行。

`SELECT *` 会返回当前表的全部列，临时观察表结构很方便，但业务接口不应长期依赖它。
表结构增加一个大文本字段或敏感字段时，`SELECT *` 会把数据一起带出来，既浪费带宽也扩大泄露面。
明确列清单是查询设计的一部分。

### 结果表不是原表的引用

`SELECT` 通常不修改原表，它产生一张临时的结果表。
给列起别名不会改变表结构，排序也不会改变磁盘里的行顺序。
多次执行相同查询，如果没有稳定的 `ORDER BY`，返回顺序没有保证；分页时尤其不能省略排序键，否则同一页可能重复或遗漏。

`DISTINCT` 可以去重结果列组合：

```sql
SELECT DISTINCT status
FROM rooms
ORDER BY status;
```

去重是对整行选出的列组合做比较，不是“去掉重复的某一列”。
如果 `SELECT id, status` 同时选 ID，每行 ID 都不同，`DISTINCT` 通常不会减少结果。

## WHERE 过滤与表达式

`WHERE` 在分组前逐行判断条件。
常见比较运算符包括 `=`、`<>`、`>`、`>=`、`<`、`<=`；逻辑组合用 `AND`、`OR`、`NOT`。
字符串大小写敏感取决于类型和排序规则，精确匹配使用 `=`，需要模糊搜索时再考虑 `LIKE` 或全文检索。

```sql
SELECT id, name
FROM rooms
WHERE capacity >= 8
  AND status = 'AVAILABLE'
ORDER BY name;
```

`WHERE` 里的条件不能引用 `SELECT` 列表刚起的别名，因为逻辑执行时 `WHERE` 在 `SELECT` 之前完成。
需要按计算结果过滤时，可以重复表达式，或用子查询/CTE 包一层，后面第 77 章会展开。

`ORDER BY` 可以按列名、别名或表达式排序。
PostgreSQL 默认 `ASC` 升序、`DESC` 降序。
涉及 NULL 时排序位置要显式写 `NULLS FIRST` 或 `NULLS LAST`，不要依赖默认值。

## LIMIT、OFFSET 与不确定顺序

`LIMIT 20` 限制最多返回多少行，`OFFSET 40` 跳过前 40 行。
`LIMIT 20 OFFSET 40` 很像传统分页的第 3 页，但它有两个边界：

- 没有 `ORDER BY` 时，数据库可以按任意物理顺序返回，页与页之间可能重复；
- `OFFSET` 很大时仍要先产生并丢弃前面很多行，深分页会变慢。

稳定的列表查询至少写出一个唯一或近似唯一的排序键：

```sql
SELECT id, name, capacity
FROM rooms
WHERE status = 'AVAILABLE'
ORDER BY name ASC, id ASC
LIMIT 20 OFFSET 0;
```

`id` 作为第二排序键，在名称相同的时候保证顺序确定。
分页接口还应校验 `page`、`pageSize` 的范围，防止调用者请求无限大的页。
数据量增长后改用基于排序键的游标分页，第 84 章和第 92 章会继续讲。

## 在 psql 中观察查询

连接练习库：

```bash
psql -h 127.0.0.1 -U app_user -d meeting_app
```

进入 psql 后，`\dt` 查看表，`\d rooms` 查看列、索引和约束。
输入多行 SQL 时，直到分号才会执行；按 `\q` 退出。
查询前不确定结果时，先加 `LIMIT 10` 或用事务包裹写操作，不要把探索性查询直接变成生产更新。

如果执行 `SELECT name FROM room;` 提示 relation “room” does not exist，先检查表名拼写、是否连到了正确数据库和 schema，而不是马上改表。
大小写、字符串引号和 schema 搜索路径都是初学者常见的 SQL 语法问题；错误通常会在解析或执行前被数据库指出。

## SQL 是声明式语言，执行顺序不等于书写顺序

SQL 用来描述“我想要什么结果”，而不是逐行告诉数据库怎样循环。
你写 `SELECT name FROM room WHERE capacity >= 6 ORDER BY capacity DESC`，数据库先解析语法和对象名，再生成逻辑计划，经过重写、代价估算和优化器选择，得到可以执行的物理计划。
理解这条链路，才能明白为什么索引可能命中、为什么同一条 SQL 在不同数据量上性能不同，以及为什么 ORM 生成的 SQL 仍值得查看。

书写顺序是 `SELECT ... FROM ... WHERE ... GROUP BY ... HAVING ... ORDER BY ... LIMIT`，但逻辑处理顺序大致是 `FROM` 和 `JOIN` 找到数据源，`WHERE` 过滤行，`GROUP BY` 分组并计算聚合，`HAVING` 过滤分组，`SELECT` 计算输出列和别名，`DISTINCT` 去重，最后 `ORDER BY` 排序、`LIMIT/OFFSET` 截断。
因此 `WHERE` 不能直接引用 `SELECT` 中刚定义的列别名，`ORDER BY` 可以引用输出别名；对分组后的条件要放在 `HAVING`，对单行条件尽量放在 `WHERE`，减少进入聚合的数据量。

## 表达式、类型转换和空结果

SQL 中的类型很重要：`'8'` 是字符串字面量，`8` 是数字，比较 `capacity >= '8'` 时 PostgreSQL 可能转换类型，但隐式转换并不总是符合预期。
日期和时间优先使用 `timestamptz` 和明确的 ISO 格式，`now()` 返回带时区的事务开始时间，`CURRENT_DATE` 取决于会话时区。
`||` 可以拼接字符串，`+` 在数字上相加，在日期上可能是加天数；不要把用户输入直接拼进表达式，拼接 SQL 会导致注入，参数绑定 `$1` 让值只作为数据传递。

一条查询返回零行是正常结果，不是错误。
应用层要区分“查询成功但没有匹配记录”和“执行失败”，列表接口返回空数组，详情接口根据业务约定返回 404。
`SELECT` 的列顺序、别名和结果类型是 API 合约的一部分，字段改名时要同步更新 DTO 和前端；`SELECT *` 只适合临时探索，生产查询显式列出字段，减少网络传输并让表结构变化可追踪。
`ORDER BY` 不写时结果顺序未定义，即使当前看起来按插入顺序返回，也不能依赖它做分页或业务判断。

## 从一条查询到结果表

`SELECT` 的结果是一张临时结果表，每列有名字和类型。
表达式 `capacity * 2 AS double_capacity` 的结果列不需要来自原表；`CASE WHEN` 可以生成分类列；`COALESCE(remark, '')` 可以把未知值转换成显示值。
结果表的行顺序只有在写了 `ORDER BY` 时才被保证，没有排序时数据库可以因为并行扫描、索引选择或数据页移动返回不同顺序。
分页必须按稳定且唯一的列排序，例如 `ORDER BY start_time, id`，只用非唯一列排序时相同值的行可能在不同页重复或遗漏。

`SELECT DISTINCT` 在所有输出列上做去重，不是只对某一列去重；如果要每个房间只取一行，应使用 `DISTINCT ON (room_id)` 或窗口函数并明确排序，否则选出的其他列来自哪一行没有定义。
`NULL` 在结果表和表达式中仍遵循三值逻辑，`COALESCE`、`NULLIF` 和 `COUNT(col)` 的细节会在第 73 章展开。
`SELECT` 中可以使用子查询作为标量列，但返回多行会报错，性能上也可能对每一行重复执行，复杂统计优先写成 JOIN、CTE 或分组聚合。

## SQL 分类如何落到项目代码

DDL 定义数据库对象，例如 `CREATE TABLE`、`ALTER TABLE`、`CREATE INDEX`；DML 读写数据，例如 `SELECT`、`INSERT`、`UPDATE`、`DELETE`；DCL 管理权限，例如 `GRANT`、`REVOKE`；TCL 管理事务，例如 `BEGIN`、`COMMIT`、`ROLLBACK`、`SAVEPOINT`。
此外还有管理备份、统计信息、会话设置的命令。
分类不是为了背名称，而是让我们看清权限和事务边界：应用账号通常不需要 DDL 权限，结构变更由受控任务执行；DML 放在事务里；权限由 DBA 或部署流程控制。

同一条 SELECT 在不同会话设置下可能返回不同结果：`SET TIME ZONE` 改变时间显示和 `CURRENT_DATE`，`SET search_path` 改变未限定对象解析，`SET statement_timeout` 改变最长执行时间。
应用连接应显式设置时区和超时，不用默认值碰运气；连接池里每个连接使用相同初始化配置，避免同一个 API 在不同连接上看到不同时区。
会话级配置不能代替 SQL 中的显式条件，尤其是跨越夏令时或不同地区用户时，应统一存储 UTC 时刻、在展示层按用户时区转换。

## 参数绑定、执行计划和 SQL 安全

参数化查询的第一个价值是安全：`SELECT ... WHERE id = $1` 的值永远不会被当作 SQL 语法解析，不需要手工转义单引号。
第二个价值是计划复用和正确类型推断，PostgreSQL 会知道 `$1` 是整数还是文本，避免把用户输入隐式转换成意外类型。
`LIKE` 查询需要转义 `%` 和 `_` 通配符，同时限制搜索词长度；模糊搜索大量数据时索引策略与普通等值查询不同，不能随意在列上套函数导致索引失效。

预处理语句并不保证查询一定更快。
第一次准备有解析和计划开销，简单查询执行一次可能不如直接执行；连接池中每个连接维护自己的 prepared statement，语句名称冲突或大量不同动态 SQL 会占用内存。
应用层应根据访问模式决定是否复用语句，并观察 `pg_prepared_statements` 或 ORM 的日志。
数据库权限同样重要：应用账号只能访问自己的 schema 和必要对象，即使出现漏检的注入点，也降低能改动结构和读取其他数据库的风险。

## 先建立可重复的练习表

后面的例子都基于同一小份会议室数据。

连接数据库：

```bash
docker exec -it nest-pg psql -U app_user -d meeting_app
```

确认模式：

```sql
SET search_path TO booking, public;
SELECT current_schema();
```

创建临时练习表：

```sql
CREATE TABLE IF NOT EXISTS demo_rooms (
  id integer PRIMARY KEY,
  name text NOT NULL,
  capacity integer NOT NULL,
  location text NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
```

`IF NOT EXISTS` 让重复执行不因表已存在失败。

它不会修改已经存在的表结构。

写入数据：

```sql
INSERT INTO demo_rooms
  (id, name, capacity, location, status)
VALUES
  (1, '青松厅', 8, '三层东侧', 'AVAILABLE'),
  (2, '海风厅', 12, '五层南侧', 'AVAILABLE'),
  (3, '星光厅', 6, '三层西侧', 'MAINTENANCE'),
  (4, '远山厅', 20, '一层大厅', 'AVAILABLE')
ON CONFLICT (id) DO NOTHING;
```

查询全部行：

```sql
SELECT id, name, capacity, status
FROM demo_rooms;
```

没有 `ORDER BY` 时，结果顺序不受保证。

需要稳定列表时加排序：

```sql
SELECT id, name, capacity, status
FROM demo_rooms
ORDER BY name ASC;
```

## 选择列并起别名

接口需要字段名稳定：

```sql
SELECT
  id,
  name AS room_name,
  capacity AS seat_count,
  status
FROM demo_rooms;
```

`AS` 只改变结果列名，不改变表结构。

别名包含空格或大小写时要用双引号：

```sql
SELECT name AS "roomName" FROM demo_rooms;
```

PostgreSQL 未加双引号的标识符会折叠成小写。

`roomName` 不加引号会变成 `roomname`。

不要依赖数据库自动折叠标识符。

API JSON 的字段名由应用映射决定，不必直接照搬表的列名。

## WHERE 的常见判断

等于与不等：

```sql
SELECT name
FROM demo_rooms
WHERE status = 'AVAILABLE'
  AND capacity >= 8;
```

区间：

```sql
SELECT name, capacity
FROM demo_rooms
WHERE capacity BETWEEN 8 AND 20;
```

`BETWEEN` 对边界值包含。

日期区间更推荐使用半开区间：

```sql
WHERE created_at >= '2026-12-25'
  AND created_at < '2026-12-26'
```

这样不会遗漏当天最后一毫秒，也不会因精度重复包含边界。

集合：

```sql
SELECT name, status
FROM demo_rooms
WHERE status IN ('AVAILABLE', 'MAINTENANCE');
```

文本模式：

```sql
SELECT name
FROM demo_rooms
WHERE name LIKE '%厅%';
```

`LIKE` 区分大小写与否取决于数据库区域设置和运算符。

PostgreSQL 常用 `ILIKE` 做不区分大小写匹配。

`%` 匹配任意长度，`_` 匹配单个字符。

用户输入里的 `%` 和 `_` 如果想按普通字符匹配，需要转义。

## DISTINCT 与结果去重

查询所有状态：

```sql
SELECT DISTINCT status
FROM demo_rooms
ORDER BY status;
```

`DISTINCT` 作用在整个选择列表上。

不是对某一列去重后再随便选其他列。

如果业务要“每个位置取一个房间”，需要窗口函数或分组规则。

`DISTINCT` 不是解决 JOIN 重复行的手段。

连接写错产生重复时，先检查连接键和关系基数。

## ORDER BY 和 NULL 的位置

按容量降序：

```sql
SELECT name, capacity
FROM demo_rooms
ORDER BY capacity DESC, name ASC;
```

容量相同时再用名称决定顺序。

不写第二排序键时，相同容量之间的顺序不稳定。

分页结果必须在排序中包含唯一列。

否则两条同容量记录可能在不同页重复或遗漏。

PostgreSQL 中 `ORDER BY ... ASC` 默认把 `NULL` 放在最后。

`DESC` 默认把 `NULL` 放在前面。

可以显式写：

```sql
ORDER BY capacity DESC NULLS LAST, id ASC;
```

业务可空列排序时应明确 NULL 位置。

## LIMIT 和 OFFSET

只取前 10 条：

```sql
SELECT id, name, capacity
FROM demo_rooms
ORDER BY id
LIMIT 10;
```

跳过前 20 条再取 10 条：

```sql
SELECT id, name, capacity
FROM demo_rooms
ORDER BY id
LIMIT 10 OFFSET 20;
```

分页参数需要边界：

- `LIMIT` 不能为负；
- 最大值限制防止一次取出过多；
- `OFFSET` 越大，数据库仍需扫描并跳过前面的行。

深分页常用“上一页最后一行”作为游标：

```sql
SELECT id, name
FROM demo_rooms
WHERE id > 100
ORDER BY id
LIMIT 20;
```

这要求排序键稳定且接口支持游标。

页码分页适合管理后台的小到中等数据量。

## 表达式会生成新的结果列

计算剩余容量：

```sql
SELECT
  name,
  capacity,
  capacity - 2 AS usable_capacity
FROM demo_rooms
WHERE capacity > 2;
```

拼接文本：

```sql
SELECT
  name || ' · ' || location AS room_label
FROM demo_rooms;
```

`||` 的任何一侧为 NULL 时，结果通常是 NULL。

需要拼接可空值时用 `concat()` 或 `COALESCE()`。

表达式别名可以在 `ORDER BY` 中使用：

```sql
SELECT name, capacity * 2 AS double_capacity
FROM demo_rooms
ORDER BY double_capacity DESC;
```

大多数数据库不允许在同一个 `WHERE` 中引用 SELECT 列表别名。

过滤条件通常要重复表达式或使用子查询。

## 一条查询的书写顺序

完整顺序：

```text
SELECT
FROM
JOIN
WHERE
GROUP BY
HAVING
ORDER BY
LIMIT / OFFSET
```

书写顺序不等于执行顺序。

逻辑理解顺序：

```text
FROM/JOIN 得到行
WHERE 按行筛选
GROUP BY 分组
HAVING 筛组
SELECT 计算输出列
DISTINCT 去重
ORDER BY 排序
LIMIT/OFFSET 截取
```

优化器还会重排连接和过滤。

索引按查询条件选择。

理解逻辑顺序能解释为什么 `WHERE` 不能直接引用 SELECT 别名。

## 参数绑定与拼接

错误写法：

```ts
const sql = `SELECT * FROM demo_rooms WHERE name = '${name}'`;
```

名称一旦包含引号或 SQL 片段，就能改变整条查询。

即使输入来自已验证用户，也不能把拼接当成安全边界。

参数化查询：

```sql
SELECT id, name, capacity
FROM demo_rooms
WHERE status = $1
  AND capacity >= $2
ORDER BY name
LIMIT $3;
```

参数值单独传输。

数据库先解析语句结构，再绑定值。

表名、列名、排序方向通常不能直接参数化。

它们必须从应用内固定白名单选择：

```ts
const sortable = new Set(['name', 'capacity', 'created_at']);
if (!sortable.has(sort)) {
  throw new BadRequestException('不支持的排序字段');
}
```

不要允许客户端原样把任意字符串拼成 `ORDER BY`。

## 在 psql 中分步观察

先看表：

```text
\d demo_rooms
```

再写一个最小 SELECT：

```sql
SELECT id, name, capacity
FROM demo_rooms;
```

加入 WHERE：

```sql
SELECT id, name, capacity
FROM demo_rooms
WHERE status = 'AVAILABLE';
```

加入 ORDER：

```sql
SELECT id, name, capacity
FROM demo_rooms
WHERE status = 'AVAILABLE'
ORDER BY capacity DESC;
```

最后分页：

```sql
SELECT id, name, capacity
FROM demo_rooms
WHERE status = 'AVAILABLE'
ORDER BY capacity DESC, id ASC
LIMIT 2 OFFSET 0;
```

每次只增加一个子句。

每次只改一条条件。

这样比一次写一百行 SQL 后看不到结果更容易定位。

![SELECT 从 FROM 候选行出发，经 WHERE、SELECT 和 ORDER 形成最终结果表](../assets/18-sql-select.png)

*图 03.27-2：逻辑执行顺序中 FROM 先给出数据来源；WHERE 过滤行，SELECT 决定列，ORDER/LIMIT 决定最终展示顺序与数量。*

## 在 NestJS 项目中放哪一层

单条 SELECT 适合放在数据访问层或 Service 的查询方法中。

Controller 不接收拼接好的 SQL 字符串。

接口分页参数先由 Schema 转成受控整数。

Service 再把值作为参数交给数据库驱动。

返回结果映射成明确字段，不直接透传所有列。

![查询结果最终要通过应用服务映射为 API 数据](../assets/31-system-architecture.png)

*图 03.27-3：SQL 在 PostgreSQL 中执行，结果返回 NestJS 数据访问层；HTTP 字段和数据库列不必一一同名。*

这样测试查询时能只看 SQL 和绑定参数，检查接口时再看字段转换。

## 本章小结

SQL 按 DDL、DML、SELECT、事务和权限控制等类别组织；PostgreSQL 中不加双引号的标识符会折叠为小写，字符串必须使用单引号。
`SELECT` 从 `FROM` 选择行来源，经 `WHERE` 过滤、列选择、排序和数量限制生成结果表。
没有稳定 `ORDER BY` 就不能保证顺序，深分页要谨慎使用 `OFFSET`，并在写操作前先确认影响范围。

## 参考链接

- [PostgreSQL 17：SELECT](https://www.postgresql.org/docs/17/sql-select.html)
- [PostgreSQL 17：SQL Syntax](https://www.postgresql.org/docs/17/sql-syntax.html)
- [PostgreSQL 17：Queries](https://www.postgresql.org/docs/17/queries.html)
- [菜鸟教程：SQL SELECT](https://www.runoob.com/sql/sql-select.html)
- [菜鸟教程：SQL 教程](https://www.runoob.com/sql/sql-tutorial.html)

---

← [第 70 章 用 Docker 启动 PostgreSQL 17，连接 psql，创建角色、数据库和模式](70-用Docker运行PostgreSQL17.md) · [返回教程目录](../README.md) · [第 72 章 数据类型、默认值、建表、约束与外键删除行为](72-数据类型建表与约束.md) →
