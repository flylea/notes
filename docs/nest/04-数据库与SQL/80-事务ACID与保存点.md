# 第 80 章 事务、ACID、提交回滚与保存点

创建预订时，数据库至少要完成“插入预订”和“插入审计记录”两步。

如果第一步成功、第二步失败，业务就留下了不完整事实。

事务把多条语句组成一个工作单元。

它保证这些语句要么一起提交，要么一起撤销。

![两个操作属于同一个业务动作时，必须一起成功或一起回滚](../assets/13-booking-race.png)

*图 03.36-1：检查与写入之间存在时间窗口；事务负责把本业务内的数据库步骤绑定为一个原子单元。*

## 事务从哪一刻开始

显式开启：

```sql
BEGIN;
```

`BEGIN` 之后执行的 SQL 属于当前事务。

直到：

```sql
COMMIT;
```

提交后修改才变成其他事务可以读取的已提交状态。

回滚：

```sql
ROLLBACK;
```

当前事务里的修改被撤销。

没有显式 `BEGIN` 的单条 SQL 由 PostgreSQL 自动包在短事务中。

自动提交模式下，一条 `INSERT` 成功后即使下一条 SQL 失败，第一条提交仍然有效。

需要多条语句作为一个业务动作时，必须显式控制同一个事务。

## 一个完整的提交示例

```sql
BEGIN;

INSERT INTO booking.bookings (
  id,
  user_id,
  room_id,
  start_time,
  end_time,
  status
)
VALUES (
  '10000000-0000-0000-0000-000000000001',
  '<user-id>',
  '<room-id>',
  '2026-12-26 09:00+08',
  '2026-12-26 10:00+08',
  'PENDING'
);

INSERT INTO booking.booking_audit (
  booking_id,
  action,
  actor_id
)
VALUES (
  '10000000-0000-0000-0000-000000000001',
  'CREATED',
  '<user-id>'
);

COMMIT;
```

两条 INSERT 使用同一个连接和同一个事务。

如果第二条 INSERT 违反约束，当前事务进入错误状态。

必须先回滚：

```sql
ROLLBACK;
```

第一条预订不会留下。

## 错误状态与回滚

PostgreSQL 事务内发生错误后，事务通常进入 `aborted` 状态。

继续执行普通 SQL 会得到：

```text
current transaction is aborted, commands ignored until end of transaction block
```

有两种恢复路径。

回滚整个事务：

```sql
ROLLBACK;
```

或回滚到保存点：

```sql
ROLLBACK TO SAVEPOINT before_optional_step;
```

应用捕获异常后不能继续使用已经中止的事务对象写入其他记录。

连接池归还时会清理事务状态。

但业务代码应先显式回滚或让事务封装自动回滚。

## ACID 分别保证什么

**原子性 Atomicity**：事务里的修改要么全部生效，要么全部撤销。

数据库通过事务日志和回滚机制实现。

**一致性 Consistency**：提交时，所有约束和业务声明的不变量成立。

数据库检查主键、外键、CHECK 和唯一约束。

业务一致性还包括“只能批准待审批预订”等规则。

这部分仍需要 Service 在事务内正确判断。

**隔离性 Isolation**：并发事务按隔离级别看到彼此哪些修改。

**持久性 Durability**：事务提交成功后，即使进程或服务器重启，数据仍可恢复。

提交成功来自 WAL 写入并满足同步配置。

## 事务内的读写看不到什么

另一个事务未提交的修改通常不可见。

自己事务内的修改对当前事务可见。

```sql
BEGIN;

UPDATE booking.rooms
SET capacity = 10
WHERE id = 1;

SELECT capacity
FROM booking.rooms
WHERE id = 1;

ROLLBACK;
```

当前事务读到 10。

回滚后重新查询又是旧值。

其他连接在提交前通常仍读到旧值，具体取决于隔离级别。

隔离性细节由第 81 章展开。

本章重点是把一组 SQL 正确包成一个工作单元。

## 保存点

事务内部可以设置保存点：

