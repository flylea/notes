# 22 从 Dart 到 Flutter

Flutter 用 Dart 描述界面和状态。Widget 是不可变的界面配置，State 保存会变化的数据，`build` 根据当前状态生成 Widget 树。前面学过的空安全、集合、函数、Future、Stream 和 sealed class，都会在 Flutter 页面里再次出现。

这一章先把计数和加载状态写成可单独测试的纯 Dart 模型，再把它放进最小 Flutter 应用和 Widget 测试。纯 Dart 模型可以直接用 Dart 运行；Flutter 代码与 Widget 测试需要安装 Flutter SDK 后执行。工程位于 [dart_to_flutter_demo](../../apps/dart_to_flutter_demo)。

![Dart 到 Flutter 映射](assets/ch22-mapping.png)

图 22-1 Dart 中的不可变状态转换成 Widget 配置，事件触发新状态，再触发重建。

![Widget 树](assets/ch22-widget-tree.png)

图 22-2 Flutter 把 Widget 配置转换成 Element 和渲染对象。

## 纯 Dart 状态模型

界面状态可以写成一组不可变对象。点击按钮时创建新状态，旧状态保持不变；用纯函数计算下一个状态，测试就不需要启动 Flutter，也能准确验证加载、成功和失败分支。

完整代码：[ch22.dart](../../apps/dart_examples/example/ch22.dart)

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

`CounterState` 的两个字段都是 `final`。`copyWith` 根据传入值创建新对象，未传入的字段保留原值。

`startLoading` 只把 `loading` 设为 `true`，`finishLoading` 根据 `ok` 决定计数是否增加，并把 `loading` 恢复为 `false`。

`main` 先把状态切到加载中，界面标签变成“加载中”。完成一次成功后计数是 1。

接着调用 `increment` 得到计数的 2，但旧对象 `state` 没被修改，最后一行仍然是“点击次数：1”。这种不可变更新让页面在每次刷新时都能用新对象比较差异，也避免多个异步回调同时修改同一个可变字段。

`copyWith` 这里用 `int? count` 和 `bool? loading` 表示“不传就保留原值”。如果某个字段本身需要表达 `null`，这种写法无法区分“没传”和“传入 null”，此时应改用哨兵对象或单独的方法。

状态字段越多，越要考虑哪些字段可以为空，避免 `??` 把有意的清空操作误判成保留旧值。

把状态计算放在纯 Dart 层后，加载失败、重复点击和恢复默认值都可以写成单元测试。Flutter 页面只负责把按钮事件交给这些函数，再把返回的状态交给 `setState`。

业务规则和 Widget 解耦以后，页面代码变短，测试也不依赖屏幕尺寸。

## Widget 和 State

Flutter 中最常用的两种组件是 `StatelessWidget` 和 `StatefulWidget`：

| 类型 | 适用场景 | 是否保存可变状态 |
| --- | --- | --- |
| `StatelessWidget` | 只根据构造参数显示内容 | 不保存 |
| `StatefulWidget` | 需要计数、加载、输入等可变状态 | 由 `State` 保存 |

Widget 是不可变配置。`build` 根据构造参数、`InheritedWidget` 和状态返回一棵 Widget 树；Flutter 比较新旧配置，更新对应的 Element 和渲染对象。

State 对象在 StatefulWidget 插入树时创建，在 Widget 重建时复用，在离开树时销毁。

调用 `setState` 会告诉 Flutter：State 里的字段已经变化，需要重新执行 `build`。`setState` 的回调必须同步更新字段，回调结束后再触发重建。

不要在 `build` 里直接请求网络或调用 `setState`，也不要在 `build` 里创建无法释放的订阅和计时器。

异步事件会在 `await` 处暂停，页面可能在等待期间被用户关闭。`await` 之后如果还要调用 `setState`，先检查 `mounted`。

`mounted` 为 `false` 表示 State 已经离开 Widget 树，此时再调用 `setState` 会抛出错误。业务请求仍然可以在纯 Dart 层完成，页面只负责判断自己是否还在显示。

## 最小 Flutter 应用

下面是一个完整可运行的最小 Flutter 应用，源码位于 [main.dart](../../apps/dart_to_flutter_demo/lib/main.dart)。它有一个应用根组件、一个带状态页面的组件、一个加载标记和一个异步按钮。

下面的代码需要 Flutter SDK。安装后依次执行 `flutter analyze`、`flutter test` 或 `flutter run` 验证。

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

`main()` 调用 `runApp` 把 `DemoApp` 挂到 Flutter 根节点。`DemoApp` 是 `StatelessWidget`，只返回 `MaterialApp`，页面由 `CounterPage` 提供。

`CounterPage` 是 `StatefulWidget`，它自己不带可变字段，字段 `_count` 和 `_loading` 放在 `_CounterPageState` 中。`createState` 返回 State 实例，Flutter 在需要时调用 `build`。

