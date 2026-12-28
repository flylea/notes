# Guard 守卫

会议室详情可以匿名浏览。

创建和删除会议室只允许管理员。

预订列表只允许已登录用户读取。

这些判断都发生在控制器方法执行之前。

放在守卫里，可以让控制器只关心业务动作。

守卫通过 `CanActivate` 接口实现 `canActivate()`。

它返回 `true` 时请求继续。

返回 `false` 时 Nest 生成 403。

守卫也可以直接抛出 `UnauthorizedException` 或 `ForbiddenException`。

抛出的异常会进入异常过滤器。

## 401 和 403 表示不同的问题

401 表示服务器还没有确认用户身份。

客户端需要登录、刷新令牌，或者检查请求头是否丢失。

403 表示服务器已经确认了身份，但当前用户没有权限。

客户端不应该重复登录，而应检查角色、资源归属和操作条件。

身份确认通常叫认证。

权限判断通常叫授权。

在请求处理顺序中，认证守卫先执行，授权守卫后执行。

这一节先用一个简化守卫观察流程。

生产项目使用 `@nestjs/authentication` 提供的认证守卫。

手写演示只用于说明守卫本身怎样工作。

## 写一个最小身份守卫

下面这段代码只检查请求头里有没有令牌。

它不验证签名和过期时间，因此只用于讲解流程。

```ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { NodeRequest } from '@nestjs/platform-node';

type AuthenticatedRequest = NodeRequest & {
  user?: {
    id: string;
    role: 'user' | 'admin';
  };
};

@Injectable()
export class DemoAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;
    const token = header?.startsWith('Bearer ')
      ? header.slice(7).trim()
      : undefined;

    if (!token) {
      throw new UnauthorizedException('请先登录');
    }

    request.user = {
      id: token === 'admin-token' ? 'u-admin' : 'u-user',
      role: token === 'admin-token' ? 'admin' : 'user',
    };

    return true;
  }
}
```

这段守卫代码读取 `Authorization` 请求头。

格式正确时取出 `Bearer` 后面的令牌。

缺少令牌时抛出 401。

有令牌时，把模拟出的用户信息写入 `request.user`。

后面的角色守卫可以从这里读取用户信息。

真实项目不能根据字符串内容直接决定角色。

认证章节会使用数据库、令牌签名和过期时间完成验证。

## 再写角色守卫

角色判断需要读取第 2 节定义的 `@Roles()` 元数据。

```ts
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ROLES_KEY,
  type UserRole,
} from './roles.decorator.js';

type AuthenticatedRequest = {
  user?: {
    id: string;
    role: UserRole;
  };
};

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles =
      this.reflector.getAllAndOverride<UserRole[]>(
        ROLES_KEY,
        [context.getHandler(), context.getClass()],
      );

    if (!roles || roles.length === 0) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();

    if (!request.user) {
      throw new UnauthorizedException('请先登录');
    }

    if (!roles.includes(request.user.role)) {
      throw new ForbiddenException('需要管理员权限');
    }

    return true;
  }
}
```

上面的角色守卫在方法或类上找不到角色声明时直接放行。

用户不存在时抛出 401。

用户存在但角色不在列表里时抛出 403。

它不检查会议室归属关系。

资源级权限需要读取业务数据，通常交给授权策略或 Service 处理。

![守卫在中间件之后、管道之前执行](../../assets/0307-1-guard-position.svg)

*图 5-1：守卫位于中间件之后、参数管道之前，未登录请求不会先收到 400。*

## 把两个守卫挂到接口

认证和授权可以挂在控制器上，也可以只挂在单个方法上。

```ts
import {
  Controller,
  Post,
  UseGuards,
} from '@nestjs/common';
import { DemoAuthGuard } from '../auth/demo-auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';

@Controller('admin/rooms')
@UseGuards(DemoAuthGuard, RolesGuard)
export class AdminRoomsController {
  @Post()
  @Roles('admin')
  create() {
    return { created: true };
  }
}
```

上面的 `@UseGuards()` 中的顺序和参数顺序一致。

先执行 `DemoAuthGuard`，再执行 `RolesGuard`。

如果把顺序反过来，角色守卫会先读取 `request.user`。

用户信息还没有写入时，普通读取会产生运行时错误。

客户端可能因此收到 500，而不是预期的 401。

调整顺序以后，认证失败优先返回 401。

## 异步守卫怎样使用

真实认证需要查询会话或验证令牌，属于异步操作。

`canActivate()` 可以返回 `Promise<boolean>` 或 Observable。

```ts
@Injectable()
export class AsyncSessionGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(
    context: ExecutionContext,
  ): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();
    const token = this.extractToken(request);

    if (!token) {
      throw new UnauthorizedException('请先登录');
    }

    const user = await this.authService.verifyAccessToken(token);

    if (!user) {
      throw new UnauthorizedException('登录状态已失效');
    }

    request.user = user;
    return true;
  }

  private extractToken(
    request: AuthenticatedRequest,
  ): string | undefined {
    const header = request.headers.authorization;
    return header?.startsWith('Bearer ')
      ? header.slice(7).trim()
      : undefined;
  }
}
```

上面的异步守卫会等待数据库或 Redis 操作完成后再继续。

