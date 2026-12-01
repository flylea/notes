# 29 Supabase

> 前置：[28 本地数据库](28-本地数据库.md) ｜ 下一章：[30 认证与权限](30-认证与权限.md) ｜ 代码：apps/library_app

## 一个人也能有后端

Supabase 提供 Postgres、认证、对象存储和实时订阅。对独立开发者和小团队，省掉了写服务端的时间。

这一章建表、配权限、传文件、订阅变化。

![图书馆的几张表](../assets/images/ch29-er.png)

图 29-1 profiles、books、loans 三张表与 Storage 对象存储（自绘）

## 初始化

```dart
// Flutter 3.50
await Supabase.initialize(
  url: const String.fromEnvironment('SUPABASE_URL'),
  publishableKey: const String.fromEnvironment('SUPABASE_ANON_KEY'),
);
```

`publishableKey` 可以放客户端，权限靠 RLS 控制。旧版参数名是 `anonKey`，新项目用 `publishableKey`。`service_role` 密钥绝不能进客户端。

## 建表

```sql
create table public.books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text not null,
  isbn text,
  description text not null default '',
  stock int not null default 0 check (stock >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.book_copies (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  barcode text not null unique,
  status text not null default 'available'
    check (status in ('available', 'borrowed', 'lost', 'maintenance')),
  location text,
  created_at timestamptz not null default now()
);

create table public.loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  book_id uuid not null references public.books(id),
  copy_id uuid not null references public.book_copies(id),
  status text not null default 'active'
    constraint loans_status_check
    check (status in ('active', 'returned', 'lost')),
  due_at timestamptz not null,
  returned_at timestamptz,
  created_at timestamptz not null default now()
);
```

约束写在数据库里，客户端绕过接口也破坏不了。

`overdue` 不存进表里。它由 `due_at < now()` 推导，第 31 章会用视图把它算出来。存了 `overdue` 就要靠定时任务维护，任务一漏，状态就永远停在 `active`。

`books.stock` 是为了列表查询快而保留的缓存，事实来源是 `book_copies.status`。两者要在同一个事务里更新，或者用触发器维护；第 31 章会讲对账。借阅记录同时保留 `book_id` 和 `copy_id`：`book_id` 方便按书目查询，`copy_id` 定位具体哪一册。写入时必须校验这一册属于这本书。

## RLS

行级安全策略决定“谁能看哪一行”：

```sql
alter table public.loans enable row level security;

create policy "read own loans"
  on public.loans for select
  using (auth.uid() = user_id);

create policy "insert own loans"
  on public.loans for insert
  with check (auth.uid() = user_id);
```

默认拒绝。没有策略的表，客户端查不到任何数据。

### 策略要能走索引

`auth.uid() = user_id` 这种写法，Postgres 可能对每一行都调用一次函数。Supabase 的推荐写法是把它包成子查询，让优化器只算一次：

```sql
create policy "read own loans"
  on public.loans for select
  using ((select auth.uid()) = user_id);
```

同时给过滤列建索引：

```sql
create index loans_user_id_idx on public.loans (user_id, created_at desc);
```

没有索引，每次查“我的借阅”都是全表扫描。数据到几万行时，列表页会明显变慢。

策略里不要写 `now()` 之外的易变函数做复杂判断，更不要 `join` 大表。RLS 的每一行都要执行，成本会乘上行数。

### 借书要用 RPC

扣库存和写借阅必须在一个事务里：

```sql
create or replace function public.borrow_book(p_book_id uuid)
returns public.loans
language plpgsql
security definer
as $$
declare
  v_loan public.loans;
begin
  update public.books
     set stock = stock - 1
   where id = p_book_id and stock > 0;
  if not found then
    raise exception '库存不足';
  end if;

  insert into public.loans (user_id, book_id, due_at)
  values (auth.uid(), p_book_id, now() + interval '30 days')
  returning * into v_loan;

  return v_loan;
end;
$$;
```

