# 21 FFI、互操作与注解

前端代码通过浏览器 API、WebAssembly 和 Node 原生扩展接触外部能力。Dart 的边界更宽：原生平台可以用 FFI 直接调用 C，编译到 JavaScript 时可以用 `dart:js_interop` 调浏览器 API，编译到 WebAssembly 时则运行在 Wasm 宿主里。

每跨过一层边界，类型、内存管理和运行环境都会改变。业务代码仍然应该只依赖纯 Dart 接口，把平台相关代码关在独立的适配文件里。

这一章先看注解和 build hooks，再看 FFI、JavaScript interop、WebAssembly 与平台桥接工具。每个方案都先问清运行平台，再决定 API。示例基线是 Dart 3.14.1：FFI 可以直接运行，JS interop 和 Wasm 需要先编译，本章的 build hooks 示例需要 `clang` 和 macOS/Linux，Flutter 平台桥接需要额外的 SDK 与工具链。

![互操作边界](assets/ch21-interop.png)

图 21-1 不同目标平台的互操作入口不同，Web 不能直接使用原生 FFI。

## 注解是给工具读取的元数据

完整示例：[ch21-annotations.dart](../../apps/dart_examples/example/ch21-annotations.dart)

```dart
class ApiNote {
  const ApiNote(this.text);

  final String text;
}

@ApiNote('注解是给工具读取的静态信息')
class NativeBridge {
  static const int pointerBytes = 8;
}

void main() {
  const note = ApiNote('注解随代码编译，但不会自动生成界面');
  print(note.text);
  print(NativeBridge.pointerBytes);
}
```

运行结果：

```text
注解随代码编译，但不会自动生成界面
8
```

注解写在类、函数、字段或参数上方，用 `@` 加注解名表示。`@ApiNote(...)` 把一条元数据附加到 `NativeBridge` 上。注解类本身是普通 Dart 类，构造函数必须是 `const`，里面的字段用 `final`，这样注解参数才能作为编译期常量保存。

运行这段代码不会自动触发任何“注解逻辑”。程序里的 `ApiNote` 是直接构造的对象，和注解挂在哪个类上没有关系。Dart 运行时没有自动扫描注解的反射机制，读取类上的注解需要构建脚本、代码生成器或测试框架在构建阶段处理。常见的 `@override`、`@deprecated`、`@pragma` 由分析器或编译器消费；`json_serializable` 一类代码生成器会扫描标记并生成序列化代码。

TypeScript 装饰器在类定义时执行函数，可以改写类、包装方法或注入依赖。Dart 注解只是静态信息，本身不执行代码。写自定义注解前先确认有工具消费它，只有注解没有读取方，序列化、校验和界面都不会自动出现。也不要在业务代码里依赖 `dart:mirrors` 扫描注解，AOT 和 Flutter 发布构建不支持完整的镜像反射。

## FFI 调用原生 C 函数

完整示例：[ch21-ffi.dart](../../apps/dart_examples/example/ch21-ffi.dart)。运行条件：macOS 或 Linux 的 Dart VM，使用系统 C 库中的 `getpid`；Windows 没有同名符号，需要换平台 API。

```dart
import 'dart:ffi';

typedef GetpidNative = Int32 Function();
typedef GetpidDart = int Function();

void main() {
  final library = DynamicLibrary.process();
  final getpid = library.lookupFunction<GetpidNative, GetpidDart>('getpid');

  print('PID 是正整数：${getpid() > 0}');
  print('指针宽度：${sizeOf<IntPtr>()}');
  print('Int32 大小：${sizeOf<Int32>()}');
}
```

在 Apple Silicon macOS 上运行结果：

```text
PID 是正整数：true
指针宽度：8
Int32 大小：4
```

FFI 是 Foreign Function Interface 的缩写，指 Dart 调用原生动态库中的 C 函数。`DynamicLibrary.process()` 打开当前进程的符号表，`lookupFunction` 把 C 的 `getpid` 签名映射成 Dart 函数类型。`GetpidNative` 描述 C 侧签名，`GetpidDart` 描述 Dart 侧签名，两者配对后才能调用。

`getpid()` 返回当前进程 ID。每次运行进程号都会变化，示例只判断它是正整数，不把具体数字写死。`sizeOf<IntPtr>()` 在 64 位平台返回 8，在 32 位平台返回 4；`sizeOf<Int32>()` 固定是 4 字节。C 的 `int`、`long` 和指针宽度受 ABI 影响，跨平台调用必须按目标平台的头文件和固定宽度类型核对，不能只凭 Dart 侧的直觉。

FFI 只适合复用已有的 C 库、读取系统 API 或封装平台能力，不适合拿来替代普通 Dart 函数。调用前要处理四类边界：