Promise 被拒绝时，异常会进入异常过滤器。

不要在守卫里写很长的查询。

只需要验证身份或读取必要权限，其他数据交给 Service。

## 全局守卫和公开接口

项目通常有大量接口需要登录。

每次写 `@UseGuards(AuthGuard)` 容易漏掉。

通过 `APP_GUARD` 可以把守卫注册为全局守卫。

```ts
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth/auth.guard.js';
import { RolesGuard } from './auth/roles.guard.js';

@Module({
  providers: [
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
```

上面的两个全局守卫按 providers 中的顺序执行。

登录接口和公开会议室列表不能再要求用户登录。

为公开接口加一个 `@Public()` 元数据，再让认证守卫跳过它。

```ts
import { Public } from '@nestjs/authentication';
```

这段代码对应的当前主线直接使用官方认证包提供的 `@Public()`。

不要另外再实现一个同名装饰器。

如果两个元数据键不同，认证守卫会读不到官方装饰器写的值。

公开列表、注册和登录接口显式加 `@Public()`。

其余接口默认需要登录。

## 守卫的作用范围

`@UseGuards()` 可以挂在方法、控制器或全局。

作用域只决定守卫覆盖哪些路由。

它不改变认证和授权的先后关系。

方法级守卫优先级最高，控制器级次之，全局级作为兜底。

多个守卫同时存在时，认证守卫仍应先于授权守卫。

![守卫挂在方法、控制器或全局时作用范围不同](../../assets/0307-2-guard-scope.svg)

*图 5-2：作用域决定哪些路由需要判断，认证与授权的顺序由嵌套关系决定。*

## 常见失败与恢复

公开接口被全局守卫拦住，先检查有没有加 `@Public()`。

还要检查认证守卫是否读取了与官方包相同的元数据。

如果客户端访问已登录接口却收到 500，检查角色守卫是否早于认证守卫。

缺少 `request.user` 时，不要直接访问它的属性。

如果守卫直接返回 `false`，客户端收到 403。

需要向调用方说明“没有登录”时，应该抛出 401。

如果角色声明写在类上却没有生效，检查守卫有没有使用 `getAllAndOverride()`。

只读取 `context.getHandler()` 会忽略控制器上的声明。

如果管理员请求仍收到 403，检查数据库里的角色值和装饰器允许的角色字符串是否一致。

角色名区分大小写，`Admin` 和 `admin` 不会匹配。

## 参考拆解：用 RBAC 思路编写角色守卫

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

上节实现了基于 ACL 的权限控制，这节来实现 RBAC 权限控制。

RBAC 是 Role Based Access Control，基于角色的权限控制。

上节我们学的 ACL 是这样的：

![图 6](../../assets/nest-ref/fe71ef473dfd.png)

*图 6：参考教程中与“上节我们学的 ACL 是这样的：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/782aa95188114311bf09706428c92270~tplv-k3u1fbpfcp-watermark.image?)。*

直接给用户分配权限。

而 RBAC 是这样的：

![图 7](../../assets/nest-ref/a0d9f53d4888.png)

*图 7：参考教程中与“而 RBAC 是这样的：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6df45dc5d1ef4ba881a9974bf635f828~tplv-k3u1fbpfcp-watermark.image?)。*

给角色分配权限，然后给用户分配角色。

这样有什么好处呢？

比如说管理员有 aaa、bbb、ccc 3 个权限，而张三、李四、王五都是管理员。

有一天想给管理员添加一个 ddd 的权限。

如果给是 ACL 的权限控制，需要给张三、李四、王五分别分配这个权限。

而 RBAC 呢？

只需要给张三、李四、王五分配管理员的角色，然后只更改管理员角色对应的权限就好了。

所以说，当用户很多的时候，给不同的用户分配不同的权限会很麻烦，这时候我们一般会先把不同的权限封装到角色里，再把角色授予用户。

下面我们就用 Nest 实现一下 RBAC 权限控制吧。

创建 rbac_test 的 database：

```sql
CREATE DATABASE rbac_test DEFAULT CHARACTER SET utf8mb4;
```

这段示例配合前面的步骤使用，可以对照下文说明观察执行结果。

![图 8](../../assets/nest-ref/54b52be4ebdc.png)

*图 8：参考教程中与“创建 rbac_test 的 database：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b8b509f1367145c791e9a285824c7268~tplv-k3u1fbpfcp-watermark.image?)。*

可以看到创建出的 database：

![图 9](../../assets/nest-ref/a73a3b47c365.png)

*图 9：参考教程中与“可以看到创建出的 database：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5d7793d4faf849129943e2d0138fe6e9~tplv-k3u1fbpfcp-watermark.image?)。*

然后创建 nest 项目：

```bash
nest new rbac-test -p npm
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 10](../../assets/nest-ref/9e614fcafc23.png)

*图 10：参考教程中与“然后创建 nest 项目：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/35066d285daa4fd18ee672d6636db0ce~tplv-k3u1fbpfcp-watermark.image?)。*

安装 typeorm 的依赖：

```bash
npm install --save @nestjs/typeorm typeorm mysql2
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

在 AppModule 引入 TypeOrmModule：

```ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: "mysql",
      host: "localhost",
      port: 3306,
      username: "root",
      password: "guang",
      database: "rbac_test",
      synchronize: true,
      logging: true,
      entities: [],
      poolSize: 10,
      connectorPackage: 'mysql2',
      extra: {
          authPlugin: 'sha256_password',
      }
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后添加创建 user 模块：

```bash
nest g resource user
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 11](../../assets/nest-ref/04d26edc3de1.png)

*图 11：参考教程中与“然后添加创建 user 模块：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0d6d66d7feca42a79ff2eabe6fa08e83~tplv-k3u1fbpfcp-watermark.image?)。*

添加 User、Role、Permission 的 Entity：

![图 12](../../assets/nest-ref/831a8a0c44c2.png)

*图 12：参考教程中与“添加 User、Role、Permission 的 Entity：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1bbade0f25c94049b3a5ff0362ecaa82~tplv-k3u1fbpfcp-watermark.image?)。*

用户、角色、权限都是多对多的关系。

```ts
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

@Entity()
export class User {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({
        length: 50
    })
    username: string;

    @Column({
        length: 50
    })
    password: string;

    @CreateDateColumn()
    createTime: Date;

    @UpdateDateColumn()
    updateTime: Date;

    @ManyToMany(() => Role)
    @JoinTable({
        name: 'user_role_relation'
    })
    roles: Role[]
}
```

User 有 id、username、password、createTime、updateTime 5 个字段。

通过 @ManyToMany 映射和 Role 的多对多关系，并指定中间表的名字。

然后创建 Role 的 entity：

```ts
import { Column, CreateDateColumn, Entity,PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

@Entity()
export class Role {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({
        length: 20
    })
    name: string;

    @CreateDateColumn()
    createTime: Date;

    @UpdateDateColumn()
    updateTime: Date;

    @ManyToMany(() => Permission)
    @JoinTable({
        name: 'role_permission_relation'
    })
    permissions: Permission[]
}

```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

Role 有 id、name、createTime、updateTime 4 个字段。

通过 @ManyToMany 映射和 Permission 的多对多关系，并指定中间表的名字。

```ts
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

@Entity()
export class Permission {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({
        length: 50
    })
    name: string;

    @Column({
        length: 100,
        nullable: true
    })
    desc: string;

    @CreateDateColumn()
    createTime: Date;

    @UpdateDateColumn()
    updateTime: Date;
}
```

Permission 有 id、name、createTime、updateTime 4 个字段。

然后在 TypeOrm.forRoot 的 entities 数组加入这三个 entity：

![图 13](../../assets/nest-ref/f25e8d728b16.png)

*图 13：参考教程中与“然后在 TypeOrm.forRoot 的 entities 数组加入这三个…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/473156a1bb154c9ebb5a6aab0dbd9d38~tplv-k3u1fbpfcp-watermark.image?)。*

把 Nest 服务跑起来试试：

```bash
npm run start:dev
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 14](../../assets/nest-ref/9b70bd93c0ca.png)

*图 14：参考教程中与“把 Nest 服务跑起来试试：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f73b90864b9546c596120da55e82e40d~tplv-k3u1fbpfcp-watermark.image?)。*

可以看到生成了 user、role、permission 这 3 个表，还有 user_roole_relation、role_permission_relation 这 2 个中间表。

两个中间表的外键约束也是对的。

在 mysql workbench 里看下这 5 个表：

![图 15](../../assets/nest-ref/4eb16a14d78a.png)

*图 15：参考教程中与“在 mysql workbench 里看下这 5 个表：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6c16f960e04b444b85fd116c88b0c0c2~tplv-k3u1fbpfcp-watermark.image?)。*

![图 16](../../assets/nest-ref/35923de7e366.png)

*图 16：参考教程中与“在 mysql workbench 里看下这 5 个表：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2067c6648d65480dbd14684e93440b2e~tplv-k3u1fbpfcp-watermark.image?)。*

![图 17](../../assets/nest-ref/543fec66589d.png)

*图 17：参考教程中与“在 mysql workbench 里看下这 5 个表：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/58c805339829499a916c265b5e5fc0c4~tplv-k3u1fbpfcp-watermark.image?)。*

![图 18](../../assets/nest-ref/6b6232265c3d.png)

*图 18：参考教程中与“在 mysql workbench 里看下这 5 个表：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fd68bf843a1b408a93668bde85387f35~tplv-k3u1fbpfcp-watermark.image?)。*

![图 19](../../assets/nest-ref/13847e1e9b3f.png)

*图 19：参考教程中与“在 mysql workbench 里看下这 5 个表：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f2cf2c5285154c6d8885584463c86a47~tplv-k3u1fbpfcp-watermark.image?)。*

还有外键：

![图 20](../../assets/nest-ref/dab580520151.png)

*图 20：参考教程中与“还有外键：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/40146db63eb54a5c8a5ede096243218e~tplv-k3u1fbpfcp-watermark.image?)。*

![图 21](../../assets/nest-ref/21d64af11a22.png)

*图 21：参考教程中与“还有外键：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1a85552c665548678304f8fb2cdc2845~tplv-k3u1fbpfcp-watermark.image?)。*

都没啥问题。

然后我们来添加一些数据，同样是用代码的方式。

修改下 UserService，添加这部分代码：

```ts
@InjectEntityManager()
entityManager: EntityManager;

