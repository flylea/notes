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

`main` 是程序入口，Dart 从这里开始执行；`print` 把一行文本写到标准输出，相当于前端常用的 `console.log`。`greet` 的参数类型和返回类型都写了出来，`add` 返回 `int`，这些信息在编译期就会检查。字符串里的 `$name` 负责插值，`${...}` 可以放表达式，写法和 JavaScript 的模板字符串相近，但不需要反引号。

运行前先确认当前目录有 Dart SDK，执行 `dart run example/ch01-hello.dart`。如果终端提示找不到 `dart`，先把 SDK 的 `bin` 目录加入 `PATH`，再重新打开终端；第 02 章会展开工具链配置。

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

Dart 代码可以用 JIT 在开发时快速启动和热重载，也可以提前编译成 AOT 原生机器码；面向浏览器时，还能编译成 JavaScript 或 WebAssembly。`describeType(2.0)` 和 `describeType(2)` 的结果不同，说明 Dart 在源码层面区分 `double` 和 `int`，而 JavaScript 只有一个 `number` 类型。

前端已经熟悉“源码、构建产物、浏览器或 Node 执行”的链路，Dart 只是把目标平台扩展到了原生应用和 Flutter。目标是 JavaScript 或 WebAssembly 时，仍受浏览器和 JavaScript 运行时边界限制：`dart:io`、`dart:ffi` 这类能力不能直接搬到网页。

## 和 JavaScript、TypeScript 的关系

Dart 和 TypeScript 都要求写类型，但两者处理类型的时间点不同。TypeScript 的类型在编译后被擦除，运行时主要看到 JavaScript 的值；Dart 的健全空安全和具体化泛型会保留到运行时，错误的写入可能在执行到那一步时抛出 `TypeError`。所以不能把 Dart 当成“换一套关键字的 TypeScript”。

Dart 和 JavaScript 的相似处主要在运行语义：两者都只有一个主线程事件循环，`async`/`await` 都建立在 `Future` 和 `Promise` 这样的值之上。差别在于 Dart 用 Isolate 做并行计算，普通可变对象不在 Isolate 之间共享。浏览器的 Web Worker 结构相似，但消息模型和平台限制并不完全相同，第 19 章会展开。

## Dart 和 Flutter 的关系

Flutter 用 Dart 编写界面、状态和平台桥接代码。你在 Flutter 里看到的 `Widget`、`State`、`BuildContext` 都是 Dart 对象，但 Dart 语言本身不依赖 Flutter。命令行程序、服务端服务和测试工具同样可以用 Dart 写。

学习顺序上，先把 Dart 的类型、集合、异步和错误处理掌握牢，再进入 Flutter 的组件与渲染模型。这样排错时更容易判断问题出在语言层还是框架层。

## 你现在能做什么

- 用 `dart run` 运行包含 `main` 的程序，并解释 `print` 的输出。
- 说明 Dart 的 JIT、AOT、JavaScript 和 WebAssembly 目标各自解决什么问题。
- 说清 Dart 与 TypeScript、JavaScript 在类型检查与执行模型上的主要差异。
- 区分 Dart 语言和 Flutter 框架的边界。

## 参考资料

- [Dart 官方文档：Dart 语言总览](https://dart.dev/language)
- [Dart 官方文档：平台与执行模型](https://dart.dev/overview)
- [Dart 官方文档：语言演进](https://dart.dev/resources/language/evolution)
- [Flutter 官方文档](https://docs.flutter.dev)
