<!-- status: verified -->

# RLS：策略、私有 helper 与越权测试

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

## 策略变化后要重新取数

管理员修改成员角色后，已经打开的页面不会自动重新执行 RLS。前端要失效成员、项目和任务查询，让下一次请求带回新的身份结果。

如果用户被移出组织，下一次请求可能返回空数组而不是错误。页面要能区分“没有数据”和“没有权限”，至少给出返回组织列表的入口。RLS 保护了数据，但用户体验仍然要由前端补上。

下一章把这些策略映射成界面能力：同一个按钮为什么在组织管理员、项目编辑者和观察者眼里应该不同。