`security definer` 让函数以定义者权限执行。函数体要自己校验 `auth.uid()`，别把权限放大。

还要固定 `search_path`：

```sql
create or replace function public.borrow_book(p_book_id uuid)
returns public.loans
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 所有表名写全限定名：public.books、public.loans
end;
$$;
```

不固定 `search_path`，攻击者可以在自己的 schema 里建同名表或函数，劫持 `security definer` 函数的解析结果。Supabase 的数据库检查器会把这条标成 `Function Search Path Mutable`。

固定之后，函数体里所有对象都要写 schema 前缀。少写一个 `public.`，运行时就报“表不存在”。

## 项目与迁移

Supabase 项目不是“在网页上点点点”。表结构、策略、函数都要进版本库，否则换环境、回滚、多人协作全乱。

用 CLI 管理迁移：

```bash
supabase init
supabase start
supabase migration new create_books
supabase db reset
supabase db push
```

`supabase start` 在本机拉起完整栈：Postgres、Auth、Storage、Studio、API。默认 API 在 54321，数据库在 54322，Studio 在 54323。本地开发不花钱，也不怕把线上数据改坏。

`migration new` 生成一个带时间戳的 SQL 文件，你把建表语句写进去。`db reset` 清空本地库，按顺序重放所有迁移和种子数据。`db push` 把迁移应用到远端。

已经手动建过表，可以用 `supabase db diff -f add_isbn` 生成差异迁移。它能省事，但生成结果要逐行审查：索引、策略、函数体经常需要手写补充。

种子数据放 `supabase/seed.sql`，只放开发用的假数据，不要放真实用户信息。每次 `db reset` 都会执行它，测试才能从固定状态开始。

迁移文件一旦推送到共享环境，就不要再改。改历史迁移，别人的本地库和线上库会分叉。需要修正，追加一条新迁移。

## 表设计

建表时有几个决定，后面很难改。

主键用 `uuid` 还是 `bigint`？对外暴露的 ID 用 `uuid`，不可枚举，深链安全；内部流水表用 `bigint`，索引小、写入快。混用时，外键类型要一致，别一个 `uuid` 一个 `text`。

时间统一用 `timestamptz`，不要用 `timestamp`。前者带时区，跨地区用户不会差 8 小时。默认值 `now()`，由数据库生成，不信任客户端时间。

金额用整数分，别用 `numeric` 加浮点运算。显示时再除以 100。

软删除用 `deleted_at timestamptz`，查询时过滤 `deleted_at is null`。不要用布尔 `is_deleted`，布尔丢了“什么时候删的”，排查和恢复都难。软删除要和唯一索引配合，否则删掉的记录还占着唯一键。

审计字段至少三个：`created_at`、`updated_at`、`created_by`。`updated_at` 用触发器维护，别指望每个客户端都记得更新。

约束尽量写进数据库：`not null`、`check`、`unique`、外键。客户端校验是体验，数据库约束是底线。两者都要有，不能只做一边。

索引按查询建，不按“可能有用”建。`loans(user_id, created_at desc)` 支撑“我的借阅按时间倒序”；`books(title)` 支撑按书名搜索的前缀匹配。索引多了拖慢写入，还会占空间。

## RLS 深入

策略分四种操作，各管一段：

| 操作 | 子句 | 作用 |
| --- | --- | --- |
| select | `using` | 能看到哪些行 |
| insert | `with check` | 能插入哪些行 |
| update | `using` + `with check` | 能改哪些行、改成什么 |
| delete | `using` | 能删哪些行 |

`update` 最容易漏 `with check`。只写 `using (auth.uid() = user_id)`，用户能改自己的行，但能把 `user_id` 改成别人。必须加 `with check (auth.uid() = user_id)`，保证改完还是自己的。

策略要指定角色。不写 `to authenticated`，默认对所有角色生效，包括匿名用户。匿名用户没有 `auth.uid()`，`= null` 永远不成立，看起来“安全”，但策略意图不清楚，后面加匿名访问时容易出事。

