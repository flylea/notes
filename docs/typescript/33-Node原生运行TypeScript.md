# 第 33 章 Node 原生运行 TypeScript

Node 26 可以直接执行 `.ts` 文件。它不编译，也不做类型检查，只把类型标注删掉再运行。这个能力适合开发和脚本，不适合替代完整的构建流程。这一章讲清它能做什么、不能做什么。

## 版本节点

原生类型剥离从 Node 22.6 开始实验：

```bash
node --experimental-strip-types src/index.ts
```

Node 23.6 起默认开启，不再需要开关。Node 26 稳定支持直接运行：

```bash
node src/index.ts
```

上面这条命令直接执行源码，不会生成 `dist` 目录。

如果命令报未知选项，说明 Node 版本太旧。先确认版本：

```bash
node --version
```

输出形如 `v26.14.0`，主版本号决定能不能直接运行 `.ts`。

版本低于 22.6 时，只能用 `tsx`、`ts-node` 或先编译再运行。

## 三种跑法

直接运行：

```bash
node src/index.ts
```

这条命令和上面的显式剥离等价，只是不需要再写开关。

Node 删除类型标注，执行剩下的 JavaScript。它不读取 `tsconfig.json`，也不检查类型。

显式开启剥离：

```bash
node --experimental-strip-types src/index.ts
```

在 22.6 到 23.5 之间需要这个开关。新版本仍然接受，但不再必要。

需要转译 `enum`、`namespace` 等语法时：

```bash
node --experimental-transform-types src/index.ts
```

这个模式会把需要生成运行时代码的语法转成 JavaScript，仍然是实验能力，行为可能变化。

## 能剥离什么

类型标注、接口、类型别名和类型导入都能删除：

```ts
interface User {
  id: number;
  name: string;
}

function greet(user: User): string {
  return `hello ${user.name}`;
}

console.log(greet({ id: 1, name: "Ada" }));
```

保存为 `index.ts`，运行 `node index.ts`，输出 `hello Ada`。`interface` 和参数类型被删掉，函数体保留。

泛型参数也会被删除：

```ts
function first<T>(items: T[]): T | undefined {
  return items[0];
}
```

运行时不存在 `T`，只剩 `items[0]`。所以泛型不能用于运行时判断，`T` 也不能当值使用。

`satisfies`、`as` 和非空断言同样会被删除。它们只影响类型检查，不改变运行时值。

## 不能剥离什么

会生成运行时代码的语法不能简单删除：

```ts
enum Color {
  Red,
  Blue,
}
```

运行 `node index.ts` 会报 `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`。`enum` 需要生成对象，`namespace` 需要生成立即执行函数，参数属性需要生成赋值语句。

旧版装饰器也需要编译器辅助代码，不能直接剥离。标准装饰器是 JavaScript 语法，可以运行。

三种选择：

- 改用可剥离的写法，比如用联合类型加常量对象替代 `enum`。
- 加 `--experimental-transform-types`，让 Node 转译。
- 回到 `tsc` 编译，再运行产物。

项目要强制可剥离，在 `tsconfig` 打开 `erasableSyntaxOnly`：

```json
{
  "compilerOptions": {
    "erasableSyntaxOnly": true
  }
}
```

上面的配置打开后，编辑器会在编码阶段拦住不可剥离的语法。

这样编辑器会在写 `enum` 时直接报 TS1294，不用等到运行才发现。

## 类型导入要写 type

Node 删除类型导入时，需要知道哪一行只用于类型：

```ts
import { type User, createUser } from "./user.ts";

const user: User = createUser("Ada");
```

`type User` 会被删除，`createUser` 保留。如果写成普通导入，Node 会尝试在运行时加载 `User`，但接口没有运行时值，可能报导出不存在。

打开 `verbatimModuleSyntax` 可以让 `tsc` 帮你检查：

```json
{
  "compilerOptions": {
    "verbatimModuleSyntax": true
  }
}
```

这项检查不需要运行 Node，普通 `tsc --noEmit` 就能发现漏写的 `type`。

它要求所有纯类型导入都写 `import type`，和 Node 的剥离规则一致。

## 扩展名与 tsconfig

直接运行时，相对导入要写真实文件名：

```ts
import { createUser } from "./user.ts";
```

Node 不会把 `./user` 补成 `./user.ts`，也不会把 `./user.js` 映射回 `./user.ts`。它按文件系统里的名字找。

这和编译后的 ESM 相反。编译后要写 `./user.js`，因为运行时文件是 `.js`。两种模式不能共用同一份导入路径，除非用 `rewriteRelativeImportExtensions`：

```json
{
  "compilerOptions": {
    "rewriteRelativeImportExtensions": true
  }
}
```

打开后源码写 `.ts`，`tsc` 输出时改成 `.js`，两边都能跑。

原生剥离完全忽略 `tsconfig.json`。`paths` 别名、`baseUrl`、`target` 都不生效，Node 只按真实路径加载。用别名时，要么改成相对路径，要么让 Node 的 `imports` 字段接管。

## 什么时候不该用

生产环境不建议直接跑 `.ts`。类型剥离没有类型检查，也没有降级和打包，出错时堆栈指向源码但缺少构建期保障。

需要以下能力时，用 `tsc` 或打包器：

- 类型检查。
- `enum`、`namespace`、参数属性。
- 路径别名。
- 代码分割和 Tree Shaking。
- 源码映射和产物压缩。

原生剥离最适合本地脚本、教学示例和快速验证。它能省掉构建步骤，但不能省掉类型检查。

## 常见错误

运行含 `enum` 的文件，报 ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX：

```ts
enum Status {
  Active,
}
```

改成 `const Status = { Active: "active" } as const`，或者加 `--experimental-transform-types`。

导入路径没写扩展名，报 ERR_MODULE_NOT_FOUND：

```ts
import { load } from "./load";
```

写成 `./load.ts`。编译后再改成 `./load.js`，或者用 `rewriteRelativeImportExtensions`。

类型导入没写 `type`，运行时报导出不存在：

```ts
import { User } from "./user.ts";
```

改成 `import type { User } from "./user.ts"`，或者用内联写法 `import { type User }`。

路径别名在运行时失效，报 ERR_MODULE_NOT_FOUND：

```ts
import { config } from "@/config";
```

原生剥离不读 `tsconfig` 的 `paths`。改成相对路径，或者在 `package.json` 的 `imports` 里配置 `#config`。

## 你现在能做什么

- 判断当前 Node 版本是否支持原生剥离。
- 在直接运行、显式剥离和转译三种模式间选择。
- 说出哪些语法能剥离，哪些不能。
- 用 `import type` 和 `erasableSyntaxOnly` 保持可剥离。
- 处理扩展名、路径别名和 `tsconfig` 被忽略的问题。
- 判断什么时候该回到 `tsc` 或打包器。
- 看懂 ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX、ERR_MODULE_NOT_FOUND 和 TS1294。

下一步进入第 34 章，学习类型性能与调试。

参考资料：

- [Node.js 文档：TypeScript](https://nodejs.org/api/typescript.html)：类型剥离、转译与版本说明。
- [TypeScript 5.8 发布说明](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-8.html)：`erasableSyntaxOnly`。
- [TypeScript 5.7 发布说明](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-7.html)：`rewriteRelativeImportExtensions`。