1. **符号和签名**：动态库路径、函数名、参数类型和返回类型必须一致。名字写错会在 `lookupFunction` 时失败，签名错了可能读到错误数据。
2. **内存所有权**：每个跨边界指针都要明确谁分配、谁释放、长度是多少。临时内存可以用 `Arena` 统一释放，长期存在的 Dart 回调要用 `NativeCallable`，并保证原生代码只在回调存活期间调用。
3. **字符串和缓冲区**：C 字符串以 NUL 结束，Dart 字符串可能包含 NUL，传文本时用指针加长度更安全。
4. **错误不可捕获**：FFI 调用写坏指针或结构体布局时，可能直接触发段错误，`try/catch` 接不住。签名、结构体布局和释放路径需要单独的单元测试。

TypeScript 和浏览器 JavaScript 没有直接调用任意 C 函数的通道；Node.js 要走 N-API 或原生扩展，浏览器要走 WebAssembly 或平台插件。Dart FFI 只在原生平台可用，编译到 JavaScript 或 WebAssembly 后 `dart:ffi` 不可用。真实项目要把 FFI 封装在适配层里，公开纯 Dart 接口，用条件导入选择原生或 Web 实现，调用方不直接接触指针。

## build hooks 与代码资产

手写 FFI 需要自己找动态库路径，并让打包工具把库放进应用。Build hooks 让包在构建阶段运行 `hook/build.dart`，由构建系统调用编译器并登记代码资产（Code Asset）。Dart 代码通过 `@Native(assetId: ...)` 引用资产，构建系统负责把它放进应用或测试产物。

![Build hook 与代码资产](assets/ch21-native-assets.png)

图 21-2 build hook 把 C 源码编译、声明成 CodeAsset，再交给 Dart 代码调用。

完整工程位于 [native_hooks](../../apps/dart_examples/platform/native_hooks)，需要 Dart 3.14.1、`clang` 和 macOS/Linux。Windows 目前会在钩子里抛出 `UnsupportedError`。工程通过 `pubspec.yaml` 声明 hooks 和代码资产依赖：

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

C 源码导出 `addI32`，接收两个 32 位整数并返回它们的和：

```c
#include <stdint.h>

int32_t addI32(int32_t left, int32_t right) {
  return left + right;
}
```

Dart 侧通过代码资产 ID 绑定函数，外部声明文件在 [lib/native_add.dart](../../apps/dart_examples/platform/native_hooks/lib/native_add.dart)：

```dart
import 'dart:ffi';

@Native<Int32 Function(Int32, Int32)>(
  assetId: 'package:native_hooks_example/src/add.dart',
)
external int addI32(int left, int right);
```

构建钩子在 [hook/build.dart](../../apps/dart_examples/platform/native_hooks/hook/build.dart)，编译步骤和资产登记都写在这个函数里：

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

构建系统发现 `hook/build.dart` 后先运行钩子。钩子读取目标操作系统，为 `src/add.c` 选择 `clang` 参数，把编译结果写到输出目录，再登记成 `CodeAsset`，名称是 `src/add.dart`。Dart 侧 `@Native` 的 `assetId` 由包名和资产名组成，两边必须一致，否则运行时找不到库。

`output.dependencies.add(...)` 把 C 源文件登记为依赖，源文件变化后构建系统才知道要重新运行钩子。编译失败时把编译器、目标和 `stderr` 写进异常，排查会快很多。`linkMode: DynamicLoadingBundled()` 表示动态库随产物打包，其他链接模式用于不同的系统库加载方式，需要按官方 hook 文档和平台要求选择。

测试文件在 [test/native_add_test.dart](../../apps/dart_examples/platform/native_hooks/test/native_add_test.dart)，调用 `addI32(14, 28)` 并断言结果是 42。进入工程目录执行：

```bash
cd apps/dart_examples/platform/native_hooks
dart pub get --offline
dart analyze
dart test
```

`dart analyze` 的结果：

```text
Analyzing native_hooks...
No issues found!
```

`dart test` 的结果：

```text
Running build hooks...
+1: All tests passed!
```

`dart test` 会触发钩子，把 C 源码编译成动态库并打包进测试产物。测试通过只说明当前平台和当前工具链的 C 编译与调用通过，不代表 Android、iOS、Windows 或 Web 都已支持。这套机制对应 Node 的 `node-gyp` 或 prebuild 原生模块：把编译步骤放进构建流程，而不是让开发者手工复制 `.dylib` 和 `.so`。发布前要在每个目标平台重新运行构建和平台测试。

## JavaScript interop 与浏览器 API

完整示例：[ch21-js-interop.dart](../../apps/dart_examples/example/ch21-js-interop.dart)。需要编译到 JavaScript，不能直接用 Dart VM 运行：

```dart
import 'dart:js_interop';

@JS('console.log')
external void log(JSAny? value);

void main() {
  log('Hello from Dart JS interop'.toJS);
}
```

