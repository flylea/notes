# 第 27 章 Node.js 中的 TypeScript

Node 只认识 JavaScript。TypeScript 要在 Node 里运行，要么先把类型删掉再执行，要么用编译或打包生成 `.js`。这一章先讲三种运行方式，再讲 Node 项目里的类型配置和常见集成。

## 三种运行方式

第一种是先编译再运行：

```bash
tsc -p .
node dist/index.js
```

`tsc` 生成 JavaScript，Node 执行产物。类型错误在编译阶段暴露，运行时行为和普通 Node 项目一样。

第二种是用加载器直接运行：

```bash
tsx src/index.ts
```

`tsx` 在内存里转译，不落盘，适合开发。它不做类型检查，类型错误要另跑 `tsc --noEmit`。

第三种是 Node 原生剥离类型：

```bash
node src/index.ts
```

Node 26 可以直接执行 `.ts` 文件。它只删除类型标注，不做类型检查，也不读取 `tsconfig.json`。三种方式各有边界，下面重点讲原生剥离。

## 原生剥离能做什么

类型标注、接口、类型别名和 `import type` 都能被删除：

```ts
type User = { id: number; name: string };

function greet(user: User): string {
  return `hello ${user.name}`;
}

console.log(greet({ id: 1, name: "Ada" }));
```

保存为 `index.ts`，运行 `node index.ts`，输出 `hello Ada`。Node 把 `: User` 和 `: string` 删掉，剩下合法的 JavaScript。

剥离不等于转译。它不会把新语法降级，也不会把 `enum` 变成对象。它只做删除，所以执行速度很快，但能处理的语法有限。

原生剥离也不会做类型检查。类型写错、参数少传、返回值不匹配，Node 都不会报错。类型检查仍然要交给 `tsc` 或编辑器。

## 不能剥离的语法

有些 TypeScript 语法会生成运行时代码，不能简单删除：

```ts
enum Color {
  Red,
  Blue,
}
```

`enum` 会生成一个双向映射对象。原生剥离遇到它会报错，提示需要转译。`namespace`、参数属性和旧版装饰器也有同样的问题。

Node 提供 `--experimental-transform-types` 来转译这些语法：

```bash
node --experimental-transform-types src/index.ts
```

打开后，`enum`、`namespace` 和参数属性可以运行，但仍然是实验能力，行为可能随版本变化。

项目想强制只使用可剥离语法，可以在 `tsconfig` 里打开 `erasableSyntaxOnly`：

```json
{
  "compilerOptions": {
    "erasableSyntaxOnly": true
  }
}
```

打开后，`enum`、`namespace`、参数属性和旧版装饰器都会在编译时报 TS1294。这个选项适合“源码直接交给 Node 运行”的项目。

## Node 项目的配置

一个最小的 Node ESM 配置：

```json
{
  "compilerOptions": {
    "target": "es2022",
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "sourceMap": true,
    "types": ["node"]
  },
  "include": ["src"]
}
```

`module` 和 `moduleResolution` 都用 `nodenext`，让 TypeScript 按 Node 的规则判断 ESM 与 CommonJS。`types: ["node"]` 引入 Node 的全局声明。

`package.json` 里声明 ESM：

```json
{
  "type": "module"
}
```

这样 `.ts` 文件按 ESM 编译，`import` 不会被改成 `require`。如果包仍然是 CommonJS，删掉 `type` 或写成 `"commonjs"`。

## @types/node 提供什么

Node 的内置模块和全局变量不在 ECMAScript 标准里，需要单独的类型包：

```bash
npm install -D @types/node
```

安装后，`process`、`Buffer`、`__dirname` 和 `node:fs` 等才有类型：

```ts
import { readFile } from "node:fs/promises";

const text: string = await readFile("package.json", "utf8");
```

`readFile` 的参数和返回值都有类型，`text` 被推断为 `string`。没有 `@types/node` 时，这行会报 TS2307，提示找不到模块。

`types` 数组只影响全局声明。通过 `import` 使用内置模块时，类型来自模块本身的声明，不需要在 `types` 里逐个列出。