```sql
BEGIN;

INSERT INTO booking.rooms
  (name, capacity, location)
VALUES
  ('临时会议室', 4, '一层');

SAVEPOINT before_optional_insert;

INSERT INTO booking.room_equipment
  (room_id, equipment_id, quantity)
VALUES
  ('<room-id>', '<equipment-id>', 1);

ROLLBACK TO SAVEPOINT before_optional_insert;

COMMIT;
```

回滚到保存点只撤销保存点之后的修改。

事务开头插入的临时会议室仍然保留。

保存点不是独立事务。

整个外围事务最终仍然需要 COMMIT 或 ROLLBACK。

## 保存点适合可选分支

例如批量导入多行。

每行使用一个保存点：

```sql
BEGIN;

SAVEPOINT before_row_1;
INSERT INTO booking.rooms (name, capacity, location)
VALUES ('导入房间 1', 6, '三层');
RELEASE SAVEPOINT before_row_1;

SAVEPOINT before_row_2;
INSERT INTO booking.rooms (name, capacity, location)
VALUES ('导入房间 2', -1, '三层');
ROLLBACK TO SAVEPOINT before_row_2;

SAVEPOINT before_row_3;
INSERT INTO booking.rooms (name, capacity, location)
VALUES ('导入房间 3', 8, '三层');
RELEASE SAVEPOINT before_row_3;

COMMIT;
```

第二行失败后，只撤销第二行。

外层事务继续提交有效行。

这种方式会在数据库中保留部分导入结果。

是否允许部分成功由业务决定。

若业务要求全有或全无，不要捕获单行错误后继续。

直接回滚整个事务更正确。

## `RELEASE SAVEPOINT`

释放保存点：

```sql
RELEASE SAVEPOINT before_row_1;
```

它不会提交事务。

它只是删除该保存点及之后创建的保存点。

之前事务中的修改仍然属于同一个未提交事务。

不再需要回滚分支时释放保存点可以减少内部跟踪负担。

很多应用事务封装会自动管理保存点。

自己写 SQL 批量导入时要显式理解这些语句。

## 事务块里哪些命令不能执行

`CREATE DATABASE`、`DROP DATABASE` 等不能在事务块中执行。

某些维护命令也有类似限制。

普通表 DDL、INSERT、UPDATE、DELETE 可以在 PostgreSQL 事务里回滚。

后台任务调用维护命令时，要先确认命令是否允许在事务内运行。

不要把所有数据库操作都无条件包进 `BEGIN`。

## 事务应尽可能短

事务持有连接、锁和快照。

等待时间越长，其他请求越容易排队。

不要在事务里：

- 调用邮件服务；
- 调用第三方 HTTP 接口；
- 等待用户审批；
- 执行不必要的慢查询；
- 进行大文件读写。

正确流程：

```text
开启事务
锁定必要记录
检查业务状态
写入事实
写入待发送事件
提交
提交后异步发送通知
```

通知失败不代表数据库事实应该自动回滚。

需要“通知任务必达”时使用 Outbox，把任务记录与业务写入放在同一事务。

后台 Worker 再从 Outbox 发送并更新状态。

第 102 章会完整实现这一流程。

## 用 `SAVEPOINT` 实现部分回滚

假设创建预订时尝试附加一个推荐会议室标签。

标签不存在不应该阻止预订创建。

```sql
BEGIN;

INSERT INTO booking.bookings (
  id, user_id, room_id, start_time, end_time
)
VALUES (
  gen_random_uuid(),
  '<user-id>',
  '<room-id>',
  '2026-12-26 13:00+08',
  '2026-12-26 14:00+08'
);

SAVEPOINT attach_label;

INSERT INTO booking.booking_labels (
  booking_id,
  label_id
)
VALUES ('<booking-id>', '<missing-label-id>');

ROLLBACK TO SAVEPOINT attach_label;

COMMIT;
```

这里要由应用明确捕获标签插入错误并决定是可选功能。

如果标签属于核心业务，失败就应回滚整个事务。

不要把任何错误都捕获后继续。

## 用 `RETURNING` 衔接事务步骤

创建预订后马上写审计，需要新预订 ID：

