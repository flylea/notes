# 第 30 章 面试常见 TypeScript 问题

<!-- check: reference -->

TypeScript 面试题通常不是背定义，而是看能不能把“是什么、为什么、什么时候不适用”说清。这一章按高频问题整理答案框架，每个答案都给出最小例子和边界。

## 怎么回答概念题

一个稳妥的顺序是：

1. 用一句话定义。
2. 给一个最小例子。
3. 说清与相邻概念的区别。
4. 补一个边界或反例。

比如回答“什么是泛型”，先说“泛型把类型作为参数，让调用方决定具体类型”，再写 `function first<T>(items: T[]): T`，最后补“它只存在于类型层，编译后会被擦除”。

只背结论很容易被追问打穿。每一条结论后面都准备一个例子，面试官就能顺着例子继续问。

## interface 与 type 的区别

两者都能描述对象：

```ts
interface Article {
  id: number;
}

type ArticleAlias = {
  id: number;
};
```

差别主要有三点：

- `interface` 支持同名声明合并，`type` 不支持。
- `interface` 用 `extends` 扩展，`type` 用交叉类型 `&`。
- `type` 能表示联合、元组、条件类型和映射类型，`interface` 不能。

选择时，需要合并或被类实现用 `interface`；需要联合、元组、条件类型用 `type`。两者在类型检查上没有被证实的绝对性能优劣，按团队规范统一即可。

## any、unknown 与 never

三者处在类型谱系的不同位置：

```ts
let a: any = 1;
let u: unknown = 1;
let n: never;
```

`any` 关闭检查，可以赋给任何类型，也可以接收任何值。`unknown` 是安全版的 `any`，能接收所有值，但使用前必须收窄：

```ts
function read(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  return String(value);
}
```

`never` 是空类型，没有任何值。它常用于穷尽检查和永远不会返回的函数：

```ts
function fail(message: string): never {
  throw new Error(message);
}
```

一句话：`any` 是放弃检查，`unknown` 是先检查再用，`never` 是不会出现。

## 协变与逆变

给定 `Dog extends Animal`，只读容器通常协变：

```ts
const dogs: readonly Dog[] = [];
const animals: readonly Animal[] = dogs;
```

函数参数逆变：

```ts
type HandleAnimal = (animal: Animal) => void;
type HandleDog = (dog: Dog) => void;

declare const handleAnimal: HandleAnimal;
const handleDog: HandleDog = handleAnimal;
```

能处理所有动物的函数，也能处理狗，所以 `HandleAnimal` 可以赋给 `HandleDog`，方向反过来。

方法参数是双变的，这是历史行为。可变数组在 TypeScript 里按协变检查，实际上不安全，`push` 可能混入错误类型。面试时能说出这两个缺口，比只背“协变逆变”更加分。

## 条件类型与 infer

条件类型在类型层做判断：

```ts
type IsString<T> = T extends string ? true : false;
```

裸类型参数遇到联合会逐个分配：

```ts
type ToArray<T> = T extends unknown ? T[] : never;
type Result = ToArray<string | number>;
```

`Result` 是 `string[] | number[]`。要整体处理，用 `[T] extends [unknown]` 包住。

`infer` 在 `extends` 模式里提取类型：

```ts
type ElementOf<T> = T extends (infer U)[] ? U : never;
type ReturnOf<T> = T extends (...args: never[]) => infer R ? R : never;
```

`ElementOf<string[]>` 是 `string`，`ReturnOf<() => number>` 是 `number`。

## 手写工具类型

常见要求是实现 `Partial`、`Pick`、`Omit` 和 `ReturnType`：

```ts
type MyPartial<T> = {
  [K in keyof T]?: T[K];
};

type MyPick<T, K extends keyof T> = {
  [P in K]: T[P];
};

type MyOmit<T, K extends keyof any> = {
  [P in keyof T as P extends K ? never : P]: T[P];
};

type MyReturnType<T extends (...args: any) => any> =
  T extends (...args: any) => infer R ? R : never;
```

写的时候解释每一步：`keyof T` 取键，`in` 遍历，`T[K]` 取值，`as` 过滤，`infer` 提取返回值。只写答案不解释，容易被追问“为什么 `K extends keyof T`”。

`MyOmit` 的 `K extends keyof any` 是 `string | number | symbol`，因为要删除的键不一定存在于 `T` 上。

## keyof 与 typeof

`keyof` 取类型的键：

```ts
type User = { id: number; name: string };
type UserKey = keyof User;
```

