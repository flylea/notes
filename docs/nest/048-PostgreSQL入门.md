# 06.01 PostgreSQL 入门

后端主要做两件事：把数据库里的数据查出来交给前端，或者把前端提交的数据存进数据库。

学后端，数据库是绕不过去的一步。

这一节从 PostgreSQL 17 开始。

和 Docker 里的进程一样，PostgreSQL 也分服务端和客户端。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cb24542069c642528df69f7781b63d26~tplv-k3u1fbpfcp-watermark.image?)

我们在命令行客户端或者 GUI 客户端里连接 PostgreSQL，发送 SQL 来操作它。

先通过 Docker Desktop 查 PostgreSQL 镜像：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3e845a52a08646088c4caf6e62a752bc~tplv-k3u1fbpfcp-watermark.image?)

点击 run，传入参数：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/33961dc3a8cd4d9c805c2ff096a1caf9~tplv-k3u1fbpfcp-watermark.image?)

这里的 5432 是客户端连接 PostgreSQL 的端口。

指定 volume，把本地目录挂到容器的 `/var/lib/postgresql/data`。这个目录保存数据库文件。

`/Users/guang/postgres` 只是示例目录。Windows 下写成 `D:/xxx` 也可以。

PostgreSQL 官方镜像也声明了这个 volume：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d21fb69df4814ca6b09d860a76169aca~tplv-k3u1fbpfcp-watermark.image?)

还要指定 `POSTGRES_PASSWORD`。它是客户端连接服务端时用的初始密码。

不填的话，容器启动会直接报错：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d048bdc4e9a346e5a954a24e4a8aebef~tplv-k3u1fbpfcp-watermark.image?)

现在容器跑起来了：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d54eef315d2a454bab9b1980f1c7db72~tplv-k3u1fbpfcp-watermark.image?)

镜像里带了 `psql` 命令行工具。先用它连上服务端：

```bash
docker exec -it pg17 psql -U postgres -d postgres
```

【预期输出】

```text
psql (17.x)
Type "help" for help.

postgres=#
```

进入 `psql` 后，提示符会变成 `postgres=#`。

容器里的 `psql` 通过本地 socket 连接，默认不再询问密码。命令里的 `pg17` 要换成你的容器名。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/12cfb210ec46413fa8c1f4d283162bf3~tplv-k3u1fbpfcp-watermark.image?)

现在可以用 SQL 操作数据库了。

先不急着学 SQL，从 GUI 客户端开始。

GUI 客户端有很多，这里用 pgAdmin 4。打开下载页，选择操作系统和 CPU 架构对应的安装包。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8f771e67913f4440a69cbe3cc3778cdf~tplv-k3u1fbpfcp-watermark.image?)

它会让你登录。点下面的 no thanks，直接下载：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/592ec2f05895495da340ff9ca7294659~tplv-k3u1fbpfcp-watermark.image?)

下载后安装并打开，点击 + 号新建连接：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e6b8755152034d25bffb272c4a642c81~tplv-k3u1fbpfcp-watermark.image?)

输入连接名，把密码保存到 keychain：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7b076aa8b54e42d1acf080f15f878d4c~tplv-k3u1fbpfcp-watermark.image?)

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fe94aaf1a22944348e9b473fae832474~tplv-k3u1fbpfcp-watermark.image?)

点击 Test Connection 检查连接：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/02a6fa76b8b54c4aaadf647086fb8754~tplv-k3u1fbpfcp-watermark.image?)

然后点击 ok。

再点击这个连接，进入操作界面：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/778b991cc2f14d99aaf946d057281649~tplv-k3u1fbpfcp-watermark.image?)

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/474c3d7987c642c5a25c0af8e1b2dc00~tplv-k3u1fbpfcp-watermark.image?)

展开数据库，可以看到它下面的表、视图、存储过程和函数：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8bef064519e443b7a58abbb04b6d34fc~tplv-k3u1fbpfcp-watermark.image?)

