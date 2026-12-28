# TypeScript 类、接口与运行时类型擦除

会议室项目里的 `RoomsService` 通过构造器接收一个数据库客户端。

源码写成 `private readonly db: Database`，`Database` 只是一个接口。

如果把参数上的 `@Inject(PRISMA)` 去掉，项目启动时会报依赖解析失败。

原因不在装饰器写错，而在 TypeScript 编译时把接口从代码里删掉了。

Node.js 执行的是编译后的 JavaScript，它在运行时根本找不到名为 `Database` 的东西。

NestJS 的依赖注入、请求校验和元数据都建立在运行时真实存在的值上。

这一章先观察类型擦除保留了什么、删掉了什么，后面解释装饰器和容器时才有依据。

![TypeScript 源码经过编译后只留下 JavaScript 值和构造函数](../assets/0501-1-erase-pipeline.svg)

*图 1：类型标注在编译阶段被擦除，Node.js 运行时只看到类、函数和普通对象。*

## 把一段 TypeScript 编译出来看

在 `apps/nest_example/scratch/erase-demo.ts` 新建一个练习文件，内容如下。

```ts
interface RoomRepository {
  findById(id: string): Promise<{ id: string } | null>;
}

type RoomId = string;

class RoomsService {
  constructor(private readonly repository: RoomRepository) {}

  findOne(id: RoomId) {
    return this.repository.findById(id);
  }
}
```

用项目里的 TypeScript 编译器把它转成 JavaScript，观察产物里还剩下什么。

```bash
pnpm exec tsc scratch/erase-demo.ts --ignoreConfig --target ES2023 --module nodenext --moduleResolution nodenext --outDir /tmp/erase-demo
```

编译结果里不再有 `interface RoomRepository`，也不再有 `type RoomId`。

留下来的构造函数长这样，类型标注、`private` 和 `readonly` 都不见了。

```js
class RoomsService {
  constructor(repository) {
    this.repository = repository;
  }

  findOne(id) {
    return this.repository.findById(id);
  }
}
```

这段结果说明，编译后只保留值和可执行语句。

`private readonly` 只是编译期约束，运行时仍然是一个普通属性。

`RoomId` 的检查发生在编辑器或编译阶段，Node.js 不会检查传进来的字符串。

## 哪些写法会消失，哪些会保留

把项目里常见的类型写法和编译结果放在一起对比。

| TypeScript 写法 | 编译后的 JavaScript | 运行时能否作为依赖 token |
| --- | --- | --- |
| `interface Database { ... }` | 完全删除 | 不能 |
| `type RoomId = string` | 完全删除 | 不能 |
| `class RoomsService { ... }` | 保留构造函数 | 能 |
| `constructor(private db: Database)` | 普通参数和赋值 | 参数本身不携带类型 |
| `Promise<Room[]>` 类型标注 | 只参与编译检查 | 运行时没有泛型参数 |
| `enum RoomStatus { ... }` | 保留一个对象 | 能 |

上面几行里，最关键的是第一行和第三行的差别。

接口只在编译期描述对象形状，它不生成任何 JavaScript 对象。

类既是一种类型，也会生成构造函数，所以它可以被 `instanceof` 检查，也可以保存元数据。

![接口在运行时不产生 token，类和 Symbol 都有真实的值](../assets/0501-2-token-erasure.svg)

*图 2：容器用 token 查找 Provider，接口被擦除后只剩 `Object`，类与 Symbol token 可以正常匹配。*

## 接口为什么不能直接注入

会议室项目里的数据库客户端来自 `src/database/prisma.ts`。

`Database` 是 `ReturnType<typeof createDatabase>` 推导出的类型，只在编译期存在。

去掉 `@Inject(PRISMA)` 后，`RoomsService` 的构造器就变成下面这样。

```ts
@Injectable()
export class RoomsService {
  constructor(private readonly db: Database) {}
}
```

这段代码能通过类型检查，启动时却找不到要注入的对象。

Nest 读取构造器参数的类型信息，得到的第一个参数是 `Object`。

容器里没有任何以 `Object` 登记的 Provider，于是报错：

```text
Nest can't resolve dependencies of the RoomsService (?).
Please make sure that the argument at index [0] is available in the RoomsModule context.
```

项目代码用 Symbol 作为查找键，把接口和运行时值重新关联起来。

```ts
export const PRISMA = Symbol('PRISMA');

@Injectable()
export class RoomsService {
  constructor(@Inject(PRISMA) private readonly db: Database) {}
}
```

上面的 `@Inject(PRISMA)` 会把 Symbol 写进构造器参数的元数据。

容器不再猜参数类型，直接拿 `PRISMA` 去 Provider 表里查找。

对应的数据库模块用同一个 Symbol 登记工厂函数。

```ts
@Global()
@Module({
  providers: [{ provide: PRISMA, useValue: db }],
  exports: [PRISMA],
})
export class DatabaseModule {}
```

这段代码里，`provide` 和 `@Inject` 使用同一个 `PRISMA`，两边才会对上。

如果一边写成 `Symbol('PRISMA')`，另一边又新建一个同名 Symbol，两次创建的值并不相等。

Symbol 的描述文字只是给人看的标签，判断相等要看是不是同一个值。

除了 Symbol，还可以用字符串常量或抽象类充当 token。

Nest 把类、字符串、Symbol 和抽象类统称为 `InjectionToken`，这个类型在运行时没有对应的类对象。