## process.env 与运行时校验

`process.env` 的值一律是 `string | undefined`：

```ts
const port = process.env.PORT;
```

`port` 不会自动变成数字。直接 `Number(port)` 得到 `NaN` 也不会报错，所以环境变量要在启动时校验：

```ts
function readPort(value: string | undefined): number {
  const port = Number(value ?? "3000");
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`invalid PORT: ${value}`);
  }
  return port;
}

const port = readPort(process.env.PORT);
```

这段代码在运行时检查范围和类型。TypeScript 只能保证 `value` 是字符串或 `undefined`，不能保证它一定是合法端口。

需要集中管理时，用 zod 这类库在启动时解析整份环境变量，解析失败直接退出。类型从 schema 推断，配置和校验只写一份。

## 框架集成

NestJS 依赖旧版装饰器和元数据：

```json
{
  "compilerOptions": {
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true
  }
}
```

控制器、服务和依赖注入都靠装饰器标记。没有这两个开关，Nest 的装饰器不会生成元数据，容器无法解析构造函数参数。

Prisma 则走另一条路：它根据 schema 生成 TypeScript 类型。

```prisma
model User {
  id    Int    @id @default(autoincrement())
  name  String
}
```

生成客户端后，查询结果自动带上 `User` 类型：

```ts
const user = await prisma.user.findUnique({ where: { id: 1 } });
```

`user` 是 `User | null`，字段名和 schema 一致。改 schema 后要重新生成客户端，否则类型还是旧的。

## 生产构建

纯 Node 服务通常用 `tsc` 构建：

```bash
tsc -p tsconfig.build.json
node --enable-source-maps dist/index.js
```

`sourceMap` 让报错堆栈指向 `.ts` 源码，`--enable-source-maps` 让 Node 读取映射。没有它，线上报错只能看到编译后的行号。

`tsconfig.build.json` 可以继承主配置，排除测试文件：

```json
{
  "extends": "./tsconfig.json",
  "exclude": ["**/*.test.ts"]
}
```

用打包器时，产物可能是单文件，启动命令改成 `node dist/server.js`。无论哪种方式，都要在 CI 里先跑一次 `tsc --noEmit`，别把类型检查留给运行时。

## 常见错误

直接运行含 `enum` 的文件，报 ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX：

```ts
enum Color {
  Red,
}
```

改用 `--experimental-transform-types`，或者把 `enum` 换成联合类型加常量对象。

找不到 `process`，报 TS2591：

```ts
console.log(process.env.NODE_ENV);
```

安装 `@types/node`，并在 `tsconfig` 的 `types` 里加上 `"node"`。

ESM 导入漏写扩展名，运行时报 ERR_MODULE_NOT_FOUND：

```ts
import { load } from "./load";
```

编译后的 ESM 需要 `./load.js`。源码里写 `.js`，或者用打包器处理解析。

CommonJS 文件导入 ESM 包，报 TS1479：

```ts
import { helper } from "esm-only-lib";
```

当前文件按 CommonJS 编译，目标包只提供 ESM。把项目改成 ESM，或者换一个同时提供 CommonJS 的版本。

## 你现在能做什么

- 选择编译后运行、加载器运行或 Node 原生剥离。
- 判断哪些语法能被剥离，哪些需要转译。
- 配置 Node ESM 项目的 `module`、`moduleResolution` 和 `types`。
- 给环境变量写运行时校验，不只依赖类型。
- 处理 NestJS 和 Prisma 的类型集成。
- 看懂 TS1294、TS2591、TS1479 这几个报错。

下一步进入第 28 章，配置 ESLint 与 TypeScript。

参考资料：

- [Node.js 文档：TypeScript](https://nodejs.org/api/typescript.html)：原生类型剥离与转译开关。
- [TypeScript Handbook：Node 模块解析](https://www.typescriptlang.org/docs/handbook/modules/reference.html)：`nodenext` 规则。
- [NestJS 文档：TypeScript](https://docs.nestjs.com/)：装饰器与元数据配置。
