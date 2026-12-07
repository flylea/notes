# 06.08 PostgreSQL 的视图、存储过程和函数

和 PostgreSQL 服务端建立连接后，可以看到它下面所有 database。

每个 database 包含表、视图、存储过程和函数：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/97557d444a2446769c21b93976c58121~tplv-k3u1fbpfcp-watermark.image?)

表的增删改查已经学过了。

视图、存储过程、函数分别是什么？

先看视图。

用之前的 `customers`、`orders` 表建一个视图：

```sql
CREATE VIEW customer_orders AS
SELECT
  c.name AS customer_name,
  o.id AS order_id,
  o.order_date,
  o.total_amount
FROM customers c
JOIN orders o ON c.id = o.customer_id;
```

下面的 `SELECT` 语句很熟悉。它关联 `customers`、`orders`，查出顾客名、订单号、日期和金额。

前面加上 `CREATE VIEW ... AS`，就是把这个查询的结果保存成视图。

查询刚创建的视图：

```sql
SELECT * FROM customer_orders;
```

这段查询查看视图返回的数据。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a744c384856142cb9849d82839295fa8~tplv-k3u1fbpfcp-watermark.image?)

视图有什么好处？

最直接的是简化查询。之前要写一堆 SQL，现在只查视图就行。

还能控制权限，让开发者只看到需要的字段。

视图一般只用来查询。增删改限制比较多，比如只允许单表视图修改，不在视图里的字段要有默认值等。

了解即可。

再看存储过程。

这段 SQL 创建一个存储过程，传入 `customer_id`，查出所有关联订单：

```sql
CREATE PROCEDURE get_customer_orders(IN p_customer_id integer)
LANGUAGE sql
AS $$
  SELECT o.id AS order_id, o.order_date, o.total_amount
  FROM orders o
  WHERE o.customer_id = p_customer_id;
$$;
```

这段 SQL 创建存储过程，参数是客户 id。

PostgreSQL 不需要先改分隔符，函数体直接写在 `$$ ... $$` 之间。

函数体写在 `$$ ... $$` 之间，里面的分号不会提前结束整条 `CREATE` 语句。

过程内部执行一个查询，`p_customer_id` 是传入的参数。

创建这个存储过程：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/968a0bd7d21d44d9b50a3351e3b6e305~tplv-k3u1fbpfcp-watermark.image?)

刷新，就能看到刚创建的存储过程：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4b357a81cae34c32bf0957e2d6c9c958~tplv-k3u1fbpfcp-watermark.image?)

点击第二个图标就可以传参数调用：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b7f800792e654f999b5c7e6183328b5c~tplv-k3u1fbpfcp-watermark.image?)

也可以在 SQL 里调用：

```sql
CALL get_customer_orders(5);
```

调用格式是 `CALL 存储过程(参数)`。这里的参数 `5` 会传给 `p_customer_id`。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b1958a5c84d74e6690bc651e2908a70d~tplv-k3u1fbpfcp-watermark.image?)

存储过程可以封装一些 SQL，用的时候传参数调用。

如果调用时需要返回值，可以用函数。

比如一个求平方的函数：

```sql
CREATE FUNCTION square(x numeric)
RETURNS numeric
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  RETURN x * x;
END;
$$;
```

PostgreSQL 的 `CREATE FUNCTION` 要声明参数和返回类型。这里参数是 `numeric`，返回值也是 `numeric`。

`LANGUAGE plpgsql` 指定函数体用 PL/pgSQL 写。

`BEGIN`、`END` 之间是函数体，`RETURN` 返回结果。

PostgreSQL 创建函数不需要额外打开全局配置。

创建成功后：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/553524ecde574780bdf7250c5d1753b9~tplv-k3u1fbpfcp-watermark.image?)

就能在 SQL 里用了：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7c5a5d773fd441848c84450b78b92dd3~tplv-k3u1fbpfcp-watermark.image?)

比如创建一个视图：

```sql
CREATE VIEW order_items_view AS
SELECT product_name, price FROM order_items;
```

这段 SQL 创建视图，只保留商品名和价格两列。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/86a4e4b5291345db82a24af6645a8529~tplv-k3u1fbpfcp-watermark.image?)

在视图上使用函数：

```sql
SELECT product_name, square(price) FROM order_items_view;
```

这段查询从视图取数，并对价格调用 `square` 函数。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6d017e9a9dfb49c3aafa8a46df7cf3d8~tplv-k3u1fbpfcp-watermark.image?)

也可以图形化调用函数：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0cdc27e41ff440d2b66529c3c817198a~tplv-k3u1fbpfcp-watermark.image?)

这个函数没什么实际意义。再创建一个有用的：

```sql
CREATE FUNCTION get_order_total(p_order_id integer)
RETURNS numeric(10, 2)
LANGUAGE plpgsql
AS $$
DECLARE
  total numeric(10, 2);
BEGIN
  SELECT SUM(quantity * price)
  INTO total
  FROM order_items
  WHERE order_id = p_order_id;

  RETURN total;
END;
$$;
```

函数 `get_order_total` 接收 `integer` 类型的订单 id，返回 `numeric(10, 2)`。

声明 `total` 变量，执行订单项的求和查询，把结果放进 `total`，也就是 `SELECT INTO`。

最后返回 `total`。

调用：

```sql
SELECT id, get_order_total(id) FROM orders;
```

这段查询对每个订单调用函数，算出订单总额。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7f444958cfd846c48324e1d30e6ace83~tplv-k3u1fbpfcp-watermark.image?)

自己算算对不对：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4e7c71045af044508600b0d4f4c91f83~tplv-k3u1fbpfcp-watermark.image?)

id 为 3 的订单总额是对的：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d142d163654b4ab0b9147738a702e05e~tplv-k3u1fbpfcp-watermark.image?)

这就是自定义函数。

如果函数里要判断、加锁、抛错，用 PL/pgSQL。

只做一条查询，用 `LANGUAGE sql` 更简单。

## 参考链接

- [PostgreSQL 17 CREATE VIEW](https://www.postgresql.org/docs/17/sql-createview.html)
- [PostgreSQL 17 CREATE PROCEDURE](https://www.postgresql.org/docs/17/sql-createprocedure.html)
- [PostgreSQL 17 CREATE FUNCTION](https://www.postgresql.org/docs/17/sql-createfunction.html)

<!-- chapter-nav:start -->
---

← [06.07 PostgreSQL 的事务和隔离级别](./054-PostgreSQL的事务和隔离级别.md) · [返回教程目录](./README.md) · [06.09 使用 Node 操作 PostgreSQL 的两种方式](./056-使用Node操作PostgreSQL的两种方式.md) →
<!-- chapter-nav:end -->
