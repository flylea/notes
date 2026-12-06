# 06.01 PostgreSQL 入门

## 两个人订到同一间房

A301 在同一时段出现了两条预订。两行 `start_time` 都写着 09:00，字段类型是 `timestamp`。一条按北京时间填，一条按 UTC 填，数字一模一样，实际差了八小时。

谁都没填错，是字段类型把时区吞了。再往前追一步，这两条记录本来就不该同时存在。原来的流程是“一间会议室一张 Excel，谁要订就口头说一声”，问题从第一天就埋下了：

- 数据有两个副本，两个人同时改，后保存的覆盖前一个。
- 日期是手打的字符串，排序只能靠肉眼。
- 想统计“上周哪间房最忙”，只能一格一格数。

数据库接管的就是这三件事：同一份数据只存一个地方；每列有类型，日期就是日期；可以按条件查询，不用自己数格子。

这一节用 PostgreSQL 17 建好会议室项目的三张表。先认识表、行、列和约束，再启动数据库，最后把规则写进建表语句。

## 先把表、行、列对上

关系数据库把数据放在二维表里。

- 表（table）是一类东西的集合。`users` 只放人，`rooms` 只放会议室，`bookings` 只放“谁在什么时候订了哪间房”。
- 行（row）是表里的一条完整记录。`users` 的一行是一个用户，`bookings` 的一行是一次预订。
- 列（column）是一条记录里的一个字段。`users` 有 `name`、`email`、`created_at` 这些列。

每列都有一个类型。`start_time` 是时间，`capacity` 是整数，`status` 是一组固定字符串。类型不只决定“能存什么”，还决定怎么比较、怎么排序、能不能带时区。

主键（primary key）是一行的身份证。它不能重复、不能为空，一张表只能有一个主键。`users.id`、`rooms.id`、`bookings.id` 都是主键。没有主键，`UPDATE` 少写一个 `WHERE` 就可能改到全表，删除也只能靠一堆字段拼条件。

外键（foreign key）是指向另一张表的列。`bookings.room_id` 里存的是房间 id，这个值必须能在 `rooms.id` 里找到。没有外键，应用里一个手滑就能写出指向不存在房间的预订，报表里会多出一行查不到详情的“幽灵房”。

约束（constraint）是写在表上的规则。`NOT NULL` 禁止空值，`UNIQUE` 禁止重复，`CHECK` 限制取值范围，外键限制引用关系。规则写进数据库以后，绕过 Nest、直接敲 SQL 也破不了。

索引（index）是额外的有序结构，用来避免每次查询都扫全表。它像书后面的目录：先查位置，再翻到那一页。代价是每次写入都要顺手维护它。主键底下会自动配一个索引，普通外键列在 PostgreSQL 里不会自动建索引，需要时得自己加。

![图 06.01-1 从应用和 psql 到三张表的路径](../../assets/0601-1-connection-path.svg)

> **图 06.01-1** 从应用和 psql 到三张表的路径

## 用容器起一个 17

本机装没装 PostgreSQL 不重要，容器里跑一个更接近线上：版本固定，卸载也不留残渣。先确认 5432 没被占：

```bash
lsof -nP -iTCP:5432 -sTCP:LISTEN
```

没有输出才继续。有输出就换 5433，或者先停掉占用进程。

```bash
docker run --name pg17 \
  -e POSTGRES_PASSWORD='booking_dev_pwd' \
  -e POSTGRES_DB=booking \
  -e TZ=Asia/Shanghai \
  -p 5432:5432 \
  -v pg17-data:/var/lib/postgresql/data \
  -d postgres:17
```

`POSTGRES_DB` 让镜像初始化时直接建出 `booking` 库。`POSTGRES_PASSWORD` 只在数据目录为空的第一次初始化时生效；卷里已经有数据，改这个环境变量不会改密码。

等两秒，确认它真的能接受连接：

```bash
docker exec pg17 pg_isready -U postgres -d booking
```

【预期输出】

```text
/var/run/postgresql:5432 - accepting connections
```

`accepting connections` 只说明进程在监听端口，不代表库、表、权限都对。容器反复重启就先看 `docker logs pg17`，九成是数据目录权限或旧卷版本不兼容。

