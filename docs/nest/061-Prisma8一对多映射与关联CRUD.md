# 07.03 Prisma 8 一对多映射与关联 CRUD

上一节给用户加身份证，外键上必须有唯一约束。

这次换成部门和员工。

一个部门有多名员工。

一名员工只属于一个部门。

这就是一对多。

先看关系在表里怎么放。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bfa9952b7f154b889fadcf0cfe7e1170~tplv-k3u1fbpfcp-watermark.image?)

外键放在员工表。

`employees.department_id` 指向 `departments.id`。

部门表里不放员工 id 数组。

数据库的一列只能放一个值，塞不下一串 id。

所以一对多的规则只有一句：外键在“多”的那边。

Prisma 8 会在部门模型上补一个数组字段，方便反向查询。

这个数组不落库。

它只是查询入口。

接着把两个模型写进契约。

```prisma
// prisma/contract.prisma
// use prisma-8

model Department {
  id        Uuid       @id @onCreate(uuid())
  name      String     @unique
  employees Employee[]
  createdAt TimestamptzString @default(now()) @map("created_at")

  @@map("departments")
}

model Employee {
  id           Uuid   @id @onCreate(uuid())
  name         String
  phone        String
  department   Department @relation(fields: [departmentId], references: [id], onDelete: Cascade)
  departmentId Uuid   @map("department_id")
  createdAt    TimestamptzString @default(now()) @map("created_at")

  @@index([departmentId])
  @@map("employees")
}
```

这里 `Employee.departmentId` 是外键。

这段契约只把外键放在员工表，部门这边的数组只负责反查。

`@relation` 只写在员工这一侧。

`Department.employees` 是反向数组。

在反向字段上再写一遍 `@relation`，emit 会报重复。

`@@index([departmentId])` 给外键建索引。

PostgreSQL 不会因为外键自动建索引。

少了它，按部门查员工会扫全表。

`onDelete: Cascade` 表示删除部门时一起删员工。

这和上一节的级联一样，由数据库执行。

改完契约，重新生成并同步。

```bash
pnpm db:emit
pnpm prisma db update
```

【预期输出】

```text
✔ Emitted contract.json and contract.d.ts
✔ Applied 2 operation(s) across 1 contract space
  App space
  ├─ Create table "departments"
  └─ Create table "employees"
```

去数据库里确认外键。

```bash
psql prisma_test -c '\d employees'
```

【预期输出】

```text
Indexes:
    "employees_pkey" PRIMARY KEY, btree (id)
    "employees_department_id_idx" btree (department_id)
Foreign-key constraints:
    "employees_department_id_fkey" FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE
```

看到 `ON DELETE CASCADE`，说明契约已经进库。

## 先插部门，再插员工

员工的外键指向部门主键。

所以顺序不能反。

先插入部门，拿到 `id`。

再插入员工，把 `departmentId` 填进去。

```ts
// src/one-to-many-create.ts
import { db } from './db.js';

const result = await db.transaction(async (tx) => {
  const department = await tx.orm.public.Department.create({
    name: '技术部',
  });

  const employees = await tx.orm.public.Employee.createAll([
    {
      name: '小张',
      phone: '13333333333',
      departmentId: department.id,
    },
    {
      name: '小李',
      phone: '13222222222',
      departmentId: department.id,
    },
  ]);

  return { department, employees };
});

console.log(result);

await db.close();
```

这里 `createAll` 一次插入多条员工。

这段事务里，部门和员工一起提交；任意一条失败，部门也不会留下。

它返回的数组和入参顺序一致。

两个 insert 在同一个事务里。

任意一条失败，部门也不会留下。

跑一下。

```bash
pnpm tsx --env-file=.env src/one-to-many-create.ts
```

【预期输出】

```text
{
  department: {
    id: '<uuid>',
    name: '技术部',
    createdAt: '2026-12-07T10:00:00.000Z'
  },
  employees: [
    {
      id: '<uuid>',
      name: '小张',
      phone: '13333333333',
      departmentId: '<uuid>',
      createdAt: '2026-12-07T10:00:00.000Z'
    },
    {
      id: '<uuid>',
      name: '小李',
      phone: '13222222222',
      departmentId: '<uuid>',
      createdAt: '2026-12-07T10:00:00.000Z'
    }
  ]
}
```

如果直接把 `departmentId` 写成一个不存在的 UUID，数据库会拒绝。

外键就是在这里帮你挡住孤儿数据。

一对多的关系字段，在契约里是“多”的一侧数组：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9260844466e7496fa11bdf18a5da4e14~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1026&h=348&s=134798&e=png&b=202020)

数组字段只用于查询。
数据库里仍然不会存数组。

## 从部门查员工

只查部门时，员工不会自动带出来。

用 `include` 把关联数组带上。

```ts
// src/one-to-many-query.ts
import { db } from './db.js';

const department = await db.orm.public.Department
  .where({ name: '技术部' })
  .select('id', 'name')
  .include('employees', (employee) => employee
    .select('id', 'name', 'phone')
    .orderBy((row) => row.name.asc()))
  .first();

console.log(department);

await db.close();
```

这里 `department.employees` 是数组。

这段查询只取部门的两个字段，再把员工数组带上。

没有员工时返回空数组，不是 `null`。

`include` 回调里的 `select` 只控制员工字段。

`orderBy` 只控制员工顺序。

跑一下。

```bash
pnpm tsx --env-file=.env src/one-to-many-query.ts
```

【预期输出】