在示例包根目录执行：

```bash
mkdir -p /tmp/ch21_verify
dart compile js example/ch21-js-interop.dart -o /tmp/ch21_verify/ch21_js_interop.js
node /tmp/ch21_verify/ch21_js_interop.js
```

运行结果：

```text
Hello from Dart JS interop
```

`@JS('console.log')` 把 Dart 的 `log` 绑定到 JavaScript 的 `console.log`。`external` 表示实现由外部提供，Dart 不生成函数体；`JSAny?` 是 JS 值的类型，可以接收任意 JavaScript 值；`.toJS` 把 Dart 字符串转成 JS 字符串。编译到 JavaScript 后，`node` 能直接执行输出，因为 Node 提供 `console`。

这里用 Node 运行 JavaScript 产物。DOM、`window`、`document` 和浏览器事件循环需要真实浏览器和页面。真实浏览器代码通常配合 `package:web`，它提供带静态类型的 DOM 接口；需要把 Dart 列表、Map、Promise 和 JS 数组互转时，使用 `dart:js_interop` 提供的转换扩展，不要假设两边对象布局相同。

TypeScript 用 `declare function` 或 `lib.dom.d.ts` 描述外部 JavaScript，编译后直接调用原函数；Dart 用 `dart:js_interop` 和 `@JS` 做同类绑定。Dart 的类型系统只检查绑定声明，运行时不做额外 ABI 检查，名字写错、浏览器没有加载对应 API 或参数类型不匹配，仍可能在运行时失败。把互操作封装在少数适配文件里，业务代码只依赖 Dart 接口，是比到处写 `@JS` 更稳的做法。

## 编译到 WebAssembly

完整示例：[ch21-wasm.dart](../../apps/dart_examples/example/ch21-wasm.dart)

```dart
int sumSquares(int limit) {
  var total = 0;
  for (var value = 1; value <= limit; value++) {
    total += value * value;
  }
  return total;
}

void main() {
  print('Wasm 计算结果：${sumSquares(100)}');
}
```

`sumSquares` 用循环计算 1 到 `limit` 的平方和，`main` 打印 100 以内的结果。编译命令：

```bash
mkdir -p /tmp/ch21_verify
dart compile wasm example/ch21-wasm.dart -o /tmp/ch21_verify/ch21_wasm.wasm
```

编译会同时生成 `.wasm` 目标和 JavaScript 初始化文件 `.mjs`。它不能在 Dart VM 里直接 `dart run`，也不再是单文件脚本，需要 WebAssembly 宿主加载模块并调用入口。用 Node 实例化并调用 `main`：

```bash
node --input-type=module -e "import fs from 'node:fs'; import {compile} from '/tmp/ch21_verify/ch21_wasm.mjs'; const bytes=fs.readFileSync('/tmp/ch21_verify/ch21_wasm.wasm'); const app=await compile(bytes); const instance=await app.instantiate(); instance.invokeMain();"
```

运行结果：

```text
Wasm 计算结果：338350
```

`sumSquares(100)` 的数学结果是 1 到 100 的平方和，等于 338350。示例没有导入平台库，因此可以编译成 Wasm 并在 Node 中实例化执行。浏览器加载时使用生成的 `.mjs`，再通过 `compileStreaming(fetch('ch21_wasm.wasm'))` 一类接口取模块；服务器要返回 `application/wasm` 类型，页面本身不需要 Dart 运行时。

Wasm 目标不能导入 `dart:io` 和 `dart:ffi`，浏览器 API 仍然通过 `dart:js_interop` 访问。Wasm 运行时对垃圾回收、JS interop 和加载器有版本要求，发布前要在目标浏览器验证。前端用 C/C++、Rust 编译到 WebAssembly 时，通常也要写 JS glue 加载内存、导入函数和调用入口；Dart 的 dart2wasm 同样生成 `.wasm` 和 `.mjs`，只是加载脚本由编译器生成。

选择目标时比较体积、启动时间、浏览器支持和可用的库。纯 Dart 代码编译到 JS 兼容性最好，Wasm 对数值计算和特定库更合适；`dart:io`、`dart:ffi` 在 Web 上都不可用，依赖这些库的代码不能直接搬过去。

## 平台桥接工具和选择表

Flutter 调用 Android JVM 或 iOS 原生 API 时，常用 JNIgen 和 Pigeon。它们和 FFI 的定位不同：FFI 面向 C 动态库，JNIgen 面向 Android 的 Java/Kotlin 类，Pigeon 面向跨 Dart、Kotlin、Java、Swift 和 Objective-C 的类型安全消息通道。

JNIgen 读取 Java 或 Kotlin 类，生成 Dart 绑定代码，适合直接访问 Android 的 JNI API。使用前通常要准备 `jnigen.yaml`，在有 Android 工具链的工程里运行 `dart run jnigen --config jnigen.yaml` 生成绑定，再在 Android 工程里验证。

