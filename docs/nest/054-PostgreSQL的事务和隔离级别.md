# 06.07 PostgreSQL 的事务和隔离级别

前面学了增删改查的 SQL，也做了不少练习。

但有个问题：

两个 `UPDATE` 语句，一个改订单详情表数量，一个改订单表总金额。改总金额的 SQL 执行失败了。

这时候怎么办？

数量已经改了，总金额没改成功，数据就对不上。

这种场景需要事务（transaction）。

它这样用：

比如 3 号订单的三个商品，数量都改成 1。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4e5885c3c6204ad7be3074d56959a396~tplv-k3u1fbpfcp-watermark.image?)

总金额就是 200，需要把 `orders` 表的 `total_amount` 改成 200。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e3f96bada39043db80e6403244fb8517~tplv-k3u1fbpfcp-watermark.image?)

先开启事务：

```sql
START TRANSACTION;
```

`START TRANSACTION` 开启一个事务。后面的修改先留在事务里，不会马上对其他连接可见。

然后执行两条 SQL：

```sql
UPDATE order_items SET quantity = 1 WHERE order_id = 3;

UPDATE orders SET total_amount = 200 WHERE id = 3;
```

这两条 `UPDATE` 必须一起成功。第二条失败，第一条也要回滚，否则金额和明细会对不上。

分别修改订单项数量和订单总金额。

再查询 `orders` 和 `order_items` 的数据。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f8af0e19c621496e8716415091d7bc03~tplv-k3u1fbpfcp-watermark.image?)

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/696b943b02ee4dd4bb06844f520e2f86~tplv-k3u1fbpfcp-watermark.image?)

数据确实改了。

如果发现改错了，想改回去，但记不得原数据，怎么办？

执行 `ROLLBACK` 就行：

```sql
ROLLBACK;
```

`ROLLBACK` 撤销事务内还没提交的修改。执行后，两条 `UPDATE` 都当没发生过。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5a3b0375015d4c3e9953b3e22007b5e9~tplv-k3u1fbpfcp-watermark.image?)

数据会恢复：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cdfc9cdd127d49a6a08c5c96fc7a105d~tplv-k3u1fbpfcp-watermark.image?)

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e118f1008cea47a6a16e5e126442ae88~tplv-k3u1fbpfcp-watermark.image?)

如果确实想提交，执行 `COMMIT`：

```sql
START TRANSACTION;

UPDATE order_items SET quantity = 1 WHERE order_id = 3;

UPDATE orders SET total_amount = 200 WHERE id = 3;

COMMIT;
```

`COMMIT` 提交整笔事务。提交后不能再 `ROLLBACK`，这时修改才会真正保存下来。

数据真正被修改，不能回滚了。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5dcbd8db05d841558b94878df722d250~tplv-k3u1fbpfcp-watermark.image?)

如果只想回滚一部分 SQL，不想回滚全部呢？

需要手动设置保存点：

```sql
START TRANSACTION;

SAVEPOINT aaa;

UPDATE order_items SET quantity = 1 WHERE order_id = 3;

SAVEPOINT bbb;

UPDATE orders SET total_amount = 200 WHERE id = 3;

SAVEPOINT ccc;
```

这里设置了 3 个保存点。

执行这段 SQL，数据确实改了：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/daa1f65396244e10b9c42d8bd0d9d956~tplv-k3u1fbpfcp-watermark.image?)

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/98f1bc6bfe7c4fdd94711a65cb5f853e~tplv-k3u1fbpfcp-watermark.image?)

先回滚到 `ccc`：

```sql
ROLLBACK TO SAVEPOINT ccc;
```

`ccc` 是最后设置的保存点，两条修改都还在。回滚到 `ccc` 不会撤销任何一条 `UPDATE`。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b513594165d74aaaa8265482781c3acb~tplv-k3u1fbpfcp-watermark.image?)

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/04b52bfed97540308b3fac02ce561afa~tplv-k3u1fbpfcp-watermark.image?)

再回滚到 `bbb`：

```sql
ROLLBACK TO SAVEPOINT bbb;
```

再查询两张表，确认 `bbb` 之后设置的状态：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/409590407c3a4531a554cccb8c90b17a~tplv-k3u1fbpfcp-watermark.image?)

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6cd3d76b94e74effae007b0affb8a25c~tplv-k3u1fbpfcp-watermark.image?)

`order_items` 修改成功，`orders` 修改没成功。

这就是 `bbb` 这个保存点保存的状态：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3624c6256ba64b88a3a6c28cb0d5ff3d~tplv-k3u1fbpfcp-watermark.image?)

事务的规则：

`START TRANSACTION` 开启事务后，所有 SQL 都可以 `ROLLBACK`，除非执行 `COMMIT` 提交。

可以设置多个 `SAVEPOINT`，然后 `ROLLBACK TO` 任意一个保存点。

修改多张有关联的表时，事务是必须的。要么全部成功，要么全部不成功。

如果事务还没 `COMMIT`，但已经改了一些表，别的事务能查到修改后的数据吗？

这就涉及事务隔离级别。

PostgreSQL 有 4 个隔离级别：

* `READ UNCOMMITTED`：PostgreSQL 会把它当成 `READ COMMITTED`，不会读到未提交数据。
* `READ COMMITTED`：只读取已提交数据。每条语句开始时取新快照，所以同一事务内两次查询可能不同。
* `REPEATABLE READ`：同一事务内使用同一个快照，多次查询结果一致，也不会出现幻读。
* `SERIALIZABLE`：在 `REPEATABLE READ` 基础上做可串行化检查，冲突时让事务失败并重试。

`READ COMMITTED` 解决了脏读，但可能出现不可重复读和幻读。

`REPEATABLE READ` 解决了不可重复读和幻读，但两个事务仍可能写入不符合串行顺序的数据。

`SERIALIZABLE` 最强，代价是冲突时可能报 `40001`，应用要重试整个事务。

四种级别是数据一致性和并发性能的取舍。一致性越强，冲突和重试越多。

查询当前隔离级别：

```sql
SHOW transaction_isolation;
```

【预期输出】

```text
 transaction_isolation
-----------------------
 read committed
(1 row)
```

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c7baa2d25c6a4ddc963c9f54390bdfad~tplv-k3u1fbpfcp-watermark.image?)

PostgreSQL 默认是 `READ COMMITTED`，一般先用默认级别。

如果事务里有一条语句报错，整个事务会进入 aborted 状态。

这时继续执行 SQL，只会得到：

```text
ERROR:  current transaction is aborted, commands ignored until end of transaction block
```

SQLSTATE 是 `25P02`。

处理方式是先 `ROLLBACK`，或者回滚到报错前的保存点。

## 参考链接

- [PostgreSQL 17 事务](https://www.postgresql.org/docs/17/tutorial-transactions.html)
- [PostgreSQL 17 事务隔离](https://www.postgresql.org/docs/17/transaction-iso.html)
- [PostgreSQL 17 SAVEPOINT](https://www.postgresql.org/docs/17/sql-savepoint.html)

<!-- chapter-nav:start -->
---

← [06.06 SQL 综合练习](./053-SQL综合练习.md) · [返回教程目录](./README.md) · [06.08 PostgreSQL 的视图、存储过程和函数](./055-PostgreSQL的视图、存储过程和函数.md) →
<!-- chapter-nav:end -->