```sql
BEGIN;

WITH created AS (
  INSERT INTO booking.bookings (
    id, user_id, room_id, start_time, end_time
  )
  VALUES (
    gen_random_uuid(),
    '<user-id>',
    '<room-id>',
    '2026-12-26 13:00+08',
    '2026-12-26 14:00+08'
  )
  RETURNING id
)
INSERT INTO booking.booking_audit (
  booking_id,
  action,
  actor_id
)
SELECT id, 'CREATED', '<user-id>'
FROM created;

COMMIT;
```

CTE 中的 INSERT 与后续 INSERT 在同一条语句中执行。

整个语句失败时不会留下部分修改。

应用也可以先 INSERT RETURNING 拿 ID，再执行第二条语句。

两条语句必须仍在同一事务中。

## 事务与连接池

应用进程只维护少量数据库连接。

一个事务从连接池借走一条连接。

事务提交或回滚后才归还。

并发请求数量可能远大于连接池大小。

短事务能让连接更快复用。

长事务会让其他请求等待可用连接。

不要在一个请求里同时开启多个互不相关的事务。

如果业务需要并行查询，应明确哪些查询可以共用一个快照。

事务对象不能在异步回调完成后继续使用。

它属于某个调用栈和连接。

## 在 psql 中观察事务

打开两个终端，分别进入数据库。

终端 A：

```sql
BEGIN;
UPDATE booking.rooms
SET capacity = 10
WHERE id = 1;
```

先不要 COMMIT。

终端 B 查询：

```sql
SELECT capacity
FROM booking.rooms
WHERE id = 1;
```

在默认读已提交级别下，B 通常仍看到旧容量。

A 执行 COMMIT 后，B 再查询才看到新值。

如果 B 想执行 UPDATE 同一行，会等待 A 结束。

这就是事务、可见性和锁的直观关系。

回滚 A：

```sql
ROLLBACK;
```

检查最终值没有变化。

## 事务异常与重试

可以重试的错误：

- 死锁检测终止；
- 可串行化失败；
- 短暂连接中断后整个事务未提交。

不应直接重试的错误：

- 输入 CHECK 失败；
- 唯一约束表示业务重复；
- 外键缺失；
- 权限不足。

重试必须以“整个事务”为单位。

不能从错误语句之后继续执行。

重试次数、间隔和幂等性要由业务决定。

写操作可能第一次已提交但响应丢失。

客户端重试时仍需业务幂等键。

## 事务返回结果与业务响应

事务提交成功后，Service 返回业务结果。

提交失败或业务异常时，事务封装自动回滚并抛出错误。

Controller 不直接调用 `BEGIN` 和 `COMMIT`。

以下规则会把事务管理写进错误层：

```ts
await db.query('BEGIN');
await db.query('INSERT ...');
await db.query('COMMIT');
```

如果中间抛错，连接可能停留在打开事务状态。

使用数据库客户端提供的事务 API：

```ts
await db.transaction(async (tx) => {
  await insertBooking(tx);
  await insertAudit(tx);
});
```

回调正常结束时提交。

抛出异常时回滚。

回调里的每一次查询都必须使用 `tx`。

## 事务边界与外部副作用

数据库事务无法回滚已经发送的邮件。

因此外部副作用必须在提交后处理。

如果必须在提交前安排工作，可以写 Outbox 表。

Outbox 记录与业务写入共享事务。

提交后由后台任务读取待发送记录。

重试发送时通过幂等键避免重复通知。

这比“先发邮件，再写数据库”可靠。

也比在事务中等待 HTTP 服务响应快。

## 事务常见错误检查顺序

部分写入留下，检查是否显式开启同一个事务。

回滚没有生效，检查是否调用了正确的连接或 `tx`。

事务一直不结束，检查错误分支是否缺少回滚和连接释放。

锁等待很长，检查事务里是否包含网络调用或慢查询。

提交后才发现锁冲突，重新按整事务重试。

保存点恢复失败，检查保存点名称和作用范围。

应用响应成功但数据库没有数据，检查是否使用了不同客户端或连接。

![应用 Service 控制业务事务边界，PostgreSQL 保证原子提交和约束](../assets/31-system-architecture.png)