async initData() {
    const user1 = new User();
    user1.username = '张三';
    user1.password = '111111';

    const user2 = new User();
    user2.username = '李四';
    user2.password = '222222';

    const user3 = new User();
    user3.username = '王五';
    user3.password = '333333';

    const role1 = new Role();
    role1.name = '管理员';

    const role2 = new Role();
    role2.name = '普通用户';

    const permission1 = new Permission();
    permission1.name = '新增 aaa';

    const permission2 = new Permission();
    permission2.name = '修改 aaa';

    const permission3 = new Permission();
    permission3.name = '删除 aaa';

    const permission4 = new Permission();
    permission4.name = '查询 aaa';

    const permission5 = new Permission();
    permission5.name = '新增 bbb';

    const permission6 = new Permission();
    permission6.name = '修改 bbb';

    const permission7 = new Permission();
    permission7.name = '删除 bbb';

    const permission8 = new Permission();
    permission8.name = '查询 bbb';

    role1.permissions = [
      permission1,
      permission2,
      permission3,
      permission4,
      permission5,
      permission6,
      permission7,
      permission8
    ]

    role2.permissions = [
      permission1,
      permission2,
      permission3,
      permission4
    ]

    user1.roles = [role1];

    user2.roles = [role2];

    await this.entityManager.save(Permission, [
      permission1,
      permission2,
      permission3,
      permission4,
      permission5,
      permission6,
      permission7,
      permission8
    ])

    await this.entityManager.save(Role, [
      role1,
      role2
    ])

    await this.entityManager.save(User, [
      user1,
      user2
    ])
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

![图 22](../../assets/nest-ref/8e13ef527143.png)

*图 22：参考教程中与“修改下 UserService，添加这部分代码：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ca846a099f4243b2a44faff1632ff576~tplv-k3u1fbpfcp-watermark.image?)。*

然后在 UserController 里添加一个 handler：

```ts
@Get('init')
async initData() {
    await this.userService.initData();
    return 'done';
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后把 nest 服务跑起来：

```bash
npm run start:dev
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

浏览器访问下：

![图 23](../../assets/nest-ref/78c05a325206.png)

*图 23：参考教程中与“浏览器访问下：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/644029ffacfc4de3acf170d6df5e53df~tplv-k3u1fbpfcp-watermark.image?)。*

服务端控制台打印了一堆 sql：

![图 24](../../assets/nest-ref/f0ebbb80a05b.png)

*图 24：参考教程中与“服务端控制台打印了一堆 sql：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/356705c44c78489388ad6d3cfb2eab03~tplv-k3u1fbpfcp-watermark.image?)。*

可以看到分别插入了 user、role、permission 还有 2 个中间表的数据。

在 mysql workbench 里看下：

permission 表：

![图 25](../../assets/nest-ref/034f6bcac9b0.png)

*图 25：参考教程中与“permission 表：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/841bdfcd3c914d54850d4dd9c1efd66e~tplv-k3u1fbpfcp-watermark.image?)。*

role 表：

![图 26](../../assets/nest-ref/d466081c6ba2.png)

*图 26：参考教程中与“role 表：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6af139f124d742929ea14c06de7eb797~tplv-k3u1fbpfcp-watermark.image?)。*

user 表：

![图 27](../../assets/nest-ref/dcaab02fb138.png)

*图 27：参考教程中与“user 表：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1745c9474b4a43f2ad05da7461ddb929~tplv-k3u1fbpfcp-watermark.image?)。*

role_permission_relation 中间表：

![图 28](../../assets/nest-ref/0239cdd064ac.png)

*图 28：参考教程中与“role_permission_relation 中间表：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fc600565951247988191a9ae64b82bbb~tplv-k3u1fbpfcp-watermark.image?)。*

user_role_relation 中间表：

![图 29](../../assets/nest-ref/2fec6fb5d843.png)

*图 29：参考教程中与“user_role_relation 中间表：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8beb4f2e5ea74ee6a4dec47da5502446~tplv-k3u1fbpfcp-watermark.image?)。*

都没啥问题。

然后我们实现下登录，通过 jwt 的方式。

在 UserController 里增加一个 login 的 handler：

```ts
@Post('login')
login(@Body() loginUser: UserLoginDto){
    console.log(loginUser)
    return 'success'
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

添加 user/dto/user-login.dto.ts：

```ts
export class UserLoginDto {
    username: string;

    password: string;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

安装 ValidationPipe 用到的包：

```bash
npm install --save class-validator class-transformer
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后给 dto 对象添加 class-validator 的装饰器：

```ts
import { IsNotEmpty, Length } from "class-validator";

export class UserLoginDto {
    @IsNotEmpty()
    @Length(1, 50)
    username: string;

