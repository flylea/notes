# 第 10 章 any、unknown、never、void

`catch (e)` 里的 `e` 可能是 `unknown`，直接读 `e.message` 会报 TS18046。分支写全后，`never` 又能让遗漏的分支报错。

这四个类型分别表示“关闭检查”“先检查再用”“不会出现”和“没有有意义的返回值”。读完后，你能判断一个值该用哪一种，也能看懂用错时最常见的三条报错。

## 一句话说清

`any` 让检查器停止判断，`unknown` 要求你先判断再使用。

```ts
const parsed = JSON.parse("1");
parsed.foo.bar();

const value: unknown = JSON.parse("1");
value.foo;
```

`JSON.parse` 返回 `any`，所以 `parsed.foo.bar()` 能通过编译，运行时才可能报错。`value` 是 `unknown`，访问 `foo` 前必须先证明它是什么类型。

【预期输出】

```text
error TS18046: 'value' is of type 'unknown'.
```

这两个类型在运行时都只是原来的值。区别只在检查器是否允许你继续操作。

## any

`any` 可以接受任何值，也可以赋给任何类型：

```ts
let value: any = "hello";

value = 42;
value = { name: "Alice" };

const text: string = value;
const count: number = value;
```

`value` 可以反复换成不同类型的值，也能直接赋给 `string` 和 `number`。检查器不会追问 `value` 当前到底是什么，这就是 `any` 会“传染”的原因。

隐式 `any` 常出现在没有标注的函数参数和空变量上：

```ts
function add(a, b) {
  return a + b;
}

let result;
```

开启 `noImplicitAny` 后，参数没有类型会报 TS7006：

```text
error TS7006: Parameter 'a' implicitly has an 'any' type.
```

改法是给参数补类型，例如 `function add(a: number, b: number)`。变量 `result` 没有初始值时，也应根据后续用途补标注，或者直接赋初始值。

`any` 适合三类临时场景：迁移 JavaScript、对接没有类型声明的第三方库、确实无法用类型描述的动态逻辑。长期保留 `any` 的代码，检查器对它的后续使用基本失效。能写具体类型时写具体类型，不能确定时优先用 `unknown`。

## unknown

`unknown` 也能接受任何值，但不能直接使用：

```ts
let value: unknown = "hello";

if (typeof value === "string") {
  console.log(value.toUpperCase());
}
```

`typeof` 分支把 `value` 收窄成 `string`，因此可以调用字符串方法。`unknown` 适合接口返回、`JSON.parse` 结果和外部输入，因为这些值在运行时需要验证。

`unknown` 不能直接赋给具体类型：

```ts
declare const value: unknown;
const text: string = value;
```

【预期输出】

```text
error TS2322: Type 'unknown' is not assignable to type 'string'.
```

先判断类型，或者写一个类型守卫：

```ts
function isString(value: unknown): value is string {
  return typeof value === "string";
}

declare const input: unknown;
if (isString(input)) {
  console.log(input.toUpperCase());
}
```

`isString(input)` 为真时，调用方可以把 `input` 当作 `string`。谓词的判断逻辑必须和类型声明一致，检查器不会替你验证函数体。

`catch` 里的错误也常是 `unknown`：

```ts
try {
  throw new Error("failed");
} catch (error) {
  if (error instanceof Error) {
    console.error(error.message);
  } else {
    console.error(String(error));
  }
}
```

先判断 `Error`，再访问 `message`。不要假设所有抛出的值都是 `Error`，因为 JavaScript 可以抛出字符串、数字或普通对象。

## never

`never` 表示不会出现的值。只抛出错误的函数，返回类型可以写 `never`：

```ts
function fail(message: string): never {
  throw new Error(message);
}
```

`fail` 只会抛错，不会执行到 `return`。另一个来源是排空所有分支后的联合类型：

```ts
function assertNever(value: never): never {
  throw new Error(`unexpected value: ${value}`);
}

type Status = "loading" | "success" | "error";

function handle(status: Status): string {
  switch (status) {
    case "loading":
      return "loading";
    case "success":
      return "success";
    case "error":
      return "error";
    default:
      return assertNever(status);
  }
}
```

