# 22 从 Dart 到 Flutter

前面 21 章都是纯 Dart。Flutter 用 Dart 写界面和状态，但多了组件树、渲染引擎和平台通道。从 React 或 Vue 转过来，可以先抓住一个共同点：界面是状态的函数，状态变化后重新构建 UI。

这一章先用纯 Dart 写出不可变状态模型，再对照 Flutter 的 Widget、State 和 Widget 测试。纯 Dart 模型可以直接在 `apps/dart_examples` 运行；Flutter 示例放在独立工程 `apps/dart_to_flutter_demo`，需要安装 Flutter SDK。

![Dart 到 Flutter 映射](assets/ch22-mapping.png)

图 22-1 Dart 的 Future、Stream、sealed 状态和不可变模型分别映射到异步加载、事件流和界面状态。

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

`CounterState` 的字段都是 `final`，`copyWith` 返回新对象而不是修改旧对象，`increment`、`startLoading`、`finishLoading` 都是纯函数。`incremented` 从计数 1 变成 2 时，原来的 `state` 仍然是 1，前后状态可以同时保存，方便对比和撤销。

React 里用 `useState` 或 Redux 写法也强调不可变更新，Dart 的 `copyWith` 相当于手写 `{...state, count: state.count + 1}`。差别是 Dart 的 `final` 字段在编译器和运行时都阻止重新赋值，状态修改只能经过显式函数；Flutter 本身不会因为字段变了就自动重绘，还需要 `setState`、`ValueNotifier` 或状态管理库触发重建。

## Widget 与 State

Flutter 的 `StatelessWidget` 像不接收本地状态的 React 函数组件，输入是构造参数，输出是 `build` 返回的 Widget 树。`StatefulWidget` 把可变状态放在单独的 `State` 对象里，`setState` 触发重新构建，作用接近 `useState` 或 `useReducer`。

示例工程：[main.dart](../../apps/dart_to_flutter_demo/lib/main.dart)。`_CounterPageState` 保存 `_count` 和 `_loading`，点击按钮后先 `setState` 显示加载中，等待 10 毫秒再更新计数。`await` 之后先检查 `if (!mounted) return;`，避免页面销毁后还调用 `setState`，这和 React 组件卸载后不再更新状态是同一个问题。

`build` 方法可能被频繁调用，里面只做根据状态生成 Widget 的纯计算，不要发网络请求或写数据库。需要副作用时放到事件回调或生命周期方法里，再用状态把结果传给 `build`。这一条和 React 的“渲染函数保持纯净”一致，也是排查重复请求和无限重建的第一步。

## 最小 Flutter 应用结构

![最小 Flutter 程序的三层](assets/ch22-widget-tree.png)

图 22-2 `runApp`、`MaterialApp`、`Scaffold` 和文本节点组成最小的 Widget 树。

示例工程把应用入口写成 `void main() => runApp(const DemoApp());`，`DemoApp` 返回 `MaterialApp`，`CounterPage` 用 `Scaffold` 提供页面骨架，`Center` 显示文本，`FloatingActionButton` 触发异步计数。整个树由 Dart 对象组成，没有 HTML 和 CSS。

运行前需要安装 Flutter SDK，并确认 `flutter --version` 可用。在 `apps/dart_to_flutter_demo` 目录执行：

```bash
flutter pub get
flutter analyze
flutter test
```

这组命令需要 Flutter SDK 和可用的 Flutter 测试环境。`flutter pub get` 解析依赖，`flutter analyze` 检查 Dart 与 Flutter API，`flutter test` 在测试引擎里运行 Widget 测试。当前工作区没有安装 Flutter SDK，所以这里只说明运行条件和应检查的行为，不给出本机未执行的输出；装好 SDK 后先确认 `flutter analyze` 无错误，再跑测试看三个断言是否通过。

## Widget 测试检查交互结果

示例测试：[widget_test.dart](../../apps/dart_to_flutter_demo/test/widget_test.dart)。`testWidgets` 启动测试环境，`pumpWidget` 渲染 `DemoApp`，`find.text` 查文本节点，`tap` 点击按钮，`pump(Duration)` 推进动画和定时器。断言依次检查初始显示“点击次数：0”、点击后显示“加载中”、等待 10 毫秒后显示“点击次数：1”。

这和前端用 Testing Library 加 fake timers 测一个异步按钮类似：不直接调用内部方法，而是模拟用户点击，观察界面文本。`pump()` 处理一帧，`pump(Duration)` 推进时间并重建，测试里不要用真实 `sleep`，否则测试会变慢且不稳定。无法运行 Flutter 测试时，先把纯 Dart 状态函数放在 `apps/dart_examples` 用 `dart test` 验证，再在 Flutter 环境补上 Widget 测试。

## 从 Dart 概念映射到 Flutter

| Dart 概念 | 在 Flutter 中的常见位置 |
| --- | --- |
| `Future<T>` | 异步加载、按钮提交，配合加载态和错误态 |
| `Stream<T>` | 用户输入、数据库监听，配合 `StreamBuilder` |
| `sealed class` | 页面加载中、成功、失败等互斥状态 |
| `final` 字段与 `copyWith` | 不可变页面状态和状态管理模型 |
| `extension type` | 带校验的用户 ID、订单号等业务标识 |
| 导入和包管理 | `pubspec.yaml` 管理 Flutter SDK、第三方包和资源 |

这张表不是把 Dart 语法直接替换成 Flutter API。状态如何组织、异步何时触发、错误展示在哪一层，仍要按页面设计决定。先把纯 Dart 模型写对，再把模型接到 Widget 上，测试会更稳定，跨端复用时也不会把 Flutter 依赖带进业务逻辑。

下一步安装 Flutter SDK，在 `apps/dart_to_flutter_demo` 里运行 `flutter analyze` 和 `flutter test`，再修一个真实页面需求。Flutter 的组件、布局和平台通道从这套 Dart 基础继续展开，遇到 `Future`、`Stream` 或 sealed 状态时，可以回到对应章节查边界。

## 你现在能做什么

- 用 `final` 字段和 `copyWith` 写出不可变状态模型，并用纯函数更新状态。
- 说明 `StatelessWidget`、`StatefulWidget` 和 `setState` 与 React 组件的对应关系。
- 看懂最小 Flutter 应用的 Widget 树和异步按钮流程。
- 读懂 `testWidgets` 测试如何模拟点击、推进时间并断言界面文本。
- 区分纯 Dart 示例与需要 Flutter SDK 的工程，按条件运行并检查结果。

## 参考资料

- [Flutter 官方文档：Flutter 架构概览](https://docs.flutter.dev/resources/architectural-overview)
- [Flutter 官方文档：StatefulWidget](https://api.flutter.dev/flutter/widgets/StatefulWidget-class.html)
- [Flutter 官方文档：Widget 测试](https://docs.flutter.dev/testing)
- [Dart 官方文档：异步编程](https://dart.dev/language/async)
