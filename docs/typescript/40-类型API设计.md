# 第 40 章 类型 API 设计

库的类型声明也是公开 API。使用方看到的补全、报错和跳转，都由这份声明决定。这一章讲怎么让类型 API 好推断、好阅读、好升级。

## 类型 API 是什么

一个函数的类型签名就是它的接口：

```ts
export function pick<T, K extends keyof T>(obj: T, keys: K[]): Pick<T, K> {
  const entries = keys.map((key) => [key, obj[key]]);
  return Object.fromEntries(entries) as Pick<T, K>;
}
```

使用方传入对象和键，返回值的类型自动收窄：

```ts
const user = { id: 1, name: "Ada", age: 36 };
const picked = pick(user, ["id", "name"]);
```

`picked` 是 `{ id: number; name: string }`。如果签名写成 `(obj: object, keys: string[]) => object`，调用方就得不到这个信息。

类型 API 的目标不是“能通过检查”，而是让正确用法自然、错误用法显眼。

## 泛型参数怎么放

类型参数越少越好。能从参数推断出来的，不要要求调用方显式写：

```ts
function first<T>(items: T[]): T | undefined {
  return items[0];
}

const value = first([1, 2, 3]);
```

`T` 从 `items` 推断，调用方不需要写 `first<number>`。如果写成 `first<T>(items: unknown[]): T`，`T` 无处可推，只能每次显式指定。

多个参数之间有依赖时，用约束表达：

```ts
function get<T, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key];
}
```

`K` 被约束为 `T` 的键，调用方传错键会直接报错。约束不是越多越好，只加真正影响安全的那一层。

## 让推断符合预期

有时某个位置不该参与推断。`NoInfer<T>` 可以挡住它：

```ts
function choose<T>(items: T[], fallback: NoInfer<T>): T {
  return items[0] ?? fallback;
}

const value = choose([1, 2, 3], 0);
```

`T` 只从 `items` 推断为 `number`，`fallback` 不会把 `T` 拉成 `number | string`。传 `"none"` 仍然会报错，因为 `T` 已经是 `number`。

需要保留字面量时，用 `const` 类型参数：

```ts
function tuple<const T extends readonly unknown[]>(...items: T): T {
  return items;
}

const result = tuple("a", 1);
```

`result` 是 `readonly ["a", 1]`，不是 `(string | number)[]`。调用方不用写 `as const`，配置表和路由表更容易保持精确。

## 重载、联合与条件类型

输入类型决定返回类型时，有三种写法。

重载适合“不同输入走不同实现”：

```ts
function parse(value: string): object;
function parse(value: number): number;
function parse(value: string | number): object | number {
  return typeof value === "string" ? JSON.parse(value) : value;
}
```

调用 `parse("{}")` 返回 `object`，调用 `parse(1)` 返回 `number`。重载列表就是使用方看到的契约。

联合适合“输入和输出形状一致”：

```ts
function stringify(value: string | number): string {
  return String(value);
}
```

条件类型适合“输出由输入的类型参数计算”：

```ts
type ElementOf<T> = T extends (infer U)[] ? U : never;
```

选择规则：分支少且返回值不同，用重载；分支共享同一套逻辑，用联合；输出需要从类型参数推导，用条件类型。

## 让报错可读

报错里出现一长串 `Omit<A & B, "x">`，使用方很难看出缺了什么。给中间类型起名字：

```ts
type PublicUser = Omit<User, "password">;

export function toPublic(user: User): PublicUser {
  const { password, ...rest } = user;
  return rest;
}
```

报错会显示 `PublicUser`，悬停还能看到展开。直接用匿名交叉类型，错误信息会把整段结构铺开。

另一个技巧是把约束写在参数上，而不是在函数体里断言：

```ts
function send<T extends { id: string }>(value: T): void {
  console.log(value.id);
}
```

调用方传错时，报错指向参数，指出缺少 `id`。如果函数体里写 `(value as { id: string }).id`，错误会推迟到运行时。

## 品牌类型

TypeScript 是结构化类型，`UserId` 和 `OrderId` 都等于 `string` 时，可以互赋。品牌类型加一个只存在于类型层的标记：