*图 03.36-2：事务由 Service 按业务用例划分；数据库负责提交、回滚和约束检查，应用不把 HTTP 边界等同于事务边界。*

## 用 SQL 验证提交和回滚

创建实验表：

```sql
DROP TABLE IF EXISTS demo_transactions;

CREATE TABLE demo_transactions (
  id integer PRIMARY KEY,
  note text NOT NULL
);
```

提交实验：

```sql
BEGIN;
INSERT INTO demo_transactions (id, note)
VALUES (1, 'committed');
COMMIT;

SELECT * FROM demo_transactions;
```

结果包含第一行。

回滚实验：

```sql
BEGIN;
INSERT INTO demo_transactions (id, note)
VALUES (2, 'rolled back');
ROLLBACK;

SELECT * FROM demo_transactions;
```

第二行不存在。

这是事务最基础的观察方式。

任何复杂事务都可以先缩小成这两个实验。

## 约束失败让整个事务回滚

```sql
BEGIN;

INSERT INTO demo_transactions (id, note)
VALUES (10, 'first');

INSERT INTO demo_transactions (id, note)
VALUES (10, 'duplicate');

COMMIT;
```

第二条主键重复导致事务进入中止状态。

COMMIT 无法提交第一条。

最终需要回滚。

查询表后 ID 10 不存在。

应用捕获错误后不能忽略事务状态。

## 使用保存点恢复指定分支

```sql
BEGIN;

INSERT INTO demo_transactions (id, note)
VALUES (20, 'kept');

SAVEPOINT optional_branch;

INSERT INTO demo_transactions (id, note)
VALUES (20, 'duplicate');

ROLLBACK TO SAVEPOINT optional_branch;

INSERT INTO demo_transactions (id, note)
VALUES (21, 'after rollback');

COMMIT;
```

最终 ID 20 和 21 存在。

中间重复 ID 20 被撤销。

保存点允许当前事务从“可选步骤失败”恢复。

## 事务中的 DDL

```sql
BEGIN;

CREATE TABLE demo_temp_import (
  id integer PRIMARY KEY,
  name text NOT NULL
);

INSERT INTO demo_temp_import (id, name)
VALUES (1, '临时导入');

ROLLBACK;
```

表和插入都不存在。

PostgreSQL 支持事务性 DDL，这对测试和初始化很有用。

生产中的大型 DDL 可能获取强锁。

能回滚不代表适合在主业务事务里执行。

## 长事务观察

```sql
SELECT
  pid,
  usename,
  state,
  now() - xact_start AS transaction_age,
  query
FROM pg_stat_activity
WHERE datname = current_database()
  AND xact_start IS NOT NULL
ORDER BY transaction_age DESC;
```

长时间 `idle in transaction` 说明应用拿着连接却不执行 SQL。

长时间执行的查询可能需要优化。

不要直接终止未知会话。

先根据 `application_name`、客户端地址和 requestId 找到所属服务。

## 用 `statement_timeout` 限制语句

```sql
SET LOCAL statement_timeout = '5s';
```

它放在事务开头只影响当前事务。

超时后当前语句取消，事务进入中止状态。

应用仍需回滚。

接口超时不应只靠反向代理断连接。

数据库语句和上游调用都应有自己的超时。

超时值要比客户端总超时更短，才能保证服务端及时释放资源。

## 两阶段提交不用于本章业务

PostgreSQL 提供 prepared transaction 用于跨资源协调。

普通会议室服务不直接使用它。

同一个 PostgreSQL 数据库内的多表操作使用普通事务即可。

跨数据库、消息系统和对象存储的“全部成功”无法靠单库事务直接覆盖。

需要使用 Outbox、幂等和补偿流程。

不要为了保持理论 ACID 把系统拆成无法运维的分布式事务。

## 事务与锁等待

在一个会话中开启并更新：

```sql
BEGIN;
UPDATE booking.rooms
SET capacity = 10
WHERE id = 1;
```

另一个会话更新同一行会等待。

这时可以用：

```sql
SET LOCAL lock_timeout = '2s';
```

限制等待。

如果超过两秒返回锁超时。

应用应回滚并决定是否让用户重试。