什么是视图、存储过程和函数，后面再讲。

先点开一张表，看一下里面的数据。客户端会自动执行查询整张表的 SQL：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0bf4bf35997b44e5ad5174d3e80b5a52~tplv-k3u1fbpfcp-watermark.image?)

这就是表里的数据：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1fa9748f06c747739188e32c743b2044~tplv-k3u1fbpfcp-watermark.image?)

点击第一个图标，可以看表的信息，比如多少列、多少行、占多大空间：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/537270f09a3b4f42afcfed0ab12f2e05~tplv-k3u1fbpfcp-watermark.image?)

点击第二个图标，可以修改列定义：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4a46b949944341b8afebb294fd9362ac~tplv-k3u1fbpfcp-watermark.image?)

不要改这个数据库，新建一个来练习。

连接之后，可以看到 PostgreSQL 服务端的全部 database。

PostgreSQL 的层级是 database → schema → table。`public` 是默认 schema。

每个数据库下可以放表、视图、存储过程和函数：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b1551e10ee464e4aa12c041aa7d37bc2~tplv-k3u1fbpfcp-watermark.image?)

最常用的还是表。

上面 5 个按钮分别创建 schema、table、view、stored procedure 和 function。

点击第一个，创建 database：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/71d2cee7bb0a48369e3348b3218298d1~tplv-k3u1fbpfcp-watermark.image?)

也可以直接执行 SQL：

```sql
CREATE DATABASE hello_pg;
```

【预期输出】

```text
CREATE DATABASE
```

创建成功后就能看到这个数据库：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1afa8bd8e7d3421ebd418d98166bd347~tplv-k3u1fbpfcp-watermark.image?)

选中 `hello_pg`，点击创建 table 的按钮：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e3b76c4ccbee4e3ea0454b2241ad3349~tplv-k3u1fbpfcp-watermark.image?)

表名填 `student`。

先建 `id` 列：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c692ce2b473346a9ab68d803d6ed32e0~tplv-k3u1fbpfcp-watermark.image?)

输入描述，选上 primary key 和 identity。

primary key 是主键，用来区分每一行。主键自带唯一和非空约束。

identity 让 PostgreSQL 在插入时自动生成 1、2、3、4 这样的 id。

然后依次创建 `name`、`age`、`sex`、`email`、`create_time`、`status` 列：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/75b57c88448241759286441ce074e339~tplv-k3u1fbpfcp-watermark.image?)

它们分别是名字、年龄、性别、邮箱、创建时间、是否删除。

可以填注释和默认值。

比如 `status` 用 0 表示未删除，1 表示已删除。这叫做逻辑删除。

删除时只把 0 改成 1，不真正删掉数据。

`name` 和 `create_time` 加非空约束。

PostgreSQL 的数据类型有很多：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/453930c61b6a4a729743f49c858acf98~tplv-k3u1fbpfcp-watermark.image?)

整数类有 `SMALLINT`、`INTEGER`、`BIGINT`。

浮点型有 `REAL`、`DOUBLE PRECISION`。

定点型有 `NUMERIC`。

字符串型有 `CHAR`、`VARCHAR`、`TEXT`、`BYTEA`。

日期型有 `DATE`、`TIME`、`TIMESTAMP`、`TIMESTAMPTZ`。

常用的就这几个：

**INTEGER**：整数。

**VARCHAR(100)**：变长字符串，可以指定长度。

**CHAR**：定长字符串，不够的自动补空格。

**DOUBLE PRECISION**：浮点数。

**DATE**：日期，例如 `2023-05-27`。

**TIME**：时间，例如 `10:13`。

**TIMESTAMP**：不带时区的日期和时间。

**TIMESTAMPTZ**：带时区的日期和时间，内部存 UTC。

其余类型用到再查。

