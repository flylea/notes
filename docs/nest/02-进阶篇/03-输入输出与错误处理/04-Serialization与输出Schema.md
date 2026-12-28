# Serialization 与输出 Schema

会议室记录里可能有内部状态、创建时间和维护人员。

列表接口只需要返回名称、容量和状态。

直接把数据库对象交给控制器，字段会随着模型增加自动暴露。

内部备注和软删除标记可能在一次重构后出现在响应里。

输入校验管“允许传什么”。

输出序列化管“允许返回什么”。

两者都在请求和响应的边界上明确数据形状。

## 先定义对外字段

在 `meeting-api/src/modules/rooms/dto/room-response.schema.ts` 中定义响应 Schema。

```ts
import { z } from 'zod';

export const roomResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  capacity: z.number().int(),
  status: z.enum(['available', 'maintenance']),
});

export type RoomResponse = z.infer<
  typeof roomResponseSchema
>;
```

上面的 Schema 只保留四个字段。

`id` 要求是 UUID。

`capacity` 要求是整数。

`status` 只能取两个业务状态。

Service 返回对象以后，由响应 Schema 检查结构。

Zod 4 的 Object 默认会剥离未声明字段。

即使 Service 返回了 `internalNote`，输出里也不会出现它。

需要拒绝内部字段时，可以在开发环境把输出设为 `.strict()`。

生产环境通常只需要保证白名单字段，不要让整个接口因内部字段不断报 500。

## 启用输出序列化拦截器

Nest 12 提供 `StandardSchemaSerializerInterceptor`。

它读取 `@SerializeOptions({ schema })` 上挂的输出 Schema。

在入口注册这个拦截器。

```ts
import {
  StandardSchemaSerializerInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

const reflector = app.get(Reflector);

app.useGlobalInterceptors(
  new StandardSchemaSerializerInterceptor(reflector),
);
```

注册后，方法上的输出 Schema 会参与发送响应的过程。

没有声明输出 Schema 的接口会跳过这一步。

这在逐步迁移旧项目时很方便。

## 在控制器上声明输出 Schema

详情和列表可以共用同一个对象 Schema。

```ts
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  SerializeOptions,
} from '@nestjs/common';
import {
  createRoomSchema,
  type CreateRoomInput,
} from './dto/create-room.schema.js';
import { roomResponseSchema } from './dto/room-response.schema.js';
import { RoomsService } from './rooms.service.js';

@Controller('rooms')
@SerializeOptions({ schema: roomResponseSchema })
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.roomsService.findById(id);
  }

  @Post()
  create(
    @Body({ schema: createRoomSchema })
    input: CreateRoomInput,
  ) {
    return this.roomsService.create(input);
  }
}
```

上面的控制器中，两个方法都会使用 `roomResponseSchema`。

列表接口返回数组时，拦截器会逐个处理数组元素。

如果不同方法需要不同 Schema，把 `@SerializeOptions()` 挂到各自方法上。

方法级声明会覆盖类级声明。

## 序列化和统一响应外壳怎样共存

项目还有一个 `ResponseInterceptor`，负责生成 `{ data, meta? }`。

输出 Schema 和响应拦截器负责的内容不同。

输出 Schema 检查业务对象本身。

响应拦截器决定业务对象放在哪里。

最终客户端看到的可能经过两层处理。

业务对象先由输出 Schema 保留白名单字段。

然后放到 `{ data: ... }` 里。

如果先包装再按业务 Schema 检查，Schema 会检查整个外壳。

这时 Schema 需要描述 `data` 字段，而不是直接描述会议室。

两种顺序都能工作，前提是只选一种约定。

当前项目让输出 Schema 描述单个业务对象。

响应拦截器负责最外层包装。

![输出拦截器位于响应离开控制器之后的路径上](../../assets/0309-1-interceptor-onion.svg)

*图 12-1：输出序列化在响应离开控制器后的返回路径上执行。*

![统一外壳与字段白名单分别处理包装和内容](../../assets/0310-1-response-envelope.svg)

*图 12-2：响应 Schema 决定字段，响应拦截器决定是否把数据放进 data。*

## 分页和错误响应也有 Schema

分页响应包含 `items` 和 `meta`。

可以先描述单个元素，再组合成列表。

```ts
import { z } from 'zod';
import { roomResponseSchema } from './room-response.schema.js';

export const pageMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  total: z.number().int().min(0),
});

export const paginatedRoomSchema = z.object({
  items: z.array(roomResponseSchema),
  meta: pageMetaSchema,
});
```

这段 Schema 描述分页结果的完整形状。

列表内部使用同一个会议室 Schema，字段不会在分页接口里变化。

