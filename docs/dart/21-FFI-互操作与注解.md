# 21 FFI、互操作与注解

> 前置：[20 类型系统深入](20-类型系统深入.md) ｜ 下一章：[22 从 Dart 到 Flutter](22-从Dart到Flutter.md) ｜ 代码：`docs/dart/examples/ch21`

## 什么时候需要跨出 Dart

绝大多数业务用 Dart 就能写完。但下面这些情况必须调用外部代码：

- 已有 C/C++ 库，不想重写。
- 需要系统级能力，Dart 标准库没覆盖。
- Android 侧已有 Java/Kotlin SDK。
- Web 端要调用浏览器 API。

这一章只讲边界和选型，不写完整原生工程。真正落地时，优先找成熟插件。

![Dart 与外部世界的边界](assets/images/ch21-interop.png)

图 21-1 四种互操作通道（自绘）

## dart:ffi

FFI（Foreign Function Interface）让 Dart 直接调用动态库里的 C 函数。

```dart
// Dart 3.14
import 'dart:ffi';
import 'dart:io';

typedef NativeAdd = Int32 Function(Int32 a, Int32 b);
typedef DartAdd = int Function(int a, int b);

void main() {
  final library = DynamicLibrary.open('libmath.dylib');
  final add = library
      .lookupFunction<NativeAdd, DartAdd>('add');
  print(add(1, 2));
}
```

三个关键点：

- `DynamicLibrary.open` 加载动态库，路径因平台而异。
- `lookupFunction` 按符号名找函数。
- `NativeAdd` 描述 C 签名，`DartAdd` 描述 Dart 侧签名。

### 内存与字符串

C 的字符串是 `char*`，Dart 的 `String` 是 UTF-16。跨边界要手动分配和释放：

```dart
// Dart 3.14，依赖 package:ffi
import 'package:ffi/ffi.dart';

final pointer = 'hello'.toNativeUtf8();
try {
  print(pointer.cast<Utf8>().toDartString());
} finally {
  malloc.free(pointer);
}
```

忘记 `free` 就是内存泄漏。FFI 代码必须成对检查分配与释放。

`malloc`、`free`、`toNativeUtf8` 都来自 `package:ffi`，不是 SDK 自带。`pubspec.yaml` 里要加 `ffi` 依赖，它提供的是分配辅助，不替代 `dart:ffi` 的类型系统。

## FFI 类型映射

C 的类型宽度依赖平台，Dart 侧必须用固定宽度的 `dart:ffi` 类型，不能凭感觉写 `int`。

| C 类型 | Dart 原生类型 | 说明 |
| --- | --- | --- |
| `int8_t` / `uint8_t` | `Int8` / `Uint8` | 固定 8 位 |
| `int16_t` / `uint16_t` | `Int16` / `Uint16` | 固定 16 位 |
| `int32_t` / `uint32_t` | `Int32` / `Uint32` | 固定 32 位 |
| `int64_t` / `uint64_t` | `Int64` / `Uint64` | 固定 64 位 |
| `float` / `double` | `Float` / `Double` | 浮点 |
| `size_t` | `Size` | 平台相关宽度 |
| `intptr_t` | `IntPtr` | 能装下指针的整数 |
| `bool` | `Bool` | C99 `_Bool` |
| `char*` | `Pointer<Utf8>` | UTF-8 字符串 |
| `void*` | `Pointer<Void>` | 无类型指针 |

`long` 是最容易踩的坑。它在 Windows 上是 32 位，在 64 位 Linux/macOS 上是 64 位。C 头文件里写 `long`，Dart 侧写 `Int64`，在 Windows 上就会读错。能用 `int32_t`/`int64_t` 就让 C 侧改，改不了就按平台分支。

`typedef` 要写两层：

```dart
// Dart 3.14
typedef NativeHash = Uint64 Function(Pointer<Utf8> input, Size length);
typedef DartHash = int Function(Pointer<Utf8> input, int length);
```

第一层描述 C 的调用签名，第二层描述 Dart 侧看到的函数类型。`lookupFunction` 需要两层，`@Native` 只需要前者。

## 内存所有权

