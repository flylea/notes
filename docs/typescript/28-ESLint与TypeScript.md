# 第 28 章 ESLint 与 TypeScript

`tsc` 负责类型是否正确，ESLint 负责代码写法是否有风险。两者有交集，但侧重点不同：类型检查看“这个值能不能赋给那个类型”，ESLint 看“这段代码有没有忘记处理 Promise、有没有滥用 any”。这一章搭一套类型感知配置，并说明 TypeScript 7.0 下哪些部分暂时跑不起来。

## 分工：tsc 与 ESLint

先看一段类型正确、但行为有问题的代码：

```ts
async function save(): Promise<void> {
  throw new Error("failed");
}

save();
```

`save()` 返回 Promise，调用方没有 `await`，也没有 `catch`。类型检查完全通过，运行时却会产生未处理的拒绝。ESLint 的 `no-floating-promises` 能抓住它。

反过来，ESLint 不做完整的类型推断：

```ts
const count: number = "hello";
```

这行只靠 ESLint 很难可靠判断，`tsc` 会直接报 TS2322。两者都跑，才能同时覆盖类型错误和代码风险。

## Flat config

ESLint 9 起默认使用 `eslint.config.js`，导出一个配置数组：

```js
export default [
  {
    files: ["src/**/*.ts"],
    rules: {
      "no-console": "warn",
    },
  },
];
```

每个对象是一组配置，`files` 限定作用范围，`rules` 写规则。数组从上往下合并，后面的对象覆盖前面的同名规则。

旧的 `.eslintrc` 格式在 ESLint 10 里已经移除。迁移时把 `extends`、`parser`、`plugins` 拆成 flat config 的字段，不要继续找兼容插件。

## 最小可用配置

安装 TypeScript 插件：

```bash
npm install -D eslint typescript-eslint typescript@6.0.3
```

TypeScript 7.0 的 CLI 不带编译器 API。`typescript-eslint` 8.74 的 peer 依赖是 `>=4.8.4 <6.1.0`，直接和 7.0.2 装在一起，类型感知规则无法启动。上面的命令安装 6.0.3，供 ESLint 读取类型信息；主检查器仍可用 7.0.2 的独立命令。双版本安装见第 49 章。

`typescript-eslint` 是一个包，里面包含 parser、plugin 和预设配置。配置写成：

```js
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["dist", "coverage"],
  },
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
);
```

`tseslint.config` 只是帮助合并配置的函数。`recommended` 包含基础语法规则，`projectService` 让 ESLint 按文件找到对应的 `tsconfig`。

`ignores` 要单独放一个对象，不要写进 `files`。它排除的是整个目录，不是某一组规则。

## 类型感知检查

有些规则需要知道表达式的类型，比如“这个 Promise 有没有被处理”。打开类型信息：

```js
export default tseslint.config(
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
);
```

`recommendedTypeChecked` 比 `recommended` 多一批规则，但每条规则都要向 TypeScript 语言服务查询类型。项目大时，首次 lint 会明显变慢。

`projectService: true` 是 typescript-eslint 8 的推荐写法，取代了旧版的 `project: true`。它会缓存项目信息，比每次重新加载 `tsconfig` 快。

不是所有文件都需要类型检查。配置文件、脚本和测试可以放在单独的配置对象里，用 `recommended` 而不是 `recommendedTypeChecked`。

## 规则集怎么选

typescript-eslint 提供三档：

```js
tseslint.configs.recommended;
tseslint.configs.strict;
tseslint.configs.stylistic;
```

`recommended` 收录公认有问题的写法，适合作为起点。`strict` 更激进，会禁止一些合法但容易出错的模式。`stylistic` 只管风格，比如数组类型写成 `T[]` 还是 `Array<T>`。

新项目可以用 `strictTypeChecked` 加 `stylisticTypeChecked`，再按团队习惯关掉不喜欢的规则。老项目先上 `recommendedTypeChecked`，把报错清零后再考虑加严。

不要一次打开所有规则。几百条报错会让人直接关掉 ESLint，反而失去价值。

## 高频规则