错误响应由异常过滤器生成。

错误体包含 `statusCode`、`message`、`error`、`code` 和 `requestId`。

输入 Schema、业务 Schema、分页 Schema 和错误 Schema 共同组成 API 契约。

这些 Schema 也能交给 OpenAPI 文档生成器使用。

## 输出 Schema 失败时怎么办

响应 Schema 检查的是服务端自己的返回值。

失败通常说明 Service 返回了错误形状。

例如 `id` 不是 UUID，或者缺少必填字段。

这时不应把原始对象返回给客户端。

客户端会收到 500，服务端日志保留具体 Schema 问题。

修复办法有三类。

修正 Service 的返回值。

更新输出 Schema，让它和真实业务契约一致。

或者把错误数据留在业务逻辑里提前拦截。

不要在错误响应里附上原始对象。

原始对象可能包含内部字段、数据库 ID 或用户隐私。

## 流和特殊响应

文件下载、SSE 和手动发送的响应不适合做 JSON 序列化。

`StreamableFile` 会跳过输出序列化。

如果文件接口仍然被包成 JSON，检查拦截器是否识别流类型。

错误响应的优先级也需要注意。

输出 Schema 只处理正常响应。

异常路径交给 ExceptionFilter。

## 常见失败与恢复

客户端收到 `{ data: { ... } }`，期望的是会议室本体。

检查响应拦截器是否还在运行。

输出 Schema 不会取消统一外壳，两者职责不同。

如果响应字段变少，检查 Zod Object 是否剥离了未声明字段。

把需要返回的字段加入 Schema，或者把应该在 Service 层剥离的字段提前移除。

如果数组中的某一项校验失败，接口返回 500。

先查看日志里是哪一项字段不符合 Schema。

列表里混入旧格式数据时，先修正数据，再上线更严格的 Schema。

不要在 Schema 中把所有字段都写成 `optional()` 来掩盖问题。

## 参考拆解：序列化实体与 VO 的边界

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

后端系统常见的对象有三种：

Entity：数据实体，和数据库表对应。

DTO：Data Transfer Object，用于封装请求参数。

VO：Value Object，用于封装返回的响应数据。

三者的关系如下：

![图 13](../../assets/nest-ref/e756ae66d32d.webp)

*图 13：参考教程中与“三者的关系如下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dd019321aad2433db52a5a5fe537e457~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1626&h=396&s=15066&e=webp&b=fefcfc)。*

但文档中并没有提到 VO 对象，这是为什么呢？

因为有替代方案。

我们来看一下：

```bash
nest new vo-test
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 14](../../assets/nest-ref/7effb0e7bb9f.webp)

*图 14：参考教程中与“我们来看一下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/19fd570e6f5d40e69b1b2678e49f3823~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=792&h=698&s=65154&e=webp&b=020202)。*

生成一个 user 的 CRUD 模块：

```bash
nest g resource user --no-spec
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 15](../../assets/nest-ref/64c69dc3494d.webp)

*图 15：参考教程中与“生成一个 user 的 CRUD 模块：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/42e59b3383b94f83ad1e3c6dc93df1a0~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=790&h=352&s=44190&e=webp&b=191919)。*

在 entity 里加一些内容：

```ts
export class User {
    id: number;

    username: string;

    password: string;

    email: string;

    constructor(partial: Partial<User>) {
        Object.assign(this, partial);
    }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

Partial 是把 User 的属性变为可选：

![图 16](../../assets/nest-ref/1b30212747b5.webp)

*图 16：参考教程中与“Partial 是把 User 的属性变为可选：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/724b739e321e4f1caff4f4c8fc05465b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=550&h=326&s=17204&e=webp&b=212121)。*

可以传入部分属性，然后 Object.assign 赋值到 this。

然后 CreateUserDto 里包含这些属性：

```ts
export class CreateUserDto {
    username: string;

    password: string;

    email: string;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

实现下 UserService 的 create 和 find 的逻辑：

![图 17](../../assets/nest-ref/4ee8857adf0a.webp)

*图 17：参考教程中与“实现下 UserService 的 create 和 find 的逻辑：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3f10bb959b5b410b9556a155bc7352d7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1020&h=962&s=50112&e=webp&b=1f1f1f)。*

这里我们直接用数组模拟 database 来保存数据。