FFI 分配的内存不归 Dart GC 管。每一条分配路径都要有明确的释放者。

```dart
// Dart 3.14，依赖 package:ffi
import 'package:ffi/ffi.dart';

final buffer = malloc.allocate<Uint8>(1024);
try {
  // 使用 buffer
} finally {
  malloc.free(buffer);
}
```

`calloc` 会把内存清零，`malloc` 不会。安全敏感的缓冲区用 `calloc`，避免把旧数据传给外部。

需要一次分配多块、统一释放时，用 `Arena`：

```dart
// Dart 3.14
import 'package:ffi/ffi.dart';

void useArena() {
  using((arena) {
    final name = 'dart'.toNativeUtf8(allocator: arena);
    final buffer = arena<Uint8>(64);
    // 作用域结束时统一释放
  });
}
```

`Arena` 适合短生命周期的批量分配。它不能替代长期对象的明确所有权：跨函数传递的指针，仍然要写清楚谁负责释放。

`NativeFinalizer` 可以在 Dart 对象被回收时释放原生内存，但回收时机不确定。它适合兜底，不适合依赖它及时释放文件句柄、锁这类资源。

检测泄漏的笨办法很有效：给每次分配编号，记录大小和调用栈，退出时打印未释放的编号。FFI 的 bug 往往不是逻辑错，而是漏了一次 `free`。

### ffigen

手写绑定容易错。`package:ffigen` 读 C 头文件，自动生成 Dart 绑定：

```yaml
dev_dependencies:
  ffigen: ^17.0.0

ffigen:
  name: NativeMath
  headers:
    entry-points:
      - native/math.h
```

```bash
dart run ffigen
```

生成的文件不要手改，重新生成会覆盖。

### 结构体与内存布局

真实 C API 很少只收发 `int`。更多时候要给 C 传结构体：

```c
typedef struct {
  int32_t x;
  double y;
} Point;
```

Dart 侧用 `Struct` 子类描述同一块内存：

```dart
// Dart 3.14，依赖 package:ffi
import 'dart:ffi';
import 'package:ffi/ffi.dart';

final class Point extends Struct {
  @Int32()
  external int x;

  @Double()
  external double y;
}

void main() {
  final pointer = malloc.allocate<Point>(sizeOf<Point>());
  pointer.ref.x = 3;
  pointer.ref.y = 4.5;
  print('${pointer.ref.x}, ${pointer.ref.y}');
  malloc.free(pointer);
}
```

三个细节：

- 字段必须写 `external`，编译器按注解生成访问器，不分配 Dart 对象。
- `sizeOf<Point>()` 是 C 的实际大小，包含对齐填充，不要自己按字段相加。
- 字段顺序和类型必须和 C 头文件完全一致，错一个就是读到垃圾值。

联合体用 `Union`，所有字段共享同一段内存：

```dart
// Dart 3.14
final class Number extends Union {
  @Int32()
  external int asInt;

  @Float()
  external double asFloat;
}
```

写 `asInt` 再读 `asFloat`，得到的是同一段字节的另一种解释。这是 C 的常见技巧，也是常见 bug 来源。

## 平台差异

动态库的名字和加载方式，每个平台都不一样：

| 平台 | 文件名 | 加载方式 |
| --- | --- | --- |
| Linux | `libfoo.so` | `DynamicLibrary.open('libfoo.so')` |
| Android | `libfoo.so` | 放在 `jniLibs` 或插件里，按 ABI 分包 |
| macOS | `libfoo.dylib` | `DynamicLibrary.open('libfoo.dylib')` |
| Windows | `foo.dll` | `DynamicLibrary.open('foo.dll')` |
| iOS | 静态库 | 符号链进主程序，用 `DynamicLibrary.process()` |

iOS 不允许随便加载动态库。通常把 C 代码编成静态库，链接进 App，再用 `DynamicLibrary.process()` 查符号：

```dart
// Dart 3.14
final library = DynamicLibrary.process();
final add = library.lookupFunction<NativeAdd, DartAdd>('add');
```

