# 第 23 章 TSConfig 配置详解

`tsconfig.json` 决定哪些文件参与编译、按什么目标生成代码、开启哪些检查。这一章按“文件范围、语法目标、模块解析、严格检查、输出、互操作”六组拆开，最后给出可直接使用的配置和 7.0 的移除清单。

## tsconfig 是什么

在项目根目录放一个 `tsconfig.json`，`tsc` 就会把它当作项目配置：

```json
{
  "compilerOptions": {
    "target": "es2022",
    "strict": true,
    "noEmit": true
  },
  "include": ["src"]
}
```

运行 `tsc -p .` 会读取这份配置，编译 `src` 下的文件。不带参数运行 `tsc` 时，也会从当前目录向上查找最近的 `tsconfig.json`。

配置可以继承：

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist"
  }
}
```

子配置覆盖父配置的同名项，其余项保留。TypeScript 5.0 起，`extends` 还可以写成数组，后面的配置覆盖前面的。

## 文件范围：include、exclude、files

`include` 用通配符收集文件：

```json
{
  "include": ["src/**/*.ts", "src/**/*.tsx"]
}
```

`exclude` 从 `include` 的结果里排除：

```json
{
  "exclude": ["node_modules", "dist", "**/*.test.ts"]
}
```

不写 `exclude` 时，默认排除 `node_modules`、`bower_components`、`jspm_packages` 和 `outDir`。

`files` 是精确列表，只编译列出的文件：

```json
{
  "files": ["src/index.ts", "src/global.d.ts"]
}
```

`files` 和 `include` 可以同时存在，结果是两者并集。被其他文件 `import` 的文件即使不在列表里，也会被加入编译，因为检查器需要它的类型。

`exclude` 只影响 `include` 的收集结果，不会排除被导入的文件。想彻底挡住某个目录，要同时调整 `include` 和依赖关系。

## target 与 lib

`target` 决定生成的 JavaScript 版本：

```json
{
  "compilerOptions": {
    "target": "es2022"
  }
}
```

目标越低，TypeScript 需要注入越多辅助代码，把新语法降级成旧写法。TypeScript 7 移除了 `es5` 和 `es3`，最低是 `es2015`。

`lib` 决定类型检查时能使用哪些内置声明：

```json
{
  "compilerOptions": {
    "target": "es2022",
    "lib": ["es2022", "dom"]
  }
}
```

不写 `lib` 时，它根据 `target` 推断。加了 `dom` 才能使用 `document`、`window` 这些浏览器 API；Node 项目通常不加 `dom`，避免把浏览器全局变量误当成可用。

`target` 影响产物，`lib` 影响类型。两者可以不一致，但要知道后果：`target` 是 `es2015`、`lib` 写 `es2022` 时，类型检查允许使用新 API，运行时却可能没有。

## module 与 moduleResolution

`module` 决定导入导出编译成什么格式：

```json
{
  "compilerOptions": {
    "module": "nodenext",
    "moduleResolution": "nodenext"
  }
}
```

Node 项目用 `nodenext`，它会根据文件扩展名和 `package.json` 的 `type` 判断 ESM 还是 CommonJS。前端打包器项目通常用 `esnext` 配 `bundler`：

```json
{
  "compilerOptions": {
    "module": "esnext",
    "moduleResolution": "bundler"
  }
}
```

`bundler` 不要求相对导入写扩展名，因为打包器会解析。`nodenext` 要求写最终运行的 `.js` 扩展名。

TypeScript 7 移除了 `node`、`node10`、`classic` 三种解析策略，只剩 `nodenext` 和 `bundler`。写旧值会报 TS5108。

## strict 家族

`strict: true` 是一组检查的总开关：

```json
{
  "compilerOptions": {
    "strict": true
  }
}
```

它包含 `noImplicitAny`、`strictNullChecks`、`strictFunctionTypes`、`strictBindCallApply`、`strictPropertyInitialization`、`noImplicitThis` 和 `useUnknownInCatchVariables`。

新项目直接打开 `strict`。旧项目逐项开启更现实，先开 `strictNullChecks` 和 `noImplicitAny`，收益最大，报错也最集中。

`strict` 之外还有几项常开的检查：

```json
{
  "compilerOptions": {
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true
  }
}
```

`noUncheckedIndexedAccess` 让数组和索引签名取值带上 `undefined`，更接近运行时。`exactOptionalPropertyTypes` 区分“属性不存在”和“属性值为 `undefined`”，开启前要确认代码能处理这个差别。

## 输出相关

只做类型检查、不生成文件时：

```json
{
  "compilerOptions": {
    "noEmit": true
  }
}
```

前端项目通常由 Vite、webpack 或 esbuild 生成产物，`tsc` 只负责检查，所以开 `noEmit`。

需要 `tsc` 生成文件时，配置目录：

```json
{
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src",
    "declaration": true,
    "sourceMap": true
  }
}
```

`rootDir` 决定源码根目录，`outDir` 决定产物目录。两者不匹配时，`dist` 里可能出现多一层 `src`，或者报 TS5055 说输出会覆盖输入。

`declaration` 生成 `.d.ts`，发布库时打开。`declarationMap` 让编辑器能从声明跳回源码，调试体验更好。

## 互操作与隔离编译

`verbatimModuleSyntax` 要求类型导入显式写 `import type`：

```json
{
  "compilerOptions": {
    "verbatimModuleSyntax": true
  }
}
```

它让源码和产物的导入语句一致，适合 Babel、esbuild、SWC 这类单文件转译器。

`isolatedModules` 提醒你哪些写法无法单文件编译：

```json
{
  "compilerOptions": {
    "isolatedModules": true
  }
}
```

典型问题是重新导出类型时没写 `export type`。单文件编译器不知道某个名字是类型还是值，只能要求你标清楚。

`allowJs` 让 `.js` 参与编译，`checkJs` 对 `.js` 做类型检查：

```json
{
  "compilerOptions": {
    "allowJs": true,
    "checkJs": true
  }
}
```

迁移旧项目时先开 `allowJs`，让 JavaScript 进入项目；再逐步开 `checkJs`，用 JSDoc 补类型。

### 装饰器相关选项

NestJS 这类框架还要打开两个旧版装饰器选项：

```json
{
  "compilerOptions": {
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true
  }
}
```

`experimentalDecorators` 启用旧版装饰器语义，`emitDecoratorMetadata` 让编译器生成 `design:type`、`design:paramtypes` 和 `design:returntype`。Nest 的容器靠 `design:paramtypes` 解析构造函数依赖。

`erasableSyntaxOnly` 不会单独禁止装饰器，但会禁止参数属性。假设 `UserRepository` 已经定义，下面只看构造函数写法。Nest 常见的注入写法会报 TS1294：

```ts
class UserService {
  constructor(private readonly repo: UserRepository) {}
}
```

开启可擦除模式时，改成显式字段赋值：

```ts
class UserService {
  private readonly repo: UserRepository;