`UserKey` 是 `"id" | "name"`。

`typeof` 在类型位置取值的类型：

```ts
const user = { id: 1, name: "Ada" };
type User = typeof user;
```

两者组合是 `keyof typeof`：

```ts
type UserKey = keyof typeof user;
```

顺序不能反。`keyof user` 里的 `user` 是值，不是类型，会报错。

## 泛型约束与默认值

约束规定类型参数至少具备哪些能力：

```ts
function longest<T extends { length: number }>(a: T, b: T): T {
  return a.length >= b.length ? a : b;
}
```

没有 `extends`，访问 `a.length` 会报 TS2339。默认值则给省略参数时一个兜底：

```ts
interface Box<T = string> {
  value: T;
}

const box: Box = { value: "hello" };
```

`Box` 等价于 `Box<string>`。默认值不能放在必填参数前面。

## 装饰器原理

装饰器是类定义时执行的函数。旧版方法装饰器接收 `(target, key, descriptor)`：

```ts
function logged(target: object, key: string, descriptor: PropertyDescriptor) {
  const original = descriptor.value;
  descriptor.value = function (...args: unknown[]) {
    return original.apply(this, args);
  };
}
```

新版标准装饰器接收 `(value, context)`，通过 `context.kind` 区分目标，返回新值替换原值。旧版需要 `experimentalDecorators`，标准版不需要。

两者都不能改变类型声明本身。装饰器改的是运行时行为，类型检查仍按原声明进行。

## declare 与 .d.ts

`declare` 表示“这个东西在别处存在，这里只写类型”：

```ts
declare const version: string;
declare function greet(name: string): void;
```

`.d.ts` 是声明文件，只有类型和签名，没有实现，编译后不产生 JavaScript。第三方包、`@types` 包和 `tsc --declaration` 都会生成这种文件。

`declare module "x"` 可以给没有类型的包补声明。它不会修改包本身，运行时仍然需要真正的实现。

## enum 与联合类型

`enum` 会生成运行时对象：

```ts
enum Color {
  Red,
  Blue,
}
```

编译后有 `Color.Red` 和反向映射。它既是类型，也是值。

联合类型不产生运行时代码：

```ts
type Color = "red" | "blue";
```

只需要一组固定值时，联合加常量对象更轻：

```ts
const Color = {
  Red: "red",
  Blue: "blue",
} as const;

type Color = (typeof Color)[keyof typeof Color];
```

`enum` 适合需要反向映射或与后端枚举对齐的场景。`const enum` 会被内联，跨包发布时容易和 `isolatedModules` 冲突，新代码慎用。

## React 泛型坑位

`React.FC` 在新版类型里不再自动带 `children`：

```tsx
const Panel: React.FC = ({ children }) => <section>{children}</section>;
```

这段代码报错，因为 `children` 不在 `FC` 的 props 里。显式声明 props，或者给 `FC` 加泛型。

`useRef<HTMLInputElement>(null)` 的 `.current` 可能是 `null`，访问前要判断。事件处理里 `event.currentTarget` 有具体元素类型，`event.target` 没有，要访问 `.value` 时用前者。

## 追问怎么接

常见追问有三个方向：

- “为什么？”回到类型系统的基本规则，比如结构化类型、可赋值性、擦除。
- “有什么问题？”补类型缺口，比如数组协变、`any`、断言、运行时未校验。
- “怎么选？”给出条件和边界，不要给绝对答案。

比如被问“为什么 TypeScript 不做运行时校验”，答案是类型在编译后被擦除，运行时不保留类型信息。需要校验时，只能用 zod 这类库在运行时重新描述一遍。

面试官更在意推理过程，不是背下来的结论。例子小、边界清楚、能承认“这里 TypeScript 检查不到”，通常比堆术语有效。

## 你现在能做什么

- 用“定义、例子、区别、边界”回答概念题。
- 说清 `interface` 与 `type`、`any` 与 `unknown` 的取舍。
- 解释协变、逆变和方法双变。
- 手写常见工具类型并说明每一步。
- 把装饰器、声明文件和枚举讲成运行时与类型层的关系。
- 接住“为什么”和“什么时候不适用”的追问。

下一步进入第 31 章，学习报错诊断。

参考资料：

- [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/intro.html)：类型系统与日常语法。
- [TypeScript FAQ](https://github.com/microsoft/TypeScript/wiki/FAQ)：常见设计问题。
- [typescript-eslint 文档](https://typescript-eslint.io/)：类型感知规则与最佳实践。
