# 第 16 章 条件类型与 infer

条件类型在类型层做判断：如果 `T` 能赋值给 `U`，就得到左边的类型，否则得到右边的类型。`infer` 则是在这个判断过程中，把某个位置的类型提取出来。两者合起来，才能从现有类型里“拆”出想要的部分。

## 条件类型是什么

语法与 JavaScript 的三元表达式相同：

```ts
type IsString<T> = T extends string ? true : false;
```

`T` 能赋值给 `string` 时，结果是 `true`，否则是 `false`：

```ts
type A = IsString<string>;
type B = IsString<number>;
```

`A` 是 `true`，`B` 是 `false`。这里的 `extends` 不是类继承，而是“可赋值给”的判断。字符串字面量 `"hello"` 也能赋值给 `string`，所以 `IsString<"hello">` 同样是 `true`。

条件类型的结果仍然是类型。它可以在类型别名、属性类型和函数返回值里使用，不会生成运行时分支。

## 分布式条件类型

当条件类型作用在裸类型参数上，并且传入的是联合类型，它会逐个成员判断，再把结果合并：

```ts
type ToArray<T> = T extends unknown ? T[] : never;

type Result = ToArray<string | number>;
```

`Result` 是 `string[] | number[]`，不是 `(string | number)[]`。每个成员各自变成数组，最后取联合。

这个行为叫分布式条件类型。它只发生在 `T` 直接出现在 `extends` 左边时：

```ts
type Wrap<T> = [T] extends [unknown] ? T[] : never;

type Result = Wrap<string | number>;
```

`[T]` 把联合包进元组，阻止了逐个分配。`Result` 变成 `(string | number)[]`。

需要逐个处理联合时用裸参数，需要整体处理时用元组包一层。写工具类型时，这个差别经常决定结果对不对。

## infer 提取类型

`infer` 在 `extends` 的模式里声明一个待推断的类型变量：

```ts
type ElementType<T> = T extends (infer U)[] ? U : never;
```

传入数组类型时，`U` 被推断为元素类型：

```ts
type A = ElementType<string[]>;
type B = ElementType<number[]>;
type C = ElementType<string>;
```

`A` 是 `string`，`B` 是 `number`，`C` 不满足数组模式，得到 `never`。

`infer` 可以出现在多个位置。提取函数参数和返回值：

```ts
type FunctionParts<T> =
  T extends (...args: infer P) => infer R
    ? { params: P; result: R }
    : never;

type Parts = FunctionParts<(name: string, age: number) => boolean>;
```

`Parts` 是 `{ params: [name: string, age: number]; result: boolean }`。参数被收进元组，返回值单独取出。

只取其中一个时，另一个位置可以直接写 `any`：

```ts
type ReturnOf<T> = T extends (...args: any[]) => infer R ? R : never;
```

`ReturnOf<() => string>` 是 `string`。标准库的 `ReturnType` 就是这个思路，只是对函数约束更严谨。

## infer 加约束

从 TypeScript 4.7 起，可以给 `infer` 直接加约束：

```ts
type FirstString<T> =
  T extends [infer S extends string, ...unknown[]] ? S : never;
```

`FirstString<["a", 1]>` 是 `"a"`。`FirstString<[1, "a"]>` 不满足第一个元素为字符串的模式，得到 `never`。

约束会在推断时检查，不满足就当作模式匹配失败。它比先推断再写一层条件更直接：

```ts
type FirstStringOld<T> =
  T extends [infer S, ...unknown[]]
    ? S extends string
      ? S
      : never
    : never;
```

两种写法结果相近，新写法少一层嵌套，报错时也更容易看出匹配条件。

## any 与 never 的特殊行为

`never` 是空联合，分布到每个成员时没有成员可分，结果仍然是 `never`：

```ts
type Result = IsString<never>;
```

`Result` 是 `never`，不是 `false`。工具类型遇到 `never` 时，经常需要单独处理。

`any` 在条件类型里会同时走两个分支：

```ts
type Result = string extends any ? "yes" : "no";
type Result2 = any extends string ? "yes" : "no";
```

`Result` 是 `"yes"`，`Result2` 是 `"yes" | "no"`。`any` 可以赋值给任何类型，检查器无法确定走哪边，就把两边结果都留下。

这也是为什么判断“是不是某个类型”时，不要让 `any` 悄悄进来。一个 `any` 参数会让整个条件类型的结果变成联合，后续收窄就失效了。

## 递归条件类型

条件类型可以引用自己，用来逐层处理嵌套结构：

```ts
type DeepReadonly<T> = {
  readonly [K in keyof T]: T[K] extends object
    ? DeepReadonly<T[K]>
    : T[K];
};
```

每个属性如果是对象，就递归处理；否则保留原类型。这是类型层递归最简单的形状。

递归必须有终止条件。上面的终止条件是“值不再是对象”。缺少终止条件，或者每层都没有缩小输入，检查器会在深度上限处报 TS2589。

递归也会增加实例化次数。类型越大、层级越深，编辑器越慢。第 34 章会讲怎么测量和收敛。

## 常见错误

把 `infer` 写在条件类型外面，报 TS1338：

```ts
type Bad<T> = infer U;
```

`infer` 只能出现在条件类型的 `extends` 子句里。把它放回 `T extends ... ? ... : ...` 的模式中。

条件类型不分配，结果和预期不同：

```ts
type ToArray<T> = T extends unknown ? T[] : never;
type A = ToArray<string | number>;
type B = [string | number] extends [unknown]
  ? (string | number)[]
  : never;
```

`A` 是 `string[] | number[]`，`B` 是 `(string | number)[]`。需要整体处理时，记得用元组包住。

在 `never` 上得到 `never`，误以为判断失败：

```ts
type IsString<T> = T extends string ? true : false;
type A = IsString<never>;
```

`A` 是 `never`。如果业务上需要把 `never` 当成 `false`，要显式判断 `[T] extends [never]`。

## 你现在能做什么

- 用 `T extends U ? X : Y` 在类型层做判断。
- 控制条件类型是否对联合逐个分配。
- 用 `infer` 提取数组元素、函数参数和返回值。
- 给 `infer` 加约束，减少嵌套条件。
- 理解 `any` 和 `never` 在条件类型里的特殊结果。
- 看懂 TS1338 和 TS2589 这两个报错。

下一步进入第 17 章，学习模板字符串类型。

参考资料：

- [TypeScript Handbook：Conditional Types](https://www.typescriptlang.org/docs/handbook/2/conditional-types.html)：条件类型与 `infer`。
- [TypeScript 4.7 发布说明](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-7.html)：`infer` 约束。
- [TypeScript Handbook：Utility Types](https://www.typescriptlang.org/docs/handbook/utility-types.html)：`ReturnType` 等工具的实现思路。
