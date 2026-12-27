# 01 什么是 Dart

Dart 是 Google 开发的一门现代化编程语言，主要用于构建高性能、跨平台的应用程序。

Dart 支持面向对象、函数式编程等多种编程范式，可以运行在浏览器、服务器、移动端以及桌面平台。它也是 Flutter 框架的核心语言，通过 Dart 可以快速开发 Android、iOS、Web 和桌面应用。

本教程基于 Dart 3.14.1 编写，适合零基础开发者学习 Dart 编程。

配套代码：[可执行入口](../../apps/dart_examples/example/ch01.dart)、[库实现](../../apps/dart_examples/lib/ch01_hello.dart)、[章节测试](../../apps/dart_examples/test/chapters_test.dart)。

## 学习 Dart 前需要了解的知识

- 基本编程概念
- 变量和数据类型
- 条件判断和循环
- 面向对象编程基础

如果你熟悉 JavaScript、Java、C# 或 Python 等语言，学习 Dart 会更加容易。

## Dart 的历史与设计目标

Dart 诞生于 2011 年，最初的目标是替代 JavaScript，成为浏览器的原生脚本语言。

这个目标后来没有实现，但 Dart 在 2017 年迎来了关键转折点。Flutter 框架的发布让 Dart 重新进入开发者视野。

Dart 的设计目标非常明确：

| 设计目标 | 说明 |
| --- | --- |
| 高性能 | 支持 AOT（提前编译）和 JIT（即时编译），既能快速开发，也能生成原生代码 |
| 强类型 | 支持类型推断，兼顾类型安全和开发效率 |
| 跨平台 | 一套代码可以编译为 ARM、x64 机器码或 JavaScript |
| 易学习 | 语法借鉴 Java、JavaScript、C# 等主流语言，降低学习成本 |
| 空安全 | 内置 Null Safety 机制，从语言层面减少空值导致的错误 |

> Dart 2.0 在 2018 年发布，标志着语言走向成熟。Dart 3.0 在 2023 年发布，进一步加强了类型系统和模式匹配等特性。

## Dart 的应用领域

Dart 采用现代语言设计理念，拥有简洁的语法、类型系统和运行环境。它的应用场景覆盖从移动端到服务端的多种需求。

- **移动应用开发**：通过 Flutter 构建 Android 和 iOS 应用。
- **Web 开发**：Dart 可以编译为 JavaScript，在浏览器中运行。
- **服务器开发**：使用 Dart 构建后端服务和 API。
- **桌面应用**：支持 Windows、macOS 和 Linux 应用开发。
- **跨平台开发**：一套代码运行在多个平台。

### 移动端开发

这是 Dart 目前最核心的应用场景。通过 Flutter 框架，Dart 可以构建 iOS 和 Android 双平台的原生应用，一套代码同时运行。

### Web 开发

Dart 可以编译为 JavaScript，用于构建 Web 前端应用。AngularDart 是 Google 维护的 Dart 版 Angular 框架，适合大型 Web 项目。

### 服务端开发

通过 `dart:io` 库和 Shelf 等框架，Dart 也能编写服务端应用。Google 内部有多个服务端项目使用 Dart 编写。

### 命令行工具

Dart 可以编译为独立的可执行文件，适合编写跨平台的命令行工具。

| 应用场景 | 编译目标 | 典型框架或工具 |
| --- | --- | --- |
| 移动端 | ARM 机器码 | Flutter |
| Web 前端 | JavaScript | AngularDart |
| 服务端 | 机器码或 JIT | Shelf、Dart Frog |
| 命令行 | 机器码 | `dart compile exe` |

## Dart 的特点和优势

- **简单易学**：Dart 语法简洁清晰，和 Java、JavaScript 等语言有很多相似之处，学习成本较低。
- **面向对象**：Dart 是面向对象的语言，支持类、继承、接口和混入等特性。
- **强类型系统**：Dart 提供静态类型检查，可以帮助开发者减少程序错误，提高代码质量。
- **高性能**：Dart 支持 JIT（即时编译）和 AOT（提前编译），可以提供快速的开发体验和运行性能。
- **跨平台开发**：Dart 配合 Flutter 可以使用同一套代码开发移动端、Web 和桌面应用。
- **现代化语言特性**：Dart 支持异步编程、空安全、扩展方法、模式匹配等现代语言功能。
- **丰富的开发工具**：Dart 提供完善的开发环境支持，包括 Dart SDK、调试工具和代码分析工具。
- **强大的 Flutter 生态**：Dart 是 Flutter 的官方开发语言，拥有大量 UI 组件和第三方库。
- **空安全机制**：Dart 的 Null Safety 可以减少空值导致的程序崩溃问题。
- **开源社区支持**：Dart 拥有活跃的开发社区，并持续进行语言更新和优化。

![Dart 执行方式](assets/ch01-execution-model.png)

图 1-1 Dart 源码可以进入 JIT、AOT、JavaScript 和 WebAssembly 几种执行路径。

## Dart 与其他语言比较

- **Dart 与 JavaScript**：Dart 的类型系统更严格，适合大型项目开发。
- **Dart 与 Java**：Dart 语法更加现代化，开发效率更高。
- **Dart 与 Python**：Dart 性能更接近编译型语言，适合构建应用程序。

