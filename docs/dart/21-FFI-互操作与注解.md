# 21 FFI、互操作与注解

Dart 代码可以调用 C 动态库、JavaScript API 和 WebAssembly 模块，也可以被 Android、iOS 的桥接工具调用。每跨过一层边界，类型、内存管理和运行环境都会改变。

业务代码仍然应该只依赖纯 Dart 接口，把平台相关代码关在独立的适配文件里。

本章先说明注解的元数据作用，再依次运行 FFI、build hooks、代码资产、JavaScript interop 和 WebAssembly 示例。缺少 Flutter、Android 和 iOS 工具链的桥接部分只给出接口写法，并注明运行前提。

所有可执行示例都在 Dart 3.14.1、macOS arm64 和 Node 26.15.1 上实际验证。

![互操作边界](assets/ch21-interop.png)

图 21-1 纯 Dart 层通过接口调用原生、Web 和平台桥接实现。

## 注解是给工具读取的元数据

注解写在类、函数、字段或参数上方，用 `@` 加注解名表示。注解本身只是元数据，Dart 运行时不会因为看到注解就自动执行校验、序列化或界面生成。

编译器、分析器、代码生成器和测试框架在构建阶段读取注解，再决定是否生成代码或改变工具行为。

完整代码：[ch21.dart](../../apps/dart_examples/example/ch21.dart)

```dart
import 'dart:ffi';

class ApiNote {
  const ApiNote(this.text);

  final String text;
}

@ApiNote('注解是给工具读取的静态信息')
class NativeBridge {
  static const int pointerBytes = 8;
}

String nativeTypeFor(String type) => switch (type) {
  'int32' => 'Int32',
  'uint64' => 'Uint64',
  'double' => 'Double',
  'char*' => 'Pointer<Uint8>',
  _ => throw ArgumentError('未知 C 类型：$type'),
};

int nativePointerSize() => sizeOf<IntPtr>();

String platformDecision({required bool browser, required bool needsNative}) {
  if (browser && needsNative) {
    return '使用 js_interop 或 WebAssembly，FFI 不可用';
  }
  if (needsNative) return '使用 FFI，并隔离平台加载';
  return '优先保持纯 Dart';
}

void main() {
  print(nativeTypeFor('uint64'));
  print(nativePointerSize());
  print(platformDecision(browser: true, needsNative: true));
  print(platformDecision(browser: false, needsNative: true));
  print(platformDecision(browser: true, needsNative: false));

  print(const ApiNote('注解随代码编译，但不会自动生成界面').text);
  print(NativeBridge.pointerBytes);
}
```

运行结果：

```text
Uint64
8
使用 js_interop 或 WebAssembly，FFI 不可用
使用 FFI，并隔离平台加载
优先保持纯 Dart
注解随代码编译，但不会自动生成界面
8
```

`ApiNote` 是一个带 `const` 构造函数的注解类。`@ApiNote(...)` 附加在 `NativeBridge` 上，代码里直接读取 `ApiNote` 对象能得到文本，因为这里只是普通对象构造。

读取类上的注解需要反射或代码生成器，Dart 的业务运行时代码不会自动读取它。

`nativeTypeFor` 用模式匹配把字符串映射到 Dart FFI 类型名，`sizeOf<IntPtr>()` 在 macOS arm64 上返回 8。`platformDecision` 把平台能力判断集中在一个纯 Dart 函数里，Web 加原生需求会返回改用 JS interop 或 WebAssembly 的提示。

这些纯函数可以在单元测试中覆盖，不需要真的启动浏览器或加载动态库。

注解常见用途包括 `@override`、`@deprecated`、`@pragma` 和代码生成器的标记。注解类通常声明为 `const` 构造函数，参数字段用 `final`，这样它才能作为编译期常量传播到生成工具。

不要依赖注解修改运行时行为，也不要在业务代码里用反射扫描所有类。Dart 的 AOT 和 Flutter 发布构建不支持完整的 `dart:mirrors`。

## 用 FFI 调用 C 函数

FFI（Foreign Function Interface，外部函数接口）通过 `dart:ffi` 查找动态库中的 C 函数，把 Dart 类型映射到 C 类型，再调用本机代码。

它适合复用已有 C 库、读取系统 API 或封装平台能力，不适合拿来替代普通 Dart 函数。

完整代码：[ch21_ffi.dart](../../apps/dart_examples/example/ch21_ffi.dart)