一个操作可以有多条策略，彼此是“或”的关系。多条策略不会互相收紧，只会放宽。想收紧，只能改策略本身，不能再加一条“更严格”的。

测试策略不要靠猜。在 SQL 编辑器里切换角色：

```sql
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001"}';
select * from public.loans;
```

看返回行数对不对。再换成另一个用户，确认看不到别人的数据。RLS 的错误通常表现为“返回空”，不是报错，不测试根本发现不了。

性能上，策略里的函数调用要包成子查询；过滤列要有索引；避免在策略里 join 大表。数据量到十万行，一条没走索引的策略能让列表页超时。

## RPC 的边界

数据库函数适合“必须原子”的操作：扣库存、转账、占座。它不适合当通用 API 层。

判断标准：一次操作要读写多张表，且中间状态不能被别人看到，就该用函数。只查一张表、只做过滤，用 PostgREST 的查询接口就够。

函数参数用明确的类型，不要收 `jsonb` 再自己解析。类型是契约，调用方传错会立刻报错。

返回值用表类型或组合类型，客户端能直接映射。返回 `void` 的函数，调用方不知道成功还是失败，只能靠异常。

错误用 `raise exception` 加错误码：

```sql
raise exception '库存不足' using errcode = 'P0001';
```

客户端根据错误码分支，不要匹配中文文案。文案会改，错误码不会。

并发要加锁。两个人同时借最后一本，`update ... where stock > 0` 只有一个能成功，另一个 `not found`。这是乐观锁，够用。需要“先查再改”的逻辑，用 `select ... for update` 锁行，避免两个事务读到同一个旧值。

死锁要预防。多个函数按不同顺序锁表，会互相等待。约定全局锁顺序，比如永远先锁 `books` 再锁 `loans`。

`security definer` 函数要审代码。它以创建者权限运行，能绕过 RLS。函数里必须自己校验调用者身份，不能假设“调用方已经检查过”。

## 文件上传

![封面上传的五个步骤](../assets/images/ch29-upload.png)

图 29-2 从选择到展示（自绘）

```dart
// Flutter 3.50
final path = '${user.id}/${DateTime.now().millisecondsSinceEpoch}.jpg';
await supabase.storage.from('covers').upload(
      path,
      file,
      fileOptions: const FileOptions(
        contentType: 'image/jpeg',
        upsert: false,
      ),
    );

final url = supabase.storage.from('covers').getPublicUrl(path);
```

四个细节：

- 路径带用户 ID，RLS 才能按目录限制写入。
- `contentType` 不传，浏览器可能把图片当成下载文件。
- `upsert: false` 防止同名覆盖别人的文件；要覆盖时先校验所有权。
- Web 端没有 `File`，用 `uploadBinary(path, bytes)`，从 `XFile.readAsBytes()` 拿数据。

上传前先压缩。手机拍的照片动辄 4 MB，封面只需要 1200 像素宽：

```dart
// Flutter 3.50
final compressed = await FlutterImageCompress.compressWithFile(
  file.path,
  minWidth: 1200,
  quality: 82,
);
```

服务端也要限制大小和类型。客户端压缩可以被绕过，存储桶策略里配置 `file_size_limit` 和 `allowed_mime_types` 才是底线。

限制要同时写在桶配置和上传函数里，前者拦截客户端直传，后者拦住服务端内部调用。

Storage 也要配策略。公开桶适合封面，私有桶要用签名 URL：

```dart
final signed = await supabase.storage
    .from('private')
    .createSignedUrl(path, 60);
```

## 实时

![实时只做通知](../assets/images/ch29-realtime.png)

图 29-3 变更经过复制与过滤到达客户端（自绘）

```dart
// Flutter 3.50
final channel = supabase
    .channel('loans')
    .onPostgresChanges(
      event: PostgresChangeEvent.all,
      schema: 'public',
      table: 'loans',
      filter: PostgresChangeFilter(
        type: PostgresChangeFilterType.eq,
        column: 'user_id',
        value: user.id,
      ),
      callback: (payload) => ref.invalidate(myLoansProvider),
    )
    .subscribe();

ref.onDispose(() => supabase.removeChannel(channel));
```