Dart 和 JavaScript 都是面向对象的语言，但 Dart 在语言设计上更加严谨。下面从几个维度对比两者的差异：

| 对比维度 | Dart | JavaScript |
| --- | --- | --- |
| 类型系统 | 强类型，支持类型推断 | 弱类型，动态类型 |
| 空安全 | 内置 Null Safety | 无（需要 TypeScript 或手动检查） |
| 入口函数 | 必须有 `main()` 函数 | 脚本直接执行 |
| 类与继承 | 基于类的面向对象，单继承 | 基于原型链 |
| 编译方式 | AOT 与 JIT 双模式 | JIT 为主 |
| 并发模型 | Isolate（消息传递） | Worker 线程与事件循环 |
| 包管理 | pub.dev（统一官方仓库） | npm（社区仓库） |

如果你有 JavaScript 基础，学习 Dart 会轻松很多，两者的异步语法 `async/await` 几乎相同。Dart 的类型系统和空安全机制，在大型项目中更容易发现错误。

同样的功能在两种语言中的写法对比：

```javascript
// JavaScript 版本
function greet(name) {
  if (name === null || name === undefined) {
    return 'Hello, stranger!';
  }
  return `Hello, ${name}!`;
}

console.log(greet('runoob'));
console.log(greet(null));
```

上面示例中，JavaScript 需要手动判断 `name` 是不是 `null` 或 `undefined`，调用方传错类型要到运行时才会发现。

```dart
// Dart 版本：空安全让类型更明确
String greet(String? name) {
  // name 可能为 null，需要显式处理
  if (name == null) {
    return 'Hello, stranger!';
  }
  return 'Hello, $name!';
}

void main() {
  print(greet('runoob'));
  print(greet(null));
}
```

运行结果：

```text
Hello, runoob!
Hello, stranger!
```

## Dart 与 Flutter 的关系

很多人第一次接触 Dart 是因为 Flutter。Flutter 是 Google 推出的跨平台 UI 开发框架，Dart 是 Flutter 使用的开发语言。通过 Flutter 和 Dart，开发者可以使用一套代码构建多个平台的应用：

- Android 应用
- iOS 应用
- Web 应用
- Windows 应用
- macOS 应用
- Linux 应用

Flutter 是 Dart 的重要应用场景，Dart 本身也是一门独立的通用编程语言。Flutter 选择 Dart 的原因有以下几点：

- **JIT 编译**支持热重载（Hot Reload），修改代码后很快就能看到效果，提高开发效率。
- **AOT 编译**生成原生机器码，应用启动快、运行流畅，没有 JavaScript Bridge 的性能损耗。
- **声明式 UI** 与 Flutter 的 Widget 树结构天然契合。
- **统一技术栈**：Google 同时维护语言和框架，版本兼容性好。

> 学习 Flutter 之前，建议先掌握 Dart 基础。理解语言特性后，Flutter 的学习曲线会平滑很多。

## Dart 版本发展简史

| 版本 | 发布时间 | 重要特性 |
| --- | --- | --- |
| Dart 1.0 | 2013 年 | 首个稳定版，包含基本语言特性 |
| Dart 2.0 | 2018 年 | 强类型系统，`new` 和 `const` 可选 |
| Dart 2.12 | 2021 年 | 引入健全空安全 |
| Dart 3.0 | 2023 年 | 模式匹配、Record、类修饰符 |

本教程以 Dart 3.14.1 为基线。`dart --version` 的输出是：

```text
Dart SDK version: 3.14.1 (stable) (Tue Nov 17 00:01:24 2026 -0800) on "macos_arm64"
```

## 第一个 Dart 程序

Dart 程序从 `main()` 函数开始执行。新建文件 `hello.dart`，写入：

```dart
void main() {
  print("Hello Dart!");
}
```

这段程序在终端运行：

```text
$ dart run hello.dart
Hello Dart!
```

运行结果就是 `Hello Dart!`。

`void` 表示函数不返回结果，`main` 是入口函数名，`print` 把字符串输出到控制台。第 03 章会逐字符拆解这段程序。

## Dart 的执行方式

Dart 源码可以按不同目标执行或编译：

| 执行方式 | 使用场景 | 特点 |
| --- | --- | --- |
| JIT | 开发和调试 | 启动快，支持热重载 |
| AOT | 发布原生应用 | 编译成机器码，启动和运行稳定 |
| JavaScript | 浏览器应用 | 将 Dart 编译为 JavaScript |
| WebAssembly | 浏览器高性能应用 | 编译为 WebAssembly 模块运行 |

## 你现在能做什么

- 用自己的话说明 Dart 是什么、能运行在哪些平台
- 说出 Dart 与 JavaScript、Java、Python 的主要区别
- 解释 Dart 和 Flutter 的关系，以及 Flutter 为什么选择 Dart
- 安装 Dart SDK 后运行一个 `Hello Dart!` 程序
- 知道本教程使用的版本基线是 Dart 3.14.1

## 参考资料

- [菜鸟教程：Dart 教程](https://www.runoob.com/dart/dart-tutorial.html)
- [菜鸟教程：Dart 简介](https://www.runoob.com/dart/dart-intro.html)
- [Dart 官方网站](https://dart.dev/)
- [Dart 中文文档](https://dart.cn/)
- [Flutter 官方网站](https://flutter.dev/)
