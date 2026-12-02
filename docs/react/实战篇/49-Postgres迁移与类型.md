<!-- status: verified -->

# Postgres schema、迁移与类型生成

前端已经写好查询：

```ts
const { data } = await supabase.from("tasks").select("*");
```

浏览器却返回：

```text
relation "public.tasks" does not exist
```

页面代码没有语法错误，问题是数据库还没有这张表。协作台的数据结构不能靠控制台里随手点几张表，它需要一份可重复执行的 schema：新环境能从零建起来，旧环境能按顺序升级，前端还能拿到对应的 TypeScript 类型。

## 先画归属链

协作台的核心表按租户范围排列：

```text
organizations
  organization_members
  projects
    project_members
    tasks
      comments
      attachments
    activities
```

组织是租户根。项目属于组织，任务属于项目，评论和附件再属于任务。每条资源都保留能反查到组织的外键，RLS 才能从一行任务判断当前用户是否属于它的组织。

主键统一使用 UUID。UUID 可以在客户端生成临时 id，也不会因为自增序列暴露数据量。时间字段统一使用 `timestamptz`，数据库保存带时区的时间，界面再按用户所在时区格式化。

枚举用于状态和角色：

```sql
create type public.organization_role as enum ('owner', 'admin', 'member');
create type public.project_role as enum ('manager', 'editor', 'viewer');
create type public.task_status as enum ('todo', 'in_progress', 'review', 'done');
```

枚举让数据库拒绝拼错的状态值，但新增枚举值需要迁移。状态经常变化时，可以改用带约束的文本列；角色和任务状态这种边界稳定的字段，枚举更清楚。

## 第一版迁移

```sql
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.organization_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  status text not null default 'active',
  created_at timestamptz not null default now()
);
```

`organization_members` 用复合主键表达“一个用户在一个组织里只有一条成员记录”。项目保留 `organization_id`，即使可以通过成员表反查，也把租户边界直接写进资源行，策略和索引都更直接。

任务表需要版本和位置：

```sql
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  status public.task_status not null default 'todo',
  position numeric not null default 0,
  version integer not null default 1,
  assignee_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tasks_board_idx
  on public.tasks (project_id, status, position, id);
```

`version` 用于并发更新。两个用户同时拖动同一张任务时，更新语句带上旧版本号，只有一个请求能成功。`position` 用数值类型，方便在两个相邻位置之间插入；具体排序算法留到拖拽章节。

索引按真实查询建。看板通常按项目和状态筛选，再按位置排序，所以索引以 `project_id, status, position` 开头。只建一个 `project_id` 索引，数据库仍然要为每次看板查询排序。

## 关联表与级联删除

评论、附件和项目成员都需要外键。外键不只是“关联一下”，它决定删除项目时哪些行跟着消失：

```sql
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  author_id uuid not null references auth.users(id),
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);

create table public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.project_role not null default 'viewer',
  primary key (project_id, user_id)
);
```

`on delete cascade` 适合“父资源不存在，子资源也没有意义”的关系。删除任务时评论一起删除，删除项目时项目成员和任务一起删除。审计日志不要级联删除，它需要保留历史，可以把外键改成 `on delete set null` 并保存快照字段。

`on delete restrict` 适合“还有子资源时不允许删除父资源”。组织里还有项目时，是否允许直接删除组织？如果业务要求先归档或转移项目，就用 restrict 让数据库拒绝误删。

删除策略要和产品规则一致。前端弹出“确认删除”不能替代外键约束；数据库的删除行为才是最终结果。

## 统计与视图不要复制事实

项目卡片需要任务总数和已完成数。可以在查询时聚合：

```sql
select
  p.id,
  p.name,
  count(t.id) as task_count,
  count(t.id) filter (where t.status = 'done') as done_count
from public.projects p
left join public.tasks t on t.project_id = p.id
where p.organization_id = $1
group by p.id, p.name;
```

也可以建一个只读视图。视图不保存数据，只把常用聚合封装起来，前端查询更简单。不要为了卡片速度在项目表里维护 `task_count` 字段，再靠触发器更新；任务频繁变化时，计数字段很容易和真实行数不一致。

数据量很大、聚合确实成为瓶颈时，再考虑物化视图或统计表。那时要接受“统计有延迟”，并设计刷新策略。第一版先用普通查询，等 Profiler 和数据库指标证明需要优化。

## 触发器维护时间

`updated_at` 不应该依赖每个客户端记得写：

```sql
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger tasks_touch_updated_at
before update on public.tasks
for each row execute function private.touch_updated_at();
```

触发器函数放在 `private` schema，避免被 PostgREST 暴露成公开 API。更新任务标题、状态或位置时，数据库统一刷新时间，客户端不需要也不能伪造。

活动日志也应该由触发器追加，而不是让客户端插入。客户端可以漏写、重试或伪造历史；数据库触发器看到的是一次已经成功的事务，记录才可信。

## 迁移要能前进，也要能回滚

每条迁移只做一件事。建表和加策略分开，加列和回填数据分开，创建索引和切换读写路径分开。这样失败时能定位到具体步骤，也更容易在预览环境重放。

新增非空列时，先加可空列，再回填，最后加约束：

```sql
alter table public.tasks add column priority integer;
update public.tasks set priority = 2 where priority is null;
alter table public.tasks alter column priority set not null;
```

直接加 `not null` 会让已有行立即失败。大表回填还要分批执行，避免一次事务锁住太久。生产环境先演练，再决定是否需要维护窗口。