实时订阅适合“别人改了数据，我这边要看到”。不要用它替代正常查询，重连和漏消息都要处理。

三个限制要提前知道：

- 一个订阅只能带一个 filter，作用在单表的单列上，不能按关联表字段过滤。要按“书的分类”订阅，得把分类冗余到借阅表。
- 断线重连期间的事件会丢。重连成功后主动 `refetch` 一次，不要假设订阅没断过。
- RLS 仍然生效。用户只能收到自己有权限的行，配置错了表现为“订阅成功但收不到消息”。

更稳的模式是“订阅只做通知，数据靠查询”：收到变更后不直接拼 payload，而是让 Provider 重新拉一次。这样即使漏了几条事件，下一次查询也能对齐。

如果页面不在前台，订阅应该暂停。移动端后台保持 WebSocket 会耗电，系统也可能直接断开。用 `AppLifecycleListener` 在 `resumed` 时重连并刷新。

## Storage 深入

存储桶分公开和私有。封面适合公开：CDN 缓存、加载快、不消耗签名请求。借阅凭证、发票这类文件必须私有，用签名 URL 临时授权。

公开桶不等于“谁都能写”。上传、覆盖、删除仍然由 `storage.objects` 上的策略控制：

```sql
create policy "upload own cover"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
```

`storage.foldername(name)` 把对象路径按 `/` 切开，第一段是用户 ID。路径设计成 `${userId}/...`，策略才能按目录隔离。路径里带上时间戳或随机串，防止同名覆盖。

签名 URL 有有效期，别把它存进数据库。每次展示时现生成，过期时间按场景定：预览 60 秒，下载 5 分钟。链接被转发后，在有效期内仍然可用，敏感文件要缩短时效。

图片变换能按尺寸返回，省流量。它是付费功能，免费项目可能不可用；上线前确认套餐，别在开发环境能用、生产环境 404。

公开桶走 CDN，更新同名文件后 CDN 可能还返回旧图。文件名带内容哈希，或者上传后调用缓存刷新。直接覆盖同名文件，用户会看到旧封面。

孤儿文件要清理。上传成功但数据库写入失败，文件就留在桶里。定期列出前缀、和数据库比对，删除没有引用的对象。清理任务用定时函数或本地脚本，别手动点。

## Realtime 深入

Postgres Changes 依赖逻辑复制。表要加入 `supabase_realtime` publication，否则订阅成功但收不到任何事件。

```sql
alter publication supabase_realtime add table public.loans;
```

它有三个硬限制，选型前必须知道。

第一，过滤只能作用在单表单列。想订阅“某个分类下的借阅”，借阅表里没有分类列，就做不到。解决办法是冗余列，或者改用 Broadcast。

第二，事件不保证顺序，也不保证不丢。断线期间的变化不会补发。收到事件后重新查询，才是可靠模式。

第三，每个订阅都占连接。几百个用户同时在线，连接数很快到套餐上限。高并发场景用 Broadcast：服务端主动推消息到频道，客户端订阅频道，不依赖数据库复制。

Presence 用来显示“谁在线”，比如“3 人正在看这本书”。它适合短期状态，不适合持久化，断线就消失。

私有频道要在数据库里配 `realtime.messages` 的 RLS 策略，否则任何人都能订阅。公开频道只适合公告类信息。

实时功能的测试比普通接口难。断网、切后台、重连、多设备同时操作，都要手动验证。至少准备两台设备，一台改数据，一台看是否收到。

## Edge Functions

有些逻辑不适合放数据库函数：调用第三方 API、处理 Webhook、生成 PDF。Edge Functions 跑在 Deno 上，适合这类短任务。

```bash
supabase functions new send-due-reminder
supabase functions serve send-due-reminder
supabase functions deploy send-due-reminder
```