长事务会让等待持续更久。

不要用无限等待掩盖事务设计。

## 事务中的错误必须有分支

```text
开始事务
执行写入
成功后写审计
任何一步失败
  -> 回滚
  -> 抛出业务异常
```

应用不应使用：

```text
开始事务
try 写入
catch 忽略
继续下一个写入
提交
```

数据库错误通常意味着工作单元已中止。

必须让事务封装统一回滚。

## 隔离和事务级别的区别

事务边界回答“哪些语句一起生效”。

隔离级别回答“并发事务能看到哪些中间状态”。

事务写得再短，也不能自动防止两个并发检查都看到旧状态。

还需要锁、约束或更高隔离级别。

反过来，隔离级别再高也不能把两个独立事务变成同一个业务工作单元。

这两件事要分别设计。

## 事务日志与复制

提交成功依赖 WAL 写入。

复制环境里主库提交时间不等于备库已收到。

读备库的应用可能看到稍旧的数据。

不能用“主库刚提交”推断所有只读副本都立即可见。

对一致性要求高的接口应固定读取主库或确认复制位点。

这不是本章练习环境要解决的内容。

但理解持久性和隔离不能只停留在单进程内存。

## 事务设计检查表

1. 哪些写入属于同一个业务动作；
2. 失败时是否必须全部撤销；
3. 是否有可以单独失败的可选分支；
4. 事务内是否调用外部服务；
5. 是否会锁住大量行；
6. 重试是否从头开始；
7. 提交后的通知是否用 Outbox；
8. 响应成功是否以 COMMIT 成功为准。

八项都明确后再写事务。

不要先调用 `BEGIN` 再边写边决定边界。

## 显式事务外不要遗留状态

应用使用事务封装时，提交成功后不要再复用同一个事务对象。

提交失败时不能继续执行原事务里的 SQL。

事务对象的作用域应限制在回调内部。

连接归还后再提交会落在错误的连接甚至另一个操作上。

```ts
await db.transaction(async (tx) => {
  return createBookingWithAudit(tx, input);
});
```

返回值在事务提交后交给调用方。

回调里的异常向上抛出。

## 事务结果与客户端重试

服务器提交成功但响应在网络上丢失，客户端会重试。

如果没有幂等键，第二次请求可能创建第二条预订。

事务保证服务端一组操作原子，不保证重复请求只执行一次。

幂等键要在事务开始前检查并在事务内与业务结果一起保存。

进程崩溃后仍能从数据库读到之前结果。

## 失败时检查事务是否真正使用同一连接

事务内所有查询都必须拿到 `tx`。

外部数据库客户端 `db` 会从连接池再借一条连接。

那样查询与写入就不在同一个工作单元。

排查时记录每个语句使用的客户端标识。

不能只靠日志看起来连续来判断。

在 Prisma 8 中，只要回调里出现外部 `db`，就要怀疑事务边界被突破。

提交后返回的通知任务应在事务外执行。

## 本章小结

事务通过 `BEGIN`、`COMMIT`、`ROLLBACK` 把多条语句组成原子工作单元。
ACID 中的原子性、一致性、隔离性和持久性各有数据库机制支撑，但业务规则仍要在 Service 内正确判断。
保存点允许回滚事务的一部分，只适用于明确允许部分失败的分支。
事务应短小，不等待外部服务，连接与 `tx` 保持一致；提交后的通知通过队列或 Outbox 处理。

## 参考链接

- [PostgreSQL Transactions](https://www.postgresql.org/docs/17/tutorial-transactions.html)
- [PostgreSQL Transaction Isolation](https://www.postgresql.org/docs/17/transaction-iso.html)
- [PostgreSQL SAVEPOINT](https://www.postgresql.org/docs/17/sql-savepoint.html)
- [菜鸟教程：PostgreSQL 事务](https://www.runoob.com/postgresql/postgresql-transaction.html)

---

← [第 79 章 视图、物化视图、函数与存储过程](79-视图函数与存储过程.md) · [返回教程目录](../README.md) · [第 81 章 并发异常、隔离级别与 PostgreSQL MVCC](81-隔离级别与MVCC.md) →
