<!-- status: verified -->

# RLS：策略、私有 helper 与越权验证

任务表已经启用 RLS，前端却还能读到其他组织的任务：

```sql
select id, title, organization_id
from public.tasks
limit 5;
```

返回结果里出现了不属于当前组织的项目。原因可能不是策略写错，而是表根本没有启用 RLS，或者策略只限制了 `select`，没有限制 `insert` 和 `update`。RLS 是 PostgreSQL 的行级访问控制，只有显式开启并配置策略，数据库才会按当前身份过滤行。

## 先开启，再写策略

```sql
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.tasks enable row level security;
alter table public.comments enable row level security;
alter table public.attachments enable row level security;
alter table public.activities enable row level security;
```

没有策略时，开启 RLS 的结果是“默认拒绝”。这对新表是安全的：前端一开始读不到任何行，开发者会立刻发现缺少策略。不要先写一个 `using (true)` 让界面跑起来，再打算以后收紧；这样的策略很容易被带到生产。

Supabase 的匿名请求和登录请求使用不同角色。匿名请求通常只有 `anon`，登录后是 `authenticated`。策略要明确授权给谁：

```sql
create policy "authenticated can read own organizations"
on public.organizations
for select
to authenticated
using (private.is_org_member(id, (select auth.uid())));
```

`service_role` 会绕过 RLS，只应该出现在受控的服务端任务。不要把 service role key 放进浏览器，否则所有策略都等于没有。

## 私有 helper 避免策略递归

组织成员策略需要查询 `organization_members`，但成员表本身也启用了 RLS。直接在策略里查成员表，可能触发成员表策略，形成递归。解决方法是用 `security definer` 函数在私有 schema 里查询：

```sql
create schema if not exists private;

create or replace function private.is_org_member(
  target_org uuid,
  target_user uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = target_org
      and m.user_id = target_user
  );
$$;
```

`security definer` 让函数以定义者身份执行，绕过成员表自身的 RLS。函数只返回布尔值，不泄露成员行。`stable` 表示同一语句内结果稳定，优化器可以缓存。`search_path = ''` 防止攻击者创建同名表劫持查询。

函数权限要收窄：

```sql
revoke all on function private.is_org_member(uuid, uuid) from public;
grant execute on function private.is_org_member(uuid, uuid) to authenticated;
```

不要把 helper 放到 `public` schema。PostgREST 会把 public schema 的函数暴露成 RPC，匿名用户可能直接调用。私有 schema 不暴露，只允许策略内部使用。

## 项目与任务的授权链

项目读取需要组织成员身份，或者组织管理员能力：

```sql
create or replace function private.can_read_project(
  target_project uuid,
  target_user uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    join public.organization_members m
      on m.organization_id = p.organization_id
    where p.id = target_project
      and m.user_id = target_user
      and (
        m.role in ('owner', 'admin')
        or exists (
          select 1
          from public.project_members pm
          where pm.project_id = p.id
            and pm.user_id = target_user
        )
      )
  );
$$;
```

组织 owner 和 admin 可以读取组织内所有项目，普通 member 必须拥有项目成员记录。这个规则集中在一个函数里，项目、任务、评论和附件策略都调用它，避免每个策略各写一遍。

任务策略：

```sql
create policy "project members can read tasks"
on public.tasks
for select
to authenticated
using (private.can_read_project(project_id, (select auth.uid())));
```

评论通过任务反查项目：

```sql
create policy "project members can read comments"
on public.comments
for select
to authenticated
using (
  exists (
    select 1
    from public.tasks t
    where t.id = comments.task_id
      and private.can_read_project(t.project_id, (select auth.uid()))
  )
);
```

策略里的 `exists` 会按行执行，索引很重要。`tasks.project_id`、`comments.task_id`、`project_members(project_id, user_id)` 都要有索引，否则每次读取都可能全表扫描。

## USING 和 WITH CHECK 都要写

`using` 决定哪些旧行可见或可被更新，`with check` 决定写入后的新行是否合法。只写 `using`，用户可能把任务改到不属于自己的项目：

```sql
create policy "editors can update tasks"
on public.tasks
for update
to authenticated
using (private.can_edit_project(project_id, (select auth.uid())))
with check (private.can_edit_project(project_id, (select auth.uid())));
```

