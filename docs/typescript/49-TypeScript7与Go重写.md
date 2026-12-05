# 第 49 章 TypeScript 7 与 Go 移植

2026 年 7 月 8 日发布的 TypeScript 7.0 换了编译器实现：原来的 JavaScript 代码逐段翻译成 Go，命令行仍然是 `tsc`。这一章讲为什么换、换完哪里不一样，以及升级时怎么验证。

## 一次移植，不是重写

官方用的词是 port（移植），不是 rewrite（重写）。移植尽量保留原来的结构和逻辑，让两个编译器结果一致；重写可以重新设计内部实现。

两个实现各有代号：

| 代号 | 指什么 |
|---|---|
| Strada | 原来的 JavaScript 实现，5.x 与 6.x 用它 |
| Corsa | Go 实现，7.0 起用它 |

所以 7.0 的类型推断顺序、报错文本和大部分默认行为，不是新设计，而是同一套设计的另一份实现。

安装方式不变：

```bash
npm install -D typescript
npx tsc --version
```

预览期用的 `@typescript/native-preview` 和 `tsgo` 命令已经完成使命，RC 之后命令名改回 `tsc`，nightly 走 `typescript@next`。

## 为什么是 Go

官方给的理由有四条。

第一，两套代码要长期并行维护。Go 的代码组织方式接近原 TypeScript 代码，翻译过去的改动可以两边对照。Rust 或 C# 更适合从头设计，不适合逐段移植。

第二，Go 能控制内存布局，又不需要手工管理内存。编译器是批处理任务，进程结束就退出，垃圾回收的负担相对小。

第三，编译器里大量是图遍历。类型检查要沿语法树上下走，节点类型多态，Go 写这类代码顺手。

第四，Go 和 JavaScript 的进程内互操作较弱。这条直接导致 7.0 不带编译器 API，依赖 `typescript` 包做类型操作的工具需要过渡方案。

## 快多少

官方口径是全量构建快 8 到 12 倍：

| 仓库 | 6.x | 7.0 | 倍数 |
|---|---|---|---|
| vscode | 125.7s | 10.6s | 11.9x |
| sentry | 139.8s | 15.7s | 8.9x |
| playwright | 12.8s | 1.47s | 8.7x |

内存下降 6% 到 26%，首次报错时间从 17.5 秒降到 1.3 秒左右。

快的原因不是“Go 这个语言快”，而是三点：原生代码没有 JavaScript 引擎的解析和预热；类型检查在共享内存上多线程并行；算法和内存布局做了优化。

小项目上 10 倍可能只是几百毫秒，感受不到。项目越大、编辑器越卡，差别越明显。

## 并行分两层

解析和输出按文件独立，自动并行，开销小。类型检查不独立，文件之间共享类型信息和全局作用域，不能简单拆开。

7.0 用固定数量的检查器 worker，每个持有一份自己的世界视图。它们会重复一部分公共工作，但同样的输入永远得到同样的划分和结果。

默认 4 个：

```bash
tsc --noEmit --checkers 8
```

`--checkers` 调到 8，大仓库还能再快一截，代价是内存。`--builders` 控制 `tsc -b` 并行构建的项目数。

### 单线程与少核机器

CI 容器只有 2 核时，多 worker 会互相抢 CPU：

```bash
tsc -p . --singleThreaded
```

单线程模式不开 worker，内存更低，少核机器上反而更快。也可以只降检查器数量：

```bash
tsc -p . --checkers 1
```

先用 `time` 量三种配置：默认、`--checkers 1`、`--singleThreaded`。不要凭核数猜。

## watch 模式

`--watch` 的底座也换了。旧实现用 `fs.watch` 加轮询兜底，7.0 把 `@parcel/watcher` 从 C++ 移植成 Go，减少了跨平台差异。

大仓库里改一个文件后的重建时间明显缩短，资源占用也更低。`tsc -b` 的增量信息仍写在 `tsconfig.tsbuildinfo`，文件名和位置没变。

这个文件是缓存，不是公共接口。跨大版本升级前删掉重建更稳：

```bash
rm tsconfig.tsbuildinfo
tsc -b
```

## 和 6.0 的兼容承诺

官方承诺：用 6.0 编译干净、开着 `stableTypeOrdering`、没有 `ignoreDeprecations` 的代码，7.0 会编译出一致结果。

7.0 继承 6.0 的新默认值和硬报错：

- `strict` 默认 `true`，`module` 默认 `esnext`，`target` 默认当前稳定 ES。
- `types` 默认 `[]`，`rootDir` 默认 `./`。
- `target: "es5"`、`baseUrl`、`moduleResolution: "node"` 等直接报错。
- 命令行传文件且存在 `tsconfig.json` 时，必须加 `--ignoreConfig`。

完整的默认值和移除清单在第 39 章，这里不重复。

## 三处有意变化

移植不是逐字节复制，官方留了三处会改变结果的差异。

第一，模板字面量按 Unicode code point 切分：