Android 要按 ABI 提供 `.so`：`arm64-v8a`、`armeabi-v7a`、`x86_64`。缺一个，对应设备上就加载失败。发布前用真机验证，模拟器的架构和手机不同。

C++ 函数需要 `extern "C"`，否则符号名会被 name mangling 改掉，`lookupFunction` 找不到。头文件里写成：

```c
#ifdef __cplusplus
extern "C" {
#endif

int32_t add(int32_t a, int32_t b);

#ifdef __cplusplus
}
#endif
```

跨平台代码用 `Platform.isAndroid`、`Platform.isIOS` 分支，或者条件导入拆文件。不要在一个函数里堆五个平台的 `if`，加载逻辑各写一个文件更清楚。

### 从 C 回调 Dart

有些 C 库需要回调通知结果，比如进度、事件、异步完成。Dart 用 `NativeCallable` 把 Dart 函数变成 C 函数指针：

```dart
// Dart 3.14
import 'dart:ffi';

typedef NativeProgress = Void Function(Int32 percent);
typedef DartProgress = void Function(int percent);

void main() {
  final callable = NativeCallable<NativeProgress>.listener((int percent) {
    print('进度 $percent%');
  });

  startLongTask(callable.nativeFunction);

  // 原生代码不再回调后才能关闭
  callable.close();
}

@Native<Void Function(Pointer<NativeFunction<NativeProgress>>)>(symbol: 'start_long_task')
external void startLongTask(Pointer<NativeFunction<NativeProgress>> callback);
```

两种模式，选错会崩：

| 模式 | 调用线程 | 时机 | 用途 |
| --- | --- | --- | --- |
| `NativeCallable.listener` | 任意线程 | 异步派发回创建它的 Isolate | C 库在工作线程回调 |
| `NativeCallable.isolateLocal` | 创建它的 Isolate | 同步执行 | 确定在同一线程回调 |

跨线程用 `isolateLocal` 会直接终止进程。C 库文档没写清线程模型时，一律用 `listener`。

`NativeCallable` 还有生命周期。它被 GC 回收时会自动关闭，之后 C 再调用就是野指针。所以对象要存成字段或全局变量，别写成临时变量。

## FFI 与线程

FFI 调用是同步的。C 函数跑多久，调用它的 Isolate 就阻塞多久。在 Flutter 主 Isolate 上调一个 500 毫秒的压缩函数，界面就卡 500 毫秒。

耗时调用放进 `Isolate.run`：

```dart
// Dart 3.14
import 'dart:ffi';
import 'dart:isolate';

Future<int> hashInBackground(String input) {
  return Isolate.run(() {
    final library = DynamicLibrary.open('libhash.so');
    final hash = library.lookupFunction<NativeHash, DartHash>('hash');
    final pointer = input.toNativeUtf8();
    try {
      return hash(pointer, input.length);
    } finally {
      malloc.free(pointer);
    }
  });
}
```

`DynamicLibrary` 和 `Pointer` 不能跨 Isolate 发送。工作 Isolate 要自己 `open`，自己分配、自己释放。父 Isolate 只传字符串、数字这类可发送的数据。

C 库自己开线程回调时，必须用 `NativeCallable.listener`。回调会被派发回创建 callable 的 Isolate，Dart 侧不需要加锁。

回调函数里不要让异常穿到 C：

```dart
// Dart 3.14
final callable = NativeCallable<NativeProgress>.listener((int percent) {
  try {
    onProgress(percent);
  } catch (error, stack) {
    report(error, stack); // 自己吞掉，别抛回 C
  }
});
```

Dart 异常穿过 C 栈是未定义行为，可能直接崩溃。回调里统一 `try/catch`，把错误记录或转成消息。

`close()` 之后 C 再回调就是野指针。关闭前先让 C 侧停止回调，或者用一个 `closed` 标志挡住迟到的调用。顺序错了，崩溃很难复现。

### 用 @Native 代替手写查找

前面用 `lookupFunction` 按符号名查函数。函数一多，这段样板代码很啰嗦。`@Native` 把签名直接写在 `external` 声明上：

```dart
// Dart 3.14
import 'dart:ffi';

@Native<Int32 Function(Int32, Int32)>(symbol: 'add')
external int add(int a, int b);
```