三个分支都处理完后，`status` 在 `default` 里是 `never`。以后给 `Status` 增加 `"cancelled"` 却没补分支，`status` 就不再是 `never`，传给 `assertNever` 会报错。

`never` 可以赋给任何类型，但任何具体值都不能赋给它。它适合表达“这里不应该有值”，不适合拿来当空值或默认值。

## void

`void` 用在函数返回值上，表示返回值没有意义：

```ts
function log(message: string): void {
  console.log(message);
}

const result = log("hello");
```

`log` 正常执行后结束，`result` 的类型是 `void`。运行时它仍然是 `undefined`，但类型系统不建议你依赖这个返回值。

`void` 和 `undefined` 不是一个类型：

```ts
function returnsUndefined(): undefined {
  return undefined;
}

function returnsVoid(): void {}
```

严格空值检查下，`undefined` 可以赋给 `void`，反过来不行。`void` 函数执行完后，调用方不要再读取它的返回值。

函数类型里的 `void` 有一个宽容规则：返回具体值的函数可以赋给返回 `void` 的函数类型：

```ts
type Callback = () => void;

const withString: Callback = () => "hello";
const withNumber: Callback = () => 42;
```

这两行都能通过。`forEach` 这类 API 只关心回调是否执行，不关心返回值，所以允许回调返回任意值。不要把这个规则理解成“`void` 函数会返回那个值”，返回值仍会被忽略。

## object、Object 与 {}

小写 `object` 表示非原始类型：

```ts
let value: object;

value = { name: "Alice" };
value = [1, 2, 3];
value = () => {};

value = "hello";
```

前三行合法，最后一行会报 TS2322，因为字符串是原始类型。`object` 的范围仍然很宽，业务代码通常应该用具体的 `interface` 或 `type`。

大写 `Object` 是装箱类型的基类，范围更宽：

```ts
let value: Object;

value = "hello";
value = 42;
value = { name: "Alice" };
```

字符串和数字可以赋给 `Object`，因为 JavaScript 会进行装箱。这个类型几乎不能表达业务结构，不建议在业务代码里使用。

`{}` 表示除 `null` 和 `undefined` 之外的值：

```ts
let value: {};

value = "hello";
value = 42;
value = { name: "Alice" };
```

这三行都合法。`{}` 看起来像空对象，实际范围很宽，不能表达“有某个字段”的约束。需要空对象时，写具体的 `Record<string, never>` 或业务接口。

## 常见错误与你现在能做什么

`unknown` 的错误都出现在使用前没有收窄：

```ts
declare const value: unknown;
value.message;

function getUnknown(): unknown {
  return "hello";
}

getUnknown().message;

const text: string = value;
```

【预期输出】

```text
error TS18046: 'value' is of type 'unknown'.
error TS2571: Object is of type 'unknown'.
error TS2322: Type 'unknown' is not assignable to type 'string'.
```

第一处先判断 `value` 是否有 `message` 字段，第二处先把调用结果存进变量再收窄，第三处在赋值前判断它是字符串。三条错误都在提醒你：`unknown` 不能直接使用。

你现在可以：

- 解释 `any` 和 `unknown` 的检查差异。
- 把外部输入先标成 `unknown`，再用守卫收窄。
- 用 `never` 写抛错函数和穷尽检查。
- 区分 `void`、`undefined` 和 `never`。
- 判断 `object`、`Object` 和 `{}` 各自的适用范围。

下一步进入第 11 章，学习类型别名和常用工具类型的写法。

参考资料：

- [TypeScript Handbook：Everyday Types](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)：`any`、`unknown`、`void` 和 `never` 的基础说明。
- [TypeScript Handbook：Narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)：`unknown` 如何通过守卫收窄。
- [TypeScript 3.0 公告](https://devblogs.microsoft.com/typescript/announcing-typescript-3-0/)：`unknown` 作为 `any` 安全替代的定位。
- [TypeScript 4.4 公告](https://devblogs.microsoft.com/typescript/announcing-typescript-4-4/)：`useUnknownInCatchVariables` 与 `catch` 变量类型。