函数默认校验 JWT。公开 Webhook 要关掉校验，改用签名验证，别直接裸奔。

服务端密钥放 `supabase secrets set`，不要写进代码。函数运行时通过 `Deno.env.get` 读取。

冷启动是常态。几秒的延迟对后台任务无所谓，对用户点击的接口就不合适。需要低延迟的逻辑，放数据库函数或常驻服务。

函数要幂等。重试、重复投递都会发生，用事件 ID 去重，别重复发提醒。

## 本地测试

后端代码也要测试，不是“数据库的东西没法测”。

数据库函数用 pgTAP：

```bash
supabase test db
```

测试文件放 `supabase/tests/`，断言函数返回值、异常、权限。`borrow_book` 至少测三种情况：有库存、无库存、重复借阅。

RLS 用 SQL 脚本测。切换角色、设置 JWT 声明、查询，断言行数。把脚本放进 CI，每次迁移都跑一遍。

客户端集成测试连本地 Supabase，不连生产。测试数据用固定 UUID，跑完清理。不要让测试依赖执行顺序，每个测试自己准备数据。

`supabase db lint` 能查出函数的安全问题，比如 `search_path` 未固定、`security definer` 权限过大。放进 CI，比人工审查可靠。

## 运维

上线后关注四件事：慢查询、连接数、存储用量、错误日志。

慢查询看 `pg_stat_statements`，按总耗时排序。列表页慢，通常是缺索引或 RLS 策略没走索引。加索引前先 `explain analyze`，别盲目加。

连接数看数据库面板。移动端短连接多，容易打满。用连接池（Supavisor）复用连接，客户端不要每次请求都新建连接。

存储用量按桶统计。用户上传的原图最占空间，压缩和清理能省一大半。设置单文件大小上限，防止有人传几百 MB 的视频。

备份策略按数据重要程度定。免费套餐的备份能力有限，重要数据要自己定期导出。生产库开启 PITR 后，可以恢复到任意时间点，但这是付费能力，上线前确认。

错误日志要能按请求 ID 串起来。客户端生成 `X-Request-Id`，函数和数据库日志都带上，排查时能还原整条链路。

## 安全清单

上线前逐条确认：

- 所有表都开了 RLS，没有例外。
- 每张表都有 select/insert/update/delete 策略，或明确禁止某个操作。
- `update` 策略同时有 `using` 和 `with check`。
- 所有 `security definer` 函数固定了 `search_path`，并自行校验身份。
- 客户端只有 anon key，仓库里搜不到 service_role。
- Storage 桶有大小和类型限制，私有文件用签名 URL。
- Realtime 私有频道配了 `realtime.messages` 策略。
- Edge Functions 的公开端点有签名校验，不是裸奔。
- 迁移文件进了版本库，线上结构和仓库一致。
- 备份和恢复演练过，不是“配置了就算”。

这份清单不追求一次全绿，但每一条都要有明确结论：做了，或者知道为什么暂时不做。

## 查询与分页

PostgREST 把表暴露成 REST 接口，查询能力比想象中强：

```dart
// Flutter 3.50
final rows = await supabase
    .from('books')
    .select('id, title, author, stock')
    .order('created_at', ascending: false)
    .range(0, 19);
```

`range` 是闭区间，`0..19` 是 20 条。分页时 `range(page * 20, page * 20 + 19)`，别算错边界，多一条少一条都会让“加载更多”出现重复或空缺。

只选需要的列。`select('*')` 方便，但会把大字段一起传回来，流量和解析成本都上去了。列表页选摘要字段，详情页再查全文。

关联查询用嵌入资源：

```dart
// Flutter 3.50
final loans = await supabase
    .from('loans')
    .select('id, due_at, books(title, author)')
    .eq('user_id', user.id);
```

一次请求拿到借阅和书名，省掉 N+1。嵌入太深会生成复杂 join，超过两层就拆成多次查询，别让一个接口承担整个页面。

