# 22 从 Dart 到 Flutter

前面 21 章都是纯 Dart。Flutter 用 Dart 写界面和状态，但多了组件树、渲染引擎和平台通道。从 React 或 Vue 转过来，可以先抓住一个共同点：界面是状态的函数，状态变化后重新构建 UI。

Flutter 里有两个容易混淆的对象：Widget 是不可变的界面配置，State 保存会变化的数据，`build` 根据当前状态生成 Widget 树。前面学过的空安全、集合、函数、Future、Stream 和 sealed class，都会在 Flutter 页面里再次出现。

这一章先用纯 Dart 写出不可变状态模型，再对照 Flutter 的 Widget、State、最小应用和 Widget 测试。纯 Dart 模型可以直接在 `apps/dart_examples` 运行；Flutter 示例放在独立工程 `apps/dart_to_flutter_demo`，需要安装 Flutter SDK。

![Dart 到 Flutter 映射](assets/ch22-mapping.png)

图 22-1 Dart 中的不可变状态转换成 Widget 配置，事件触发新状态，再触发重建。

![Widget 树](assets/ch22-widget-tree.png)

图 22-2 `runApp`、`MaterialApp`、`Scaffold` 和文本节点组成最小的 Widget 树。

## 用不可变状态描述界面

完整示例：[ch22-state.dart](../../apps/dart_examples/example/ch22-state.dart)

```dart
class CounterState {
  const CounterState({this.count = 0, this.loading = false});

  final int count;
  final bool loading;

  CounterState copyWith({int? count, bool? loading}) => CounterState(
    count: count ?? this.count,
    loading: loading ?? this.loading,
  );
}

CounterState increment(CounterState state) =>
    state.copyWith(count: state.count + 1);

CounterState startLoading(CounterState state) => state.copyWith(loading: true);

CounterState finishLoading(CounterState state, {required bool ok}) =>
    state.copyWith(loading: false, count: ok ? state.count + 1 : state.count);

String renderLabel(CounterState state) =>
    state.loading ? '加载中' : '点击次数：${state.count}';

void main() {
  var state = const CounterState();

  state = startLoading(state);
  print(renderLabel(state));

  state = finishLoading(state, ok: true);
  print(renderLabel(state));

  final incremented = increment(state);
  print(renderLabel(incremented));
  print(renderLabel(state));
}
```

运行结果：

```text
加载中
点击次数：1
点击次数：2
点击次数：1
```

`CounterState` 的字段都是 `final`，`copyWith` 返回新对象而不是修改旧对象，`increment`、`startLoading`、`finishLoading` 都是纯函数。`main` 先把状态切到加载中，标签变成“加载中”；完成一次成功后计数是 1；接着调用 `increment` 得到计数 2，原来的 `state` 仍然是 1。旧对象没有被修改，前后状态可以同时保存，方便对比和撤销。

这种写法让状态变化可预测。多个异步回调如果同时修改同一个可变对象，后完成的回调可能覆盖先完成的结果，排查时很难还原中间过程。每次更新都产生新对象，状态就是一个有明确版本的值，测试只需要比较输入和输出。

React 里用 `useState` 或 Redux 也强调不可变更新，Dart 的 `copyWith` 相当于手写 `{...state, count: state.count + 1}`。差别是 Dart 的 `final` 字段在编译器和运行时都阻止重新赋值，状态修改只能经过显式函数；Flutter 本身不会因为字段变了就自动重绘，还需要 `setState`、`ValueNotifier` 或状态管理库触发重建。

`copyWith` 这里用 `int? count` 和 `bool? loading` 表示“不传就保留原值”。如果某个字段本身需要表达 `null`，这种写法无法区分“没传”和“传入 null”。例如状态里有一个可空的 `String? error`，调用 `copyWith(error: null)` 时 `??` 会拿到旧值，错误清不掉。这时应改用哨兵对象、单独的 `clearError()` 方法，或者把状态字段设计成非空枚举。状态字段越多，越要想清楚哪些字段可以为空，避免把有意的清空当成保留旧值。

