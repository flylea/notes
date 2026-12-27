# 第 81 章 并发异常、隔离级别与 PostgreSQL MVCC

多个用户同时打开预订页面，同时点击“提交”，数据库到底看到了什么？
事务的隔离级别定义了并发事务之间能看到彼此多少变化；PostgreSQL 通过多版本并发控制（MVCC）让读和写尽量互不阻塞。
理解这些规则，才能知道什么时候只靠事务不够，什么时候需要行锁或可串行化。

先看四种典型并发现象，再把它们对应到 PostgreSQL 的隔离级别和行版本。

![MVCC 快照、行版本和清理的关系](../assets/28-mvcc.png)

*图 1：每个事务按自己的快照选择可见行版本；更新产生新版本，旧版本由 VACUUM 回收。*

## 四种并发异常

### 脏读

一个事务读到了另一个事务尚未提交的修改，叫脏读。
PostgreSQL 的所有隔离级别都不允许脏读；它的 `READ UNCOMMITTED` 实际按 `READ COMMITTED` 处理。
因此业务层不需要为了防脏读去写额外锁，但仍然要理解“读已提交”下同一事务两次读取可能不同。

### 不可重复读与幻读

同一事务中，第一次读取一行得到 A，另一个事务修改并提交后，第二次读取同一行变成 B，这叫不可重复读。
第一次查询“没有符合条件的行”，另一个事务插入并提交后，第二次查询出现新行，这叫幻读。

在 PostgreSQL 默认的读已提交级别，每条语句都会取新的快照，因此同一事务前后两次 SELECT 可能看到不同结果；在可重复读级别，事务内使用固定快照，普通查询不会看到事务开始后提交的其他事务修改。
理解这一差别，可以避免把“事务里的两次查询一定一致”当成理所当然。

### 丢失更新

两个事务都读到 `amount = 100`，各自计算 `100 + 10` 和 `100 + 20`，再分别写回 110 和 120。
两次提交本身都成功，但最终只有 120，第一笔更新丢了。
单纯把“读取—计算—写入”包在事务里并不一定够，需要行锁、原子更新（如 `SET amount = amount + 10`）或防止并发覆盖的版本检查。

### 写偏斜

写偏斜是两个事务读取重叠的数据集合，基于各自读到的事实修改不同行，单独看都合法，合在一起却破坏了业务不变量。
例如两位值班医生同时看到“至少还有一位其他医生在岗”，然后各自把自己的状态改为离岗，最后可能没人值班。
写偏斜不能靠两个事务更新同一行解决，需要使用可串行化事务或显式锁定共同依赖的数据。

## 隔离级别和 PostgreSQL 的语义

SQL 标准定义四种隔离级别：

| 级别 | 典型表现 | PostgreSQL 中的含义 |
| --- | --- | --- |
| READ UNCOMMITTED | 理论允许脏读 | 按 READ COMMITTED 执行，不允许脏读 |
| READ COMMITTED | 每条语句新快照 | 默认级别；两次同查询可能看到不同已提交结果 |
| REPEATABLE READ | 事务内固定快照 | 同一查询保持稳定；并发更新冲突时可能返回序列化失败 |
| SERIALIZABLE | 结果等价于某种串行顺序 | 使用可串行化快照隔离（SSI）检测危险结构，冲突时让事务失败重试 |

这里的“隔离级别更高”不是只有性能代价，还改变了事务失败和重试语义。
应用在 REPEATABLE READ 或 SERIALIZABLE 中遇到序列化失败（SQLSTATE `40001` 或死锁 `40P01`）时，应把整个事务作为一个可重试单元重新执行，并设置最大重试次数和退避；不能只重试失败的那一条 SQL。

### MVCC 如何让读不阻塞写

PostgreSQL 在每一行上保存多个版本。
行头中有 `xmin`（创建该版本的事务 ID）、`xmax`（删除或更新该版本的事务 ID）等隐藏列。
UPDATE 通常不是原地覆盖旧值，而是插入一个新版本，并让旧版本在某事务看来不可见；DELETE 也是给行版本打上删除标记。