```dart
import 'dart:ffi';

typedef GetpidNative = Int32 Function();
typedef GetpidDart = int Function();

void main() {
  final library = DynamicLibrary.process();
  final getpid = library.lookupFunction<GetpidNative, GetpidDart>('getpid');

  print('PID 是正整数: ${getpid() > 0}');
  print('指针宽度: ${sizeOf<IntPtr>()}');
  print('Int32 大小: ${sizeOf<Int32>()}');
}
```

运行结果：

```text
PID 是正整数: true
指针宽度: 8
Int32 大小: 4
```

`DynamicLibrary.process()` 读取当前进程已经加载的符号，`getpid` 是 POSIX 系统提供的函数。`GetpidNative` 描述 C 侧签名，`GetpidDart` 描述 Dart 侧签名，`lookupFunction` 把两者绑定起来。

调用 `getpid()` 返回当前进程 ID，示例只判断它是正整数，没有写死具体数字，因为每次进程的 PID 都会变化。

`sizeOf<IntPtr>()` 在 64 位 macOS arm64 上返回 8，在 32 位平台上为 4。`sizeOf<Int32>()` 固定为 4 字节。

C 的 `int`、`long` 和指针宽度受 ABI 影响，跨平台库必须按目标平台的头文件和类型定义核对，不能只看 Dart 侧声明。

调用动态库时还要处理所有权。每个跨边界指针都要明确谁分配、谁释放、长度是多少。C 字符串以 NUL 结束，Dart 字符串可能包含 NUL，传文本时用指针加长度更安全。

临时内存可以用 `Arena` 统一释放，长期存在的 Dart 回调用 `NativeCallable`，并保证原生代码只在回调存活期间调用。FFI 错误可能直接终止进程，`try/catch` 无法捕获段错误，所以签名、结构体布局和释放路径需要单独的单元测试。

`dart:ffi` 只支持原生目标，浏览器不能用它加载 `.so`、`.dylib` 或 `.dll`。

需要跨平台封装时，公开一个纯 Dart 接口，原生实现放在 `io` 适配文件里，Web 实现改用 JS interop 或 WebAssembly，入口通过条件导入选择。

## build hooks 与代码资产

手写 FFI 需要自己找动态库路径，并让打包工具把库放进应用。Build hooks 让包在构建阶段运行 `hook/build.dart`，由构建系统调用编译器并登记代码资产（Code Asset）。

Dart 代码通过 `@Native(assetId: ...)` 引用资产，构建系统负责把它放进应用或测试产物。

![原生资产构建链路](assets/ch21-native-assets.png)

图 21-2 build hook 调用编译器生成动态库，Dart 通过 `@Native(assetId: ...)` 找到资产。

下面是完整的原生资产示例，工程位于 [native_hooks](../../apps/dart_examples/platform/native_hooks)。它需要 Dart 3.14.1 和 `clang`，目前只处理 macOS 与 Linux，Windows 会明确抛出 `UnsupportedError`。

上面的工程通过 `pubspec.yaml` 声明 hooks 和代码资产依赖：

```yaml
name: native_hooks_example
description: 用 build hook 编译并打包一个小型 C 代码资产。
version: 1.0.0
publish_to: none

environment:
  sdk: ^3.14.0

dependencies:
  code_assets: ^2.2.0
  hooks: ^2.0.0

dev_dependencies:
  lints: ^6.0.0
  test: ^1.26.0
```

上面这份配置解析并安装构建依赖。C 源码导出 `addI32`：

```c
#include <stdint.h>

int32_t addI32(int32_t left, int32_t right) {
  return left + right;
}
```

上面这段 C 代码接收两个 32 位整数并返回它们的和。Dart 侧通过代码资产 ID 绑定函数：

```dart
import 'dart:ffi';

@Native<Int32 Function(Int32, Int32)>(
  assetId: 'package:native_hooks_example/src/add.dart',
)
external int addI32(int left, int right);
```

上面的外部声明把 `addI32` 绑定到指定资产 ID。构建钩子编译 C 源码并登记资产：