Pigeon 从 Dart 接口定义出发。比如声明一个带 `@HostApi()` 的抽象类 `CounterHostApi`，里面写 `int increment(int value)`；然后在具备 Flutter、Android 或 iOS 工程的环境里添加 `pigeon` 开发依赖，运行 `dart run pigeon --input pigeons/counter.dart` 生成平台代码，最后写平台测试验证 `increment(0)` 返回 1。

这两套工具都需要 Flutter 和对应平台工具链。当前环境没有安装 Flutter SDK，示例只说明接口写法和应检查的行为，不提供生成代码的输出。

平台能力可以按目标选择：

| 目标 | 推荐方式 | 限制 |
| --- | --- | --- |
| 原生调用 C 动态库 | `dart:ffi`、build hooks | Web 不可用，需管理内存和 ABI |
| 构建阶段编译原生源码 | `hook/build.dart`、`CodeAsset` | 需要目标平台编译器 |
| 浏览器调用 DOM | `dart:js_interop`、`package:web` | 只在 Web 目标使用 |
| 复用 C、Rust 算法到 Web | WebAssembly | 受浏览器 GC 和加载器能力限制 |
| Android 调用 JVM | JNIgen | 需要 Android 工具链和 JNI 配置 |
| Flutter 调用原生平台 | Pigeon、平台通道 | 需要 Flutter 和对应平台工程 |

完整示例：[ch21-platform.dart](../../apps/dart_examples/example/ch21-platform.dart)

```dart
String nativeTypeFor(String type) => switch (type) {
  'int32' => 'Int32',
  'uint64' => 'Uint64',
  'double' => 'Double',
  'char*' => 'Pointer<Uint8>',
  _ => throw ArgumentError('未知 C 类型：$type'),
};

String platformDecision({required bool browser, required bool needsNative}) {
  if (browser && needsNative) {
    return '使用 js_interop 或 WebAssembly，FFI 不可用';
  }
  if (needsNative) return '使用 FFI，并隔离平台加载';
  return '优先保持纯 Dart';
}

void main() {
  print(nativeTypeFor('uint64'));
  print(platformDecision(browser: true, needsNative: true));
  print(platformDecision(browser: false, needsNative: true));
  print(platformDecision(browser: true, needsNative: false));
}
```

运行结果：

```text
Uint64
使用 js_interop 或 WebAssembly，FFI 不可用
使用 FFI，并隔离平台加载
优先保持纯 Dart
```

`nativeTypeFor` 把 C 类型映射成 FFI 类型，`platformDecision` 按运行平台和是否依赖原生能力给建议：浏览器需要原生能力时用 `dart:js_interop` 或 WebAssembly；原生平台需要调用 C 时用 FFI，并隔离动态库加载；不需要原生能力时保持纯 Dart，减少平台分支。这两个函数不启动浏览器也不加载动态库，可以直接在单元测试里覆盖。

工程上先看平台矩阵再选方案。一个同时发布 Flutter 移动端、桌面端和 Web 的应用，不能把 FFI 当公共实现。通常把能力抽成 Dart 接口，移动端和桌面端用 FFI 或平台通道实现，Web 用 `dart:js_interop` 实现，调用方只依赖接口。注解和代码生成可以帮忙注册实现，但运行时仍要检查平台能力，缺失时给出明确错误或功能降级。纯 Dart 能解决的任务不要跨边界；一旦跨边界，就把类型转换、错误映射和内存释放写在适配层，并用真实平台测试覆盖。

## 你现在能做什么

- 区分 Dart 注解与 TypeScript 装饰器，知道注解需要工具消费。
- 用 `dart:ffi` 调用原生 C 函数，识别签名、ABI、内存和平台限制。
- 理解 build hooks 在构建期编译原生代码并生成代码资产。
- 用 `dart:js_interop` 绑定 JavaScript API，编译到 JS 后运行。
- 把 Dart 代码编译到 WebAssembly，并说清宿主加载要求。
- 根据浏览器、原生平台和依赖能力选择纯 Dart、FFI、js_interop、Wasm 或平台通道。

## 参考资料

- [Dart 官方文档：FFI](https://dart.dev/guides/libraries/c-interop)
- [Dart 官方文档：JavaScript interop](https://dart.dev/interop/js-interop)
- [Dart 官方文档：WebAssembly](https://dart.dev/web/wasm)
- [Dart 官方文档：构建钩子](https://dart.dev/tools/hooks)
- [Dart 官方文档：代码资产](https://dart.dev/tools/hooks#code-assets)
- [Pigeon](https://pub.dev/packages/pigeon)
- [JNIgen](https://pub.dev/packages/jnigen)