总数和分页要分开考虑。精确 `count` 在大表上很贵，每次翻页都算一遍，数据库压力很大。列表页不需要“共 12,345 条”时，用 `hasMore` 判断，不要 count。

## 搜索

中文搜索是图书馆应用的难点。

Postgres 的 `to_tsvector` 默认按空格分词，中文整句会被当成一个词。`simple` 配置不切词，搜“三体”匹配不到“三体全集”。这不是配置问题，是中文分词需要额外扩展。

三个可选方案：

| 方案 | 成本 | 效果 |
| --- | --- | --- |
| `pg_trgm` 三元组 + GIN | 低，装扩展即可 | 模糊匹配、拼写容错，短词一般 |
| `zhparser` 等中文分词扩展 | 中，需要安装扩展 | 按词匹配，效果好 |
| 外部搜索服务 | 高，多一套系统 | 最强，支持相关性排序 |

小项目先用 `pg_trgm`：

```sql
create extension if not exists pg_trgm;
create index books_title_trgm_idx on public.books using gin (title gin_trgm_ops);
```

查询用 `ilike '%关键词%'`，索引会生效。没有 `pg_trgm`，模糊查询是全表扫描，几万行就明显卡。

搜索输入要防抖，服务端要限流。用户每敲一个字打一次数据库，既慢又容易被刷。客户端防抖 300 毫秒，服务端按用户限速。

搜索结果要能解释。“按相关度”需要评分函数，`ts_rank` 或 `similarity` 都行。没有评分，结果按 ID 排序，用户觉得“搜得不准”。

搜索词要做长度限制和转义，`%`、`_` 在 `like` 里是通配符，用户输入会被当成模式。

## 并发与唯一性

“同一用户不能同时借同一本书两次”，这条规则要靠数据库保证。

部分唯一索引最直接：

```sql
create unique index loans_active_unique
  on public.loans (user_id, book_id)
  where status = 'active';
```

只有 `active` 的记录参与唯一性，归还后可以再借。应用层先查再插有竞态，两个请求同时通过检查，唯一索引会拦住第二个，返回 23505 错误。客户端把这个错误映射成“你已借过这本书”。

库存扣减用条件更新，不要“先查库存再减”。两条语句之间别人可能已经借走。

限流放数据库或网关。登录、搜索、借阅都要限，按用户和 IP 两个维度。只按 IP，校园网出口相同，会误伤一片；只按用户，未登录接口没有用户 ID。

## 多租户

如果这套系统要给多个图书馆用，每张业务表加 `tenant_id`，RLS 里同时判断用户和租户。

```sql
create policy "read own tenant books"
  on public.books for select to authenticated
  using (tenant_id = (select auth.jwt() ->> 'tenant_id')::uuid);
```

租户 ID 放 JWT 的自定义 claim，登录时写入。不要在客户端传 `tenant_id` 参数，那等于让用户自己选租户，越权只差一次改包。

跨租户的统计数据用视图或函数，单独授权。不要让客户端直接查全表再过滤。

租户隔离最容易出的问题是“忘了加条件”。新加一张表，RLS 没写，数据就裸了。迁移模板里带上 `tenant_id` 和默认策略，比事后审查可靠。

## 回滚与迁移

迁移只能向前，回滚要靠新的迁移。

删除列之前，先确认没有客户端在用。老版本 App 可能还会读这个字段，删了会崩。流程是：先停止写入，观察一个版本周期，再从代码里移除读取，最后删列。

改列类型要新建列、双写、回填、切换、删旧列。直接 `alter column type` 会锁表，大表上几分钟不可用。

加索引用 `create index concurrently`，不阻塞写入。普通 `create index` 会锁表，线上慎用。

迁移要在预发环境跑一遍，记录耗时。几分钟的迁移和几小时的迁移，上线方案完全不同。

回滚预案要写清楚：哪一步出错、恢复到什么状态、由谁执行。只写“有问题就回滚”，真出事没人知道怎么回。