`TIMESTAMP` 不带时区，存的是字面时间。会议室、订单这类要跨时区比较的数据，统一用 `TIMESTAMPTZ`。

数据类型设计得这么细，一个目的是存更丰富的信息，另一个目的是节省空间。

点击 apply，会生成建表 SQL：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7726bc5092b640a48609067038b2c61d~tplv-k3u1fbpfcp-watermark.image?)

SQL 分几类。创建数据库、创建表这类修改结构的 SQL 叫 DDL（Data Definition Language）。增删改数据的叫 DML（Data Manipulate Language）。查询数据的叫 DQL（Data Query Language）。

知道这个分类就够了。

建表成功后，点击第三个图标，查询整张表：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8eacc77c17a24a84a39f9b7f2dfc3480~tplv-k3u1fbpfcp-watermark.image?)

可以新增几行数据。每一行叫一条记录（Record）。

可以在下面直接编辑，然后点击 apply：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ec7914c1266c467abc04a19c69b8c7fe~tplv-k3u1fbpfcp-watermark.image?)

不用设置 id，identity 会自动生成。`status` 有默认值，也不用填。

它会生成 insert 语句：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e1dac17b831e49a483273c1a86c2be3f~tplv-k3u1fbpfcp-watermark.image?)

复制下来，后面用 insert 语句插入数据。

点击 apply 后，SQL 执行成功，记录被插入：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/331d4828ca70470bb2e20f7c0de2520b~tplv-k3u1fbpfcp-watermark.image?)

因为之前手动插入过几条，所以 id 自增到了 5，`status` 用了默认值 0。

接下来用 SQL 插入：

```sql
INSERT INTO student (name, age, sex, email, create_time)
VALUES
  ('bbb', 23, 1, 'bbb@qq.com', '2023-05-27 10:50:00'),
  ('ccc', 21, 0, 'ccc@qq.com', '2023-05-26 10:50:00'),
  ('ddd', 22, 1, 'ddd@qq.com', '2023-05-28 10:50:00');
```

这段 `INSERT` 一次写入三条记录。`id` 不写，交给 identity 生成。

在输入框里输入这几条 SQL，选中后点击执行：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cb9cf395d2604199905d4c8d43b46192~tplv-k3u1fbpfcp-watermark.image?)

下面会显示执行结果，3 行都插入成功：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/61222401e88b4d8795d0c6f75217b693~tplv-k3u1fbpfcp-watermark.image?)

再选中查询 SQL 执行：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bcbc26509dcd41609e38a0140aa35fd1~tplv-k3u1fbpfcp-watermark.image?)

下面会展示查询结果，一共 4 行：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/43cb23dab16442ca9680cf3e8bf95dab~tplv-k3u1fbpfcp-watermark.image?)

新增学会了，修改和删除呢？

同样可视化操作一下，然后看 SQL：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8de7ca71957e49f995d73464ae77b836~tplv-k3u1fbpfcp-watermark.image?)

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/780a530ec409476986507fdb8a23c7dc~tplv-k3u1fbpfcp-watermark.image?)

修改和删除的 SQL 分别是这样：

```sql
UPDATE student SET email = 'xxx@qq.com' WHERE id = 10;
```

这条 `UPDATE` 只改 `id = 10` 的那一行。`SET` 后面写新值，`WHERE` 限定范围。

漏掉 `WHERE`，整张表的 `email` 都会被改掉。

```sql
DELETE FROM student WHERE id = 10;
```

这条 `DELETE` 只删 `id = 10` 的记录，其他行不受影响。`WHERE` 是删除条件，漏掉它会清空整张表。

至此，建表、增删改查都过了一遍。

建表语句是这样的。一般不会手写，知道每一段在做什么就行：

```sql
CREATE TABLE student (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name varchar(45) NOT NULL,
  age integer,
  sex integer,
  email varchar(60),
  create_time timestamp NOT NULL,
  status integer DEFAULT 0
);
```