如果更新会改变 `project_id`，`using` 检查旧项目，`with check` 检查新项目。两个条件都通过，更新才生效。删除只写 `using` 就够了，因为删除不产生新行。

插入策略的 `with check` 还要检查作者字段：

```sql
create policy "members can create comments"
on public.comments
for insert
to authenticated
with check (
  author_id = (select auth.uid())
  and exists (
    select 1
    from public.tasks t
    where t.id = task_id
      and private.can_comment_project(t.project_id, (select auth.uid()))
  )
);
```

不能让客户端自己决定 `author_id`。即使前端传了当前用户 id，策略仍然要再检查一次。数据库不信任请求体。

![RLS 在请求链中的位置](../assets/实战篇/ch-53/rls-policies-concept.svg)

*图 53-1：请求带 JWT 进入 PostgREST，策略通过私有 helper 查成员关系，未通过的行不可见。*

## 越权验证要模拟真实身份

在 Supabase SQL Editor 里直接执行查询，通常是以管理员身份运行，会绕过 RLS。要验证策略，需要模拟登录用户：

```sql
begin;

select set_config(
  'request.jwt.claims',
  json_build_object('sub', '<user-uuid>', 'role', 'authenticated')::text,
  true
);
set local role authenticated;

select id, title
from public.tasks
where project_id = '<other-project-uuid>';

rollback;
```

这里使用了事务和 `set local`，验证结束后回滚，不留下状态。切换不同用户 id，分别检查组织管理员、项目编辑者和观察者的结果。观察者应该能读到任务，但更新语句影响 0 行。

验证写入时不要只看 `select`。用 `update ... returning *` 检查是否真的改了行，再在回滚前查一次。跨租户更新、把任务移到别的项目、伪造评论作者，都要单独验证。

不要把验证 SQL 写进前端。它需要受控数据库连接和高权限，只适合在本地或 CI 的数据库任务里执行。前端能做的只是显示 403 和可恢复提示。

## 策略性能与常见错误

| 错误 | 结果 | 修正 |
| --- | --- | --- |
| 只开 RLS 不写策略 | 全部拒绝 | 按操作补策略 |
| 只写 USING | 写入可越权 | 补 WITH CHECK |
| 策略里查同一张表 | 递归或变慢 | 用 security definer helper |
| 忘记授权 authenticated | 登录后也读不到 | 检查 policy 的 `to` |
| helper 没有 search_path | 可能被劫持 | 设置 `search_path = ''` |
| 缺少外键索引 | 策略逐行全表扫描 | 为连接列建索引 |

策略不是越多越好。一个表按 `select`、`insert`、`update`、`delete` 分开写，每个策略只回答一种操作。把四个操作塞进一个 `for all` 策略，`using` 和 `with check` 的语义容易混淆。

## RPC 不会自动继承表的策略

数据库函数如果以 `security definer` 运行，会以定义者身份访问表，可能绕过调用者的 RLS。函数内部必须自己检查 `auth.uid()` 和能力，不能因为“调用者已经登录”就默认安全。

```sql
create or replace function public.archive_project(target_project uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_manage_project(target_project, auth.uid()) then
    raise exception '没有归档项目的权限' using errcode = '42501';
  end if;

  update public.projects
  set status = 'archived'
  where id = target_project;
end;
$$;
```

函数参数是外部输入。`target_project` 可能来自手改请求，不能假设它属于当前组织。能力函数内部会反查项目所属组织，再查成员关系，这才是完整授权。

`security invoker` 函数会继承调用者的 RLS，适合简单查询；`security definer` 适合需要跨表写入或绕过递归策略的操作。选哪种由函数职责决定，不要为了省事全部用 definer。

## 策略变更也要走迁移

策略是数据库结构的一部分，修改策略要写迁移，不要在控制台点完就结束。迁移文件记录旧策略、删除语句和新策略，预览环境才能重放。

```sql
drop policy if exists "project members can read tasks" on public.tasks;

create policy "project members can read tasks"
on public.tasks
for select
to authenticated
using (private.can_read_project(project_id, (select auth.uid())));
```