## 成本控制

Supabase 的账单主要由四部分组成：数据库、存储、带宽、实时消息。

数据库按套餐有容量和连接数上限。历史数据归档到冷表，别把所有日志都留在主库。

存储按 GB 计费，原图最贵。客户端压缩、服务端限制尺寸、定期清理孤儿文件，三件事能省一半以上。

带宽按出站流量计费。列表返回大字段、图片不压缩、Realtime 推全量数据，都会放大流量。能缓存的走 CDN，能增量传的别传全量。

实时消息按条数和连接数计费。订阅粒度太细、频道太多，成本会失控。一个页面一个频道，别给每个列表项建订阅。

函数调用按次数和时长计费。轮询改推送，长任务拆短，能省不少。

上线前做一次容量估算：日活、人均请求、平均响应大小、图片占比。算出来的数字和套餐对比，别等账单出来才发现超了。

## 错误映射

服务端错误要翻译成客户端能处理的东西。

PostgREST 返回 `PostgrestException`，带 `code`、`message`、`details`、`hint`。业务分支看 `code`，不要看 `message`。`message` 是给人读的，可能被本地化或改写。

常见错误码：

| 错误码 | 含义 | 客户端处理 |
| --- | --- | --- |
| `23505` | 唯一约束冲突 | 提示“已存在”，或跳转到已有记录 |
| `23503` | 外键不存在 | 刷新列表，记录已被删除 |
| `42501` | RLS 拒绝 | 提示无权限，检查登录态 |
| `P0001` | 自定义业务异常 | 展示异常文案 |
| `PGRST301` | JWT 过期 | 刷新会话或重新登录 |

`42501` 特别容易被误判成“网络错误”。RLS 拒绝返回的是权限错误，不是 404，也不是空数组。把三种情况分开，用户才知道是登录过期还是真的没数据。

自定义异常带错误码，客户端才能精确分支。只抛“库存不足”文本，多语言和文案调整都会影响逻辑。

错误上报要脱敏。SQL 错误里可能带表名、列名、参数值，生产日志里不要原样存用户输入。

## 数据导入

初始书目通常来自 Excel 或 CSV。导入做不好，会留下几千条脏数据。

导入分三步：预检、写入、报告。

预检检查必填字段、ISBN 校验位、重复记录、外键引用。预检不通过的行不写，生成一份带行号的错误清单。

写入用批量 `upsert`，按 ISBN 或外部 ID 去重。逐条插入几千行会很慢，还容易中途失败留下半套数据。

报告告诉操作者：成功多少、跳过多少、失败多少、失败原因。没有报告，用户不知道导入是否完整。

大批量导入放后台任务，不要卡在请求里。几万行数据可能跑几分钟，HTTP 连接早就超时了。

导入的幂等性靠唯一键。同一份文件导入两次，结果应该一样，不能产生重复书目。

## 审计与统计

借阅是有业务价值的数据，谁在什么时候借了什么，要能追溯。

审计表只追加，不更新、不删除。字段包括操作人、动作、对象、旧值、新值、时间、请求 ID。写入用触发器或业务函数，不依赖客户端上报。

审计表会快速增长。按月分区，或者定期归档到冷存储。查询只用最近几个月，历史数据留档即可。

统计不要实时算全表。每日汇总到一张 `daily_stats` 表，报表查汇总。实时 `count(*)` 在大表上很贵，还会和业务查询抢资源。

统计口径要写进文档。“借阅量”是借出次数还是借阅读者数，两个数字差很多。口径不清，报表永远对不上。

汇总任务要可重跑。某天数据算错，重跑当天任务就能修正；如果汇总是增量累加，重跑会翻倍，必须能按日期覆盖。

## 时区与到期

到期时间用 `timestamptz`，计算用数据库时间，不要用客户端时间。

`now() + interval '30 days'` 是 30 个 24 小时，不是“30 个自然日”。跨夏令时地区会差一小时。需要自然日时，用 `date + 30` 再转回时间戳。

