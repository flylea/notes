# 01 什么是 Dart

> 前置：无 ｜ 下一章：[02 环境与工具](02-环境与工具.md) ｜ 代码：`docs/dart/examples/ch01`

## 先看一段代码

你写过这样的 TypeScript：

```ts
type User = { name: string; age: number };

function greet(user: User): string {
  return `你好，${user.name}`;
}

console.log(greet({ name: "小明", age: 18 }));
```

换成 Dart，长这样：

```dart
// Dart 3.14
class User {
  const User({required this.name, required this.age});

  final String name;
  final int age;
}

String greet(User user) => '你好，${user.name}';

void main() {
  print(greet(const User(name: '小明', age: 18)));
}
```

两段代码做同一件事。语法有差别，但类型、字符串插值、函数这些概念你都认识。Dart 不是一门从零开始的语言，它更像 TypeScript 的一个远方亲戚：同样有静态类型，同样能编译成 JavaScript，只是设计目标不同。

这篇文章回答三个问题：Dart 是什么，它为什么存在，以及学它对 Flutter 有什么用。

## Dart 的三层身份

很多人把 Dart 和 Flutter 绑在一起，以为 Dart 只是 Flutter 的附属品。这个理解会限制你。Dart 至少有三层身份。

### 第一层：一门编程语言

Dart 有变量、函数、类、泛型、异步、模式匹配。它的语法接近 Java 和 C#，但吸收了 JavaScript 的灵活性。它有自己的类型系统，而且是健全的空安全（sound null safety）。这句话后面会展开，现在先记住：类型错误在编译期就会被拦住，不会拖到运行时才炸。

### 第二层：一套 SDK

装完 Dart SDK，你得到的不只是一个编译器，还包括：

| 工具 | 作用 |
| --- | --- |
| `dart` | 运行、编译、分析、格式化、测试 |
| `pub` | 包管理，类似 npm |
| `dart:core` | 内置核心库 |
| `dart:async` | Future、Stream、定时器 |
| `dart:io` | 文件、网络、进程 |
| `dart:ffi` | 调用 C 代码 |

这些能力不依赖 Flutter。你可以用 Dart 写命令行工具、后端服务、脚本，甚至跑在嵌入式设备上。

### 第三层：一个跨平台运行时

Dart 代码可以编译成三种目标：

- 开发时用 JIT（即时编译），改完代码立刻看到结果。
- 发布时用 AOT（提前编译），生成机器码，启动快，运行快。
- Web 端编译成 JavaScript 或 WebAssembly，在浏览器里跑。

![Dart 的三条执行路径](assets/images/ch01-execution-model.png)

图 01-1 Dart 源码的三条执行路径（自绘）

同一份源码，三个出口。这是 Dart 能同时服务移动端、桌面端和 Web 的根本原因。

## 从源码到可执行文件

`dart run main.dart` 这一条命令，背后做了不少事。

第一步，解析和编译。Dart 把源码编译成 kernel 中间格式，后缀是 `.dill`。这一步做语法检查、类型检查、常量折叠，但不生成机器码。

第二步，加载到 VM。VM 读取 kernel，把热点函数交给 JIT 编译。刚启动时先解释执行，哪些函数跑得多，哪些才编译成机器码。这就是为什么 Dart 命令行工具启动快，跑久了还会更快。

第三步，按需优化。JIT 会收集类型反馈，知道某个参数实际总是 `int`，就生成更快的机器码。类型反馈失效时，再退回通用版本。这个过程叫去优化，对使用者透明。

发布时换成 AOT：

```bash
dart compile exe bin/main.dart -o build/app
```

`dart compile exe` 生成独立可执行文件，里面包含 Dart 运行时和机器码。启动不需要 SDK，体积从几 MB 到几十 MB，取决于依赖。

Flutter 的 release 构建会做 tree shaking：没被用到的代码不进入产物。反射因此受限，`dart:mirrors` 在 AOT 下不可用。需要按名字创建对象的场景，改用代码生成或显式注册。

