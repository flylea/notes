# 01 什么是 Dart

如果你写过 JavaScript 或 TypeScript，Dart 的代码表面看起来并不陌生：花括号、类、`async`/`await`、模块导入和泛型都在。它和前端语言最明显的区别是类型规则与执行方式。

Dart 是一门静态类型语言，主要用来开发 Flutter 应用，也能写命令行工具、服务端程序和 Web 页面。这一章先不铺语言历史，直接看一个程序怎样运行，再把 Dart 放进你熟悉的前端坐标系里。

![Dart 执行模型](assets/ch01-execution-model.png)

图 1-1 Dart 源码可以编译成原生代码、JavaScript 或 WebAssembly。

## 先运行一个 Dart 程序

完整示例：[ch01-hello.dart](../../apps/dart_examples/example/ch01-hello.dart)

```dart
String greet(String name) => '你好，$name';

int add(int left, int right) {
  return left + right;
}

void main() {
  const name = '小明';
  final total = add(12, 30);

  print(greet(name));
  print('12 + 30 = $total');
}
```

运行结果：

```text
你好，小明
12 + 30 = 42
```

`main` 是程序入口，Dart 从这里开始执行。`void` 写在函数名前，表示这个函数不返回结果；`print` 把一行文本写到标准输出，作用与前端常用的 `console.log` 相同。

`greet` 的参数写着 `String`，返回类型也写着 `String`。`add` 接收两个 `int`，返回一个 `int`。这些类型在编译前就会检查，把 `add('12', 30)` 写进文件，分析器会直接报错，程序不会等到运行时才发现参数类型不对。

字符串里的 `$name` 用来插入变量，`${...}` 可以插入表达式。JavaScript 的模板字符串使用反引号和 `${}`，Dart 使用单引号或双引号，变量插值直接写 `$`。简单变量可以省略花括号，复杂表达式需要写完整。

`const name = '小明'` 声明编译期常量，`final total = add(12, 30)` 声明只赋值一次的变量。由于 `add(12, 30)` 要等程序运行时才计算，这里不能用 `const`。`var`、`final` 和 `const` 的区别会在第 04 章展开。

运行前先确认终端能执行 `dart`，再进入示例包目录运行 `dart run example/ch01-hello.dart`。如果提示找不到命令，先把 SDK 的 `bin` 目录加入 `PATH`，重新打开终端后再试。第 02 章会给出各平台的安装步骤。

## 同一份源码，四种执行目标

完整示例：[ch01-execution.dart](../../apps/dart_examples/example/ch01-execution.dart)

```dart
String describeType(Object value) => switch (value) {
  int() => '整数',
  double() => '小数',
  String() => '字符串',
  _ => '其他类型',
};

void main() {
  final targets = <String>['JIT', 'AOT', 'JavaScript', 'WebAssembly'];

  print(describeType(2.0));
  print(describeType(2));
  print('执行目标：${targets.join('、')}');
}
```

运行结果：

```text
小数
整数
执行目标：JIT、AOT、JavaScript、WebAssembly
```

`describeType` 用 `switch` 表达式检查值的运行时类型。`2.0` 命中 `double()`，返回“小数”；`2` 命中 `int()`，返回“整数”。JavaScript 只有一个 `number` 类型，`2` 和 `2.0` 在运行时没有区别。Dart 在源码和运行时都保留整数与小数的区分，这是迁移前端代码时需要注意的第一处语义差异。

Dart 源码可以按四种目标执行：

| 执行目标 | 命令入口 | 适用阶段 | 主要特点 |
| --- | --- | --- | --- |
| JIT | `dart run` | 开发、调试、测试 | 启动快，支持热重载，边运行边编译 |
| AOT | `dart compile exe` | 发布命令行工具或原生应用 | 提前生成机器码，启动和运行稳定 |
| JavaScript | `dart compile js` | 浏览器应用 | 把 Dart 编译成浏览器能执行的 JavaScript |
| WebAssembly | `dart compile wasm` | 浏览器高性能模块 | 生成 Wasm 模块，由宿主环境加载 |

JIT 是 Just-In-Time 的缩写，表示运行时编译。开发时修改代码后，Flutter 可以保留当前状态并替换热更新部分，靠的就是 JIT 和热重载。AOT 是 Ahead-Of-Time 的缩写，表示提前编译；发布应用时先把代码变成机器码，启动时不再需要编译器参与。

编译到 Web 时，运行环境变成了浏览器。浏览器没有文件系统，也没有原生动态库，`dart:io`、`dart:ffi` 这类库不能直接使用。涉及浏览器 API 时，要通过 `dart:js_interop` 与 JavaScript 互操作。第 21 章会演示这部分边界。

前端已经熟悉“源码、构建产物、浏览器或 Node 执行”的链路。Dart 只是把目标平台扩展到原生应用、Flutter 和 WebAssembly，构建前后的职责划分仍然相似。

## Dart 的设计目标与应用范围

Dart 诞生于 2011 年，最初希望成为浏览器里的脚本语言。这个目标后来没有成为主线，2017 年 Flutter 发布后，Dart 的重心转向跨平台应用开发。理解这段历史有一个实际好处：Dart 的很多语法选择都服务于“同一份代码在不同平台稳定运行”。

这门语言主要有五个设计目标：