`_incrementAsync` 先把 `_loading` 设为 `true`，按钮的 `onPressed` 变成 `null`，点击被禁用；等待 10 毫秒后检查 `mounted`，再一次性把 `_loading` 设为 `false` 并让 `_count` 加一。

按钮在加载期间禁用，可以避免用户连续点击触发多个并发请求。真实项目中，失败路径还需要把错误消息放进状态并显示出来，或者恢复按钮让用户重试。把 `_incrementAsync` 拆成纯 Dart 状态函数和页面回调，可以复用第 17 章的 sealed 状态模型，也能在单元测试里覆盖失败和超时。

## Widget 测试与运行条件

Widget 测试不启动真机，它在测试环境构建 Widget 树，模拟点击和帧刷新，再检查屏幕上的文字。测试文件位于 [widget_test.dart](../../apps/dart_to_flutter_demo/test/widget_test.dart)。

下面是与应用配套的完整 Widget 测试，安装 Flutter SDK 后可用 `flutter test` 运行。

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

如果已经安装 Flutter SDK，进入工程目录后执行：

```bash
cd apps/dart_to_flutter_demo
flutter pub get
flutter analyze
flutter test
flutter run
```

`flutter pub get` 读取 `pubspec.yaml`，解析 Flutter SDK 和测试依赖。`flutter test` 运行 Widget 测试。`flutter run` 选择一个可用设备启动应用，前置条件是 `flutter doctor` 检查通过，并且设备或模拟器已经连接。

测试先用 `pumpWidget` 构建 `DemoApp`，确认初始文案是“点击次数：0”。点击 `FloatingActionButton` 后调用 `pump()` 处理同步的 `setState`，文案变成“加载中”；再调用 `pump(Duration(milliseconds: 10))` 推进测试时钟，让 `Future.delayed` 完成，最后确认文案变成“点击次数：1”。

真实项目还需要覆盖失败恢复、重复点击禁用、页面销毁后异步返回等路径。Widget 测试对时间有完全控制，测试里的 10 毫秒不会真的等待 10 毫秒；如果改成依赖真实网络、文件或平台通道，就要把这些依赖换成接口替身，避免测试慢且不稳定。

## 从 Dart 概念映射到 Flutter

前 21 章的语言能力会在 Flutter 页面中反复出现：

| Dart 概念 | Flutter 中的位置 |
| --- | --- |
| 空安全 | Widget 参数、异步结果、`BuildContext` |
| 函数和闭包 | 点击回调、builder、异步事件处理 |
| 集合与推导 | 子 Widget 列表、分组和过滤 |
| 不可变类和 `copyWith` | 状态对象、Widget 配置 |
| Future | 网络请求、初始化、文件读取 |
| Stream | 输入监听、数据库变化、事件流 |
| sealed class 与模式匹配 | 加载状态、路由结果、错误分支 |
| Isolate | 图片处理、大文件解析等重计算 |
| FFI、JS interop、平台通道 | 原生能力、浏览器 API、设备插件 |

在 Flutter 中遇到异步代码，先判断它属于等待一次的 Future，还是持续产生事件的 Stream。`StatefulWidget` 的 `initState` 适合发起一次性初始化，`dispose` 负责取消订阅、计时器和控制器。网络请求、数据库查询和平台调用放在独立的服务层，页面只订阅结果，并在 `mounted` 为真时更新界面。

`build` 方法应当保持轻量，只根据当前状态创建 Widget。每次重建都可能重新执行 `build`，不要在里面对文件、网络或数据库发起新请求。

列表的每一项需要稳定键值时要理解 Key 的作用，避免在排序、删除和插入后复用错 Element。表单需要 `TextEditingController` 时，在 `dispose` 中释放，防止内存泄漏。

Flutter 的错误通常出现在三类边界：异步回调返回后页面已经销毁、平台通道返回了不符合预期的类型、原生或浏览器能力在当前目标不可用。前两类问题用 `mounted` 检查和类型校验处理，第三类通过条件导入和接口适配隔离。把纯 Dart 逻辑测试通过，再在具备 Flutter SDK 的目标上运行 Widget 测试和真机测试，才算完成整个验证。

走到这里，你已经能用纯 Dart 写不可变状态和事件函数，能把状态放进 `StatefulWidget`，能读懂 Widget 树的构建过程，也能为点击、异步等待和文案变化写 Widget 测试。安装 Flutter 后，把本章示例运行一遍，下一步就可以进入 Flutter 布局、路由和状态管理。

## 参考资料

- [菜鸟教程：Dart 教程](https://www.runoob.com/dart/dart-tutorial.html)
- [Flutter 官方文档](https://docs.flutter.dev)
- [Flutter 学习路径](https://docs.flutter.dev/learn/pathway)
- [Flutter 测试](https://docs.flutter.dev/testing/overview)
- [Flutter Widget 基础](https://docs.flutter.dev/ui/widgets)