Web 的路径不同。`dart compile js` 生成 JavaScript，`dart compile wasm` 生成 WebAssembly。两者都要处理浏览器限制：没有 `dart:io`，没有文件系统，网络走 `package:web` 或 `dart:js_interop`。

理解这三步，能解释很多现象：

- 为什么第一次运行比后面慢。
- 为什么 release 包比 debug 包小很多。
- 为什么 AOT 下不能用反射。
- 为什么 Web 上有些库直接不可用。

## 为什么 Flutter 选了 Dart

2015 年 Flutter 起步时，团队评估过 JavaScript、Java、C#、Go、Rust 等语言。最后选 Dart，不是因为性能最强，而是因为它在几个关键点上同时达标。

### 热重载需要 JIT

Flutter 最出名的开发体验是热重载：改一行代码，按保存，模拟器里的界面在一秒内更新，页面状态还不丢。要做到这一点，运行时必须能动态加载新代码。AOT 编译的产物是固定的机器码，改不了；JIT 可以。

JavaScript 也能做热重载，但 Flutter 还需要 AOT。发布时把 Dart 编译成机器码，启动速度和运行速度都上一个台阶。一门语言同时提供 JIT 和 AOT，选择面一下就宽了。

### 自绘 UI 需要稳定的运行时

Flutter 不把按钮翻译成原生按钮。它自己拿 Canvas 画，自己管布局、绘制和合成。这样做的好处是三端像素级一致，代价是每一帧都要在 Dart 侧完成大量工作。

Dart 的垃圾回收针对 UI 场景做过优化：短生命周期对象多，分配频繁。它用分代回收，新生代回收很快，不会频繁触发全堆扫描。相比之下，JavaScript 的 GC 行为由浏览器决定，Flutter 控制不了。

### 没有桥接开销

React Native 的 JavaScript 和原生代码之间要序列化消息，频繁通信用桥，量大了会卡。Flutter 的 Widget、布局、绘制、动画全在 Dart 侧完成，和原生之间只在必要的地方打交道，比如相机、蓝牙、推送。少一层桥，就少一类性能问题。

### 一套代码，多个平台

Dart 的编译目标覆盖 Android、iOS、Windows、macOS、Linux、Web。Flutter 不需要为每个平台维护一套语言运行时。同一份 Dart 代码，换一个编译目标就能跑。

这不是说“写一次到处运行”没有代价。平台差异、插件质量、原生能力仍然要处理。但语言层面统一，省掉了大量重复工作。

## Dart 和 TypeScript 像在哪，差在哪

你有 TypeScript 基础，对照着看最快。

| 维度 | TypeScript | Dart |
| --- | --- | --- |
| 类型检查 | 编译期擦除，运行时没有类型 | 保留类型，运行时检查 |
| 空安全 | `strictNullChecks` 可选 | 默认健全空安全 |
| 编译目标 | JavaScript | 机器码、JS、Wasm |
| 包管理 | npm | pub |
| 对象模型 | 原型链 | 类，单继承加 Mixin |
| 泛型 | 结构化，运行时擦除 | 具体化，运行时保留 |
| 异步 | Promise、async/await | Future、async/await |
| 流 | 异步迭代器、RxJS | Stream 内置 |
| 数字 | 只有 `number` | `int` 和 `double` 分开 |
| 相等 | `==` 会做隐式转换 | `==` 不做隐式转换 |

最后两条最容易踩坑。Dart 的 `int` 和 `double` 是不同类型，`1 == 1.0` 为 true，但 `1` 和 `1.0` 在类型上不能随便互换。Dart 的 `==` 也不会把字符串 `"1"` 和数字 `1` 判等，这一点比 JavaScript 安全。

## 类型不是装饰

TypeScript 的类型在编译后被擦除。运行时拿到一个值，问它是不是 `User`，答案通常是“不知道”，只能靠字段形状猜。