上面这几种写法都会在运行时留下真实的值，所以容器能找到它们。

## 类型标注不能校验请求体

Controller 上写 `@Body() dto: CreateRoomInput` 时，`CreateRoomInput` 同样会被擦除。

请求体里传什么字段、字段是什么类型，编译后的代码完全不知道。

项目使用 Zod Schema 在运行时重新检查，再让 TypeScript 从 Schema 推导类型。

```ts
export const createRoomSchema = z.object({
  name: z.string().min(2).max(100),
  capacity: z.coerce.number().int().min(1).max(500),
  location: z.string().min(2).max(200),
});

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
```

这段代码里，`createRoomSchema` 是运行时存在的对象，`CreateRoomInput` 仍然只是类型。

控制器需要把 Schema 一并挂到参数装饰器上，管道才知道按什么规则检查。

```ts
@Post()
create(@Body({ schema: createRoomSchema }) dto: CreateRoomInput) {
  return this.roomsService.create(dto);
}
```

上面的 `{ schema: createRoomSchema }` 是校验生效的来源。

它和类型标注写在一起，一个负责编译期提示，一个负责运行时拦截。

用 `curl` 发送缺少必填字段的请求，会得到 `400` 状态码，响应里指出哪个字段不合法。

```bash
curl -i -X POST http://localhost:3000/api/rooms \
  -H 'Content-Type: application/json' \
  -d '{"name":"A"}'
```

上面的请求只有 `name`，缺少 `capacity` 和 `location`。

如果只写了类型标注而没有挂 Schema，同样的请求会被当成合法输入送进 Service。

非法值要么写进数据库，要么在更深的位置触发难以解释的错误。

## 使用 `import type` 时发生了什么

TypeScript 的 `import type` 只导入类型，编译时会把整条导入语句删掉。

如果被导入的类是构造器参数的类型，编译后的元数据拿不到这个类本身。

把 `RoomsService` 改成 `import type { RoomsService }` 后再编译，参数类型记录变成 `Function`。

```ts
import type { RoomsService } from './rooms.service.js';

@Injectable()
export class BookingsService {
  constructor(private readonly rooms: RoomsService) {}
}
```

上面的代码不会生成对 `rooms.service.js` 的运行时导入。

容器看到的 token 是 `Function`，不是 `RoomsService`，于是仍然启动失败。

把 `import type` 改成普通 `import` 才能恢复按类注入。

如果这个类目前只用于类型，但以后要作为构造器参数，导入时就不要加 `type`。

这条规则同样适用于 `import { type X }` 这种行内写法。

## 常见失败与恢复

启动日志出现 `Nest can't resolve dependencies of the ...` 时，先看报错里提到的参数下标。

打开对应类的构造器，确认那个位置的类型是不是接口、类型别名或联合类型。

如果是接口，就补一个 Symbol 或字符串 token，并在模块里用同一个 token 登记 Provider。

如果是类但仍然失败，检查导入语句有没有使用 `type`，以及提供这个类的模块有没有被当前模块导入。

请求体校验不生效时，先看 Controller 参数上有没有 `{ schema }`，再看 `main.ts` 有没有注册全局校验管道。

恢复后重启应用，再发一次刚才失败的请求，确认状态码和错误字段符合预期。

## 用 Zod 4 把运行时类型重新建立起来

TypeScript 类型在编译后会被擦除，接口和类型别名不能直接拿来做校验，所以需要一份运行时的 Schema。

```ts
import { z } from 'zod';
import { BadRequestException } from '@nestjs/common';

export const RoomSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(2).max(30),
  capacity: z.number().int().min(1).max(100),
});

export type Room = z.infer<typeof RoomSchema>;

export function parseRoom(input: unknown): Room {
  const result = RoomSchema.safeParse(input);
  if (!result.success) {
    throw new BadRequestException({
      message: '请求参数不合法',
      errors: result.error.issues,
    });
  }
  return result.data;
}
```

这段代码里 `Room` 类型由 Schema 推导出来，编译后的 JavaScript 只保留 `RoomSchema` 这个真实对象。

`parseRoom()` 接收 `unknown`，先验证再返回 `Room`，这样 Controller 拿到的数据已经带有确定的字段类型。

如果把 `input as Room` 直接强转，编译阶段不会报错，但请求体里缺少 `name` 时运行时仍然会拿到非法对象。

类型擦除也会影响依赖注入，接口不能作为运行时的类 token，必须换成类、字符串或 Symbol。

排查类型错误时，先确认是不是把只存在于编译阶段的类型写进了运行时代码，再看构建后的 JavaScript 是否仍然保留对应的类或变量。

## 本章小结

接口、类型别名、泛型参数和访问修饰符在编译后都会消失。

类构造函数、普通对象、字符串和 Symbol 会保留到运行时，可以用来做依赖 token。

输入校验需要在运行时重新表达规则，Zod Schema 挂在参数装饰器上，由管道执行。

下一篇拆开装饰器，观察它到底在什么时刻执行，以及它把哪些信息写到了类和原型上。

## 参考链接

- [TypeScript Handbook: Classes](https://www.typescriptlang.org/docs/handbook/2/classes.html)
- [TypeScript Handbook: TypeScript for JavaScript Programmers](https://www.typescriptlang.org/docs/handbook/typescript-in-5-minutes.html)
- [NestJS: Custom providers](https://docs.nestjs.com/fundamentals/custom-providers)
- [Zod: Basic usage](https://zod.dev/basics)