每个事务根据隔离级别和自己的快照判断“哪个版本对我可见”。
因此读事务可以继续读取旧版本，不必等待写事务提交；写事务也可以创建新版本，不必阻塞读者。
这不是说 PostgreSQL 完全不锁：修改同一行时仍有行锁，外键和唯一约束也需要检查；读与写只是在读旧快照时互不阻塞。

版本堆积会产生垃圾元组。
普通 `VACUUM` 和自动清理会回收已经没有任何事务能看到、也不再被引用保护的旧版本；`VACUUM FULL` 是另一种会重写表并持有强锁的维护方式，不应日常随意运行。
长时间不提交的事务会阻止旧版本被清理，导致表膨胀和索引膨胀，这是“事务开太久”的真实成本。

## 在预订业务里怎么选择隔离级别

普通的“读取会议室列表”适合默认 READ COMMITTED；一次提交里需要多个统计值保持同一快照时，可以在事务中使用 REPEATABLE READ，但要准备处理序列化失败。
会议室预订冲突检查需要特别小心：两个事务同时查询“没有重叠预订”然后各自插入，READ COMMITTED 下都可能通过，因为双方提交前彼此不可见。

这个问题有三种思路：

1. 锁定同一个会议室的记录，让同一房间的预订串行检查；
2. 使用可串行化事务，让 PostgreSQL 检测冲突并让其中一个事务失败；
3. 使用排他约束在数据库中直接禁止重叠时间范围。

第 82 章会比较它们的适用边界。
不要只把隔离级别调高就以为万事大吉：如果没有重试、没有限制事务时长，争用高时会出现大量失败和锁等待。
隔离级别解决“能看到什么”，锁和约束解决“谁能同时写”。

## 失败恢复与观测

在 NestJS 中，数据库错误要保留原始 SQLSTATE 供 Service 判断，不能把 500 文本直接返回给用户。
序列化失败或死锁通常是可重试的暂时冲突，应回滚事务、短暂退避后重新执行整个业务回调；唯一约束冲突通常不是重试能解决的，应转换成 409 或明确的业务提示。

观测并发问题需要记录事务耗时、锁等待和失败类型，而不是只记录“接口慢”。
如果慢查询里看到 `Lock: transactionid` 等待，说明它在等另一事务释放行锁；如果频繁出现 `deadlock detected`，要检查锁定顺序是否一致。
慢事务日志、`pg_stat_activity` 和 `pg_locks` 都只能帮助观察，不应在应用里无限重试。

## 快照、可见性和清理

PostgreSQL 的 MVCC 让读写互不阻塞：更新一行不是原地覆盖，而是生成新版本，旧版本保留给仍在读取旧快照的事务；每行头部有 `xmin`（创建事务）和 `xmax`（删除或更新事务）等事务标号，事务用快照决定哪些版本对自己可见。
`READ COMMITTED` 每条语句取一个新快照，所以同一事务前后两次查询可能看到不同已提交数据；`REPEATABLE READ` 整个事务使用同一个快照，能避免不可重复读和幻读，但写冲突时要应用重试。

旧行版本不会被立刻删除，`VACUUM` 负责回收不再被任何快照需要的数据，`autovacuum` 自动执行并更新可见性映射与统计信息。
长事务会阻止旧版本清理，导致表膨胀；长时间空闲但未提交的事务尤其危险，即使它什么也没做也会拖住快照。
监控 `pg_stat_activity` 中的长事务和 `pg_stat_user_tables` 的死元组比例，比只在磁盘告警后清理更早发现问题。
`VACUUM FULL` 会重写并排他锁表，不是日常清理工具。

## 隔离级别不是越强越好

`SERIALIZABLE` 通过序列化快照隔离（SSI）检测可能产生异常的并发模式，必要时让事务失败并提示重试；它适合跨多行的复杂不变量，但会增加冲突和重试。
普通的唯一约束、外键和单行条件更新本身已经能保护大量场景，不必把所有事务都设成最严格级别。
读取报表可以使用可重复读快照来获得一致的时间点，写入预订仍需明确锁范围、冲突检测和重试策略。
`SELECT FOR UPDATE` 会读取当前已提交版本并加行锁，不会让查询看到未提交的脏数据；等待锁超时要设置合理超时并区分锁冲突与死锁。