Dart 保留类型。泛型、`is`、`as`、运行时类型检查都基于真实类型：

```dart
// Dart 3.14
final values = <Object>['a', 1, 2.0];
for (final value in values) {
  if (value is int) {
    print('${value + 1}');
  }
}
```

`value is int` 在运行时真的检查，`2.0` 不会通过。TypeScript 里 `typeof value === 'number'` 会把整数和小数都算作 number，Dart 分得清。

这带来两个结果。好处是错误更早暴露，坏处是编译产物更大，因为类型信息要保留。Dart 用 tree shaking 和类型推断把开销压下来，但没有免费的类型。

泛型也是具体化的。`List<int>` 和 `List<String>` 在运行时是不同类型，可以这样判断：

```dart
// Dart 3.14
void describe(Object value) {
  if (value is List<int>) {
    print('整数列表，长度 ${value.length}');
  } else if (value is List<String>) {
    print('字符串列表，长度 ${value.length}');
  }
}
```

Java 的泛型在运行时擦除，做不到这一点。Go 的泛型也不保留运行时类型参数。Dart 选择保留，是为了让 JSON 解析、依赖注入、序列化这些事更直接。

代价是“类型擦除带来的兼容性”没有了。两个库用不同的 `List<T>` 实例化，不能假装是同一个类型。写底层库时要意识到这一点。

## 一个能跑的完整例子

新建一个目录，写入下面的代码：

```dart
// Dart 3.14
import 'dart:math';

class Quote {
  const Quote({required this.text, required this.author});

  final String text;
  final String author;

  @override
  String toString() => '「$text」—— $author';
}

void main() {
  const quotes = [
    Quote(text: '种一棵树最好的时间是十年前，其次是现在。', author: '谚语'),
    Quote(text: '简单是可靠的前提。', author: 'Edsger Dijkstra'),
  ];

  final random = Random();
  for (var i = 0; i < 3; i++) {
    final quote = quotes[random.nextInt(quotes.length)];
    print(quote);
  }
}
```

运行：

```bash
dart run main.dart
```

输出类似：

```text
「简单是可靠的前提。」—— Edsger Dijkstra
「种一棵树最好的时间是十年前，其次是现在。」—— 谚语
「简单是可靠的前提。」—— Edsger Dijkstra
```

这段代码展示了本书会用到的几个基础能力：

- `class` 定义类型，`const` 构造函数创建编译期常量。
- `final` 字段表示初始化后不可变。
- `required` 命名参数强制调用方传值。
- `@override` 重写 `toString`，`print` 会自动调用它。
- `Random` 来自标准库，`import` 后直接用。
- `for` 循环、`final` 局部变量、字符串插值。

如果你能读懂这段代码，Dart 的入门门槛已经过了一半。

## Dart 能做什么

### Flutter 应用

这是最主流的用途。移动端、桌面端、Web 共用一套代码。Flutter 的 Widget、状态管理、路由、动画全用 Dart 写。

### 命令行工具

`dart compile exe` 可以生成独立可执行文件。适合写构建脚本、代码生成器、数据处理工具。Flutter 生态里的 `build_runner`、`flutter_gen` 本身就是 Dart 命令行程序。

### 后端服务

`dart:io` 提供 HTTP 服务器能力，社区有 `shelf`、`dart_frog` 等框架。它不是后端主流选择，但在“前后端同语言”的小项目里很省事。

### 脚本与自动化

不想装 Node，又需要处理 JSON、发请求、改文件时，`dart run script.dart` 够用。Dart 的启动速度比 Node 快，标准库也更完整。

### 嵌入式与原生扩展

Dart 可以嵌入到其他程序里，也可以通过 FFI 调用 C 库。Flutter 的很多插件底层就是 C/C++，上层用 Dart 包一层。

## Dart 不擅长什么

说清楚边界，比只讲优点有用。

第一，生态规模不如 JavaScript。npm 上有几十万个包，pub.dev 只有几万个。遇到冷门需求，JavaScript 可能已经有现成库，Dart 要自己写或找替代。选 Dart 之前先确认关键依赖有没有。

