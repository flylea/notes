# Dart 语言教程

这是一套面向初学者的中文 Dart 教程。内容从“Dart 是什么”开始，按“概念、语法、完整程序、运行结果、解释、边界”的顺序展开，共 22 章。

教程以 Dart 3.14.1 为版本基线。正文示例配在 [apps/dart_examples](../../apps/dart_examples)，第 22 章的 Flutter 工程配在 [apps/dart_to_flutter_demo](../../apps/dart_to_flutter_demo)。需要 Flutter 或其他平台工具链的代码会在所在段落说明前置条件。

## 目录

| 章 | 标题 | 内容 |
| --- | --- | --- |
| 01 | [什么是 Dart](01-什么是Dart.md) | 语言特点、执行方式、Flutter 关系 |
| 02 | [环境与工具](02-环境与工具.md) | SDK 安装、VS Code、常用命令 |
| 03 | [第一个程序与项目结构](03-第一个程序与项目结构.md) | Hello World、基础语法、包和导入 |
| 04 | [变量与类型](04-变量与类型.md) | var、final、const、数字、字符串、布尔 |
| 05 | [空安全](05-空安全.md) | 可空类型、空值操作符、类型提升 |
| 06 | [运算符与控制流](06-运算符与控制流.md) | 运算符、分支、循环、switch |
| 07 | [函数](07-函数.md) | 参数、返回值、匿名函数、闭包、typedef |
| 08 | [集合](08-集合.md) | List、Set、Map、推导式、展开 |
| 09 | [类与对象](09-类与对象.md) | 构造函数、字段、getter、工厂、主构造函数 |
| 10 | [继承、接口与 Mixin](10-继承、接口与-Mixin.md) | 继承、多态、接口、Mixin 顺序 |
| 11 | [泛型](11-泛型.md) | 泛型类、泛型函数、约束、协变 |
| 12 | [异步基础](12-异步基础.md) | Future、async、await、并发请求、错误 |
| 13 | [Stream 与生成器](13-Stream-与生成器.md) | 连续事件、StreamController、取消、防抖 |
| 14 | [异常处理](14-异常处理.md) | try、catch、finally、rethrow、重试 |
| 15 | [包管理与测试](15-包管理与测试.md) | pubspec、依赖、import、test 包 |
| 16 | [枚举与模式匹配](16-枚举与模式匹配.md) | 增强枚举、Symbol、Rune、Map 模式、守卫、通配符、点简写 |
| 17 | [Record 与 sealed class](17-Record-与-sealed-class.md) | 多返回值、解构、封闭状态、穷尽检查 |
| 18 | [扩展方法与扩展类型](18-扩展方法与扩展类型.md) | 扩展成员、泛型扩展、零成本包装、接口实现 |
| 19 | [Isolate 与并发](19-Isolate-与并发.md) | 独立内存、端口通信、Isolate.run、消息限制、TransferableTypedData |
| 20 | [类型系统深入](20-类型系统深入.md) | 顶层与底层类型、类型提升、协变、函数型变、Dart 3.14 流分析 |
| 21 | [FFI、互操作与注解](21-FFI-互操作与注解.md) | FFI、build hooks、代码资产、JS interop、WebAssembly、平台桥接 |
| 22 | [从 Dart 到 Flutter](22-从Dart到Flutter.md) | 不可变状态、Widget、State、Widget 测试 |

## 环境准备

开始运行示例前，确认本机满足下面的条件：

| 目标 | 前置条件 |
| --- | --- |
| Dart 示例 | Dart SDK 3.14.1，终端位于仓库根目录 |
| 依赖解析 | pub 缓存已有依赖，或者能够访问 `pub.dev` |
| 原生资产示例 | 额外的 `clang` 编译器，当前示例支持 macOS 和 Linux |
| JS interop 与 Wasm 验证 | Node.js；第 21 章给出了实际命令 |
| Flutter 示例 | Flutter SDK、可用设备或模拟器 |

先检查 Dart 版本：

```bash
dart --version
```

`dart --version` 的输出如下：

```text
Dart SDK version: 3.14.1 (stable) (Tue Nov 17 00:01:24 2026 -0800) on "macos_arm64"
```

## 运行配套示例

示例包位于 [apps/dart_examples](../../apps/dart_examples)。依赖已经写入锁文件，缓存可用时进入示例包后执行：

```bash
cd apps/dart_examples
dart pub get --offline
dart analyze
dart run example/ch01.dart
dart run :demo 07
dart test
```

上面的命令依次解析缓存依赖、静态检查、运行第 01 章入口、通过统一演示入口运行第 07 章，再运行完整测试套件。`dart pub get --offline` 输出 `Got dependencies!`；没有本地缓存时，需要联网后改跑 `dart pub get`。

`dart analyze` 的输出：

```text
Analyzing dart_examples...
No issues found!
```

`dart test` 的输出：

```text
+104: All tests passed!
```

测试套件包含第 01～22 章的行为测试、版本约束测试、标准库测试，以及第 15 章的 Calculator、Matcher、异常、分组、setUp/tearDown 和异步测试文件。

`dart run example/ch01.dart` 运行第 01 章的完整入口，文件位于 `apps/dart_examples/example/ch01.dart`。把 `ch01` 换成 `ch02`～`ch22` 可以运行对应主入口。第 16～21 章另有同名专题入口，例如：

```bash
dart run example/ch16_patterns_switch.dart
dart run example/ch17_records_return.dart
dart run example/ch18_extension_type_userid.dart
dart run example/ch19_bidirectional.dart
dart run example/ch20_covariance.dart
dart run example/ch21_ffi.dart
```

上面每条命令都是独立的 `.dart` 文件入口，正文中的完整代码和结果来自同一份源码。JS interop 与 Wasm 需要编译到 Web 目标，运行命令写在 [第 21 章](21-FFI-互操作与注解.md)；浏览器 DOM 需要在浏览器中运行。

## 原生资产示例

Build hook 和代码资产示例位于 [apps/dart_examples/platform/native_hooks](../../apps/dart_examples/platform/native_hooks)，需要 Dart 3.14.1 和 `clang`。命令如下：

```bash
cd apps/dart_examples/platform/native_hooks
dart pub get --offline
dart analyze
dart test
```

上面三步依次解析缓存依赖、分析钩子与测试代码、触发构建钩子并运行 C 函数调用测试。输出为：

```text
Analyzing native_hooks...
No issues found!
```

```text
Running build hooks...
+1: All tests passed!
```

`dart test` 会先运行 `hook/build.dart`，调用 `clang` 把 `src/add.c` 编译成动态库，再把 `CodeAsset` 打包进测试产物。

## Flutter 示例

最小 Flutter 应用和 Widget 测试位于 [apps/dart_to_flutter_demo](../../apps/dart_to_flutter_demo)。安装 Flutter SDK 后执行：

```bash
cd apps/dart_to_flutter_demo
flutter pub get
flutter analyze
flutter test
```

上面这组命令需要 Flutter SDK 和可用的 Flutter 测试环境。第 22 章的 Flutter 代码与 Widget 测试需要安装 Flutter SDK 后运行 `flutter pub get`、`flutter analyze` 和 `flutter test`。纯 Dart 状态模型位于 [example/ch22.dart](../../apps/dart_examples/example/ch22.dart)，已经包含在示例包测试中。

## 参考资料

- [菜鸟教程：Dart 教程](https://www.runoob.com/dart/dart-tutorial.html)
- [Dart 官方文档](https://dart.dev/language)
- [Dart 语言演进](https://dart.dev/resources/language/evolution)
- [Flutter 官方文档](https://docs.flutter.dev)