配合原生资产（native assets），编译时自动把 C 源码编进产物，不需要手动 `DynamicLibrary.open`，也不需要把 `.dylib` 塞进 App 包。

原生资产的构建入口从早期的 `native_assets_cli` 收敛到了 `hook/build.dart`。不同小版本的开关和 API 还在调整，动手前先看当前 SDK 的 release notes，不要照抄旧博客。

手写 `lookupFunction` 仍然有用：动态加载插件、按平台选择不同库、运行时才决定加载哪个 `.so`。

## JS interop

Web 端调用 JavaScript：

```dart
// Dart 3.14
import 'dart:js_interop';

@JS('console.log')
external void consoleLog(JSAny? value);

void main() {
  consoleLog('来自 Dart'.toJS);
}
```

`@JS` 指定全局对象或路径，`external` 声明由 JS 提供实现。只在 Web 编译目标下可用，移动端会编译失败。

### 条件导入隔离平台代码

同一份业务代码要同时编到 Web 和移动端时，把平台相关实现拆文件，用条件导入选：

```dart
// lib/platform/device_info.dart
export 'device_info_io.dart'
    if (dart.library.js_interop) 'device_info_web.dart';
```

调用方只 `import 'platform/device_info.dart';`，不关心背后是哪份实现。两份实现必须暴露相同的顶层 API，否则编译期才发现对不上。

反过来，如果只有一个函数用到 Web API，也可以用 `kIsWeb` 判断：

```dart
// Dart 3.14
import 'package:flutter/foundation.dart' show kIsWeb;

void track(String event) {
  if (kIsWeb) {
    webTrack(event);
  }
}
```

但 `kIsWeb` 只是运行时分支，`dart:js_interop` 的 import 依然会让移动端编译失败。真正的隔离还是要靠条件导入。

## JS 类型与转换

`dart:js_interop` 用一套静态类型描述 JS 值：

| Dart 类型 | 对应 JS |
| --- | --- |
| `JSAny?` | 任意 JS 值，包括 null/undefined |
| `JSString` | 字符串 |
| `JSNumber` | 数字 |
| `JSBoolean` | 布尔 |
| `JSArray<T>` | 数组 |
| `JSObject` | 普通对象 |
| `JSPromise<T>` | Promise |

转换靠扩展方法：

```dart
// Dart 3.14
import 'dart:js_interop';

void main() {
  final text = 'hello'.toJS;       // JSString
  final number = 42.toJS;          // JSNumber
  final list = <int>[1, 2].toJS;   // JSArray<JSNumber>

  print(text.toDart);
  print(number.toDart);
  print(list.toDart.map((item) => item.toDart));
}
```

`toJS` 和 `toDart` 不是免费转换。字符串、数组跨边界会复制或包装，热路径里不要反复来回转。

调用全局函数：

```dart
// Dart 3.14
@JS('JSON.stringify')
external String stringify(JSAny? value);
```

`@JS` 的路径可以是 `console.log`、`window.localStorage.getItem`。声明成 `external`，实现由 JS 提供，Dart 侧不写函数体。

绑定 JS 类用扩展类型：

```dart
// Dart 3.14
@JS('URL')
extension type JsUrl._(JSObject _) implements JSObject {
  external JsUrl(String url);
  external String get href;
}
```

运行时它就是一个 `JSObject`，没有包装开销；静态上有构造函数和 getter，写起来像 Dart 类。

`dart:js_interop_unsafe` 提供动态属性访问，比如 `getProperty<JSAny?>('name')`、`callMethod('focus')`。它绕过静态检查，只在类型确实无法描述时用。

JS 的 `null` 和 `undefined` 都落到 `JSAny?`。Dart 侧判断时要区分：`null` 是 Dart null，`undefined` 是一个特殊的 JS 值。跨边界传值时，先归一化。

## JNIgen 与 Pigeon

Android 侧有两类需求：

| 需求 | 工具 |
| --- | --- |
| 直接调 Java/Kotlin 类 | JNIgen |
| Flutter 与原生双向通信 | Pigeon |