```ts
declare const brand: unique symbol;

type Brand<T, B extends string> = T & {
  readonly [brand]: B;
};

type UserId = Brand<string, "UserId">;
type OrderId = Brand<string, "OrderId">;
```

现在两个类型不能互赋：

```ts
declare const userId: UserId;
const orderId: OrderId = userId;
```

上面示例报 TS2322。标记属性只存在于类型层，运行时没有这个字段。

创建品牌值需要断言：

```ts
function asUserId(value: string): UserId {
  return value as UserId;
}
```

断言应该集中在边界函数里，比如解析请求、读取数据库。业务代码只接收品牌类型，不再到处断言。

## 向后兼容

公开类型一旦发布，改动就会影响使用方。兼容的改法：

- 新增可选属性。
- 新增重载，不删旧重载。
- 放宽参数类型，不收窄。
- 保留旧导出，标记 `@deprecated`。

不兼容的改法：

- 删除或重命名导出。
- 把可选属性改成必填。
- 收窄参数类型。
- 改变泛型参数的默认值。

需要改签名时，先加新函数，旧函数转发并标记弃用。等使用方迁移完，再删旧函数。

## 控制导出面

只导出使用方真正需要的符号：

```ts
type InternalOptions = {
  retries: number;
  timeout: number;
};

export type PublicOptions = Pick<InternalOptions, "timeout">;
```

`InternalOptions` 不进声明，后续可以自由调整。`PublicOptions` 是承诺，改动要考虑兼容。

声明文件里出现 `private` 成员是正常的，它用于保留名义类型。不要把内部实现类型也导出，否则使用方会依赖它们。

## 完整例子：类型安全的请求客户端

把路由和响应类型绑定在一起：

```ts
type User = { id: number; name: string };
type Post = { id: number; title: string };

interface Api {
  "/users": { response: User[] };
  "/posts": { response: Post[] };
}

async function request<K extends keyof Api>(
  path: K,
): Promise<Api[K]["response"]> {
  const response = await fetch(path);
  return response.json();
}
```

调用方传入路径，返回值自动对应：

```ts
const users = await request("/users");
const posts = await request("/posts");
```

`users` 是 `User[]`，`posts` 是 `Post[]`。传不存在的路径会在编译时报错。

这个 API 只有一个类型参数，约束来自 `Api` 的键。新增路由只要加一条接口成员，调用方不用改。

`response.json()` 返回 `any`，函数签名承诺了 `Api[K]["response"]`。要保证运行时也正确，仍需在 `request` 内部做校验，类型 API 不能替代运行时检查。

## 常见错误

泛型参数无法推断，使用方被迫显式指定：

```ts
function create<T>(): T {
  return {} as T;
}
```

`T` 没有出现在参数里，只能写 `create<User>()`。把输入放进参数，或者给默认值。

公开类型引用了内部类型，声明生成失败：

```ts
type Internal = { id: number };

export function get(): Internal {
  return { id: 1 };
}
```

`Internal` 没有导出，生成的 `.d.ts` 无法命名它。把 `Internal` 导出，或者改成公开的内联类型。

品牌类型在运行时被当成普通字符串：

```ts
const id = "u-1" as UserId;
console.log(id.toUpperCase());
```

品牌只在类型层，运行时就是字符串。不要用品牌类型做运行时校验。

## 你现在能做什么

- 用泛型约束把输入和输出绑在一起。
- 用 `NoInfer` 和 `const` 类型参数控制推断。
- 在重载、联合和条件类型之间选择。
- 用命名类型让报错更可读。
- 用品牌类型区分同形状的值。
- 判断哪些改动是向后兼容的。
- 控制公开导出面。

下一步进入第 41 章，学习类型体操的递归与深度。

参考资料：

- [TypeScript Handbook：Generics](https://www.typescriptlang.org/docs/handbook/2/generics.html)：泛型设计与约束。
- [TypeScript 5.4 发布说明](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-4.html)：`NoInfer`。
- [TypeScript 5.0 发布说明](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-0.html)：`const` 类型参数。