    @IsNotEmpty()
    @Length(1, 50)
    password: string;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

全局启用 ValidationPipe：

![图 30](../../assets/nest-ref/51bf22d76297.png)

*图 30：参考教程中与“全局启用 ValidationPipe：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4ed775c910a84e5294fc51d393965998~tplv-k3u1fbpfcp-watermark.image?)。*

然后在 postman 里测试下：

ValidationPipe 不通过的时候，会返回错误信息：

![图 31](../../assets/nest-ref/6d03d9f79684.png)

*图 31：参考教程中与“ValidationPipe 不通过的时候，会返回错误信息：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/df202c93f6d643f9a1a009d38b6de2a7~tplv-k3u1fbpfcp-watermark.image?)。*

ValidationPipe 通过之后，就会执行 handler 里的方法：

![图 32](../../assets/nest-ref/d6975c65c088.png)

*图 32：参考教程中与“ValidationPipe 通过之后，就会执行 handler 里的方法：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c823ec87861a4eeea897f66dbe2e3f74~tplv-k3u1fbpfcp-watermark.image?)。*

![图 33](../../assets/nest-ref/74a7a2d5ad54.png)

*图 33：参考教程中与“ValidationPipe 通过之后，就会执行 handler 里的方法：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ceff4fea046e4a66b5942589293d836b~tplv-k3u1fbpfcp-watermark.image?)。*

接下来实现查询数据库的逻辑，在 UserService 添加 login 方法：

```ts
async login(loginUserDto: UserLoginDto) {
    const user = await this.entityManager.findOne(User, {
      where: {
        username: loginUserDto.username
      },
      relations: {
        roles: true
      }
    });

    if(!user) {
      throw new HttpException('用户不存在', HttpStatus.ACCEPTED);
    }

    if(user.password !== loginUserDto.password) {
      throw new HttpException('密码错误', HttpStatus.ACCEPTED);
    }

    return user;
}
```

这里把 user 的 roles 也关联查询出来。

我们在 UserController 的 login 方法里调用下试试：

```ts
@Post('login')
async login(@Body() loginUser: UserLoginDto){
    const user = await this.userService.login(loginUser);

    console.log(user);

    return 'success'
}
```

可以看到，user 信息和 roles 信息都查询出来了：

![图 34](../../assets/nest-ref/ed5e7ddc2dc8.png)

*图 34：参考教程中与“可以看到，user 信息和 roles 信息都查询出来了：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b917fdfd1f2a4c32bffb984bbb52916a~tplv-k3u1fbpfcp-watermark.image?)。*

![图 35](../../assets/nest-ref/555515e2166b.png)

*图 35：参考教程中与“可以看到，user 信息和 roles 信息都查询出来了：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ef10e46be0ef472eb23b290a0d840662~tplv-k3u1fbpfcp-watermark.image?)。*

我们要把 user 信息放到 jwt 里，所以安装下相关的包：

```bash
npm install --save @nestjs/jwt
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后在 AppModule 里引入 JwtModule：

![图 36](../../assets/nest-ref/87d86079dc1d.png)

*图 36：参考教程中与“然后在 AppModule 里引入 JwtModule：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d468382f52544f44bfebcfddcc713783~tplv-k3u1fbpfcp-watermark.image?)。*

设置为全局模块，这样不用每个模块都引入。

然后在 UserController 里注入 JwtModule 里的 JwtService：

![图 37](../../assets/nest-ref/e410d0d84b7c.png)

*图 37：参考教程中与“然后在 UserController 里注入 JwtModule 里的 Jw…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5c432c2bec944ae5996e74f5f903daa6~tplv-k3u1fbpfcp-watermark.image?)。*

把 user 信息放到 jwt 里，然后返回：

```ts
@Post('login')
async login(@Body() loginUser: UserLoginDto){
  const user = await this.userService.login(loginUser);

  const token = this.jwtService.sign({
    user: {
      username: user.username,
      roles: user.roles
    }
  });

  return {
      token
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

测试下：

![图 38](../../assets/nest-ref/8c8e9543e1fc.png)

*图 38：参考教程中与“测试下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ba388f4965e6436497bff42234713aad~tplv-k3u1fbpfcp-watermark.image?)。*

服务端在登录后返回了 jwt 的 token。

然后在请求带上这个 token 才能访问一些资源。

我们添加 aaa、bbb 两个模块，分别生成 CRUD 方法：
```bash
nest g resource aaa
nest g resource bbb
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 39](../../assets/nest-ref/7d11124c11c0.png)

*图 39：参考教程中与“我们添加 aaa、bbb 两个模块，分别生成 CRUD 方法：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7a06b3ef207e4eb3b91ac07ad48b9819~tplv-k3u1fbpfcp-watermark.image?)。*

![图 40](../../assets/nest-ref/63bdeb6d935e.png)

*图 40：参考教程中与“我们添加 aaa、bbb 两个模块，分别生成 CRUD 方法：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5c91016bc4be4ee0b6a4445d0d357ab5~tplv-k3u1fbpfcp-watermark.image?)。*

现在这些接口可以直接访问：

![图 41](../../assets/nest-ref/b56f28192749.png)

*图 41：参考教程中与“现在这些接口可以直接访问：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8a9724b76fae4a16965bf58f27295d38~tplv-k3u1fbpfcp-watermark.image?)。*

![图 42](../../assets/nest-ref/e9f301302a6a.png)

*图 42：参考教程中与“现在这些接口可以直接访问：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0e96a5281a094eeeaaba535bc2ead0cc~tplv-k3u1fbpfcp-watermark.image?)。*

而实际上这些接口是要控制权限的。

管理员的角色有 aaa、bbb 的增删改查权限，而普通用户只有 bbb 的增删改查权限。

所以要对接口的调用做限制。

先添加一个 LoginGuard，限制只有登录状态才可以访问这些接口：

```bash
nest g guard login --no-spec --flat
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后增加登录状态的检查：

```ts
import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { Observable } from 'rxjs';

@Injectable()
export class LoginGuard implements CanActivate {

  @Inject(JwtService)
  private jwtService: JwtService;

  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    const request: Request = context.switchToHttp().getRequest();

    const authorization = request.headers.authorization;

    if(!authorization) {
      throw new UnauthorizedException('用户未登录');
    }

    try{
      const token = authorization.split(' ')[1];
      const data = this.jwtService.verify(token);

      return true;
    } catch(e) {
      throw new UnauthorizedException('token 失效，请重新登录');
    }
  }
}
```

这里不用查数据库了，因为 jwt 是用密钥加密的，只要 jwt 能 verify 通过就行了。

然后把它放到 request 上：

![图 43](../../assets/nest-ref/ad30dee69095.png)

*图 43：参考教程中与“然后把它放到 request 上：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3dd353f6eaf14ff795d2312f900b593b~tplv-k3u1fbpfcp-watermark.image?)。*