JNIgen 生成 JNI 绑定，适合调用 Android SDK。Pigeon 生成类型安全的平台通道代码，适合插件开发。

Flutter 3.50 之后，两者都更稳定，但仍然是“最后手段”。能用现成插件就用插件。

### Pigeon 的实际用法

Pigeon 的核心价值是把“字符串方法名 + 手写编解码”换成生成代码。定义一份接口描述：

```dart
// pigeons/battery.dart
import 'package:pigeon/pigeon.dart';

class BatteryInfo {
  BatteryInfo({required this.level, required this.charging});
  final int level;
  final bool charging;
}

@HostApi()
abstract class BatteryApi {
  BatteryInfo readBattery();
}
```

执行生成命令：

```bash
dart run pigeon --input pigeons/battery.dart
```

它会同时产出 Dart、Kotlin、Swift 三侧代码。原生侧只需要实现抽象类里的方法，不用碰 `MethodChannel`，也不用记 channel 名。

支持的类型有限：基本类型、`String`、`List`、`Map`，以及用类描述的结构体。联合类型、泛型、回调嵌套都要拆平。

生成代码默认在平台主线程执行。原生侧做耗时操作时，用 Pigeon 的 `TaskQueue` 指定后台队列，别在主线程读文件或查数据库。

### 什么时候不用 Pigeon

- 只有一个方法、一次调用。手写 `MethodChannel` 更快，省一次代码生成。
- 需要流式事件。Pigeon 的 `EventChannel` 支持有限，复杂场景直接写 `EventChannel` 更清楚。
- 需要传二进制大块数据。走 `BasicMessageChannel` 或 FFI，Pigeon 的编码开销不划算。

## 注解

注解是给代码附带的元数据：

```dart
// Dart 3.14
class ApiField {
  const ApiField(this.name);
  final String name;
}

class User {
  const User({@ApiField('user_name') required this.name});

  @ApiField('user_name')
  final String name;
}
```

内置注解：

| 注解 | 作用 |
| --- | --- |
| `@override` | 标记重写，签名不对会报错 |
| `@deprecated` | 标记弃用，调用时给警告 |
| `@pragma` | 给编译器提示，如 `vm:entry-point` |
| `@visibleForTesting` | 提示只应在测试中使用 |

### 注解不能反射

Dart 移除了 `dart:mirrors`。注解本身不会在运行时生效，需要配合代码生成：

```dart
// Dart 3.14
@immutable
class Config {
  const Config({required this.apiBase});
  final String apiBase;
}
```

`json_serializable`、`freezed` 都是“注解 + 代码生成”的组合。生成器读取注解，写出额外代码。

### 代码生成的完整链路

自己写一个最小生成器，能看清这条链路：

1. 注解类继承 `package:meta` 的约束，标记可用位置。
2. 生成器继承 `Generator`，遍历带注解的元素。
3. `build_runner` 调用生成器，把结果写进 `*.g.dart`。
4. 源文件用 `part 'xxx.g.dart';` 把生成代码并进来。

```yaml
# pubspec.yaml
dev_dependencies:
  build_runner: any
  source_gen: any
```

```bash
dart run build_runner build --delete-conflicting-outputs
```

`--delete-conflicting-outputs` 用于清掉旧产物。生成文件不要手改，下次构建会覆盖；也不要提交冲突标记，CI 上会直接失败。

`freezed` 和 `json_serializable` 都遵循这套机制。区别只是它们读的注解更多、生成的代码更复杂。

注解本身仍然不参与运行时。没有生成器，`@JsonKey('user_name')` 只是一段没人读的元数据。

## 代码生成的工程习惯

生成器不是“跑一次就忘”的工具。日常开发用 watch：

```bash
dart run build_runner watch --delete-conflicting-outputs
```

改注解、改模型，生成文件自动更新。只在提交前跑一次 `build`，容易出现“代码改了、生成没跟上”的脏状态。

CI 上验证生成文件是否最新：

```bash
dart run build_runner build --delete-conflicting-outputs
git diff --exit-code
```

有 diff 就说明有人改了源文件没重新生成。把这一步放在 analyze 之前，失败信息更直接。