| 设计目标 | 具体表现 |
| --- | --- |
| 类型安全 | 静态检查、空安全、运行时类型检查共同工作 |
| 跨平台 | 原生 JIT/AOT、JavaScript、WebAssembly 共用一套语言 |
| 开发效率 | 类型推断、热重载、格式化器和分析器内置在工具链里 |
| 可预测的空值 | 可空类型必须显式标注，编译器能追踪空值检查 |
| 面向对象 | 类、接口、继承、Mixin、扩展方法组成统一的对象模型 |

Dart 目前常见的应用场景如下：

| 场景 | 使用的技术 | 说明 |
| --- | --- | --- |
| 移动端和桌面端 | Flutter | Android、iOS、macOS、Windows、Linux 共用界面代码 |
| Web 界面 | Flutter Web、Dart 编译到 JavaScript | 可复用部分业务逻辑，平台能力受浏览器限制 |
| 服务端 | `dart:io`、Shelf、Dart Frog | 适合 API、工具服务和实时通信 |
| 命令行工具 | `dart compile exe` | 可生成单文件可执行程序 |
| 脚本和构建工具 | Dart SDK、build hooks | 适合资源生成、代码生成和原生钩子 |

移动端是 Dart 当前最常见的落点，但学习语言时不必先接触 Flutter。先把语言本身跑起来，再学习框架，排错时更容易分清问题出在类型、异步还是界面渲染。

## 和 JavaScript、TypeScript 的关系

Dart 和 TypeScript 都要求写类型，但两者处理类型的时间点不同。TypeScript 的类型在编译后会被擦除，运行时主要看到 JavaScript 的值；Dart 会把类型信息保留到运行时，空安全和泛型还能参与运行时检查。

下面这张表适合在写代码时快速定位差异：

| 对比项 | Dart | JavaScript | TypeScript |
| --- | --- | --- | --- |
| 类型检查时机 | 编写和分析阶段，运行时保留部分类型 | 运行时检查值和运算符 | 编译阶段检查，类型随后擦除 |
| 空值 | 可空类型显式写成 `T?` | `null` 和 `undefined` 随时可能出现 | 由 `strictNullChecks` 等项目配置决定 |
| 类型写法 | `String`、`int`、`List<T>` | 通常不写类型 | `string`、`number`、`Array<T>` |
| 泛型 | 运行时保留泛型实参 | 没有泛型语法 | 编译后擦除，不能直接检查 `T` |
| 入口 | 必须有 `main` | 脚本从上到下执行 | 编译后由 JavaScript 运行时执行 |
| 并发 | Isolate 之间消息传递 | 主线程事件循环、Worker | 最终依赖 JavaScript 运行时 |

这张表里最容易被忽略的是泛型和空安全。TypeScript 能在编译阶段挡住大部分空值错误，但编译后的 JavaScript 仍可能收到 `null`；Dart 的分析器和运行时都会参与检查，所以把 `String?` 当成 `String` 使用会失败。第 05 章会把这条边界拆开讲。

Dart 和 JavaScript 的相似处主要在运行语义。两者都使用单线程事件循环，`async`/`await` 都建立在 `Future` 和 `Promise` 这样的值之上。差别在于 Dart 用 Isolate 做并行计算，普通可变对象不在 Isolate 之间共享；浏览器的 Web Worker 结构相近，但消息模型和平台限制并不完全相同，第 19 章会展开。

一个前端项目迁移到 Dart 时，通常先遇到三类改动：类型写法从 TypeScript 换成 Dart，空值从“编译时检查”变成“分析器和运行时共同保证”，异步代码从 Promise 链迁移到 Future。把这三类规则分开看，比把所有差异混成“语法不同”更容易掌握。

## Dart 和 Flutter 的关系

Flutter 用 Dart 编写界面、状态和平台桥接代码。你在 Flutter 里看到的 `Widget`、`State`、`BuildContext` 都是 Dart 对象，但 Dart 语言本身不依赖 Flutter。命令行程序、服务端服务和测试工具同样可以用 Dart 写。

Flutter 选择 Dart 有几个直接原因：

- JIT 支持开发阶段的热重载，修改界面后能快速看到结果。
- AOT 支持发布阶段生成原生机器码，启动时不需要解释器。
- Dart 的对象模型适合构建声明式组件树，状态变化可以映射成新组件。
- 语言、渲染引擎和工具链由同一套团队维护，版本配合更紧密。

学习顺序上，先把 Dart 的类型、集合、异步和错误处理掌握牢，再进入 Flutter 的组件与渲染模型。这样排错时更容易判断问题出在语言层还是框架层。第 22 章会给出一个最小的 Dart 到 Flutter 映射，不要求当前环境先安装 Flutter SDK。

## 你现在能做什么

- 用 `dart run` 运行包含 `main` 的程序，并解释 `print` 的输出。
- 说明 Dart 的 JIT、AOT、JavaScript 和 WebAssembly 目标各自解决什么问题。
- 说清 Dart 与 TypeScript、JavaScript 在类型检查与执行模型上的主要差异。
- 区分 Dart 语言和 Flutter 框架的边界，知道哪些平台库不能在浏览器里直接使用。
- 理解 `void`、返回类型、参数类型和字符串插值在第一个程序中的作用。

## 参考资料

- [Dart 官方文档：Dart 语言总览](https://dart.dev/language)
- [Dart 官方文档：平台与执行模型](https://dart.dev/overview)
- [Dart 官方文档：语言演进](https://dart.dev/resources/language/evolution)
- [Flutter 官方文档](https://docs.flutter.dev)