把状态计算放在纯 Dart 层后，加载失败、重复点击和恢复默认值都可以写成单元测试。示例包里的 `test/chapters_test.dart` 有一组 `22` 的测试，直接验证 `increment`、`startLoading`、`finishLoading` 和 `renderLabel`，不需要 Flutter 环境。Flutter 页面只负责把按钮事件交给这些函数，再把返回的状态交给 `setState`。业务规则和 Widget 解耦以后，页面代码变短，测试也不依赖屏幕尺寸。

## Widget 与 State

Flutter 中最常用的两种组件是 `StatelessWidget` 和 `StatefulWidget`：

| 类型 | 适用场景 | 是否保存可变状态 |
| --- | --- | --- |
| `StatelessWidget` | 只根据构造参数显示内容 | 不保存 |
| `StatefulWidget` | 需要计数、加载、输入等可变状态 | 由 `State` 保存 |

Widget 是不可变配置。`build` 根据构造参数、`InheritedWidget` 和状态返回一棵 Widget 树；Flutter 比较新旧配置，更新对应的 Element 和渲染对象。Widget 本身会被频繁重建，所以不要把可变业务数据放在 Widget 的字段里，也不要在构造函数里发网络请求。

`State` 对象在 StatefulWidget 插入树时创建，在 Widget 重建时复用，在离开树时销毁。State 可以保存 `_count`、`_loading` 这类会变化的字段，也可以持有订阅、计时器和控制器。调用 `setState` 会告诉 Flutter：State 里的字段已经变化，需要重新执行 `build`。`setState` 的回调必须同步更新字段，回调结束后再触发重建。

生命周期方法各有分工：

| 方法 | 调用时机 | 常见用途 |
| --- | --- | --- |
| `initState` | State 第一次插入树时调用一次 | 创建控制器、发起一次性初始化、订阅流 |
| `build` | 首次渲染和每次依赖或状态变化时调用 | 根据当前状态生成 Widget 树 |
| `didUpdateWidget` | 父组件传入新的 Widget 配置时调用 | 比较新旧参数，更新内部状态或订阅 |
| `dispose` | State 离开树时调用一次 | 取消订阅、释放计时器、销毁控制器 |

不要在 `build` 里直接请求网络、调用 `setState`，也不要在 `build` 里创建无法释放的订阅和计时器。每次重建都可能重新执行 `build`，在里面做副作用会导致重复请求和无限重建。需要副作用时放到事件回调或生命周期方法里，再用状态把结果传给 `build`。这一条和 React 的“渲染函数保持纯净”一致，也是排查重复请求的第一步。

异步事件会在 `await` 处暂停，页面可能在等待期间被用户关闭。`await` 之后如果还要调用 `setState` 或使用 `BuildContext`，先检查 `mounted`。`mounted` 为 `false` 表示 State 已经离开 Widget 树，此时再调用 `setState` 会抛出错误，使用已经失效的上下文也会触发框架断言。业务请求仍然可以在纯 Dart 层完成，页面只负责判断自己是否还在显示。

React 的函数组件大致对应 `StatelessWidget`，`useState` 保存的状态和副作用清理分别对应 State 字段与 `dispose`。边界在于：React 通过依赖数组和重渲染协调状态，Flutter 要求你在 `setState` 里显式更新字段；Flutter 的 `State` 对象在组件生命周期内复用，不会像函数组件那样每次调用都重新创建。把两者直接对应会忽略生命周期的差别。

## 最小 Flutter 应用结构

下面是一个完整可运行的最小 Flutter 应用，源码位于 [main.dart](../../apps/dart_to_flutter_demo/lib/main.dart)。它有一个应用根组件、一个带状态页面的组件、一个加载标记和一个异步按钮。

```dart
import 'package:flutter/material.dart';

void main() => runApp(const DemoApp());

class DemoApp extends StatelessWidget {
  const DemoApp({super.key});

  @override
  Widget build(BuildContext context) {
    return const MaterialApp(home: CounterPage());
  }
}

class CounterPage extends StatefulWidget {
  const CounterPage({super.key});

  @override
  State<CounterPage> createState() => _CounterPageState();
}

class _CounterPageState extends State<CounterPage> {
  var _count = 0;
  var _loading = false;

  Future<void> _incrementAsync() async {
    setState(() => _loading = true);
    await Future<void>.delayed(const Duration(milliseconds: 10));
    if (!mounted) return;
    setState(() {
      _loading = false;
      _count++;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Dart 到 Flutter')),
      body: Center(
        child: Text(_loading ? '加载中' : '点击次数：$_count'),
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: _loading ? null : _incrementAsync,
        child: const Icon(Icons.add),
      ),
    );
  }
}
```