但这时候会报错 user 不在 Request 的类型上。

扩展下就好了：

![图 44](../../assets/nest-ref/4df6f2feda6a.png)

*图 44：参考教程中与“扩展下就好了：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/04b5bf978da74390983d44189cf01ed7~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
declare module 'express' {
  interface Request {
    user: {
      username: string;
      roles: Role[]
    }
  }
}
```

因为 typescript 里同名 module 和 interface 会自动合并，可以这样扩展类型。

上节我们是一个个加的 Guard：

![图 45](../../assets/nest-ref/483bd211eccb.png)

*图 45：参考教程中与“上节我们是一个个加的 Guard：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/486fb3ea083b440dbbfa5985389787c1~tplv-k3u1fbpfcp-watermark.image?)。*

这样太麻烦了，这次我们全局加：

![图 46](../../assets/nest-ref/d6fa3b143a68.png)

*图 46：参考教程中与“这样太麻烦了，这次我们全局加：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b8281ab12a654bd9ae05d1f86020a824~tplv-k3u1fbpfcp-watermark.image?)。*

前面讲过，通过 app.userGlobalXxx 的方式不能注入 provider，可以通过在 AppModule 添加 token 为 APP_XXX 的 provider 的方式来声明全局 Guard、Pipe、Intercepter 等：

![图 47](../../assets/nest-ref/c957cb1f4721.png)

*图 47：参考教程中与“前面讲过，通过 app.userGlobalXxx 的方式不能注入 prov…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/efd69b23eecf4b1f96f009795b6d9117~tplv-k3u1fbpfcp-watermark.image?)。*

再访问下 aaa、bbb 接口：

![图 48](../../assets/nest-ref/7eace854315f.png)

*图 48：参考教程中与“再访问下 aaa、bbb 接口：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eb743fcf74184c539050f24133f1d261~tplv-k3u1fbpfcp-watermark.image?)。*

![图 49](../../assets/nest-ref/69401084ff56.png)

*图 49：参考教程中与“再访问下 aaa、bbb 接口：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/965d59386b1a477782cfc731b5d21aa2~tplv-k3u1fbpfcp-watermark.image?)。*

但这时候你访问 /user/login 接口也被拦截了：

![图 50](../../assets/nest-ref/5665f43ed82b.png)

*图 50：参考教程中与“但这时候你访问 /user/login 接口也被拦截了：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/efc12f8ee98542249fe52c3272714c4b~tplv-k3u1fbpfcp-watermark.image?)。*

我们需要区分哪些接口需要登录，哪些接口不需要。

这时候就可以用 SetMetadata 了。

我们添加一个 custom-decorator.ts 来放自定义的装饰器：

```ts
import { SetMetadata } from "@nestjs/common";

export const  RequireLogin = () => SetMetadata('require-login', true);
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

声明一个 RequireLogin 的装饰器。

在 aaa、bbb 的 controller 上用一下：

![图 51](../../assets/nest-ref/0d02887a8d10.png)

*图 51：参考教程中与“在 aaa、bbb 的 controller 上用一下：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0a5656697a5e499f8648e3bfb0225a31~tplv-k3u1fbpfcp-watermark.image?)。*

![图 52](../../assets/nest-ref/c1b8a7ef30f7.png)

*图 52：参考教程中与“在 aaa、bbb 的 controller 上用一下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b91023de50de42a288b8adaa3bd86a2c~tplv-k3u1fbpfcp-watermark.image?)。*

我们支持在 controller 上添加声明，不需要每个 handler 都添加，这样方便很多。

然后需要改造下 LoginGuard，取出目标 handler 的 metadata 来判断是否需要登录：

![图 53](../../assets/nest-ref/7835b66e8ae1.png)