```dart
import 'dart:io';

import 'package:code_assets/code_assets.dart';
import 'package:hooks/hooks.dart';

void main(List<String> args) async {
  await build(args, (input, output) async {
    if (!input.config.buildCodeAssets) return;

    final targetOS = input.config.code.targetOS;
    final extension = switch (targetOS) {
      OS.macOS => 'dylib',
      OS.linux => 'so',
      _ => null,
    };
    if (extension == null) {
      throw UnsupportedError('本示例只验证 macOS 和 Linux：${targetOS.name}');
    }

    final source = input.packageRoot.resolve('src/add.c').toFilePath();
    final library = input.outputDirectory.resolve('libadd.$extension');
    final linkerFlag = targetOS == OS.macOS ? '-dynamiclib' : '-shared';
    final result = await Process.run('clang', [
      linkerFlag,
      '-fPIC',
      '-o',
      library.toFilePath(),
      source,
    ]);
    if (result.exitCode != 0) {
      throw StateError('C 编译失败：${result.stderr}');
    }

    output.dependencies.add(input.packageRoot.resolve('src/add.c'));
    output.assets.code.add(
      CodeAsset(
        package: input.packageName,
        name: 'src/add.dart',
        file: library,
        linkMode: DynamicLoadingBundled(),
      ),
    );
  });
}
```

测试文件调用 `addI32(14, 28)` 并断言结果是 42。运行前进入工程目录：

```bash
cd apps/dart_examples/platform/native_hooks
dart pub get
dart analyze
dart test
```

`dart analyze` 输出：

```text
Analyzing native_hooks...
No issues found!
```

`dart test` 输出：

```text
Running build hooks...
+1: All tests passed!
```

构建系统发现 `hook/build.dart` 后先运行钩子。钩子读取目标操作系统，为 `src/add.c` 选择 `clang` 参数，把编译结果写到输出目录，再登记成 `CodeAsset`，名称是 `src/add.dart`。

Dart 侧 `@Native` 的 `assetId` 由包名和资产名组成，运行时通过这个 ID 找到打包后的动态库。

`output.dependencies.add(...)` 把 C 源文件登记为依赖，源文件变化后构建系统才知道要重新运行钩子。编译失败时保留编译器、目标和 stderr，排查会快得多。

`linkMode: DynamicLoadingBundled()` 表示动态库随产物打包；其他链接模式用于不同的系统库加载方式，需要按官方 hook 文档和平台要求选择。

在真实 Flutter 应用中，hook 由 Flutter 构建流程调用，生成的库会随应用打包。运行 `dart test` 也可以触发 hook，但测试通过只说明当前平台和当前工具链的 C 编译与调用通过，不代表 Android、iOS、Windows 或 Web 都已支持。

发布前要在每个目标平台重新运行构建和平台测试。

## JavaScript interop

Web 目标使用 `dart:js_interop` 描述 JavaScript API。`@JS` 外部声明不会生成 Dart 实现，它告诉编译器把这个名字绑定到 JavaScript 的成员。

字符串、数字和 JS 对象之间有显式的转换扩展，调用边界会比较清楚。

完整代码：[ch21_js_interop.dart](../../apps/dart_examples/example/ch21_js_interop.dart)

```dart
import 'dart:js_interop';

@JS('console.log')
external void log(JSAny? value);

void main() {
  log('Hello from Dart JS interop'.toJS);
}
```

上面这段代码把 `console.log` 绑定成 `log`，在示例包根目录执行：

```bash
mkdir -p /tmp/ch21_verify
dart compile js example/ch21_js_interop.dart -o /tmp/ch21_verify/ch21_js_interop.js
node /tmp/ch21_verify/ch21_js_interop.js
```

Node 26.15.1 执行输出：

```text
Hello from Dart JS interop
```

`@JS('console.log')` 把 `log` 绑定到浏览器的 `console.log`。Dart 字符串通过 `.toJS` 转成 `JSString`，函数的参数类型写 `JSAny?`，表示它可以接收任意 JavaScript 值。

`dart compile js` 成功生成 JavaScript，Node 能执行 `console.log`，所以输出已验证。

这里用 Node 运行 JavaScript 产物。DOM、`window`、`document` 和浏览器事件循环需要在浏览器中测试。

真实浏览器代码通常配合 `package:web`，它提供带静态类型的 DOM 接口。需要把 Dart 列表、Map、Promise 和 JS 数组互转时，使用 `dart:js_interop` 提供的转换扩展，不要假设两边对象布局相同。

## WebAssembly

`dart compile wasm` 把 Dart 编译成 WebAssembly 模块，并生成一段 JavaScript 加载脚本。Wasm 目标不能导入 `dart:io` 和 `dart:ffi`，浏览器 API 仍然通过 JS interop 访问。

Wasm 运行时对垃圾回收、JS interop 和加载器有版本要求，发布前要在目标浏览器验证。

完整代码：[ch21_wasm.dart](../../apps/dart_examples/example/ch21_wasm.dart)

