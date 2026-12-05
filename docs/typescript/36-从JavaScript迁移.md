# 第 36 章 从 JavaScript 迁移

迁移不是把 `.js` 全改成 `.ts` 再一次性修完。可行的方法是让旧代码先进入 TypeScript 的检查范围，再逐个文件加类型，每一步都保持项目能运行。这一章给出一条可回退的路径。

## 迁移不是重写

先把 JavaScript 纳入编译：

```json
{
  "compilerOptions": {
    "allowJs": true,
    "checkJs": false,
    "noEmit": true
  },
  "include": ["src"]
}
```

`allowJs` 让 `.js` 参与编译，`checkJs: false` 暂时不检查 JavaScript 内部。此时项目应该能正常构建，只是多了 TypeScript 这一层。

下一步再打开 `checkJs`，让 JavaScript 也接受检查。顺序不能反：先把文件纳入，再增加检查，否则一上来就是成百上千个报错。

迁移期间保持测试和构建可运行。每改一个文件，跑一次测试；一次改几十个文件，出问题很难定位。

## 三个开关

三个开关控制迁移节奏：

```json
{
  "compilerOptions": {
    "allowJs": true,
    "checkJs": true,
    "strict": false
  }
}
```

`allowJs` 决定 JavaScript 是否参与，`checkJs` 决定是否检查，`strict` 决定检查多严。

推荐顺序：

1. `allowJs: true`，`checkJs: false`，让项目先跑起来。
2. `checkJs: true`，修 JavaScript 里的明显错误。
3. `noImplicitAny: true`，给参数补类型。
4. `strictNullChecks: true`，处理空值。
5. `strict: true`，打开全部严格检查。

每一步单独提交，出错可以只回退一步。

## 用 JSDoc 写类型

不急着改后缀，可以先用 JSDoc 给 JavaScript 加类型：

```js
/**
 * @param {string} name
 * @returns {string}
 */
function greet(name) {
  return `hello ${name}`;
}
```

打开 `checkJs` 后，`name` 和返回值都有类型。调用方传数字会报 TS2345，和 `.ts` 里的标注效果一样。

复杂对象用 `@typedef`：

```js
/**
 * @typedef {Object} User
 * @property {number} id
 * @property {string} name
 */

/** @type {User} */
const user = { id: 1, name: "Ada" };
```

`user` 获得 `User` 类型，字段写错会报错。JSDoc 适合暂时不打算改后缀的旧文件，也适合给编辑器提供补全。

### 用 @template 写泛型

JSDoc 用 `@template` 声明类型参数：

```js
/**
 * @template T
 * @param {T[]} items
 * @returns {T | undefined}
 */
function first(items) {
  return items[0];
}
```

打开 `checkJs` 后，`first([1, 2, 3])` 返回 `number | undefined`，和 `.ts` 里的泛型函数一样。

### 用 @satisfies 校验但不放宽

`@satisfies` 检查值是否符合某个类型，同时保留推断出来的类型，不会把变量改成声明的类型：

```js
/** @satisfies {Record<string, string>} */
const messages = { hello: "你好" };
```

`messages` 的类型仍然是 `{ hello: string }`，不是 `Record<string, string>`。写错值的类型会报错，访问不存在的键也会报错。它适合配置文件、常量表这类“结构要固定，值也要精确”的对象。

### 用 @import 引入类型

JSDoc 里可以用 `@import` 引入类型，写法比内联 `import()` 短：

```js
/** @import { User } from "./types.js" */

/** @type {User} */
const user = { id: 1, name: "Ada" };
```

`@import` 只引入类型，不会生成运行时导入。需要在 JSDoc 里引用复杂类型时，先集中写一行 `@import`，后面的注释都能复用。

单个文件不想被全局 `checkJs` 影响时，在文件顶部加 `// @ts-check` 只检查这个文件。反过来，`// @ts-nocheck` 会跳过整个文件，只适合迁移期间的临时兜底。

## 补第三方声明

旧项目常依赖没有类型的包。先看有没有 `@types`：

```bash
npm install -D @types/lodash
```

上面安装的类型包会自动进入类型解析，不需要在代码里导入。

没有对应类型包时，自己写一份最小声明：

```ts
// types/legacy.d.ts
declare module "legacy-lib" {
  export function parse(input: string): unknown;
}
```

把 `types` 目录加入 `include` 或 `typeRoots`。声明只描述实际用到的部分，不要一开始就补全整个库。

如果包本身有 `.d.ts` 但版本不对，先升级包，不要急着写 `declare module` 覆盖。覆盖声明会和包内声明冲突，维护成本更高。

## 改后缀与 import 路径

逐个把 `.js` 改成 `.ts`，从叶子模块开始。叶子没有内部依赖，改完不影响其他文件。