展示时转成用户本地时区。存 UTC，显示本地，这条规则不能反。

逾期判断不要存状态。`due_at < now()` 就是逾期，查询时算。存了 `overdue` 就要定时任务维护，任务失败状态就错。

到期提醒按天扫描，不要每分钟扫全表。给 `due_at` 建索引，只查未来 24 小时内到期的记录。

## 性能排查

列表页慢，按这个顺序查：

1. 请求本身耗时，还是渲染耗时？看网络面板。
2. SQL 有没有走索引？`explain analyze` 看执行计划。
3. 返回的数据量多大？是不是 `select('*')` 带了大字段。
4. RLS 策略是否每行都调用函数？
5. 是否有 N+1 查询？列表 20 条发了 21 个请求。

最常见的三个原因：缺索引、RLS 没优化、一次查太多。对应办法是加索引、把 `auth.uid()` 包成子查询、只选需要的列。

不要凭感觉优化。先测量，再改一处，再测量。一次改五处，不知道哪处起了作用。

## 连接与超时

移动端直连数据库要用连接池。Supabase 提供 Supavisor，分事务模式和会话模式。短请求用事务模式，连接用完立刻归还；长事务、临时表、`set` 会话变量用会话模式。

选错模式会出现“预处理语句不存在”“变量丢失”这类怪错误。客户端默认配置通常够用，自己调参前先看文档。

每条查询都要有超时。PostgREST 有默认超时，但客户端也要设，否则弱网下用户一直等。列表页 5 秒、详情 8 秒、导出 30 秒，按场景定。

限制返回行数。没有 `limit` 的查询在大表上会拖垮数据库，也会让客户端解析几 MB JSON。接口层加默认上限，比如 100 行，超出要求分页。

重试要避开写操作。查询失败重试是安全的，`insert` 重试可能产生两条记录。写操作靠唯一键或幂等键保证，不靠盲目重试。

## RLS 的三个泄漏点

开了 RLS 不等于安全，三个地方仍会漏。

第一，视图。Postgres 的视图默认以拥有者权限执行，会绕过基表的 RLS。建视图时加 `security_invoker = true`，让它按调用者权限执行：

```sql
create view public.my_loans with (security_invoker = true)
as select * from public.loans;
```

第二，`security definer` 函数。它以创建者权限运行，函数里忘了过滤 `auth.uid()`，调用者就能读到全部数据。每个 definer 函数都要当成公开 API 审查。

第三，外部表和服务端密钥。用 service_role 的脚本、定时任务、Edge Function 不受 RLS 限制。这些代码里的过滤条件要自己写对，不能指望数据库兜底。

还有一个隐蔽的点：`public` schema 里的表默认可能被 PostgREST 暴露。新建表后确认它是否该被 API 访问，不该就撤销权限，或者放到私有 schema。

每次加表、加视图、加函数，都问一句：它的权限边界在哪，谁验证过。

## 常见错误

### 把 service_role 打进客户端

密钥一旦进包，等于把数据库交给别人。客户端只用 anon key。

### 忘记开 RLS

表默认对 anon 角色开放，数据全裸。建表后第一件事就是开 RLS。

### 用客户端事务

两次独立请求之间可能被别人插入。跨表一致性放数据库函数。

### 订阅不取消

页面退出后 channel 还在，回调访问已销毁的 Provider。`ref.onDispose` 里移除。

## 练习

1. 建 `books` 和 `loans` 表，开启 RLS。
2. 写一个 `borrow_book` 函数，处理库存不足。
3. 上传一张封面，分别用公开 URL 和签名 URL 访问。

## 检查点

```bash
cd apps/library_app
flutter analyze
flutter test
flutter run -d chrome
```

预期：

```text
No issues found!
All tests passed!
```

未登录查询 `loans` 返回空数组；登录后只看到自己的记录。Flutter 3.50.1 已接入 PATH，且没有 Supabase 项目，运行未实测。