```dart
int sumSquares(int limit) {
  var total = 0;
  for (var value = 1; value <= limit; value++) {
    total += value * value;
  }
  return total;
}

void main() {
  print('Wasm 计算结果: ${sumSquares(100)}');
}
```

上面这段 Dart 代码没有导入平台库，可以直接编译为 Wasm。编译命令：

```bash
mkdir -p /tmp/ch21_verify
dart compile wasm example/ch21_wasm.dart -o /tmp/ch21_verify/ch21_wasm.wasm
```

`dart compile wasm` 会在目标旁边生成 `ch21_wasm.mjs` 加载脚本。用 Node 加载模块并调用 `invokeMain()`：

```bash
node --input-type=module -e "import fs from 'node:fs'; import {compile} from '/tmp/ch21_verify/ch21_wasm.mjs'; const bytes=fs.readFileSync('/tmp/ch21_verify/ch21_wasm.wasm'); const app=await compile(bytes); const instance=await app.instantiate(); instance.invokeMain();"
```

输出：

```text
Wasm 计算结果: 338350
```

`sumSquares(100)` 的数学结果是 1 到 100 的平方和，等于 338350。示例没有导入平台库，因此可以编译成 Wasm，并在 Node 中实例化执行。

Node 可以完成模块生成、实例化和 `main()` 运行；浏览器网页加载和 DOM 调用需要在浏览器中测试。浏览器加载时使用 `compileStreaming(fetch('ch21_wasm.wasm'))` 和生成的 `.mjs`，并确保服务器返回正确的 `application/wasm` 类型。

## 平台桥接工具和选择表

Flutter 调用 Android JVM 或 iOS 原生 API 时，常用 JNIgen 和 Pigeon。JNIgen 读取 Java 或 Kotlin 类，生成 Dart 绑定代码，适合直接访问 Android 的 JNI API。

Pigeon 读取 Dart 接口定义，为 Dart、Kotlin、Java、Swift 和 Objective-C 生成类型安全的消息代码，适合自定义 Flutter 平台通道。

Pigeon 的接口定义大致如下。生成和编译这些接口需要 Flutter SDK 以及 Android、iOS 工程：

```dart
import 'package:pigeon/pigeon.dart';

@HostApi()
abstract class CounterHostApi {
  int increment(int value);
}
```

在具备 Flutter 和对应平台工具链的工程中，先添加 `pigeon` 开发依赖，再运行 `dart run pigeon --input pigeons/counter.dart` 生成平台代码，最后写平台测试验证 `increment(0)` 返回 1。

JNIgen 通常先配置 `jnigen.yaml`，再用 `dart run jnigen --config jnigen.yaml` 生成绑定；生成绑定需要 Android 工具链。

平台能力可以按目标选择：

| 目标 | 推荐方式 | 限制 |
| --- | --- | --- |
| 原生调用 C 动态库 | `dart:ffi`、build hooks | Web 不可用，需管理内存和 ABI |
| 构建阶段编译原生源码 | `hook/build.dart`、`CodeAsset` | 需要目标平台编译器 |
| 浏览器调用 DOM | `dart:js_interop`、`package:web` | 只在 Web 目标使用 |
| 复用 C、Rust 算法到 Web | WebAssembly | 受浏览器 GC 和加载器能力限制 |
| Android 调用 JVM | JNIgen | 需要 Android 工具链和 JNI 配置 |
| Flutter 调用原生平台 | Pigeon、平台通道 | 需要 Flutter 和对应平台工程 |

选择互操作方式时先确定运行目标，再确定调用方向。纯 Dart 代码能解决的任务不要跨边界；一旦跨边界，就把类型转换、错误映射和内存释放写在适配层，并用真实平台测试覆盖。

走到这里，你已经能区分注解、FFI、build hooks、JS interop 和 Wasm 的职责，也知道哪些示例可以直接运行，哪些必须安装对应工具链后再验证。下一章把这些 Dart 能力带进一个最小 Flutter 应用。

## 参考资料

- [Dart FFI](https://dart.dev/language/ffi)
- [Dart build hooks](https://dart.dev/tools/hooks)
- [Dart 代码资产](https://dart.dev/tools/hooks#code-assets)
- [Dart JS interop](https://dart.dev/interop/js-interop)
- [Dart WebAssembly](https://dart.dev/web/wasm)
- [Pigeon](https://pub.dev/packages/pigeon)
- [JNIgen](https://pub.dev/packages/jnigen)
