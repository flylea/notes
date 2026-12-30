# 21 FFI、互操作与注解

前端代码通过浏览器 API、WebAssembly 和 Node 原生扩展接触外部能力。Dart 的边界更宽：原生平台可以用 FFI 直接调用 C，编译到 JavaScript 时可以用 `dart:js_interop` 调浏览器 API，编译到 WebAssembly 时则运行在 Wasm 宿主里。

这一章先看注解和 build hooks，再分别看 FFI、JavaScript interop、WebAssembly 和平台选择。每个方案都先问清运行平台，再决定 API。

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

`@ApiNote(...)` 把元数据附加到类上，注解类本身是普通 Dart 类，构造参数必须是常量。运行时没有自动读取 `@ApiNote` 的反射机制，代码里直接构造 `ApiNote` 并打印 text，和注解被工具处理是两件事。

TypeScript 装饰器在类定义时执行函数，能改写类或注入行为；Dart 注解只是静态元数据，需要构建脚本、生成器或框架在编译期读取。比如 `json_serializable`、路由生成或测试框架会扫描注解并生成代码。写自定义注解时，先确认有工具消费它；只加注解不会自动产生序列化、界面或校验逻辑。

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

`DynamicLibrary.process()` 打开当前进程的符号表，`lookupFunction` 把 C 的 `getpid` 签名映射成 Dart 函数类型。`sizeOf<IntPtr>()` 和 `sizeOf<Int32>()` 在编译期确定 C 类型大小。指针宽度取决于 32 位还是 64 位平台，示例输出是 64 位结果，换架构会变化。

TypeScript 和浏览器 JavaScript 没有直接调用任意 C 函数的通道；Node.js 要走 N-API/native addon，浏览器要走 WASM 或平台插件。Dart FFI 只在原生平台可用，编译到 JavaScript 或 WebAssembly 后 `dart:ffi` 不可用。调用前必须确认动态库路径、符号名和 ABI，平台不支持时做能力检测并切换到纯 Dart 或平台通道。

## build hooks 与代码资产

![Build hook 与代码资产](assets/ch21-native-assets.png)

图 21-2 build hook 把 C 源码编译、声明成 CodeAsset，再交给 Dart 代码调用。

原生 C 代码不必在运行时才加载。示例包的构建钩子位于 [hook/build.dart](../../apps/dart_examples/platform/native_hooks/hook/build.dart)，C 源码在 [src/add.c](../../apps/dart_examples/platform/native_hooks/src/add.c)，测试在 [test/native_add_test.dart](../../apps/dart_examples/platform/native_hooks/test/native_add_test.dart)。

构建钩子在 `dart test` 或打包前运行，调用 `clang` 把 C 源码编译成动态库，再通过 `CodeAsset` 交给 Dart 代码引用。这套机制对应 Node 的 `node-gyp` 或 prebuild 原生模块：把编译步骤放进构建流程，而不是让开发者手工复制 `.dylib`/`.so`。运行条件需要 Dart 3.14.1、`clang` 和 macOS/Linux；执行目录里的 `dart pub get --offline`、`dart analyze`、`dart test`，检查钩子能编译 C 并通过测试。Windows 或没有 `clang` 的环境会停在构建阶段，先修工具链再继续。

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

```bash
dart compile js example/ch21-js-interop.dart -o /tmp/ch21_verify/ch21_js_interop.js
node /tmp/ch21_verify/ch21_js_interop.js
```

运行结果：

```text
Hello from Dart JS interop
```

`@JS('console.log')` 把 Dart 的 `log` 绑定到 JavaScript 的 `console.log`，`external` 表示实现由外部提供，`JSAny?` 是 JS 值的类型，`.toJS` 把 Dart 字符串转成 JS 字符串。编译到 JS 后，`node` 能直接执行输出；浏览器环境里同样可以调用 `document`、`window` 等 API，但要有真实浏览器和页面。

TypeScript 用 `declare function` 或 `lib.dom.d.ts` 描述外部 JavaScript，编译后调用原函数；Dart 用 `dart:js_interop` 和 `@JS` 做同类绑定。区别是 Dart 的类型系统只检查绑定声明，运行时不做额外 ABI 检查，名字写错、浏览器没加载对应 API 或参数类型不匹配仍可能失败。把互操作封装在少数适配文件里，业务代码只依赖 Dart 接口。

## 编译到 WebAssembly

完整示例：[ch21-wasm.dart](../../apps/dart_examples/example/ch21-wasm.dart)。源码如下：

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

`sumSquares` 用循环计算 1 到 `limit` 的平方和，`main` 打印 100 以内的结果。

编译命令：

```bash
dart compile wasm example/ch21-wasm.dart -o /tmp/ch21_verify/ch21_wasm.wasm
```

编译会同时生成 `.wasm` 和 JS 初始化文件 `.mjs`。它不能在 Dart VM 里直接 `dart run`，也不再是单文件脚本，需要 WebAssembly 宿主加载模块并调用入口。在支持相应 WebAssembly 特性的 JavaScript 宿主中运行后，程序会打印 `Wasm 计算结果：338350`。检查行为时看计算结果的类型和数值，不要把 `.wasm` 文件当成可以直接双击运行的可执行程序。

前端用 C/C++、Rust 编译到 WebAssembly 时，通常也要写 JS glue 加载内存、导入函数和调用入口；Dart 的 dart2wasm 同样生成 `.wasm` 和 `.mjs`。选择目标时比较体积、启动时间、浏览器支持和可用的库：纯 Dart 代码编译到 JS 兼容性最好，WASM 对数值计算和特定库更合适，FFI 和 `dart:io` 在 Web 上都不可用。

## 选择 FFI、js_interop 还是纯 Dart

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

`nativeTypeFor` 把 C 类型映射成 FFI 类型，`platformDecision` 按运行平台和是否依赖原生能力给建议：浏览器需要原生能力时用 `dart:js_interop` 调浏览器 API，或用 WebAssembly；原生平台需要调用 C 时用 FFI，并隔离动态库加载；不需要原生能力时保持纯 Dart，减少平台分支。

工程上先看平台矩阵再选方案。一个同时发布 Flutter 移动端、桌面端和 Web 的应用，不能把 FFI 当公共实现；通常把能力抽成 Dart 接口，移动端/桌面端用 FFI 或平台通道实现，Web 用 `dart:js_interop` 实现，调用方只依赖接口。注解和代码生成可以帮忙注册实现，但运行时仍要检查平台能力，缺失时给出明确错误或功能降级。

## 你现在能做什么

- 区分 Dart 注解与 TypeScript 装饰器，知道注解需要工具消费。
- 用 `dart:ffi` 调用原生 C 函数，并识别平台和符号限制。
- 理解 build hooks 在构建期编译原生代码并生成代码资产。
- 用 `dart:js_interop` 绑定 JavaScript API，编译到 JS 后运行。
- 把 Dart 代码编译到 WebAssembly，并说清宿主加载要求。
- 根据浏览器、原生平台和依赖能力选择纯 Dart、FFI 或 js_interop。

## 参考资料

- [Dart 官方文档：FFI](https://dart.dev/guides/libraries/c-interop)
- [Dart 官方文档：JavaScript interop](https://dart.dev/interop/js-interop)
- [Dart 官方文档：WebAssembly](https://dart.dev/web/wasm)
- [Dart 官方文档：构建钩子](https://dart.dev/tools/hooks)
- [Dart 官方文档：代码资产](https://dart.dev/tools/hooks#code-assets)