```ts
import { BadRequestException, Injectable } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { User } from './entities/user.entity';

const database = [];
let id = 0;

@Injectable()
export class UserService {
  create(createUserDto: CreateUserDto) {
    const user = new User(createUserDto);

    user.id = id++;

    database.push(user);

    return user;
  }

  findAll() {
    return database;
  }

  findOne(id: number) {
    return database.filter(item =>  item.id === id).at(0);
  }

  update(id: number, updateUserDto: UpdateUserDto) {
    return `This action updates a #${id} user`;
  }

  remove(id: number) {
    return `This action removes a #${id} user`;
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

把服务跑起来：

```bash
npm run start:dev
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 18](../../assets/nest-ref/4f44faa2a0ac.webp)

*图 18：参考教程中与“把服务跑起来：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/75ff7aa1bb31434c9b69a2528cb9c9be~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1562&h=538&s=106074&e=webp&b=191818)。*

创建两个 user：

![图 19](../../assets/nest-ref/8b22c12bd360.webp)

*图 19：参考教程中与“创建两个 user：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/28283119692c4058873b507b4537fe3f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=630&h=802&s=24440&e=webp&b=fcfcfc)。*

![图 20](../../assets/nest-ref/2331bda61e8b.webp)

*图 20：参考教程中与“创建两个 user：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d226a510cf22413a826a31154641367e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=712&h=794&s=24340&e=webp&b=fcfcfc)。*

查一下：

![图 21](../../assets/nest-ref/7e42e319882f.webp)

*图 21：参考教程中与“查一下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/57056ac036364f1ab3bd45cd804145bf~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=626&h=884&s=25160&e=webp&b=fcfcfc)。*

可以看到，user 的 password 也被返回了。

而这个应该过滤掉。

一般这种情况，我们都会封装个 vo。

创建 vo/user.vo.ts：

```ts
export class UserVo {
    id: number;

    username: string;

    email: string;

    constructor(partial: Partial<UserVo>) {
        Object.assign(this, partial);
    }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后把数据封装成 vo 返回：

```ts
findAll() {
    return database.map(item => {
      return new UserVo({
        id: item.id,
        username: item.username,
        email: item.email
      });
    });
}

findOne(id: number) {
    return database.filter(item =>  item.id === id).map(item => {
      return new UserVo({
        id: item.id,
        username: item.username,
        email: item.email
      });
    }).at(0);
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

试一下：

![图 22](../../assets/nest-ref/4313cdcd7d5a.webp)

*图 22：参考教程中与“试一下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fe8e8514d4a643d3a38bc7b5853472e9~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=678&h=834&s=22600&e=webp&b=fcfcfc)。*

可以看到，这样就没有 password 了。

但你会发现 UserVo 和 User entity 很类似：

![图 23](../../assets/nest-ref/8ee050c3f4e2.webp)

*图 23：参考教程中与“但你会发现 UserVo 和 User entity 很类似：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c80fab812a1b4aa98b7f9dc2c9820fa6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=756&h=446&s=18992&e=webp&b=202020)。*

![图 24](../../assets/nest-ref/5fc14aed7ff2.webp)

*图 24：参考教程中与“但你会发现 UserVo 和 User entity 很类似：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/83cd026b3d3243419952d4b63f89c488~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=720&h=500&s=18576&e=webp&b=1f1f1f)。*

对于 dto 我们可以通过 PartialType、PickType、OmitType、IntersectionType 来组合已有 dto，避免重复。

那 vo 是不是也可以呢？

是的，nest 里可以直接复用 entity 作为 vo。

这里要用到 class-transformer 这个包：

```bash
npm install --save class-transformer
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 25](../../assets/nest-ref/0df31ee528f8.webp)

*图 25：参考教程中与“这里要用到 class-transformer 这个包：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f219f7d5e7da427187b9df7f3e29213a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=838&h=646&s=27818&e=webp&b=1f1f1f)。*

然后在 UserController 的查询方法上加上 ClassSerializerInterceptor 就好了：

![图 26](../../assets/nest-ref/2a970c7b5761.webp)

*图 26：参考教程中与“然后在 UserController 的查询方法上加上 ClassSeria…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/29cd3977616046a1a498b7f82eb5a4fa~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=906&h=698&s=42714&e=webp&b=1f1f1f)。*

代码恢复原样：

![图 27](../../assets/nest-ref/628a474ff7ca.webp)

*图 27：参考教程中与“代码恢复原样：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7334aaa4bcfb49ab9c39744debb2f4a7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1018&h=406&s=20614&e=webp&b=1f1f1f)。*

现在返回的数据就没有 password 字段了：

![图 28](../../assets/nest-ref/4845ddabeb2e.webp)

*图 28：参考教程中与“现在返回的数据就没有 password 字段了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f3e65d1324504071b1a115dcd4a5e86a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=660&h=838&s=22328&e=webp&b=fcfcfc)。*