`main()` 调用 `runApp` 把 `DemoApp` 挂到 Flutter 根节点。`DemoApp` 是 `StatelessWidget`，只返回 `MaterialApp`，页面由 `CounterPage` 提供。`MaterialApp` 负责应用级的主题、路由和导航，`Scaffold` 提供页面骨架：顶部 `AppBar`、中间 `body`、右下角 `FloatingActionButton`。整个树由 Dart 对象组成，没有 HTML 和 CSS，文本、按钮和布局都是 Widget。

`CounterPage` 是 `StatefulWidget`，它自己不带可变字段，字段 `_count` 和 `_loading` 放在 `_CounterPageState` 中。`createState` 返回 State 实例，Flutter 在需要时调用 `build`。`_incrementAsync` 先把 `_loading` 设为 `true`，按钮的 `onPressed` 变成 `null`，点击被禁用；等待 10 毫秒后检查 `mounted`，再一次性把 `_loading` 设为 `false` 并让 `_count` 加一。

按钮在加载期间禁用，可以避免用户连续点击触发多个并发请求。真实项目中，失败路径还需要把错误消息放进状态并显示出来，或者恢复按钮让用户重试。把 `_incrementAsync` 拆成纯 Dart 状态函数和页面回调，可以复用第 17 章的 sealed 状态模型，也能在单元测试里覆盖失败和超时。

运行前需要安装 Flutter SDK，并确认 `flutter --version` 可用。在 `apps/dart_to_flutter_demo` 目录执行：

```bash
flutter pub get
flutter analyze
flutter test
flutter run
```

`flutter pub get` 解析 Flutter SDK 和测试依赖，`flutter analyze` 检查 Dart 与 Flutter API，`flutter test` 在测试引擎里运行 Widget 测试，`flutter run` 把应用启动到可用设备或模拟器。`flutter run` 的前置条件是 `flutter doctor` 检查通过，并且设备或模拟器已经连接。

当前工作区没有安装 Flutter SDK，所以这里只说明运行条件和应检查的行为，不给出本机未执行的输出。装好 SDK 后先确认 `flutter analyze` 无错误，再跑 `flutter test` 看三个断言是否通过。手动运行时检查四件事：初始文案是“点击次数：0”；点击加号按钮后出现“加载中”；等待后文案变为“点击次数：1”；等待期间按钮点不动。页面在等待期间被关闭时，程序不应因为异步返回后调用 `setState` 而报错。

## Widget 测试检查交互结果

Widget 测试不启动真机，它在测试环境构建 Widget 树，模拟点击和帧刷新，再检查屏幕上的文字。测试文件位于 [widget_test.dart](../../apps/dart_to_flutter_demo/test/widget_test.dart)：

```dart
import 'package:dart_to_flutter_demo/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('点击按钮后计数增加', (tester) async {
    await tester.pumpWidget(const DemoApp());
    expect(find.text('点击次数：0'), findsOneWidget);

    await tester.tap(find.byType(FloatingActionButton));
    await tester.pump();
    expect(find.text('加载中'), findsOneWidget);

    await tester.pump(const Duration(milliseconds: 10));
    expect(find.text('点击次数：1'), findsOneWidget);
  });
}
```

测试先用 `pumpWidget` 构建 `DemoApp`，确认初始文案是“点击次数：0”。点击 `FloatingActionButton` 后调用 `pump()` 处理同步的 `setState`，文案变成“加载中”；再调用 `pump(Duration(milliseconds: 10))` 推进测试时钟，让 `Future.delayed` 完成，最后确认文案变成“点击次数：1”。`find.text` 查找文本节点，`find.byType` 按 Widget 类型查找，`findsOneWidget` 断言只找到一个匹配项。

这和前端用 Testing Library 加 fake timers 测一个异步按钮类似：不直接调用内部方法，而是模拟用户点击，观察界面文本。`pump()` 处理一帧，`pump(Duration)` 推进时间并重建，测试里的 10 毫秒不会真的等待 10 毫秒。测试里不要用真实 `sleep`，否则测试会变慢且不稳定；如果改成依赖真实网络、文件或平台通道，就要把这些依赖换成接口替身，避免测试慢且不稳定。

