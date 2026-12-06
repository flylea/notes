# 01.02 NestJS 在应用架构中的位置

一个创建预订的接口，最初可能只有几十行：


```ts
app.post('/bookings', async (req, res) => {
  const body = req.body;

  if (!body.roomId || !body.remark) {
    return res.status(400).json({ message: '参数不完整' });
  }

  const room = await db.orm.public.Room.where({ id: body.roomId }).first();
  if (!room) {
    return res.status(404).json({ message: '会议室不存在' });
  }

  const conflict = await db.orm.public.Booking.where((row, { fns }) =>
    fns.and(
      row.roomId.eq(body.roomId),
      row.startTime.lt(body.endTime),
      row.endTime.gt(body.startTime),
    ),
  ).first();
  if (conflict) {
    return res.status(409).json({ message: '时间冲突' });
  }

  const booking = await db.orm.public.Booking.create(body);
  res.status(201).json(booking);
});
```

它现在能跑。再加登录、权限、日志、错误码、文件上传，回调会越来越长。Node 能写，问题出在所有判断都挤在一个位置。

这里的 `db` 就是 Prisma 8 客户端，`db.orm.public.Room` 是按契约生成的模型入口。现在不用记住语法，只要看出“查会议室、查冲突、写预订”三件事都挤在同一个回调里。

Nest 补的是应用结构。它把“接请求”“做业务”“管对象”“改返回值”拆到不同位置，让你能单独修改其中一块。

![图 01.02-1 一个请求从入口进入后，分别落到控制器、服务和数据访问层](../../assets/0102-1-architecture-layers.svg)

> **图 01.02-1** 控制器只处理 HTTP 入口，服务承载业务规则，数据访问层负责读写存储；模块把同一块功能里的对象登记在一起。

## 先把一个请求拆成四步

还以创建预订为例，拆开以后是这样：

1. 控制器接住 `POST /bookings`，把请求体交给服务层
2. 服务层检查会议室、判断时间冲突、写入数据库
3. 模块把控制器和服务放进同一个作用域
4. Nest 负责创建对象、调用方法、把返回值写成响应

控制器只写入口：


```ts
@Controller('bookings')
export class BookingController {
  constructor(private readonly bookings: BookingService) {}

  @Post()
  create(@Body() input: CreateBookingInput) {
    return this.bookings.create(input);
  }
}
```

这段控制器只做三件事：声明路由、从请求体取参数、把工作交给 `BookingService`。它没有查数据库，也没有判断时间冲突。以后接口地址改了，只改这里的装饰器；业务规则改了，不用动控制器。

这里的 `CreateBookingInput` 是描述请求体形状的类型，负责回答“客户端允许传什么”。它的正式名字叫 DTO，01.06 会展开；现在先把它当成一份输入清单。

服务层只写业务：


```ts
@Injectable()
export class BookingService {
  constructor(private readonly db: PrismaService) {}

  async create(input: CreateBookingInput) {
    const room = await this.db.orm.public.Room
      .where({ id: input.roomId })
      .first();
    if (!room) {
      throw new NotFoundException('会议室不存在');
    }

    const conflict = await this.db.orm.public.Booking.where((row, { fns }) =>
      fns.and(
        row.roomId.eq(input.roomId),
        row.startTime.lt(input.endTime),
        row.endTime.gt(input.startTime),
      ),
    ).first();
    if (conflict) {
      throw new ConflictException('这个时间段已经被预订');
    }

    return this.db.orm.public.Booking.create(input);
  }
}
```

这段服务只接收普通参数，返回普通对象或抛出异常。它不知道请求头长什么样，也不知道响应应该包成 `{ data }` 还是直接返回 JSON。把这些 HTTP 细节挡在外面，服务才能被定时任务、消息消费者和其他模块复用。

`PrismaService` 是项目里对 Prisma 8 客户端的封装，第 7 章会给出完整接法。这里先把它当成“能查数据库的对象”，不要纠结类名。

模块把两者注册到一起：


```ts
@Module({
  controllers: [BookingController],
  providers: [BookingService],
})
export class BookingModule {}
```

这三段代码合起来，仍然只完成原来的功能。变化在于责任分开了：路由改动只碰控制器，业务规则改动只碰服务，依赖关系改动只碰模块。

## Nest 没有替你做什么

Nest 不替你想数据库表怎么设计，也不替你决定时间冲突该怎么判断。它也不保证业务代码一定正确。

它主要替你做三件事：

- 根据装饰器建立路由表
- 根据构造器参数创建并注入依赖
- 按固定顺序执行中间件、守卫、拦截器、管道和过滤器

数据库、缓存、消息队列仍然要你自己接。Nest 只是给这些能力一个稳定的落点。

## 什么时候不该用 Nest

只有一个健康检查、一个 Webhook 或十几行脚本时，直接写 Node 更短。Nest 的价值出现在接口变多、对象开始互相依赖、请求需要统一校验和错误处理之后。

判断线可以很简单：如果一个服务只有两三个路由，而且没有共享的业务对象，先用 Node 自带能力。需要模块边界、依赖注入和统一请求链路时，再引入 Nest。

## 你现在能做什么

- 说清 Nest 补的是应用结构，不是 HTTP 协议
- 把一个接口拆成控制器、服务和模块
- 判断一个小服务是否值得引入 Nest

下一节把“一个接口里混进的几件事”逐个摆出来，看清它们为什么不能一直写在一个函数里。

<!-- chapter-nav:start -->
---

← [01.01 什么是 NestJS](01-什么是NestJS.md) · [本章目录](README.md) · [01.03 一个接口里的四类职责](03-一个接口里的四类职责.md) →
<!-- chapter-nav:end -->
