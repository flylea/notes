# 项目协作台需求与验收

## 产品目标

让小团队在一个组织内管理多个项目，在项目中创建任务、评论、附件和活动记录。用户可以属于多个组织，但在一个组织内只拥有一套成员身份。

首版只解决以下问题：

- 组织管理员邀请成员，并调整成员角色。
- 项目负责人在组织内创建项目，添加项目成员。
- 项目成员查看看板、创建任务、移动任务和发表评论。
- 观察者只能读取，不能修改项目内容。
- 所有数据按组织和项目隔离，跨租户请求必须失败。

首版不包含计费、公开分享链接、跨组织任务移动和复杂自动化规则。

## 角色

组织角色：

| 角色 | 范围 | 主要能力 |
| --- | --- | --- |
| owner | 整个组织 | 管理组织、成员、所有项目和账单 |
| admin | 整个组织 | 管理成员和项目，不能删除组织 |
| member | 整个组织 | 进入被授权的项目 |

项目角色：

| 角色 | 范围 | 主要能力 |
| --- | --- | --- |
| manager | 单个项目 | 管理项目成员、项目设置和全部任务 |
| editor | 单个项目 | 创建、编辑、移动任务，发表评论 |
| viewer | 单个项目 | 只读查看项目、任务和评论 |

组织 owner 和 admin 可以管理组织内全部项目。普通 member 只有在拥有项目成员记录后，才能进入对应项目。

## 能力

前端和后端使用同一组能力名称：

| 能力 | owner | admin | member + manager | member + editor | member + viewer |
| --- | --- | --- | --- | --- | --- |
| `project:read` | 是 | 是 | 是 | 是 | 是 |
| `project:update` | 是 | 是 | 是 | 否 | 否 |
| `member:manage` | 是 | 是 | 是 | 否 | 否 |
| `task:create` | 是 | 是 | 是 | 是 | 否 |
| `task:update` | 是 | 是 | 是 | 是 | 否 |
| `task:delete` | 是 | 是 | 是 | 否 | 否 |
| `comment:create` | 是 | 是 | 是 | 是 | 否 |
| `attachment:upload` | 是 | 是 | 是 | 是 | 否 |

能力判断遵循默认拒绝。没有匹配规则时返回 `false`，不要用“只要登录就允许”兜底。

## 数据对象

| 对象 | 所属范围 | 关键字段 |
| --- | --- | --- |
| organization | 租户根 | `id`、`slug`、`name` |
| organization_member | 组织 | `organization_id`、`user_id`、`role` |
| project | 组织 | `id`、`organization_id`、`name`、`status` |
| project_member | 项目 | `project_id`、`user_id`、`role` |
| task | 项目 | `id`、`project_id`、`title`、`status`、`position`、`version` |
| comment | 任务 | `id`、`task_id`、`author_id`、`body` |
| attachment | 项目或任务 | `id`、`project_id`、`task_id`、`storage_path` |
| activity | 项目 | `id`、`project_id`、`actor_id`、`action`、`payload` |

任务、评论和附件都保留可追溯的项目外键。只靠前端传入的项目 id 判断权限不够，数据库策略必须能从资源反查到组织。

## 路由

```text
/orgs/:orgSlug
/orgs/:orgSlug/projects
/orgs/:orgSlug/projects/:projectId/board
/orgs/:orgSlug/projects/:projectId/tasks/:taskId
/orgs/:orgSlug/settings/members
```

URL 表达资源范围，不表达授权结果。用户直接输入一个不属于自己的项目地址时，服务端返回无权限，前端显示可恢复的错误页。

## 验收场景

1. 未登录用户访问项目地址，被送到登录页；登录后回到原地址。
2. 已登录但不是组织成员，不能通过猜 URL 读取组织、项目或任务。
3. 组织 member 没有项目成员记录时，项目列表不显示该项目，直接请求也失败。
4. viewer 看不到创建、编辑、删除按钮；绕过界面直接发写请求仍被拒绝。
5. editor 可以移动任务和发表评论，但不能邀请成员或删除项目。
6. 两个 editor 同时移动同一任务时，后提交的请求收到版本冲突，界面提示刷新后重试。
7. owner 把成员从组织移除后，该成员已有会话不能继续读取组织数据。
8. 附件下载必须经过授权，不能通过替换对象路径读取其他项目文件。

每条验收都要同时检查界面和请求结果。只验证按钮是否隐藏，无法证明数据安全。
