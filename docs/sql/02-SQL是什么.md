# 第一条 SQL：语法、查询与增删改

上一章跑了一条查询。这一章把一条 SQL 拆开，看看它由哪些部分组成，再走一遍查询、建表、插入、修改和删除。

进入练习工程：

```bash
cd apps/sql_lab
pnpm shell
```

先查价格最高的 3 个商品：

```sql
SELECT name, price_cents
FROM products
ORDER BY price_cents DESC
LIMIT 3;
```

```text
name        | price_cents
------------+------------
升降桌      | 189900
27 寸显示器 | 159900
人体工学椅  | 129900
(3 rows)
```

这条语句和 [W3Schools 的 SQL 教程](https://www.w3schools.com/sql/) 的入门顺序一样：先认语法，再学 `SELECT`、`WHERE`、`ORDER BY`，最后学改数据。[菜鸟教程的 SQL 语法页](https://www.runoob.com/sql/sql-syntax.html) 也把关键字、字符串和注释放在最前面。顺序不是随便定的，它对应你读一条 SQL 时的注意力。

## 一条 SQL 由哪几块组成

把上面的查询拆开，能看到六块信息。

![一条 SQL 的关键字、列、表、条件和排序子句](assets/02-1-statement-anatomy.svg)

> **图 02-1** `SELECT` 说明要查，`name, price_cents` 说明要哪些列，`FROM` 说明从哪张表取，后面的子句继续补充条件。

- `SELECT` 是关键字，告诉数据库要做什么。
- `name, price_cents` 是列名，说明结果里要哪些字段。
- `FROM products` 说明数据来自 `products` 表。
- `ORDER BY price_cents DESC` 是排序子句。
- `LIMIT 3` 是截断子句。
- 最后的分号表示一条语句结束。

可以把 SQL 想成点菜。你说要一份宫保鸡丁，不要香菜，微辣，这是描述结果；厨房先切鸡丁还是先热锅，你不用管。

这个类比的边界是：厨房不会因为两个人同时点同一道菜就自动合并，数据库会处理并发；厨房也不会在做到一半停电后保证菜还能恢复，数据库会用日志和事务处理这些情况。点菜帮你理解“描述结果”，不理解“并发和恢复”。

SQL 关键字不区分大小写。下面这段和上面的查询等价：

```sql
-- 关键字小写也能跑
select name, price_cents
from products
order by price_cents desc
limit 3;
```

习惯上把关键字写成大写，列名和表名写成小写。这样一眼能看出哪些是语法，哪些是你自己的名字。

注释有两种。`--` 后面的内容到行尾都忽略，`/* ... */` 可以包住多行。注释只给人看，数据库执行时会跳过。

### 关键字、标识符和字符串

关键字是 SQL 自己的词，比如 `SELECT`、`FROM`、`WHERE`。标识符是你起的名字，比如表名 `products`、列名 `price_cents`。关键字不区分大小写，`select` 和 `SELECT` 一样。标识符的大小写规则各产品不同，统一用小写最省事。

字符串要用单引号包起来，`'外设'` 是字符串。双引号在标准 SQL 里用来包标识符，比如 `"products"`；MySQL 默认把双引号当字符串，PostgreSQL 当标识符。写字符串时坚持用单引号，换数据库时不容易踩坑。

SQL 对空格和换行不敏感。一条语句可以写在一行，也可以拆成多行。拆行时把每个子句放在单独一行，读起来更清楚。分号表示语句结束，交互式终端靠它判断你什么时候输入完了。

写 SQL 时，先写 `FROM` 还是先写 `SELECT` 不影响结果，但影响你检查语句的顺序。习惯上先想清楚要查哪张表，再想过滤条件，最后想返回哪些列。看别人写的 SQL 时，也按这个顺序拆，比从 `SELECT` 开始读更容易理解。

## SELECT：先决定要哪些列

`SELECT` 后面写你要的列。可以写一列，也可以写多列，列的顺序就是结果里的顺序。

```sql
SELECT name, category, price_cents
FROM products
WHERE category = '外设';

SELECT DISTINCT city
FROM customers
ORDER BY city;

SELECT name AS 商品, price_cents / 100.0 AS 价格元
FROM products
WHERE category = '外设'
ORDER BY price_cents DESC
LIMIT 3;
```

```text
name        | category | price_cents
------------+----------+------------
27 寸显示器 | 外设     | 159900
机械键盘    | 外设     | 39900
显示器支架  | 外设     | 15900
无线鼠标    | 外设     | 12900
笔记本支架  | 外设     | 6900
(5 rows)

city
-----
上海
北京
厦门
杭州
深圳
福州
(6 rows)

商品        | 价格元
------------+-------
27 寸显示器 | 1599
机械键盘    | 399
显示器支架  | 159
(3 rows)
```

`DISTINCT` 去掉重复值。`customers` 有 12 行，城市只有 6 个，`SELECT DISTINCT city` 返回 6 行。

`AS` 给列起别名。别名只影响结果里的表头，不改变表结构。演示库把金额存成“分”，除以 `100.0` 只是方便看，真实业务里不要在查询里随便改金额精度。

### SELECT * 和别名的边界

`SELECT *` 会把表里的列全部返回。练习时省事，接口里不要这么写。表新增一列，返回体就多一个字段；删除一列，调用方可能直接报错。把需要的列写出来，接口契约才稳定。

别名只在结果里有意义。`ORDER BY` 可以用 `SELECT` 里起的别名，`WHERE` 不行，因为过滤发生在别名产生之前。不同数据库对 `GROUP BY`、`HAVING` 里的别名宽容程度也不一样，跨库时直接写完整表达式更稳。

只查需要的列还能少传数据。数据库把结果从服务端发到客户端，列越多、行越多，网络开销越大。列表页只显示名字和价格，就不要把描述、图片地址一起查出来。

列名尽量用英文小写和下划线，比如 `price_cents`、`created_at`。中文别名可以出现在结果里，但不要拿来当真实列名。换一个数据库、换一个客户端，中文标识符的兼容性会让你多花时间。

## WHERE：只保留符合条件的行

`WHERE` 决定哪些行进入结果。它写在 `FROM` 后面，后面可以跟比较、逻辑和模糊匹配。

```sql
SELECT name, price_cents
FROM products
WHERE price_cents >= 100000
  AND category = '家具'
ORDER BY price_cents DESC;

SELECT name, price_cents
FROM products
WHERE name LIKE '机械%';
```

```text
name       | price_cents
-----------+------------
升降桌     | 189900
人体工学椅 | 129900
(2 rows)

name     | price_cents
---------+------------
机械键盘 | 39900
(1 row)
```

常用的比较符有 `=`、`<>`、`>`、`<`、`>=`、`<=`。`<>` 和 `!=` 都表示不等于。多个条件用 `AND`、`OR` 连接，必要时加括号。`LIKE` 配合 `%` 做模糊匹配，`%` 代表任意多个字符。

`WHERE` 里不能引用 `SELECT` 里刚起的别名。SQL 的书写顺序和执行顺序不一样，别名在过滤之后才产生。第 05 章会把这件事讲透。

空值要单独处理。`NULL` 表示“不知道”或“没有值”，不能用 `= NULL` 判断，要写 `IS NULL`。第 06 章会用数据演示三值逻辑。

### AND、OR 和括号

`AND` 的优先级比 `OR` 高。下面这个条件：

`WHERE category = '外设' OR category = '家具' AND price_cents > 100000`

会先算 `category = '家具' AND price_cents > 100000`，再和前面的外设条件做 `OR`。结果里会包含所有外设，哪怕价格很低。想表达“外设或家具，并且价格超过 100000”，要加括号：

`WHERE (category = '外设' OR category = '家具') AND price_cents > 100000`

条件一多就加括号。别让读代码的人靠优先级表猜你的意思。`IN` 可以简化多个 `OR`，`BETWEEN` 可以简化闭区间，但它们的边界行为各产品基本一致，写之前确认包含不包含端点。

`LIKE` 里的 `%` 放在开头和放在结尾，代价不一样。`'机械%'` 可以从头开始比，`'%键盘'` 要从每个字符串的中间找，数据量大时更慢。能用前缀匹配就不要用前后都带 `%` 的写法。

## ORDER BY 和 LIMIT：让结果稳定

不写 `ORDER BY`，数据库返回的顺序没有保证。今天看着是按 `id` 排的，明天换了执行方式就可能变。分页尤其要注意，没有排序的 `LIMIT` 可能重复或漏行。

```sql
SELECT name, price_cents
FROM products
ORDER BY price_cents DESC, id ASC
LIMIT 3 OFFSET 3;
```

```text
name       | price_cents
-----------+------------
文件柜     | 89900
机械键盘   | 39900
显示器支架 | 15900
(3 rows)
```

`ORDER BY` 默认升序，写 `ASC` 也一样；`DESC` 是降序。多个排序键用逗号隔开，前一个相同时再看后一个。上面的查询先按价格降序，价格相同再按 `id` 升序，结果才稳定。

`LIMIT 3` 取前 3 行，`OFFSET 3` 跳过前 3 行。`LIMIT 3 OFFSET 3` 取第 4 到第 6 行。偏移量很大时，数据库要先数过前面的行，速度会慢，第 06 章会讲替代写法。

### 排序键要能区分每一行

如果两个商品价格相同，只写 `ORDER BY price_cents DESC`，谁排在前面没有保证。今天查出来是 A 在前，明天可能是 B 在前。分页时这会变成重复或漏行。

解决办法是补一个唯一的排序键。`ORDER BY price_cents DESC, id ASC` 里，价格相同时按 `id` 排，顺序就稳定了。时间字段也常这样用：`ORDER BY created_at DESC, id DESC`。

`LIMIT` 只限制返回多少行，不改变排序。先排序再截断，和先截断再排序，结果完全不同。写分页查询时，把 `ORDER BY` 和 `LIMIT` 当成一组，不要只写一半。

分页还要定好每页条数。`LIMIT 20 OFFSET 40` 是第 3 页，每页 20 条。页数很大时，`OFFSET` 会越来越慢，后台管理系统可以限制最大页数，面向用户的列表更适合用“从上一页最后一条之后继续查”的方式。

页码从 0 还是从 1 开始，也要和前端约定清楚。接口文档写明白，能省掉很多“第一页重复了”的 bug。

## CREATE TABLE：先有一张表

查询要有表。建表用 `CREATE TABLE`，它是 DDL，负责定义结构，不负责装数据。

```sql
CREATE TABLE practice_notes (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0
);
```

`id INTEGER PRIMARY KEY` 定义主键。`title TEXT NOT NULL` 表示标题必须有值。`done INTEGER NOT NULL DEFAULT 0` 表示完成状态默认是 0，插入时可以不写这一列。

SQLite 的类型比较宽松，`INTEGER`、`TEXT` 是常用的两种。MySQL 和 PostgreSQL 对类型和长度更严格，建表时要多想一步。第 04 章会专门讲类型、约束和字符集。

建表语句执行成功后，表里还没有数据。用 `\d practice_notes` 可以看结构，用 `SELECT` 可以确认它是空的。

### 类型和约束在管什么

类型决定这一列能存什么。`INTEGER` 存整数，`TEXT` 存文本，金额、日期、布尔值通常有更专门的类型。SQLite 的类型比较宽松，`TEXT` 列也能塞进数字；MySQL 和 PostgreSQL 的检查更严格，很多类型不匹配会直接报错，或者按自己的规则转换，不能像 SQLite 那样随便塞。

约束决定这一列能不能为空、能不能重复、值在不在范围内。`NOT NULL` 禁止空值，`UNIQUE` 禁止重复，`CHECK` 限制取值范围，`DEFAULT` 提供默认值，`PRIMARY KEY` 同时要求唯一和非空，`FOREIGN KEY` 要求值在另一张表里存在。

约束不是装饰。前端可以绕过校验直接调接口，接口也可能有 bug，数据库约束是最后一道门。第 04 章会把类型、约束和字符集展开，这里先知道它们写在建表语句里。

建表时先定三件事：这一列能不能为空，值会不会重复，需不需要默认值。这三个决定直接对应 `NOT NULL`、`UNIQUE`、`DEFAULT`。约束加上去以后，写入失败会比脏数据更容易发现。

## INSERT：写入两行

`INSERT` 负责插入数据。列名写清楚，值的顺序和列名对应。

```sql
INSERT INTO practice_notes (id, title) VALUES
  (1, '跑通第一条 SQL'),
  (2, '练习 WHERE');

SELECT id, title, done
FROM practice_notes
ORDER BY id;
```

```text
影响 2 行

id | title          | done
---+----------------+-----
1  | 跑通第一条 SQL | 0
2  | 练习 WHERE     | 0
(2 rows)
```

插入时没有写 `done`，数据库用了默认值 0。如果一列既没有默认值又不能为空，插入时就必须给它一个值，否则整条语句失败。

插入时省略一列和显式写 `NULL` 是两回事。省略时数据库套用默认值，没有默认值又要求非空就报错；显式写 `NULL` 则需要这一列允许为空。`DEFAULT` 只在“完全没提这一列”时生效，写成 `NULL` 不会触发默认值。

一次插入多行时，值用逗号隔开。数据量大时不要拼一条超长的 `INSERT`，分批写入更稳，也更容易定位失败的那一批。

### 插入时的常见错误

列名和值的数量必须一致。`INSERT INTO practice_notes (id, title) VALUES (3)` 少给一个值，数据库直接报错。值顺序也要和列名对应，写反了可能类型对得上、数据却错了。

主键重复会失败。`id` 是主键，再插一条 `id = 1` 的记录会报唯一约束冲突。`NOT NULL` 列没给值也会失败。批量插入时，只要有一条不合法，整条语句通常都会回滚，不会只成功一半。

插入前先确认表结构。用 `\d 表名` 看列、类型和默认值，比猜更可靠。真实项目里，插入语句通常放在迁移文件或数据初始化脚本里，不靠手工在终端敲。

如果表的主键是自增的，插入时可以省略 `id` 列，让数据库分配。演示表显式写 `id`，方便对照结果。自增和 UUID 的取舍，第 12 章会展开。

## UPDATE 和 DELETE：改完一定要查回来

`UPDATE` 改已有行，`DELETE` 删行。两个命令都可以带 `WHERE`，不带就会作用到整张表。

```sql
UPDATE practice_notes
SET done = 1
WHERE id = 1;

SELECT id, title
FROM practice_notes
WHERE id = 2;

DELETE FROM practice_notes
WHERE id = 2;

SELECT id, title, done
FROM practice_notes
ORDER BY id;
```

```text
影响 1 行

id | title
---+----------
2  | 练习 WHERE
(1 row)

影响 1 行

id | title          | done
---+----------------+-----
1  | 跑通第一条 SQL | 1
(1 row)
```

`UPDATE practice_notes SET done = 1;` 会把所有笔记都改成完成。`DELETE FROM practice_notes;` 会清空整张表。两条语句都不报错，后果却很大。

默认情况下，每条语句自己就是一个事务，执行完立刻生效。想把多条语句打包，才需要显式 `BEGIN`。这一点第 11 章会展开，这里先记住：一条 `UPDATE` 成功，不代表后面的语句也会成功。

### 先查后改的操作顺序

改数据前，先用同样的 `WHERE` 跑一次 `SELECT`。看清楚会命中几行，分别是什么，再执行 `UPDATE` 或 `DELETE`。这条习惯比记住任何语法都重要。

执行完看“影响几行”。终端会打印 `影响 1 行` 或 `影响 2 行`，这个数字和你刚才 `SELECT` 出来的行数应该一致。不一致就停下来查条件，不要继续执行下一条。

不同数据库对“影响行数”的统计口径不完全一样。MySQL 默认只算真正改变了的行，把值更新成原值时可能返回 0；想确认条件到底命中了多少行，还是先用 `SELECT COUNT(*)` 数一遍。

多条写入要一起成功时，用事务包起来。先 `BEGIN`，再执行几条语句，确认没问题再 `COMMIT`；发现不对就 `ROLLBACK`。第 11 章会用两个连接演示并发写入和回滚。

删除也分两种。硬删除把行从表里移走，软删除只把 `deleted_at` 之类的标记写上去，查询时过滤掉。业务需要恢复、审计或关联历史数据时，软删除更常见。选哪种要在建表时定，不要等数据丢了再补。

## SQL 的五类命令

按用途分，SQL 命令常被分成五类。

![SQL 五类命令：DDL、DML、DQL、DCL、TCL 各自负责什么](assets/02-2-sql-command-map.svg)

> **图 02-2** 五类命令的分工。日常写得最多的是 DQL 和 DML，建表和权限通常由迁移脚本或运维执行。

| 类别 | 全名 | 常见语句 | 作用 |
| --- | --- | --- | --- |
| DDL | Data Definition Language | `CREATE`、`ALTER`、`DROP` | 定义表、列、约束 |
| DML | Data Manipulation Language | `INSERT`、`UPDATE`、`DELETE` | 修改数据 |
| DQL | Data Query Language | `SELECT` | 查询数据 |
| DCL | Data Control Language | `GRANT`、`REVOKE` | 控制权限 |
| TCL | Transaction Control Language | `COMMIT`、`ROLLBACK` | 控制事务 |

DQL 是很多教材和面试里的叫法，标准文档不一定单独列这一类。看到 DQL，理解为查询语句就够了。

不同数据库的写法有方言差异。下面三行先有个印象，遇到时再查：

| 事情 | SQLite | MySQL | PostgreSQL |
| --- | --- | --- | --- |
| 取前 N 行 | `LIMIT 3` | `LIMIT 3` | `LIMIT 3` 或 `FETCH FIRST 3 ROWS ONLY` |
| 自增主键 | `INTEGER PRIMARY KEY` | `AUTO_INCREMENT` | `GENERATED ... AS IDENTITY` |
| 字符串拼接 | `'a' \|\| 'b'` | `CONCAT('a', 'b')` | `'a' \|\| 'b'` |

### 方言差异先记住三条

第一，取前几行优先用 `LIMIT`，SQL Server 和标准写法可能用 `TOP` 或 `FETCH FIRST`。第二，自增主键的写法各产品不同，建表时查当前产品的手册。第三，字符串拼接和日期函数差异很大，不要直接把 SQLite 的写法搬到 MySQL。

这一章先做到四件事：能读懂一条 `SELECT`，能用 `WHERE` 过滤，能用 `ORDER BY` 和 `LIMIT` 控制结果，能安全地插入、修改、删除。后面的章节会把每一块拆得更细。

## 验收题

1. 写出查询：价格最高的 2 个商品，只要名字和价格。
2. 写出查询：外设类里价格低于 20000 分的商品，按价格从高到低排。
3. `NOT NULL` 和 `DEFAULT 0` 各做什么？
4. 为什么执行 `DELETE FROM practice_notes;` 之前要特别小心？

<details>
<summary>参考答案</summary>

1. `SELECT name, price_cents FROM products ORDER BY price_cents DESC LIMIT 2;`
2. `SELECT name, price_cents FROM products WHERE category = '外设' AND price_cents < 20000 ORDER BY price_cents DESC;`
3. `NOT NULL` 要求这一列必须有值；`DEFAULT 0` 在插入时没写这一列的情况下自动填 0。
4. 它没有 `WHERE`，会删除整张表的所有行。执行前要先用同样的条件 `SELECT` 一次，确认范围。

</details>

跑一遍本章的验收题：

```bash
cd apps/sql_lab
pnpm check 02
```