真实项目还需要覆盖失败恢复、重复点击禁用、页面销毁后异步返回等路径。重复点击可以在“加载中”时再次 `tap`，验证计数没有增加；页面销毁可以先点击按钮，再 `pumpWidget` 成另一个空组件，然后推进 10 毫秒，确认没有异常。Widget 测试对时间有完全控制，但无法替代真机上的平台行为测试。

无法运行 Flutter 测试时，先把纯 Dart 状态函数放在 `apps/dart_examples` 用 `dart test` 验证，再在 Flutter 环境补上 Widget 测试。安装 SDK 后在 `apps/dart_to_flutter_demo` 执行 `flutter test`，检查三个断言和上面的失败路径是否全部通过；当前环境没有 Flutter SDK，未执行这部分测试。

## 从 Dart 概念映射到 Flutter

前 21 章的语言能力会在 Flutter 页面中反复出现：

| Dart 概念 | 在 Flutter 中的常见位置 |
| --- | --- |
| 空安全 | Widget 参数、异步结果、`BuildContext` |
| 函数和闭包 | 点击回调、builder、异步事件处理 |
| 集合与推导 | 子 Widget 列表、分组和过滤 |
| `final` 字段与 `copyWith` | 不可变页面状态和状态管理模型 |
| `Future<T>` | 异步加载、按钮提交，配合加载态和错误态 |
| `Stream<T>` | 用户输入、数据库监听，配合 `StreamBuilder` |
| `sealed class` 与模式匹配 | 页面加载中、成功、失败等互斥状态 |
| `extension type` | 带校验的用户 ID、订单号等业务标识 |
| `Isolate` | 图片处理、大文件解析等重计算 |
| FFI、JS interop、平台通道 | 原生能力、浏览器 API、设备插件 |
| 导入和包管理 | `pubspec.yaml` 管理 Flutter SDK、第三方包和资源 |

在 Flutter 中遇到异步代码，先判断它属于等待一次的 Future，还是持续产生事件的 Stream。`StatefulWidget` 的 `initState` 适合发起一次性初始化，`dispose` 负责取消订阅、计时器和控制器。网络请求、数据库查询和平台调用放在独立的服务层，页面只订阅结果，并在 `mounted` 为真时更新界面。

`build` 方法应当保持轻量，只根据当前状态创建 Widget。每次重建都可能重新执行 `build`，不要在里面发起新请求或修改外部状态。列表的每一项需要稳定键值时要理解 `Key` 的作用，避免在排序、删除和插入后复用错 Element。表单需要 `TextEditingController` 时，在 `dispose` 中释放，防止内存泄漏。

Flutter 的错误通常出现在三类边界：异步回调返回后页面已经销毁、平台通道返回了不符合预期的类型、原生或浏览器能力在当前目标不可用。前两类问题用 `mounted` 检查和类型校验处理，第三类通过条件导入和接口适配隔离。状态如何组织、异步何时触发、错误展示在哪一层，仍要按页面设计决定；先把纯 Dart 模型写对，再把模型接到 Widget 上，测试会更稳定，跨端复用时也不会把 Flutter 依赖带进业务逻辑。

## 你现在能做什么

- 用 `final` 字段和 `copyWith` 写出不可变状态模型，并用纯函数更新状态。
- 说明 `StatelessWidget`、`StatefulWidget`、`State` 与 React 组件的对应和边界。
- 看懂最小 Flutter 应用的 Widget 树、状态字段和异步按钮流程。
- 读懂 `testWidgets` 测试如何模拟点击、推进时间并断言界面文本。
- 区分纯 Dart 示例与需要 Flutter SDK 的工程，按条件运行并检查结果。
- 把业务状态和 Widget 解耦，先测纯 Dart 模型，再测 Widget 交互。

## 参考资料

- [Flutter 官方文档：Flutter 架构概览](https://docs.flutter.dev/resources/architectural-overview)
- [Flutter 官方文档：StatefulWidget](https://api.flutter.dev/flutter/widgets/StatefulWidget-class.html)
- [Flutter 官方文档：Widget 测试](https://docs.flutter.dev/testing)
- [Dart 官方文档：异步编程](https://dart.dev/language/async)