迁移文件一旦推送，不再修改。发现约束写错，新增迁移修正。把旧迁移改掉，已经执行过的环境不会重新执行，新环境却会得到不同结构。

## 生成前端类型

推送迁移后生成类型：

```bash
pnpm dlx supabase gen types typescript --linked \
  > apps/react_collab/src/lib/database.types.ts
```

生成文件应该提交到仓库。前端构建不依赖本地 Supabase CLI，CI 也不需要为了类型检查再连一次数据库。每次 schema 变化后重新生成，并在代码审查里检查差异。

使用生成类型创建客户端：

```ts
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export const supabase = createClient<Database>(url, publishableKey);
```

查询结果会自动带上表结构：

```ts
const { data, error } = await supabase
  .from("tasks")
  .select("id, title, status, version")
  .eq("project_id", projectId)
  .order("position");
```

`data` 的字段来自生成类型。列名拼错时 TypeScript 会报错，新增列后类型也会跟着出现。类型只描述数据库形状，不描述业务规则；标题长度、角色能力和状态转换仍然要在 SQL 与前端共同校验。

![schema 迁移与类型生成的顺序](../assets/实战篇/ch-49/postgres-schema-migrations-concept.svg)

*图 49-1：迁移是结构事实，生成类型只是把这份事实带进 TypeScript。*

## 迁移评审看什么

评审迁移时，先看它会不会锁表，再看它会不会破坏旧版本前端。新增可空列通常安全；删除列、改列类型、加非空约束会影响正在运行的代码。发布顺序要和兼容性匹配。

一条实用规则是“先扩展，再迁移，最后收缩”：

1. 新增列或新表，旧代码仍然能运行。
2. 部署同时写新旧结构的代码，回填历史数据。
3. 确认没有旧代码读取后，再删除旧列。

迁移文件名要能看出目的，例如 `20261202120000_create_tasks.sql`。一个文件里不要同时建五张表、改三个策略、加两个触发器。出错时，越小的迁移越容易定位和重放。

生产迁移前先在预览项目执行一次，记录耗时和锁等待。大表加索引可以使用并发建索引，但要在事务外执行，并确认 Supabase 的迁移方式支持。不要直接在生产控制台手动补 SQL，否则下一次 `db push` 会产生不可预测的差异。

## 生成类型和手写类型分开

`database.types.ts` 由数据库生成，不要手改。业务层可以在它上面定义更窄的类型：

```ts
type TaskRow = Database["public"]["Tables"]["tasks"]["Row"];
type TaskCard = Pick<TaskRow, "id" | "title" | "status" | "version">;
```

`TaskCard` 是界面真正需要的字段，查询时也只 select 这些列。生成类型描述整行，业务类型描述当前组件的契约。两者分开，数据库新增列不会自动扩散到所有组件。

插入和更新类型也要从生成类型派生：

```ts
type TaskInsert = Database["public"]["Tables"]["tasks"]["Insert"];
type TaskUpdate = Database["public"]["Tables"]["tasks"]["Update"];
```

不要把所有字段都标成可选来“方便”。该由数据库默认值生成的字段，可以从 Insert 类型里省略；该由服务端计算的字段，不应该出现在客户端提交类型里。

## 枚举变化要单独评估

任务状态增加 `blocked` 时，迁移可以执行 `alter type ... add value`。但 PostgreSQL 的枚举值不能轻易删除或重命名，旧数据仍然引用旧值。把状态当枚举，适合变化少的稳定集合。

新增枚举值后，前端标签映射也要更新。TypeScript 的联合类型如果来自生成文件，会跟着出现新值；手写的 `Record<TaskStatus, string>` 会立刻报缺少键。这个报错是好事，它迫使界面为每个状态准备文案。

如果状态需要排序、颜色和转换规则，可以在代码里维护一张状态表，而不是在多个组件里写 `if`。数据库负责允许哪些值，前端负责这些值怎样显示。

默认值也属于 schema。`created_at default now()` 和 `version default 1` 能减少客户端漏填字段；需要数据库计算的字段不要要求前端传。生成类型会把有默认值的列标成可选，前端仍然要理解默认值代表什么。

## 类型生成后的常见偏差

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 类型里有表，运行时报不存在 | 只生成了类型，没推送迁移 | 先 `db push` |
| 运行时有列，类型里没有 | 生成文件过期 | 重新生成并提交 |
| 插入类型要求必填字段 | 数据库没有默认值 | 补默认值，或在插入时提供 |
| 关联查询类型变复杂 | 没有写清楚关系 | 检查外键和 select 语法 |

生成类型不是运行时校验。客户端仍然可能发送空标题、超长评论或不属于当前项目的 id。数据库约束负责兜底，前端校验负责尽早告诉用户。

## 让 schema 服务业务

表结构写完不代表可以开始堆页面。先确认每个核心操作都能落到一条明确的 SQL：

- 创建组织时同时写入 owner 成员。
- 接受邀请时写入成员并标记邀请已用。
- 移动任务时检查版本并更新位置。
- 删除项目时级联删除任务、评论和附件记录。
- 查询看板时按项目和状态命中索引。

如果一个操作需要前端连续发三次请求才能保持一致性，就应该考虑数据库函数或事务。跨表写入放在一个事务里，失败时一起回滚，才不会留下半个组织或半个项目。

下一章接入 Auth。数据库知道 `auth.users` 里有哪些用户，但用户怎样登录、刷新会话、确认邮箱和完成 OAuth 回调，仍然需要前端与 Supabase Auth 配合。