第二，服务端不是主战场。Dart 有 `shelf`、`dart_frog` 这些框架，也能跑在容器里，但招聘、运维经验、第三方 SDK 的覆盖都比不上 Node、Go、Java。用 Dart 写后端，团队要接受“很多东西得自己补”。

第三，原生互操作有门槛。FFI 要处理内存、指针、生命周期，写错就是段错误。平台通道要同时改 Dart、Kotlin、Swift 三边。Flutter 插件生态把这些包好了，但自己写插件仍然不轻松。

第四，产物体积。AOT 编译会把运行时打进包里，一个空 Flutter 应用的安装包也有十几 MB。对安装包大小敏感的产品，要提前算这笔账。

第五，Web 不是它的强项。Dart 能编译到 Web，但首屏体积、SEO、DOM 互操作都不如原生前端方案。Flutter Web 适合后台、工具、内嵌页面，不适合内容型网站。

这些不是缺点清单，是选型时的检查项。Dart 的强项是“一套代码，多个平台，UI 一致”，离开这个场景，它的优势会迅速变小。

## 生态长什么样

Dart 的包仓库是 [pub.dev](https://pub.dev)。截至 2026 年，包的数量不如 npm，但质量整体更整齐，因为每个包都要通过静态分析和平台兼容性检查。

常用的包分几类：

| 类别 | 代表包 |
| --- | --- |
| 状态管理 | `riverpod`、`provider` |
| 路由 | `go_router` |
| 网络 | `dio`、`http` |
| 序列化 | `json_serializable`、`freezed` |
| 数据库 | `drift`、`sqflite` |
| 测试 | `test`、`mocktail` |
| 代码生成 | `build_runner` |

这些包在第 15 章之后会陆续出现。现在不用记，知道有这么一套东西就行。

## Dart 的版本节奏

Dart 每季度发一个稳定版。3.0 引入健全空安全和模式匹配，3.10 之后陆续加入主构造函数、点简写等语法。本书以 3.14 为基线。

版本号看两位就够了：

- 第一位是主版本，有破坏性变更才会跳。
- 第二位是次版本，加功能，通常向后兼容。
- 第三位是补丁，只修 bug。

`pubspec.yaml` 里的版本约束，第 15 章会讲清楚。现在只要知道：写 `^3.14.0`，表示允许 3.14.0 到 4.0.0 之前的版本。

学习时不用追每个版本。把 3.x 的核心语法打牢，新特性按需查 changelog。真正会影响代码风格的变化，通常会在发布说明里写得很清楚。

本书的章节顺序就是学习顺序。01 到 06 打语言基础，07 到 11 学函数、集合、对象和泛型，12 到 14 学异步和错误处理，15 到 18 学工程化和现代语法，19 到 22 学并发、类型系统和 Flutter 衔接。跳着看可以，但别跳过空安全和异步，这两块会在 Flutter 里反复出现。

查文档时优先看三个地方：dart.dev 的语言导览、pub.dev 的包页面、API 文档。语言导览适合建立框架，API 文档适合查具体方法。遇到版本差异，看 changelog，不看二手博客。

## 把 Dart 放进真实项目

Flutter 项目里，Dart 无处不在：

```text
lib/
  main.dart              // 入口，runApp
  models/quote.dart      // 数据模型
  services/quote_api.dart // 网络请求
  pages/home_page.dart   // 页面
```

每一层都是 Dart。你写的模型、请求、状态、路由，最终都要落成 Dart 代码。Dart 不熟，Flutter 的报错就看不懂；Dart 熟了，Flutter 只是多了一套 UI 框架。

这也是本书先讲 22 章 Dart、再讲 Flutter 的原因。跳过语言直接学框架，短期能抄出界面，长期会被类型、空安全、异步坑住。

## 读陌生 Dart 代码的顺序

第一次打开一个 Dart 文件，按这个顺序看，比从第一行读到最后一行快。

先找入口。命令行程序找 `main`，Flutter 页面找 `build`，包找 `lib/` 下与包同名的文件。入口决定这段代码怎么被调用。

再看类型边界。函数参数和返回值写清楚了吗？返回 `Future<T>` 还是 `T`？有没有 `?`？这三个信息决定了调用方要不要 `await`、要不要判空。

然后看状态在哪。类的字段是 `final` 还是可变？谁调用 `notifyListeners`、`setState`？状态从哪来、到哪去，比方法内部怎么循环重要。

最后看错误路径。`try/catch` 捕获了什么，`throw` 了什么，错误有没有被吞掉。正常路径通常一眼能看懂，错误路径才是代码质量的分水岭。

## 三种语言对照

把 Dart 放进你已经会的语言里，定位会更清楚：

| 概念 | TypeScript | Java | Dart |
| --- | --- | --- | --- |
| 空值 | `null` + 可选严格模式 | `null`，注解提示 | 健全空安全，`?` 显式 |
| 对象 | 对象字面量、原型 | 类 | 类、Mixin、扩展 |
| 接口 | `interface`，结构化 | `interface`，名义化 | 抽象类或 `abstract interface class` |
| 泛型 | 擦除 | 擦除 | 具体化，运行时保留 |
| 异步 | Promise | CompletableFuture | Future |
| 数据流 | RxJS、异步迭代器 | Flow、Reactive Streams | Stream 内置 |
| 模块 | ES Module | package | library + import |
| 相等 | `===` 严格相等 | `equals` | `==`，可重写 |

Dart 的定位在 Java 和 TypeScript 之间：对象模型像 Java，语法和工具链更像现代前端。理解这一点，很多设计就不会觉得奇怪。

这些差异不需要背。遇到时查一下，写两次就记住了，真正重要的是理解类型系统在做什么，别急着背全部。

## 常见错误

### 把 Dart 当 JavaScript 写

```dart
// Dart 3.14
void main() {
  var value = '1';
  // print(value + 1); // 编译错误：String 不能和 int 相加
  print(int.parse(value) + 1);
}
```

Dart 不会做隐式类型转换。字符串转数字要显式调用 `int.parse` 或 `double.parse`。

### 以为 `final` 等于不可变对象

```dart
// Dart 3.14
void main() {
  final list = [1, 2, 3];
  list.add(4); // 合法
  print(list); // [1, 2, 3, 4]
}
```

`final` 锁的是变量指向，不是对象内容。要内容也不可变，用 `const` 创建常量列表，或者用 `List.unmodifiable`。

### 忘记 `main` 函数

Dart 程序的入口是 `main`。没有它，`dart run` 会报错：

```text
Error: Can't compile this script because it has no 'main' method.
```

### 在空安全里滥用 `!`

```dart
// Dart 3.14
void main() {
  String? name;
  print(name!.length); // 运行时抛 Null check operator used on a null value
}
```

`!` 是“我保证不为空”，不是“帮我变不空”。保证错了，运行时照样炸。第 05 章会讲怎么正确设计。

## 练习

1. 把上面的 `Quote` 例子改成从命令行参数读取作者名，只打印该作者的名言。提示：`args` 是 `main` 的参数。
2. 写一个 `Temperature` 类，保存摄氏度，提供 `fahrenheit` getter。用 `const` 构造函数创建两个实例并打印。
3. 不看代码，说出 JIT、AOT、JS/Wasm 三种目标各自适合什么场景。

## 检查点

确认 SDK 可用：

```bash
dart --version
```

预期输出类似：

```text
Dart SDK version: 3.14.1 (stable) ...
```

运行示例：

```bash
cd docs/dart/examples/ch01
dart run main.dart
```

预期看到三行名言，每次顺序可能不同。命令退出码为 0。

如果提示找不到 `dart`，先回到第 02 章装环境。如果版本低于 3.14，部分语法会编译失败，建议升级。