这段 DDL 建出 `student` 表。每列写在括号里，用逗号分隔。

括号里用逗号分隔的每一项是一列。每一列分别指定名字、类型、约束、注释和默认值。

插入记录：

```sql
INSERT INTO student (name, age, sex, email, create_time)
VALUES ('bbb', 23, 1, 'bbb@qq.com', '2023-05-27 10:50:00');
```

这条 `INSERT` 只插入一行。括号里的列和 `VALUES` 里的值按顺序对应。

`id` 没有出现在列清单里，PostgreSQL 会用 identity 自动生成。

更新记录：

```sql
UPDATE student SET email = 'xxx@qq.com' WHERE id = 2;
```

这条 `UPDATE` 把 id 为 2 的邮箱换掉。`WHERE id = 2` 保证只影响这一行。

删除记录：

```sql
DELETE FROM student WHERE id = 2;
```

这条 `DELETE` 删掉 id 为 2 的那一行。执行前先确认 `WHERE` 条件，删错只能靠备份恢复。

查询记录：

```sql
SELECT * FROM student;
```

这条 `SELECT` 返回表里的全部行和全部列。`*` 表示所有列，数据量大时不要这样查。

增删改都很简单，查询可以写得很复杂，下一节再讲。

最后学删除和清空表：

清空用 `TRUNCATE`：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f161834b59dc4e9287b2929e4e3de308~tplv-k3u1fbpfcp-watermark.image?)

点击 review sql：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/568e4fcd2e7e49f4bd275f1496c01175~tplv-k3u1fbpfcp-watermark.image?)

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c70f0a8cffdc4f14912b2da2c106cc23~tplv-k3u1fbpfcp-watermark.image?)

删除表用 `DROP`：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fb7bb88d0ae14962b316d45b62071423~tplv-k3u1fbpfcp-watermark.image?)

按照 SQL 分类，建表、清空、删表属于 DDL。增删改数据属于 DML。查询数据属于 DQL。

这些 SQL 在 psql 里执行也一样：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f5989606aabe4cfc94e371fdd9065cb3~tplv-k3u1fbpfcp-watermark.image?)

平时用 GUI 工具更多一些。

还有一个小技巧。每次写表名都要带数据库名很麻烦，可以先切库：

```sql
\c hello_pg
```

【预期输出】

```text
You are now connected to database "hello_pg" as user "postgres".
```

这就像切到某个目录再执行命令：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8a647b8141594493a9a29a3c4b3ef4b4~tplv-k3u1fbpfcp-watermark.image?)

在 GUI 客户端里也一样，先执行切库，再执行其他 SQL：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1a8e3a2dda0f472dae8980076b370ab3~tplv-k3u1fbpfcp-watermark.image?)

SQL 关键字不区分大小写。大写只是更容易区分关键字。

还记得启动容器时挂的 volume 吗？

之前没有数据，现在有了：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c0acab77ce294379a36f39334b6353c1~tplv-k3u1fbpfcp-watermark.image?)

本地对应的目录也变了：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4c7694e1422543548957e6377c06aa81~tplv-k3u1fbpfcp-watermark.image?)

这样还会丢数据吗？

不会。就算容器坏了，下次换个容器挂上这个目录，数据还在。

## 参考链接

- [PostgreSQL 17 教程](https://www.postgresql.org/docs/17/tutorial.html)
- [PostgreSQL 17 SQL 语法](https://www.postgresql.org/docs/17/sql-syntax.html)
- [PostgreSQL 17 数据类型](https://www.postgresql.org/docs/17/datatype.html)

<!-- chapter-nav:start -->
---

← [05.06 PM2 的作用与适用场景](./047-PM2的作用与适用场景.md) · [返回教程目录](./README.md) · [06.02 用会议室数据练习查询](./049-用会议室数据练习查询.md) →
<!-- chapter-nav:end -->