*图 53：参考教程中与“然后需要改造下 LoginGuard，取出目标 handler 的 meta…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4ebc51e075c14e7d973bafc39c5abb42~tplv-k3u1fbpfcp-watermark.image?)。*

```js
const requireLogin = this.reflector.getAllAndOverride('require-login', [
  context.getClass(),
  context.getHandler()
]);

console.log(requireLogin)

if(!requireLogin) {
  return true;
}
```

如果目标 handler 或者 controller 不包含 require-login 的 metadata，那就放行，否则才检查 jwt。

我们再试下：

现在登录接口能正常访问了：

![图 54](../../assets/nest-ref/c6263fc507fb.png)

*图 54：参考教程中与“现在登录接口能正常访问了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6a38a45faddf454f926c337f9fd9e127~tplv-k3u1fbpfcp-watermark.image?)。*

因为没有 require-login 的 metadata：

![图 55](../../assets/nest-ref/a40fcc3c2747.png)

*图 55：参考教程中与“因为没有 require-login 的 metadata：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8df2766d29984b4b941ef887ca84bc95~tplv-k3u1fbpfcp-watermark.image?)。*

而 aaa、bbb 是需要登录的：

![图 56](../../assets/nest-ref/50b68c765422.png)

*图 56：参考教程中与“而 aaa、bbb 是需要登录的：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/42222c343ce144b2a9e2681a049c1398~tplv-k3u1fbpfcp-watermark.image?)。*

![图 57](../../assets/nest-ref/c8ef45075ad0.png)

*图 57：参考教程中与“而 aaa、bbb 是需要登录的：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f5228c44bafd4764a93e771bb3a7894c~tplv-k3u1fbpfcp-watermark.image?)。*

因为它们包含 require-login 的 metadata：

![图 58](../../assets/nest-ref/e4f2113834eb.png)

*图 58：参考教程中与“因为它们包含 require-login 的 metadata：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a6c35ef9d5184fab91a98c00774ea4c5~tplv-k3u1fbpfcp-watermark.image?)。*

然后我们登录下，带上 token 访问试试：

![图 59](../../assets/nest-ref/65fb506d9e49.png)

*图 59：参考教程中与“然后我们登录下，带上 token 访问试试：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5330bbbfce0f4874aa8cd99faca56148~tplv-k3u1fbpfcp-watermark.image?)。*

![图 60](../../assets/nest-ref/4fff9577a837.png)

*图 60：参考教程中与“然后我们登录下，带上 token 访问试试：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b9d4581b5824437aac91a32f3e929fc6~tplv-k3u1fbpfcp-watermark.image?)。*

带上 token 就能正常访问了。

然后我们再进一步控制权限。

但是这样还不够，我们还需要再做登录用户的权限控制，所以再写个 PermissionGuard:

```bash
nest g guard permission --no-spec --flat
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

同样声明成全局 Guard：

![图 61](../../assets/nest-ref/fd29dc38723d.png)

*图 61：参考教程中与“同样声明成全局 Guard：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ab462c4d0b644b7bbce3832b7a30808c~tplv-k3u1fbpfcp-watermark.image?)。*

PermissionGuard 里需要用到 UserService，所以在 UserModule 里导出下 UserService：

![图 62](../../assets/nest-ref/0b0ee09289e6.png)

*图 62：参考教程中与“PermissionGuard 里需要用到 UserService，所以在 …”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5c8158f0210946bebe6a12f2e289f121~tplv-k3u1fbpfcp-watermark.image?)。*

注入 UserService：

```ts
import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { Observable } from 'rxjs';
import { UserService } from './user.service';

@Injectable()
export class PermissionGuard implements CanActivate {