## 先准备隔离实验表

```sql
DROP TABLE IF EXISTS demo_accounts;

CREATE TABLE demo_accounts (
  id integer PRIMARY KEY,
  balance integer NOT NULL CHECK (balance >= 0)
);

INSERT INTO demo_accounts (id, balance)
VALUES (1, 1000);
```

打开两个 `psql` 会话，分别称为 A 和 B。

每个会话都有自己的事务和连接。

不要只在一个会话里用同一个事务测试“并发”。

## 查看和设置隔离级别

查看当前设置：

```sql
SHOW transaction_isolation;
```

设置当前事务：

```sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ;
```

设置会话默认值：

```sql
SET SESSION CHARACTERISTICS AS TRANSACTION
ISOLATION LEVEL SERIALIZABLE;
```

会话设置只影响后续事务。

通常由应用连接配置或事务 API 指定。

不要在业务请求里随意修改整个会话的隔离级别而不恢复。

## 脏读为什么不会发生

脏读是读到另一个事务未提交的修改。

A：

```sql
BEGIN;
UPDATE demo_accounts
SET balance = 500
WHERE id = 1;
```

B：

```sql
SELECT balance
FROM demo_accounts
WHERE id = 1;
```

PostgreSQL 的 `READ COMMITTED` 及以上都不会让 B 读到未提交的 500。

B 读到的是最近已提交的 1000。

A 若回滚，500 从未对外可见。

PostgreSQL 没有 READ UNCOMMITTED 的有效隔离行为。

请求该名称会被当作 READ COMMITTED。

## 不可重复读

A：

```sql
BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED;
SELECT balance
FROM demo_accounts
WHERE id = 1;
```

第一次读到 1000。

B 更新并提交：

```sql
UPDATE demo_accounts
SET balance = 900
WHERE id = 1;
```

A 在同一个事务中再次执行：

```sql
SELECT balance
FROM demo_accounts
WHERE id = 1;
```

在 READ COMMITTED 下每条语句取新快照，A 第二次读到 900。

同一事务两次读取同一行出现了不同值。

这就是不可重复读。

如果 A 的业务需要同一个结果两次比较，应提高隔离级别或在第一次读取时锁住行。

## 幻读

幻读是同一查询条件两次执行，出现了新的匹配行。

A 统计：

```sql
BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED;
SELECT COUNT(*)
FROM demo_accounts;
```

读到一行。

B：

```sql
INSERT INTO demo_accounts (id, balance)
VALUES (2, 300);
```

A 再次统计：

```sql
SELECT COUNT(*)
FROM demo_accounts;
```

读到两行。

新插入的“幻影行”进入了同一个事务的两次查询。

PostgreSQL 的 REPEATABLE READ 使用同一快照，能阻止这种情况。

## 丢失更新

A 与 B 都读到余额 900。

A 想把余额增加 100：

```sql
UPDATE demo_accounts
SET balance = 1000
WHERE id = 1;
```

B 想把余额减少 50：

```sql
UPDATE demo_accounts
SET balance = 850
WHERE id = 1;
```

如果应用先读值、在内存计算，再写回绝对值，最后一次写入会覆盖第一次修改。

正确做法之一是数据库表达式：

```sql
UPDATE demo_accounts
SET balance = balance + 100
WHERE id = 1;
```

每个 UPDATE 在数据库当前值上计算。

或者使用乐观锁版本号。

单靠“提高隔离级别”不能自动修复所有业务丢失更新。

## PostgreSQL 的 READ COMMITTED

默认级别：

```sql
BEGIN;
SHOW transaction_isolation;
```

每条语句开始时取一个新快照。

同一事务中语句之间可能发生其他事务提交。

- 不会脏读；
- 可能不可重复读；
- 可能幻读。

即使当前语句看到新版本，语句也会根据 WHERE 重新评估是否匹配。

`UPDATE` 等待其他事务后，会重新检查条件。

这能避免部分覆盖，但业务仍需用条件更新表达状态迁移。

## REPEATABLE READ

```sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ;
```

事务第一条查询建立快照。

后续查询使用同一快照。

不会看到其他事务在快照后提交的新值或新行。

PostgreSQL 的 REPEATABLE READ 也防止幻读。

并发更新同一行时，另一个事务可能收到：

```text
could not serialize access due to concurrent update
```

SQLSTATE 为 `40001`。

应用需要回滚并重试整个事务。

不能因为事务还没到 COMMIT 就继续使用旧结果。

## SERIALIZABLE

```sql
BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE;
```

数据库让并发事务的结果看起来像按某个串行顺序执行。

它检测跨行、跨表的依赖环。

冲突时返回：

```text
could not serialize access due to read/write dependencies among transactions
```

同样需要重试。

它适合难用单一锁表达的多表不变量。

不是所有业务都应该改成 SERIALIZABLE。

更高的冲突率会增加重试和尾延迟。

## MVCC 的可见性规则

![PostgreSQL MVCC 通过行版本和事务快照决定可见性](../assets/28-mvcc.png)

*图 03.37-2：UPDATE 通常生成新行版本；不同事务按自身快照选择可见版本，VACUUM 清理不再可达的旧版本。*

PostgreSQL 使用多版本并发控制。

一次 UPDATE 不会原地覆盖唯一物理行。

它生成新版本，并保留旧版本给仍在读取的旧快照。

每行版本带有创建和删除事务信息。

查询根据自己的快照判断版本是否可见。

这就是为什么“读者不阻塞写者、写者不阻塞读者”在许多场景成立。

但写同一行仍然需要锁。

两个 UPDATE 不能同时生成同一行的无条件写结果。

## 事务 ID 与 VACUUM

PostgreSQL 使用事务 ID 和快照判断版本。

旧版本在没有任何活跃快照需要时，才能被清理。

VACUUM 回收不再可见的行版本。

长事务会阻止清理。

它会让表和索引膨胀，即使业务没有大量新增数据。

不要让数据库连接长期处于 `idle in transaction`。

应用从连接池借出连接开启事务后要尽快提交。

不要等待用户输入或外部请求。

## 查询快照怎样影响报表

分页查询和总数查询如果分属两个快照：

```text
COUNT(*) -> 100
SELECT 当前页 -> 101 条中的第一页
```

结果可能出现总数和列表不一致。

在 REPEATABLE READ 事务里，两条查询共享同一快照。

但长读事务也会保留旧行版本。

报表查询应控制耗时。

一致性快照和资源占用需要平衡。

## 写偏差与业务不变量

两个管理员分别批准两个不同会议室在相近时间的预订。

每条记录单独看都合法。

业务不变量可能是“某个用户同一时间最多一个预订”。

两个事务读取到的对方都没有提交。

于是每边都认为可以批准。

最终结果违反整体不变量。

这属于写偏差。

SERIALIZABLE 能检测部分依赖环。

也可以用显式行锁或数据库约束直接阻止。

选择哪种方式取决于不变量作用范围。

## 选择隔离级别的判断顺序

1. 先确认数据库默认级别；
2. 列出事务必须保持的业务不变量；
3. 判断 READ COMMITTED 下哪些并发交错会破坏它；
4. 用条件更新、锁、唯一约束或排除约束表达；
5. 只有跨行规则难以直接约束时使用 SERIALIZABLE；
6. 对 `40001` 和 `40P01` 做有界重试。

不要只背“默认读已提交”。

要能说明当前业务在并发下允许看到哪些中间结果。

## 隔离级别在应用中的设置

用普通 SQL：

```sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ;
```

应用事务 API 通常提供选项对象。

设置后要确保整个事务使用同一个 `tx`。

不要让事务内第一条 SQL 使用 `db`，后续使用 `tx`。

也不要在一个事务中执行 `SET TRANSACTION` 后又切换到另一个连接。

隔离级别是连接和事务属性。

## 失败恢复

序列化失败发生在提交时：

应用捕获 `40001`，回滚，重新执行整个事务。

死锁错误：

应用捕获 `40P01`，回滚并有限重试。

不可重复读导致业务判断错误：