```ts
type HeadTail<S extends string> =
  S extends `${infer Head}${infer Tail}` ? [Head, Tail] : never;

type Result = HeadTail<"😀abc">;
```

6.x 下 `Result` 是 `["\ud83d", "\ude00abc"]`，7.0 下是 `["😀", "abc"]`。按 UTF-16 计数的类型工具会算出不同结果。

第二，`skipLibCheck` 下冲突声明的报错位置变了。以前可能只报一处，7.0 会把涉及的位置都报出来。开了 `skipLibCheck` 的项目升级后可能看到新的报错。

第三，关闭 `strict` 时，类型为 `undefined`、`unknown`、`any` 的参数不能随便省略实参。`void` 参数仍然可以省。这条主要影响 `strict: false` 的 JavaScript 或 JSDoc 项目。

## JavaScript 支持收窄

7.0 重新设计了 `.js` 文件的检查方式，目标是让 JS 和 TS 用同一套规则。代价是删掉一批 Closure 风格写法：

| 旧写法 | 7.0 的处理 |
|---|---|
| `@enum {number}` | 用 `@typedef` 加 `Record<string, T>` |
| `@class` / `@constructor` | 用 `class` 声明 |
| 独立的 `?` 类型 | 当成 `any` |
| 后缀 `!` 非空断言 | 不支持 |
| Closure 函数类型 `function(string): void` | 用 `(s: string) => void` |

关掉 `checkJs` 的纯 JavaScript 项目不受影响。开着 `checkJs` 的老项目要单独跑一遍，报错会集中在这些模式上。

## API 空窗与 7.1

7.0 不带编译器 API，这是升级最实际的一道坎。`typescript-eslint` 8.74 的 peer 依赖仍是 `>=4.8.4 <6.1.0`，装到 7.0.2 上无法启用类型感知规则，`ts-jest`、`ts-node`、部分 ESLint 插件也依赖旧 API。

过渡方案是两套并存：

```json
{
  "devDependencies": {
    "typescript": "npm:@typescript/typescript6@^6.0.2",
    "@typescript/native": "npm:typescript@^7.0.2"
  }
}
```

`typescript` 指向 6.0，工具链读到的 API 是 6.0；`@typescript/native` 提供 7.0 的 `tsc`。也可以用兼容包提供的 `tsc6` 命令，让工具链继续跑 6.0。

7.1 开始补新 API，拆成模块化入口：

```text
typescript/sync
typescript/async
typescript/ast
typescript/ast/is
typescript/ast/factory
```

依赖旧 API 的工具要等作者迁移。过渡期日常 `tsc` 用 7.0，工具链侧用 6.0，是官方认可的方案。

## 怎么验证自己的项目

按四步验证：

1. 升级前后各跑一次 `time npx tsc --noEmit`，记录耗时和诊断数量。
2. 对比 `.d.ts` 产物，确认只有预期的顺序变化。
3. 跑完整测试和构建，不只跑类型检查。
4. 在 CI 机器上试 `--checkers 1`、默认和 `--checkers 8`，选最快的配置。

命令示例：

```bash
time npx tsc --noEmit
tsc -p tsconfig.build.json --emitDeclarationOnly
git diff -- '*.d.ts'
```

诊断数量变化不一定代表出错。先看错误码分布，再逐条确认。升级前把旧版本的诊断输出存档，对比会容易很多。

## 常见错误

工具链在 7.0 下启动失败：

```text
typescript-eslint does not support TS 7.0.
```

用兼容包把工具链锁在 6.0，日常 `tsc` 用 7.0。或者等工具作者发布支持 7.1 API 的版本。

升级后 `.d.ts` 出现大量顺序 diff：

```text
- export declare function f(): 500 | 100;
+ export declare function f(): 100 | 500;
```

这是 `stableTypeOrdering` 的预期结果。确认成员没变后更新快照。

emoji 相关的类型工具结果变了：

```ts
type Result = HeadTail<"😀abc">;
```

7.0 按 code point 切分，旧实现按 UTF-16 码元切。按码点重写计数和截取逻辑。

CI 上 7.0 比本地慢：

```bash
tsc -p . --checkers 8
```

CI 核少或内存紧时，多 worker 会互相抢资源。改 `--checkers 1` 或 `--singleThreaded` 再测。

## 你现在能做什么

- 说清移植和重写的区别，以及 Strada 与 Corsa 各指什么。
- 解释为什么选 Go，以及它和 API 空窗的关系。
- 读懂官方性能数据的口径。
- 用 `--checkers`、`--builders` 和 `--singleThreaded` 调并行。
- 知道 7.0 与 6.0 的兼容边界和三处语义差异。
- 处理 JavaScript 支持收窄和工具链 API 空窗。
- 用耗时、诊断和声明 diff 验证升级结果。

参考资料：

- [TypeScript 7.0 公告](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)：性能、兼容与移除项。
- [TypeScript 原生移植公告](https://devblogs.microsoft.com/typescript/typescript-native-port/)：Go 选型与移植原则。
- [typescript-go 讨论](https://github.com/microsoft/typescript-go/discussions/411)：语言选型 FAQ。