## 进 psql，建三张表

```bash
docker exec -it pg17 psql -U postgres -d booking
```

提示符变成 `booking=#`。`psql` 是 PostgreSQL 自带的命令行客户端，不经过任何应用代码。

PostgreSQL 的层级是 database → schema → table。`booking` 是 database，`public` 是默认 schema，建表时没写 schema 就会落在 `public`。

会议室系统的核心只有三张表：谁（`users`）、在哪（`rooms`）、订了什么时段（`bookings`）。

```sql
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role          text NOT NULL DEFAULT 'USER'
                CHECK (role IN ('ADMIN', 'USER')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE rooms (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL UNIQUE,
  capacity   integer NOT NULL CHECK (capacity > 0),
  location   text NOT NULL,
  equipment  text[] NOT NULL DEFAULT '{}',
  status     text NOT NULL DEFAULT 'AVAILABLE'
             CHECK (status IN ('AVAILABLE', 'MAINTENANCE')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE bookings (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  room_id    uuid NOT NULL REFERENCES rooms (id) ON DELETE RESTRICT,
  start_time timestamptz NOT NULL,
  end_time   timestamptz NOT NULL,
  status     text NOT NULL DEFAULT 'PENDING'
             CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
  remark     text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bookings_time_order CHECK (end_time > start_time)
);

CREATE INDEX idx_bookings_room_time
  ON bookings (room_id, start_time, end_time);
CREATE INDEX idx_bookings_user ON bookings (user_id);
```

这段 DDL 里有四个决定，值得逐个说清。

第一，时间统一用 `timestamptz`。它内部存 UTC，显示时按会话的 `TimeZone` 换算。`timestamp` 只存字面量，谁写进来就永远是什么，跨时区必出事。开头那场事故就是 `timestamp` 造成的。

第二，`CHECK` 把取值范围写进表里。`role` 只能是 `ADMIN` 或 `USER`，`capacity` 必须大于 0，`end_time` 必须晚于 `start_time`。这些规则绕过应用也破不了。

第三，外键动作要先想清楚语义。用户注销时，他的预订跟着 `CASCADE` 删掉；会议室不能随便删，历史预订要留证据，所以用 `RESTRICT` 挡住。

第四，索引按查询建。查“某间房某天有没有空”会用到 `(room_id, start_time, end_time)`。复合索引从最左列开始生效，单独查 `start_time` 用不上它。`bookings.user_id` 也单独建一个，查“我的预订”时才不用全表扫。

建完确认一下：

```sql
\dt
```

【预期输出】

```text
          List of relations
 Schema |   Name   | Type  |  Owner
--------+----------+-------+----------
 public | bookings | table | postgres
 public | rooms    | table | postgres
 public | users    | table | postgres
(3 rows)
```

## 类型选错，后面全是补丁

`timestamp` 和 `timestamptz` 的差别，在本地开发时经常看不出来，一跨时区就炸。会议室、订单、日志这类要比较先后的时间，统一用 `timestamptz`。

金额不要用 `float`。二进制浮点存不下 `0.1`，几次加减后会出现 `0.30000000000000004`。用 `numeric(12, 2)`，数据库按十进制精确计算。

主键用 `uuid` 还是自增整数，取决于 id 会不会出现在 URL 里。自增整数会暴露“这个月有多少单”，`uuid` 不会。代价是 `uuid` 占 16 字节，随机分布也会让索引写入更分散。会议室这个量级不用纠结。

## 你现在能做什么

- 说清表、行、列、主键、外键、约束和索引各自管什么
- 用容器启动 PostgreSQL 17，并用 psql 连进去
- 建出会议室项目的三张表
- 判断时间、金额和主键该用什么类型

下一节把 14 条预订灌进这三张表，再用它们练习会议室项目每天都会用到的查询。

<!-- chapter-nav:start -->
---

← [05.06 PM2 的作用与适用场景](../05-容器化/06-PM2的作用与适用场景.md) · [返回教程目录](../../README.md) · [06.02 用会议室数据练习查询](02-用会议室数据练习查询.md) →
<!-- chapter-nav:end -->