生成文件要不要提交，团队约定即可：

- 应用项目通常提交，拉代码就能跑，CI 也少一步。
- 库项目有的不提交，发布前再生成，避免 diff 噪音。

无论哪种，都不能手改。下一次生成会覆盖，手工修复会丢。

`part` / `part of` 把生成代码并进源文件的作用域。一个源文件对应一个 `.g.dart`，不要多个源文件共用一个 part，命名冲突会很难查。

生成代码也要 review。重点看三样：字段映射对不对、有没有把敏感默认值写死、序列化分支有没有漏。生成器只负责机械转换，不负责业务正确性。

## 边界设计

互操作代码应该集中在一层：

```text
lib/
  native/
    math_bindings.dart   // 生成的绑定
    math_service.dart    // 对业务暴露的 Dart API
  features/
    calculator/
      calculator_view_model.dart
```

业务层只依赖 `math_service.dart`，不直接碰 FFI 指针。这样换实现、写测试、处理平台差异都容易。

接口要小而稳定：只暴露业务需要的操作，不把 `Pointer`、`DynamicLibrary` 这类类型漏出去。边界越窄，换实现时改动越少。

这一层也方便做平台降级：没有原生库时返回纯 Dart 实现，测试也能直接替换。

## 互操作的输入校验

C 不会替你检查边界。Dart 侧传错一个长度，可能就是越界读。

每次调用前确认三件事：

1. 指针非空。C 返回的指针可能是 `nullptr`，解引用前判断 `address == 0`。
2. 长度正确。缓冲区大小、字符串字节数、数组元素个数，都要用 C 期望的单位。Dart 的 `String.length` 是 UTF-16 码元数，不是 UTF-8 字节数。
3. 数值范围。Dart 的 `int` 是 64 位，传给 `Int32` 前检查是否溢出。

```dart
// Dart 3.14
int toInt32(int value) {
  if (value < -2147483648 || value > 2147483647) {
    throw RangeError.range(value, -2147483648, 2147483647, 'value');
  }
  return value;
}
```

C API 通常用返回码表示错误，不抛异常。每个调用都要检查：

```dart
// Dart 3.14
final code = nativeInit(config);
if (code != 0) {
  throw NativeException('初始化失败，错误码 $code');
}
```

字符串还要注意嵌入的 `\u0000`。C 字符串以 NUL 结尾，Dart 字符串可以包含 NUL，转成 `char*` 后会被截断。需要传二进制或带 NUL 的文本，用指针加长度，不要用 `toNativeUtf8`。

所有权写进文档：谁分配、谁释放、释放后指针是否还能用。没有写清楚的 API，调用方只能猜，最后一定有人 double free。

## 什么时候不该上 FFI

FFI 的能力很强，成本也不低：

- 每个平台都要编一份原生库，CI 和发布流程更复杂。
- 崩溃没有 Dart 异常，直接进程退出，排查成本高。
- 内存、线程、ABI 都要自己管，团队需要额外知识。
- Web 完全用不了，要另写一套实现。

优先顺序应该是：

1. 有没有成熟插件。先搜 pub.dev 和官方插件。
2. 平台通道能不能解决。一次性的系统能力，`MethodChannel` 就够。
3. 纯 Dart 包能不能替代。很多“需要原生”的需求，其实有 Dart 实现。
4. 最后才考虑 FFI 或 JNIgen。

只有“性能敏感、调用频繁、数据量大”或“确实没有插件”时，FFI 才划算。为了一个小功能引入原生构建链，维护成本通常高于收益。

## 互操作层怎么测

不要在每个单元测试里加载真实动态库。把边界包成接口，业务依赖接口：

```dart
// Dart 3.14
abstract interface class Hasher {
  int hash(String input);
}

class NativeHasher implements Hasher {
  @override
  int hash(String input) {
    final library = DynamicLibrary.open('libhash.so');
    final fn = library.lookupFunction<NativeHash, DartHash>('hash');
    final pointer = input.toNativeUtf8();
    try {
      return fn(pointer, input.length);
    } finally {
      malloc.free(pointer);
    }
  }
}

class FakeHasher implements Hasher {
  @override
  int hash(String input) => input.hashCode;
}
```