  @Inject(UserService)
  private userService: UserService;

  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {

    console.log(this.userService);

    return true;
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后在 userService 里实现查询 role 的信息的 service：

```ts
async findRolesByIds(roleIds: number[]) {
    return this.entityManager.find(Role, {
      where: {
        id: In(roleIds)
      },
      relations: {
        permissions: true
      }
    });
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

关联查询出 permissions。

然后在 PermissionGuard 里调用下：

```ts
import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { UserService } from './user/user.service';

@Injectable()
export class PermissionGuard implements CanActivate {

  @Inject(UserService)
  private userService: UserService;

  async canActivate(
    context: ExecutionContext,
  ): Promise<boolean> {
    const request: Request = context.switchToHttp().getRequest();

    if(!request.user) {
      return true;
    }

    const roles = await this.userService.findRolesByIds(request.user.roles.map(item => item.id))

    const permissions: Permission[]  = roles.reduce((total, current) => {
      total.push(...current.permissions);
      return total;
    }, []);

    console.log(permissions);

    return true;
  }
}
```

因为这个 PermissionGuard 在 LoginGuard 之后调用（在 AppModule 里声明在 LoginGuard 之后），所以走到这里 request 里就有 user 对象了。

但也不一定，因为 LoginGuard 没有登录也可能放行，所以要判断下 request.user 如果没有，这里也放行。

然后取出 user 的 roles 的 id，查出 roles 的 permission 信息，然后合并到一个数组里。

我们试试看：

带上 token 访问：

![图 63](../../assets/nest-ref/23f2f896fe4f.png)

*图 63：参考教程中与“带上 token 访问：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/edce48228f664ebc866b1a5ab8f9d017~tplv-k3u1fbpfcp-watermark.image?)。*

可以看到打印了这个用户拥有的角色的所有 permission 信息：

![图 64](../../assets/nest-ref/7a75a3d25243.png)

*图 64：参考教程中与“可以看到打印了这个用户拥有的角色的所有 permission 信息：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e72abec4874844e2a21e47552adaaaa9~tplv-k3u1fbpfcp-watermark.image?)。*

再增加个自定义 decorator：

![图 65](../../assets/nest-ref/4bbfd8069c5e.png)

*图 65：参考教程中与“再增加个自定义 decorator：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3202ef8fd95f40208dcf173ffea6b1fc~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
export const  RequirePermission = (...permissions: string[]) => SetMetadata('require-permission', permissions);
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后我们在 BbbController 上声明需要的权限。

![图 66](../../assets/nest-ref/c438ecf2e116.png)

*图 66：参考教程中与“然后我们在 BbbController 上声明需要的权限。”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/53bbafe2e8044568afe0ca91c958f251~tplv-k3u1fbpfcp-watermark.image?)。*

在 PermissionGuard 里取出来判断：

![图 67](../../assets/nest-ref/6cd2bba6c681.png)

*图 67：参考教程中与“在 PermissionGuard 里取出来判断：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5c2fe257fec34293881f66744a458814~tplv-k3u1fbpfcp-watermark.image?)。*

```js
const requiredPermissions = this.reflector.getAllAndOverride<string[]>('require-permission', [
  context.getClass(),
  context.getHandler()
])

console.log(requiredPermissions);
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

先打印下试试：

![图 68](../../assets/nest-ref/3f3ac8e8975d.png)

*图 68：参考教程中与“先打印下试试：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c8fb77e7e1b44a9391eccf4a77c303fc~tplv-k3u1fbpfcp-watermark.image?)。*

带上 token 访问：

![图 69](../../assets/nest-ref/076e1cc58eb5.png)

*图 69：参考教程中与“带上 token 访问：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a162f4f285464092bbcdcdf425445b0a~tplv-k3u1fbpfcp-watermark.image?)。*

可以看到打印了用户有的 permission 还有这个接口需要的 permission。

那这两个一对比，不就知道有没有权限访问这个接口了么？

添加这样的对比逻辑：

![图 70](../../assets/nest-ref/fd880c2791e8.png)

*图 70：参考教程中与“添加这样的对比逻辑：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/399a549210db4c95bf785bda6b443115~tplv-k3u1fbpfcp-watermark.image?)。*

```js
for(let i = 0; i < requiredPermissions.length; i++) {
  const curPermission = requiredPermissions[i];
  const found = permissions.find(item => item.name === curPermission);
  if(!found) {
    throw new UnauthorizedException('您没有访问该接口的权限');
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

测试下：

当前用户是李四，是没有访问 bbb 的权限的：

![图 71](../../assets/nest-ref/d04ccbd8241b.png)

*图 71：参考教程中与“当前用户是李四，是没有访问 bbb 的权限的：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/57ed01373705498fb6e8d951997dc6f3~tplv-k3u1fbpfcp-watermark.image?)。*

我们再登录下张三账号：

![图 72](../../assets/nest-ref/8c129c26aea3.png)

*图 72：参考教程中与“我们再登录下张三账号：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a3408c41c38d4dd4bfb30b1bf46b973f~tplv-k3u1fbpfcp-watermark.image?)。*

用这个 token 去访问下 bbb 接口，就能正常访问了：

![图 73](../../assets/nest-ref/3298d19afb6b.png)

*图 73：参考教程中与“用这个 token 去访问下 bbb 接口，就能正常访问了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eaf67dc7a42b4e6fab09fb1018226aaf~tplv-k3u1fbpfcp-watermark.image?)。*

他是有这个权限的：

![图 74](../../assets/nest-ref/9aeb7fcbdd3e.png)

*图 74：参考教程中与“他是有这个权限的：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f08e5980ebe74e95a27e19094c682b4d~tplv-k3u1fbpfcp-watermark.image?)。*

这样，我们就实现了基于 RBAC 的权限控制。

有的同学说，这和 ACL 的差别也不大呀？

检查权限的部分确实差别不大，都是通过声明的需要的权限和用户有的权限作对比。

但是分配权限的时候，是以角色为单位的，这样如果这个角色的权限变了，那分配这个角色的用户权限也就变了。

这就是 RBAC 相比 ACL 更方便的地方。

此外，这里查询角色需要的权限没必要每次都查数据库，可以通过 redis 来加一层缓存，减少数据库访问，提高性能。

（具体写法参考上节）

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/rbac-test)。

## 本章小结

你现在能写出认证守卫和角色守卫，并区分 401 与 403。

认证守卫负责确认用户是谁，授权守卫负责判断用户能不能做某件事。

全局守卫配合 `@Public()` 可以减少漏写，但必须明确公开接口范围。

下一节把读取 `request.user` 的重复代码收进参数装饰器。

## 参考链接

- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Authorization](https://docs.nestjs.com/security/authorization)
- [NestJS Authentication](https://docs.nestjs.com/security/authentication)