CommonJS 的 `require` 要改成 `import`：

```js
const { parse } = require("./parser");
```

上面这行是 CommonJS 的导入写法，类型来自 `require` 的返回值。

改成：

```ts
import { parse } from "./parser.js";
```

ESM 项目要写最终运行的扩展名。CommonJS 项目可以继续用 `require`，但新代码建议统一成 ESM。

改后缀时同步改 `tsconfig` 的 `include`。只改文件不改配置，TypeScript 可能仍然看不到新文件。

## 严格项逐项开

先开 `noImplicitAny`：

```json
{
  "compilerOptions": {
    "noImplicitAny": true
  }
}
```

报错集中在 TS7006 和 TS7031，都是参数没有类型。给函数参数补标注，或者从调用处推断。

再开 `strictNullChecks`：

```json
{
  "compilerOptions": {
    "strictNullChecks": true
  }
}
```

报错集中在 TS18047 和 TS18048，都是值可能为空。加判断、给默认值，或者确认不会为空后用非空断言。

最后开 `strict`。如果中间某一项报错太多，先停在这一项，把错误清零再往下走。严格检查是渐进目标，不是一次性任务。

## 清 any 与 @ts-ignore

迁移时常见的临时写法：

```ts
// @ts-ignore
const result = legacyCall();
```

`@ts-ignore` 会永久压住错误，即使原来的问题已经修复。改成 `@ts-expect-error`，错误消失时它会提醒你删掉注释。

显式 `any` 也要逐步替换：

```ts
function parse(input: any): any {
  return JSON.parse(input);
}
```

这段代码里，`any` 让入口和返回值都失去检查。

入口改成 `unknown`，内部收窄：

```ts
function parse(input: unknown): unknown {
  if (typeof input !== "string") {
    throw new TypeError("input must be a string");
  }
  return JSON.parse(input);
}
```

`unknown` 强制调用方先检查，`any` 则把检查推迟到运行时。迁移的目标不是零 `any`，而是让每个 `any` 都有理由。

## 收尾检查

迁移完成后跑：

```bash
tsc --noEmit
npm test
npm run build
```

再全局搜索临时标记：

```bash
rg "@ts-ignore|@ts-nocheck|: any" src
```

上面这条命令会把迁移期留下的临时标记全部列出来。

每一处都要能说清为什么保留。说不清的，就是下一步要改的。

最后确认 `tsconfig` 没有遗留迁移期的宽松选项。`allowJs` 可以保留，`checkJs` 和 `strict` 应该按目标打开，`skipLibCheck` 要清楚它在跳过什么。

## 常见错误

`checkJs` 打开后报大量 TS7006：

```js
function greet(name) {
  return name;
}
```

上面示例中，`name` 没有 JSDoc，是隐式 `any`，打开严格检查就会报错。

给参数加 JSDoc，或者先把 `checkJs` 关掉，按文件逐步打开。

改后缀后找不到模块，报 TS2307：

```ts
import { parse } from "./parser";
```

ESM 项目要写 `./parser.js`。CommonJS 项目确认 `moduleResolution` 和文件格式匹配。

严格空值检查报 TS18048：

```ts
function read(value?: string): number {
  return value.length;
}
```

`value` 可能是 `undefined`。加默认值 `value = ""`，或者先判断。

`@ts-ignore` 掩盖了真实错误：

```ts
// @ts-ignore
const user: User = JSON.parse(raw);
```

`JSON.parse` 返回 `any`，断言成 `User` 不会校验字段。改成运行时校验，或者先解析成 `unknown` 再收窄。

## 你现在能做什么

- 用 `allowJs` 和 `checkJs` 分阶段纳入 JavaScript。
- 用 JSDoc 给旧文件补类型。
- 用 `@template`、`@satisfies` 和 `@import` 写更完整的 JSDoc。
- 给没有类型的包写最小声明。
- 逐个文件改后缀和导入路径。
- 按 `noImplicitAny`、`strictNullChecks`、`strict` 的顺序加严。
- 清理 `@ts-ignore` 和没有理由的 `any`。
- 用固定命令做迁移收尾。

下一步进入第 37 章，学习迭代器、生成器与资源管理。

参考资料：

- [TypeScript Handbook：Migrating from JavaScript](https://www.typescriptlang.org/docs/handbook/migrating-from-javascript.html)：迁移步骤与配置。
- [TypeScript Handbook：JSDoc Reference](https://www.typescriptlang.org/docs/handbook/jsdoc-supported-types.html)：JSDoc 类型语法。
- [TypeScript Handbook：tsconfig](https://www.typescriptlang.org/tsconfig)：`allowJs`、`checkJs` 与严格项。