发布策略前先在预览环境用不同角色验证。策略收得太紧会让正常用户读不到数据，收得太松会泄露租户数据。两种错误都比普通页面 bug 严重，因为它们不会在开发者的管理员账号下暴露。

## 多租户查询要能走索引

RLS 策略会对每一行执行条件。条件里查成员表时，如果没有索引，数据库可能为每条任务重复扫描成员表。为连接列建索引：

```sql
create index organization_members_user_idx
  on public.organization_members (user_id, organization_id);

create index project_members_user_idx
  on public.project_members (user_id, project_id);

create index tasks_project_idx
  on public.tasks (project_id);
```

用 `explain analyze` 看实际执行计划，不要只看查询耗时。策略函数标记为 `stable` 后，优化器可以在一次语句里复用结果；如果函数里调用了易变函数，每行都可能重新计算。

成员关系变化不频繁，可以在函数里缓存结果，但缓存必须随成员变更失效。直接依赖 PostgreSQL 的查询计划缓存更简单，先保证索引正确，再考虑应用层缓存。

## 拒绝和空结果要区分

RLS 的 `select` 策略不通过时，查询通常返回空数组，而不是 403。前端看到空数组，不能一律显示“暂无数据”；用户可能已经失去权限，只是数据库没有告诉他。

项目详情可以先查成员关系或能力，再查任务。能力查询失败显示无权限页，任务为空显示空状态。两步查询会增加一次请求，但能让错误更清楚。

写入被策略拒绝时通常返回 403 或 PostgreSQL 错误码。前端要把它映射成“没有权限”，不要重试十次。权限错误不是网络抖动，重试不会成功。

## 视图和统计也受 RLS 影响

在 Supabase 里创建视图时，默认可能以视图拥有者的权限执行。把视图设为 `security_invoker = true`，让它继承查询者的 RLS：

```sql
create view public.project_task_counts
with (security_invoker = true)
as
select project_id, count(*) as total
from public.tasks
group by project_id;
```

如果视图以定义者权限运行，普通用户可能通过聚合看到不属于自己的项目数量。视图不是天然的脱敏层，它仍然要经过底层表和函数权限。

统计 RPC 也一样。返回计数的函数要自己检查成员关系，或者用 invoker 让 RLS 生效。不要因为返回值只是一个数字，就忽略它可能泄露的业务信息。

## 策略审查清单

上线前逐表检查：

- 是否启用了 RLS。
- 是否为 select、insert、update、delete 分别写了策略。
- 是否同时有 `using` 和 `with check`。
- 策略授权的角色是否是 `authenticated`。
- helper 是否在 private schema，是否设置了 `search_path = ''`。
- 关联列是否有索引。
- 函数是否检查了调用者身份，而不只检查参数。

把清单放进迁移评审，不要靠记忆。每新增一张表，就补一组策略和一条越权验证 SQL。漏掉一张表的 RLS，可能让整个租户边界失效。

## 策略之外还要有业务校验

RLS 能判断“能不能改这一行”，但不一定知道“这个状态转换是否合法”。观察者不能改任务，编辑器可以改，但编辑器也不能把已完成任务直接改回待办，如果产品要求先验收。

状态转换、标题长度、负责人必须是项目成员，这些规则放在数据库函数或约束里。策略负责租户和角色边界，函数负责业务规则。两层都通过，写入才算有效。

策略和函数都要有清晰的错误码。前端根据错误码区分权限、冲突和校验失败，不要从数据库返回的长文本里猜原因。

错误码应该稳定，文案可以本地化。

同一个错误码不要在不同函数里表示完全不同的含义。

错误码表要放进接口文档。

前端也按同一张表处理。

## 策略变化后要重新取数

管理员修改成员角色后，已经打开的页面不会自动重新执行 RLS。前端要失效成员、项目和任务查询，让下一次请求带回新的身份结果。

如果用户被移出组织，下一次请求可能返回空数组而不是错误。页面要能区分“没有数据”和“没有权限”，至少给出返回组织列表的入口。RLS 保护了数据，但用户体验仍然要由前端补上。

下一章把这些策略映射成界面能力：同一个按钮为什么在组织管理员、项目编辑者和观察者眼里应该不同。