几条最值得先开的规则：

```js
{
  rules: {
    "@typescript-eslint/no-floating-promises": "error",
    "@typescript-eslint/no-misused-promises": "error",
    "@typescript-eslint/consistent-type-imports": "error",
    "@typescript-eslint/no-explicit-any": "warn",
  },
}
```

`no-floating-promises` 要求 Promise 被 `await`、`return` 或显式 `void`。`no-misused-promises` 防止把 async 函数直接传给期望 `void` 的回调。

`consistent-type-imports` 把只用于类型的导入改成 `import type`，可以自动修复。`no-explicit-any` 只是警告，因为有些边界确实需要 `any`，但它应该被看见。

规则名都带 `@typescript-eslint/` 前缀。基础 ESLint 的 `no-unused-vars` 不认识类型，应该关掉，改用 `@typescript-eslint/no-unused-vars`。

## 与 Prettier 分工

ESLint 管代码质量，Prettier 管格式。两者都管缩进和引号时会打架：

```bash
npm install -D prettier eslint-config-prettier
```

在配置末尾加上：

```js
import prettier from "eslint-config-prettier";

export default tseslint.config(
  ...tseslint.configs.recommended,
  prettier,
);
```

`eslint-config-prettier` 只关闭与 Prettier 冲突的规则，不负责格式化。格式化仍然跑 `prettier --write`，不要用 `eslint --fix` 代替。

## CI 与编辑器

本地编辑器保存时自动修复，CI 只检查不修改：

```bash
eslint . --max-warnings=0
```

`--max-warnings=0` 让警告也变成失败，避免“警告越积越多”。如果团队暂时做不到，可以先只对错误失败，再逐步收紧。

CI 里还要单独跑类型检查：

```bash
tsc --noEmit
```

ESLint 通过不代表类型正确，类型检查通过也不代表没有未处理的 Promise。两个命令都要有。

VS Code 的 ESLint 插件默认读取 flat config。打开 `eslint.useFlatConfig`，再确认工作区用的是项目里的 ESLint 版本，避免编辑器和 CI 跑出不同结果。

## 常见错误

规则需要类型信息却没配 `projectService`，报解析错误：

```text
You have used a rule which requires type information, but don't have parserOptions set
```

在 `languageOptions.parserOptions` 里加 `projectService: true`，并确认文件被某个 `tsconfig` 覆盖。

还在用旧版 `project: true`，报配置错误：

```js
parserOptions: {
  project: true,
}
```

typescript-eslint 8 改成 `projectService: true`。旧写法还能用一段时间，但会有弃用提示。

忽略目录写进 `files`，规则仍然报错：

```js
{
  files: ["src/**/*.ts", "!dist/**"];
}
```

`files` 里的否定模式不能替代顶层 `ignores`。把 `dist` 放进单独的 `{ ignores: ["dist"] }` 对象。

在 `.js` 文件上开类型感知规则，报找不到项目：

```js
{
  files: ["**/*.js"],
  extends: [tseslint.configs.recommendedTypeChecked],
}
```

JavaScript 文件通常不在 `tsconfig` 的 `include` 里，语言服务找不到项目。给 JS 文件改用不带类型信息的 `recommended`。

## 你现在能做什么

- 说清 `tsc` 和 ESLint 各自负责什么。
- 写一份 flat config，接入 `typescript-eslint`。
- 用 `projectService` 打开类型感知检查。
- 在 `recommended`、`strict`、`stylistic` 之间选择。
- 配置 `no-floating-promises` 等高频规则。
- 让 ESLint 与 Prettier 各管各的。
- 看懂类型信息缺失和旧配置导致的报错。

下一步进入第 29 章，认识常用工具库与生态。

参考资料：

- [typescript-eslint 文档](https://typescript-eslint.io/)：flat config、类型感知规则与迁移指南。
- [ESLint 文档：Flat Config](https://eslint.org/docs/latest/use/configure/configuration-files)：配置数组与忽略规则。
- [Prettier 文档](https://prettier.io/docs/integrating-with-linters)：与 ESLint 的分工。