业务测试用 `FakeHasher`，毫秒级、跨平台。真正调用 C 的测试单独放一组，标记为集成测试，只在有原生库的机器上跑。

集成测试至少覆盖：正常调用、空指针、错误码、超长输入、重复初始化、释放后不再使用。FFI 的 bug 多数在边界，不在主路径。

C 侧有 sanitizer 就用上。AddressSanitizer 能抓越界和 use-after-free，比事后看崩溃日志快得多。Dart 侧则用分配计数查泄漏。

平台通道的测试用 mock handler，不需要真机。Pigeon 生成代码也可以 mock 抽象类，验证参数和返回值的映射。

## 常见错误

### 在移动端 import dart:js_interop

```text
Error: Dart library 'dart:js_interop' is not available on this platform.
```

用条件导入，或者把 Web 代码隔离到单独文件。

### 忘记释放 native 内存

FFI 分配的内存不受 Dart GC 管理。每次 `malloc` 都要有对应的 `free`。

### 在热重载里重复加载库

`DynamicLibrary.open` 放在顶层或单例里，不要在 `build` 或频繁调用的函数里重复执行。

### 把注解当运行时配置

注解不会自动生效。没有生成器或框架读取，它只是一段被忽略的元数据。

### 段错误：先怀疑签名

FFI 崩溃通常没有 Dart 异常，只有进程直接退出（`Segmentation fault` 或 `EXC_BAD_ACCESS`）。排查顺序：

1. C 签名和 Dart typedef 是否逐字对应。`int` 在 C 里可能是 32 位也可能是 64 位，必须用 `Int32`/`Int64` 写死。
2. `Struct` 字段顺序、类型、对齐是否和头文件一致。
3. 传给 C 的指针是否已经 `free`，或者被 GC 回收。
4. `NativeCallable` 是否还活着，是否在 `close()` 之后又被调用。
5. 是否跨线程用了 `isolateLocal`。

调试时先把 FFI 调用隔离到一个最小 Dart 程序，不接 Flutter。崩溃能稳定复现，再往回加业务代码。

### 释放后继续使用指针

```dart
// 危险
malloc.free(pointer);
print(pointer.ref);
```

`free` 之后指针就是野指针，读出来可能是旧值，也可能直接崩。释放后把变量置空，并且不要再传给任何 C 函数。

### 用字段大小代替结构体大小

```dart
// 不推荐
final size = sizeOf<Int32>() + sizeOf<Double>();
```

C 结构体会按对齐规则插入填充，实际大小可能比字段相加更大。用 `sizeOf<Point>()`，不要手算。

### NativeCallable 被 GC 回收

```dart
// 危险
NativeCallable<NativeProgress>.listener((percent) {});
```

没有保存引用，GC 回收后 C 再调用就是野指针。把 callable 存成字段或全局变量，生命周期覆盖整个 C 调用周期。

### 只在 Web 可用的代码没隔离

`dart:js_interop`、`dart:html` 这类库进了公共文件，移动端编译直接失败。用条件导入拆开，别靠运行时 `kIsWeb` 兜底。

### 注解没有生成器

```dart
@JsonSerializable()
class User { ... }
```

没有 `build_runner`、没有 `part`，这个注解什么都不会发生。运行时不会自动序列化，缺的是生成步骤，不是注解本身。

## 练习

1. 写一个自定义注解 `@Doc('说明')`，用在类和字段上，再用 `dart doc` 观察输出。
2. 用 `@deprecated` 标记一个旧函数，在另一个文件调用，读一遍分析器警告。
3. 列出你的项目里哪些能力可能需要 FFI，哪些已经有成熟插件。

## 检查点

```bash
cd docs/dart/examples/ch21
dart analyze
dart run main.dart
```

预期：

```text
No issues found!
user_name
```

FFI 示例需要本机编译 `libmath`，本章不提供可执行二进制。理解绑定结构即可。

本机没有 C 编译器时，至少保证 `dart analyze` 通过。FFI 的运行验证放到有工具链的环境做，不要伪造结果。