![图 29](../../assets/nest-ref/4c38ee77768d.webp)

*图 29：参考教程中与“现在返回的数据就没有 password 字段了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/63a58ef2ea2e42c6ade9f0410f216fd1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=806&h=628&s=19222&e=webp&b=fbfbfb)。*

class-transformer 这个包我们用过，是用于根据 class 创建对应的对象的。

当时是 ValidationPipe 里用它来创建 dto class 对应的对象。

这里也是用它来创建 entity class 对应的对象。

简单看下 ClassSerializerInterceptor 的源码：

![图 30](../../assets/nest-ref/228b97abe384.webp)

*图 30：参考教程中与“简单看下 ClassSerializerInterceptor 的源码：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f22a8ba17451430888d5fd89b0c25b5e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1142&h=1140&s=73802&e=webp&b=1f1f1f)。*

![图 31](../../assets/nest-ref/21aadb6ba525.png)

*图 31：参考教程中与“简单看下 ClassSerializerInterceptor 的源码：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/adfd7b28145a46ed806e0834f4bc3b93~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1160&h=614&s=139600&e=png&b=1f1f1f)。*

它是通过 map 对响应做转换，在 serialize 方法拿到响应的对象，如果是数组就拿到每个元素。

在 transformToPlain 方法里，调用 classToPlain 创建对象。

它会先拿到响应对象的 class、然后根据 class 上的装饰器来创建新的对象。

当然，装饰器不只有 @Exclude，还有几个有用的：

```ts
import { Exclude, Expose, Transform } from "class-transformer";

export class User {
    id: number;

    username: string;

    @Exclude()
    password: string;

    @Expose()
    get xxx(): string {
        return `${this.username} ${this.email}`;
    }

    @Transform(({value}) => '邮箱是：' + value)
    email: string;

    constructor(partial: Partial<User>) {
        Object.assign(this, partial);
    }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

@Expose 是添加一个导出的字段，这个字段是只读的。

@Transform 是对返回的字段值做一些转换。

测试下：

![图 32](../../assets/nest-ref/e2e1695d9b77.webp)

*图 32：参考教程中与“测试下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ad475a19f11446c2ac51099d13341538~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=694&h=760&s=24124&e=webp&b=fcfcfc)。*

可以看到，返回的数据多了 xxx 字段，email 字段也做了修改：

![图 33](../../assets/nest-ref/53d9d56d172f.webp)

*图 33：参考教程中与“可以看到，返回的数据多了 xxx 字段，email 字段也做了修改：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/507886adacc5487ba057b3608575a763~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=764&h=886&s=29500&e=webp&b=fcfcfc)。*

这样基于 entity 直接创建 vo 确实方便多了。

此外，你可以可以通过 @SerializeOptions 装饰器加一些序列化参数：

![图 34](../../assets/nest-ref/48d740ec454a.webp)

*图 34：参考教程中与“此外，你可以可以通过 @SerializeOptions 装饰器加一些序列化…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/39a63ab89e6d43be8a9f4b63b79dc29b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=786&h=462&s=28704&e=webp&b=1f1f1f)。*

strategy 默认值是 exposeAll，全部导出，除了有 @Exclude 装饰器的。

设置为 excludeAl 就是全部排除，除了有 @Expose 装饰器的。

当然，你可以 ClassSerializerInterceptor 和 SerializeOptions 加到 class 上：

![图 35](../../assets/nest-ref/bbb36c019eb4.webp)

*图 35：参考教程中与“当然，你可以 ClassSerializerInterceptor 和 Se…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7ffd5daa800f4aafb4057adf7a3f6395~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=798&h=710&s=20312&e=webp&b=fcfcfc)。*

这样，controller 所有的接口返回的对象都会做处理：

![图 36](../../assets/nest-ref/c6f3e5049f9f.webp)

*图 36：参考教程中与“这样，controller 所有的接口返回的对象都会做处理：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/731eba777fc346d1a15d9155bc3ece46~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=688&h=678&s=21768&e=webp&b=fbfbfb)。*

![图 37](../../assets/nest-ref/662d6f0d7d8a.webp)

*图 37：参考教程中与“这样，controller 所有的接口返回的对象都会做处理：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f466d3dd59254b1fbc5c89a162d0a701~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=740&h=682&s=19764&e=webp&b=fcfcfc)。*

![图 38](../../assets/nest-ref/aa67aa98cfeb.webp)

*图 38：参考教程中与“这样，controller 所有的接口返回的对象都会做处理：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/043d798ccdca42ccb4eef9fe149bdd42~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=670&h=620&s=16000&e=webp&b=fbfbfb)。*

swagger 那节当返回对象的时候，我们都是创建了个 vo 的类，在 vo class 上加上 swagger 的装饰器：

![图 39](../../assets/nest-ref/3398f616fd4a.webp)

*图 39：参考教程中与“swagger 那节当返回对象的时候，我们都是创建了个 vo 的类，在 vo…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7fd51d80deee40df9167688f5565d5ff~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=812&h=820&s=40860&e=webp&b=202020)。*

![图 40](../../assets/nest-ref/f6ebb9a3f295.webp)

*图 40：参考教程中与“swagger 那节当返回对象的时候，我们都是创建了个 vo 的类，在 vo…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0f0894f39cea4b2ba5c1855beb5726d5~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=810&h=422&s=25486&e=webp&b=202020)。*

其实没必要，完全可以直接用 entity。

安装 swagger 的包：

```bash
npm install --save @nestjs/swagger
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后在 main.ts 添加 swagger 的入口代码：

```ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const config = new DocumentBuilder()
    .setTitle('Test example')
    .setDescription('The API description')
    .setVersion('1.0')
    .addTag('test')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('doc', app, document);

  await app.listen(3000);
}
bootstrap();
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

现在 @apiResponse 里就可以直接指定 User 的 entity 了：

![图 41](../../assets/nest-ref/71523ca86780.webp)

*图 41：参考教程中与“现在 @apiResponse 里就可以直接指定 User 的 entity…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d6b8c51901bc480cb552318d27dae5a3~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=832&h=928&s=52744&e=webp&b=202020)。*

```ts
import { Controller, Get, Post, Body, Patch, Param, Delete, UseInterceptors, ClassSerializerInterceptor, SerializeOptions, HttpStatus } from '@nestjs/common';
import { UserService } from './user.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ApiBody, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { User } from './entities/user.entity';

@Controller('user')
@SerializeOptions({
  // strategy: 'excludeAll'
})
@UseInterceptors(ClassSerializerInterceptor)
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Post()
  create(@Body() createUserDto: CreateUserDto) {
    return this.userService.create(createUserDto);
  }

  @ApiOperation({summary:'findAll'})
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'ok',
    type: User
  })
  @Get()
  findAll() {
    return this.userService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.userService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateUserDto: UpdateUserDto) {
    return this.userService.update(+id, updateUserDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.userService.remove(+id);
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

在 User 里加一下 swagger 的装饰器：

![图 42](../../assets/nest-ref/01116ef29781.webp)

*图 42：参考教程中与“在 User 里加一下 swagger 的装饰器：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f0df788a9c8e47538c5960bbaa7e086e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=948&h=890&s=43764&e=webp&b=1f1f1f)。*

```ts
import { ApiHideProperty, ApiProperty } from "@nestjs/swagger";
import { Exclude, Expose, Transform } from "class-transformer";

export class User {
    @ApiProperty()
    id: number;

    @ApiProperty()
    username: string;

    @ApiHideProperty()
    @Exclude()
    password: string;

    @ApiProperty()
    @Expose()
    get xxx(): string {
        return `${this.username} ${this.email}`;
    }

    @ApiProperty()
    @Transform(({value}) => '邮箱是：' + value)
    email: string;

    constructor(partial: Partial<User>) {
        Object.assign(this, partial);
    }
}
```

注意，这里要用 @ApiHideProperty 把 password 字段隐藏掉。

![图 43](../../assets/nest-ref/a0b6f7df272a.webp)

*图 43：参考教程中与“注意，这里要用 @ApiHideProperty 把 password 字段…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/84f030080d644548a4174b32f4ccc623~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1246&h=1166&s=32708&e=webp&b=eff5fa)。*

可以看到，现在的 swagger 文档是对的：

![图 44](../../assets/nest-ref/53662d24f21b.webp)

*图 44：参考教程中与“可以看到，现在的 swagger 文档是对的：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0d51865fe90248a0ac40b6663251f867~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1174&h=1156&s=30900&e=webp&b=eff5fa)。*

而且我们没有用 vo 对象。

这也是为什么 Nest 文档里没有提到 vo，因为完全可以用 entity 来替代。

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/vo-test)

## 本章小结

你现在能用 Zod 输出 Schema 限制响应字段。

输入 Schema 和输出 Schema 分别控制请求与响应的边界。

序列化拦截器负责检查业务对象，响应拦截器负责统一外壳。

下一节把普通成功响应统一包装成 `{ data }`。

## 参考链接

- [NestJS Serialization](https://docs.nestjs.com/techniques/serialization)
- [Standard Schema](https://standardschema.dev/)
- [Zod Documentation](https://zod.dev/)