提高隔离级别或把验证与写入放进原子条件。

表膨胀：

检查 `pg_stat_activity` 中长期 `idle in transaction` 的会话。

统计结果不一致：

检查是否在同一快照中读取总数和明细。

## 隔离实验结束后恢复

两个测试会话中未结束的事务都可能持有锁：

```sql
ROLLBACK;
```

把测试表恢复初始值：

```sql
UPDATE demo_accounts
SET balance = 1000
WHERE id = 1;

DELETE FROM demo_accounts
WHERE id <> 1;
```

检查当前活跃事务：

```sql
SELECT pid, state, xact_start, query
FROM pg_stat_activity
WHERE datname = current_database()
  AND xact_start IS NOT NULL
ORDER BY xact_start;
```

关闭自己留下的 `idle in transaction` 会话。

不要终止不认识的连接。

实验环境之外，先确认 PID 和所属应用。

![隔离问题最终表现为两个并发事务看到不同或冲突的版本](../assets/13-booking-race.png)

*图 03.37-3：隔离级别决定事务能看到哪些版本；写冲突和业务不变量仍要由条件更新、锁或重试处理。*

## 应用层处理序列化失败

数据库返回 `40001` 时，业务方法需要重新执行完整事务：

```ts
for (let attempt = 1; attempt <= 3; attempt += 1) {
  try {
    return await db.transaction(async (tx) => {
      // 读取业务状态
      // 检查不变量
      // 写入修改
    });
  } catch (error) {
    if (!isRetryableTransactionError(error) || attempt === 3) {
      throw error;
    }
    await delay(attempt * 50);
  }
}
```

重试整个回调，不重试中间一个 SQL。

每次重试应拿新的快照。

操作必须在整体上幂等，避免外部副作用重复。

不要捕获所有错误后重试。

## 三种级别的选择示例

查询单条会议室详情：

不需要显式事务。

单条 SELECT 的自动提交足够。

预订冲突检查与插入：

用 READ COMMITTED 加会议室行锁或排除约束。

两个管理员同时审批：

用条件 UPDATE 的 WHERE status 限制。

跨多张表且难用单行锁表达的业务不变量：

评估 SERIALIZABLE 并加入有限重试。

不要给所有接口统一设置 SERIALIZABLE。

## 只读事务

需要多条查询共享一致快照时：

```sql
BEGIN TRANSACTION READ ONLY ISOLATION LEVEL REPEATABLE READ;
```

`READ ONLY` 阻止意外写入。

`REPEATABLE READ` 固定快照。

结束：

```sql
COMMIT;
```

只读事务也要保持短小。

长时间快照会保留旧行版本，增加 VACUUM 压力。

## 观测事务和快照时不要只看耗时

查询平均耗时正常，不代表一致性正确。

两侧读取若不在同一快照，业务仍可能看到不一致。

接口需要总数和明细同快照时，显式放入只读事务。

如果业务允许秒级延迟，也可以从同一缓存版本读取。

关键是选择可解释的方式。

## 本章小结

PostgreSQL 默认使用 READ COMMITTED，每条语句获得新快照；REPEATABLE READ 让同一事务共享快照并防止部分并发异常；SERIALIZABLE 检测更广泛的依赖冲突，但要求应用重试。
MVCC 通过保留行版本让读写并发，写同一行仍需锁。
隔离级别不能代替业务不变量，条件更新、锁和约束要一起设计。

## 参考链接

- [PostgreSQL Transaction Isolation](https://www.postgresql.org/docs/17/transaction-iso.html)
- [PostgreSQL Concurrency Control](https://www.postgresql.org/docs/17/mvcc.html)
- [PostgreSQL VACUUM](https://www.postgresql.org/docs/17/routine-vacuuming.html)
- [PostgreSQL pg_stat_activity](https://www.postgresql.org/docs/17/monitoring-stats.html#MONITORING-PG-STAT-ACTIVITY-VIEW)

---

← [第 80 章 事务、ACID、提交回滚与保存点](80-事务ACID与保存点.md) · [返回教程目录](../README.md) · [第 82 章 行锁、死锁与预订并发](82-行锁死锁与并发.md) →