```text
{
  id: '<uuid>',
  name: '技术部',
  employees: [
    { id: '<uuid>', name: '小李', phone: '13222222222' },
    { id: '<uuid>', name: '小张', phone: '13333333333' }
  ]
}
```

如果只想取每个部门最近的几名员工，在回调里加 `limit`。

```ts
// src/one-to-many-limit.ts
import { db } from './db.js';

const department = await db.orm.public.Department
  .where({ name: '技术部' })
  .include('employees', (employee) => employee
    .select('id', 'name')
    .orderBy((row) => row.createdAt.desc())
    .limit(1))
  .first();

console.log(department?.employees);

await db.close();
```

这里 `limit(1)` 是每个部门一条。

这里限制的是关联数组，不是整张结果集。

这个区别很容易看错。

如果只需要部门，不写 `include`。

带上员工会让返回体变大，也会多一次关联读取。

从“多”的一侧查“一”时，关系字段是单个对象：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4e65daf9ecb0449188bead9663fa77fa~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=450&h=190&s=23342&e=png&b=181818)

员工记录里保存部门 ID。
查询时按这个 ID 取回部门对象。

## 从员工查部门

员工持有外键，从员工查部门更直接。

```ts
// src/one-to-many-reverse.ts
import { db } from './db.js';

const employee = await db.orm.public.Employee
  .where({ phone: '13333333333' })
  .select('id', 'name', 'phone')
  .include('department', (department) => department.select('id', 'name'))
  .first();

console.log(employee);

await db.close();
```

【预期输出】

```text
{
  id: '<uuid>',
  name: '小张',
  phone: '13333333333',
  department: {
    id: '<uuid>',
    name: '技术部'
  }
}
```

外键非空，理论上部门一定存在。

但带 `select` 的关联查询仍可能按可空关系处理。

怎么处理要以生成的类型为准。

如果类型里有 `null`，接口就要判空。

不要为了省事直接写 `!`。

## 移动员工和删除部门

员工换部门，就是改外键。

```ts
// src/one-to-many-update.ts
import { db } from './db.js';

const sales = await db.orm.public.Department.create({
  name: '销售部',
});

const moved = await db.orm.public.Employee
  .where({ phone: '13333333333' })
  .update({
    departmentId: sales.id,
  });

console.log(moved);

await db.close();
```

【预期输出】

```text
{
  id: '<uuid>',
  name: '小张',
  phone: '13333333333',
  departmentId: '<新部门 id>',
  createdAt: '2026-12-07T10:00:00.000Z'
}
```

再查技术部，员工列表里就没有小张了。

删除部门时，员工会跟着删。

```ts
// src/one-to-many-delete.ts
import { db } from './db.js';

const deleted = await db.orm.public.Department
  .where({ name: '销售部' })
  .delete();

console.log(deleted);

const employees = await db.orm.public.Employee
  .where({ name: '小张' })
  .all();

console.log(employees);

await db.close();
```

【预期输出】

```text
{
  id: '<uuid>',
  name: '销售部',
  createdAt: '2026-12-07T10:05:00.000Z'
}
[]
```

这就是 `Cascade` 的效果。

如果员工需要保留历史，应该把外键改成 `SetNull` 或 `Restrict`。

这时删除部门前要先处理员工。

## 一条能重复跑的流程

把新增、查询、移动、删除串起来。

这里用时间戳生成部门名，所以脚本可以重复运行。

```ts
// src/one-to-many-full.ts
import { db } from './db.js';

const suffix = Date.now();

const created = await db.transaction(async (tx) => {
  const department = await tx.orm.public.Department.create({
    name: `技术部-${suffix}`,
  });

  const employee = await tx.orm.public.Employee.create({
    name: '小张',
    phone: `133${String(suffix).slice(-8)}`,
    departmentId: department.id,
  });

  return { department, employee };
});

console.log('department:', created.department.name);

const department = await db.orm.public.Department
  .where({ id: created.department.id })
  .include('employees', (employee) => employee.select('name', 'phone'))
  .first();

console.log('employees:', department?.employees);

await db.orm.public.Department
  .where({ id: created.department.id })
  .delete();

const gone = await db.orm.public.Department
  .where({ id: created.department.id })
  .first();

console.log('gone:', gone);

await db.close();
```

这个脚本可以完整跑一次新增、查询和删除。

```bash
pnpm tsx --env-file=.env src/one-to-many-full.ts
```

【预期输出】

```text
department: 技术部-<timestamp>
employees: [ { name: '小张', phone: '133<8 位数字>' } ]
gone: null
```

一对多的主线到这里就完整了。

外键在子表，父模型上用数组反查，`include` 负责一次取回。

下一节再往前走一步：文章和标签，两边都能有多个。

## 参考链接

- [PostgreSQL 外键](https://www.postgresql.org/docs/17/ddl-constraints.html#DDL-CONSTRAINTS-FK)
- [Prisma 关系](https://www.prisma.io/docs/orm/fundamentals/relations-and-joins)
- [Prisma 一对多关系](https://www.prisma.io/docs/orm/fundamentals/relations-and-joins#one-to-many)
- [Nest 官方文档：Prisma](https://docs.nestjs.com/data/prisma)

<!-- chapter-nav:start -->
---

← [07.02 Prisma 8 一对一映射与关联 CRUD](./060-Prisma8一对一映射与关联CRUD.md) · [返回教程目录](./README.md) · [07.04 Prisma 8 多对多映射与关联 CRUD](./062-Prisma8多对多映射与关联CRUD.md) →
<!-- chapter-nav:end -->