  constructor(repo: UserRepository) {
    this.repo = repo;
  }
}
```

Nest 项目默认不开启 `erasableSyntaxOnly`。如果开启，装饰器和元数据可以保留，但参数属性、`enum` 这类语法要改写。新项目如果不用依赖旧装饰器的框架，优先用标准装饰器，不必打开这两个开关。需要 Nest 时，按框架要求打开，并参考第 27、44 章。

## 7.0 移除清单

| 旧选项 | 处理方式 | 典型报错 |
|---|---|---|
| `moduleResolution: "node"` / `"node10"` | 改 `nodenext` 或 `bundler` | TS5108 |
| `moduleResolution: "classic"` | 改 `nodenext` 或 `bundler` | TS5108 |
| `baseUrl` | 删除，`paths` 改用相对路径 | TS5102 |
| `target: "es5"` / `"es3"` | 改 `es2015` 及以上 | TS5108 |
| `outFile` | 改用打包器 | TS5102 |
| `module: "amd"` / `"umd"` | 改用打包器 | TS5095 |
| `downlevelIteration` | 现代目标不需要 | TS5102 |
| `esModuleInterop: false` | 删除，永远为真 | TS5108 |
| `allowSyntheticDefaultImports: false` | 删除 | TS5108 |
| `alwaysStrict: false` | 删除，全部按严格模式 | TS5108 |
| `out` | 改 `outDir` | TS5023 |
| `importsNotUsedAsValues` | 改 `verbatimModuleSyntax` | TS5023 |
| `module Foo {}` | 改 `namespace Foo {}` | TS1540 |
| `import ... assert { type: "json" }` | 改 `with { type: "json" }` | TS2880 |

`ignoreDeprecations` 只能静音“还能用但将移除”的警告，救不回已经删除的选项。7.0 里所有弃用项都已移除，这一项可以一并删掉。

## 三份推荐配置

前端项目由打包器出产物，`tsc` 只检查：

```json
{
  "compilerOptions": {
    "target": "es2022",
    "module": "esnext",
    "moduleResolution": "bundler",
    "lib": ["es2022", "dom", "dom.iterable"],
    "jsx": "react-jsx",
    "strict": true,
    "noEmit": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": ["src"]
}
```

Node ESM 项目由 `tsc` 出产物：

```json
{
  "compilerOptions": {
    "target": "es2022",
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "strict": true,
    "outDir": "./dist",
    "rootDir": "./src",
    "sourceMap": true,
    "skipLibCheck": true
  },
  "include": ["src"]
}
```

发布库时再加声明：

```json
{
  "compilerOptions": {
    "target": "es2022",
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "strict": true,
    "declaration": true,
    "declarationMap": true,
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src"]
}
```

三份配置的共同点是 `strict` 和 `skipLibCheck`。前者保证业务代码受检查，后者跳过第三方声明的内部矛盾，避免被依赖库的旧声明拖住。

## 常见错误

配置里没有匹配到文件，报 TS18003：

```json
{
  "include": ["src"]
}
```

目录不存在，或者扩展名没覆盖。检查 `src` 是否真的存在，以及文件是不是 `.ts`、`.tsx`。

输出目录覆盖输入，报 TS5055：

```json
{
  "compilerOptions": {
    "outDir": "./src"
  }
}
```

产物写回源码目录，下一次编译会把产物也当成输入。把 `outDir` 改到 `dist`，并确保它在 `exclude` 里。

使用已移除的选项，报 TS5108：

```json
{
  "compilerOptions": {
    "moduleResolution": "node10"
  }
}
```

按上面的移除清单替换。改完再跑一次 `tsc -p .`，不要只看编辑器提示。

## 你现在能做什么

- 用 `include`、`exclude`、`files` 控制参与编译的文件。
- 区分 `target` 和 `lib` 的作用。
- 为 Node 和前端项目选择正确的 `module` 与 `moduleResolution`。
- 按需开启 `strict` 家族检查。
- 配置 `outDir`、`rootDir` 和声明文件输出。
- 为 NestJS 打开旧版装饰器与元数据选项。
- 识别 7.0 已移除的配置项。

下一步进入第 24 章，学习装饰器。

参考资料：

- [TypeScript Handbook：tsconfig](https://www.typescriptlang.org/tsconfig)：全部配置项。
- [TypeScript 5.0 发布说明](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-0.html)：`extends` 数组与标准装饰器。
- [TypeScript 7.0 发布说明](https://devblogs.microsoft.com/typescript/)：移除旧目标与解析策略。
- [NestJS 文档：First steps](https://docs.nestjs.com/first-steps)：框架初始化与 TypeScript 配置。
