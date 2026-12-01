# 22 从 Dart 到 Flutter

> 前置：[21 FFI](21-FFI-互操作与注解.md) ｜ 下一章：[Flutter 01][next] ｜ 代码：`docs/dart/examples/ch22`

[next]: ../flutter/Part-01-起步/01-Flutter-是什么.md

## 语言学完了，框架是另一层

22 章下来，你已经能用 Dart 写类、处理异步、做测试。但 Flutter 不是 Dart 的语法糖，它是一套 UI 框架。

这一章做两件事：把 Dart 知识映射到 Flutter，再跑起一个最小程序。

![Dart 知识映射到 Flutter](assets/images/ch22-mapping.png)

图 22-1 语言概念在框架里的落点（自绘）

## 知识映射

| Dart | Flutter | 说明 |
| --- | --- | --- |
| 类、`final` 字段 | `StatelessWidget` | Widget 是不可变配置 |
| 可变状态 | `State` + `setState` | 状态变了，重建界面 |
| 函数、闭包 | 回调、`builder` | `onPressed`、`itemBuilder` |
| `List<T>` | `ListView`、`Column` | 集合映射成子节点 |
| `Future<T>` | `FutureBuilder` | 异步三态渲染 |
| `Stream<T>` | `StreamBuilder` | 连续事件渲染 |
| sealed class | 状态渲染 | 穷尽所有界面状态 |
| 扩展方法 | `BuildContext` 工具 | 例如 `context.colorScheme` |
| `Isolate` | `compute` | 重计算离开 UI 线程 |

## 控制反转：谁调用谁

命令行程序里，你写 `main`，自己决定先读配置、再连数据库、最后打印结果。控制权在你手里。

Flutter 反过来。你只提供 `build` 方法，框架在需要的时候调用它：

- 首次挂载时调用一次。
- `setState` 后调用。
- 父组件重建、主题变化、屏幕旋转时调用。
- 依赖的 `InheritedWidget` 变化时调用。

这叫控制反转。它带来两个约束：

- `build` 必须是纯的。不能发请求、写文件、改全局变量。
- `build` 可能调用很多次。每次都要能独立算出正确结果。

需要副作用，放到 `initState`、事件回调、`didUpdateWidget`。`build` 只做“根据当前状态描述界面”。

## 约束、尺寸与布局

Flutter 的布局只有一条主规则：约束向下传，尺寸向上传，父组件决定位置。

父组件给子组件一组约束（最小/最大宽高），子组件在这组约束里选一个尺寸，报回去，父组件再摆放它。

```dart
// Flutter 3.50
Center(
  child: Container(
    width: 200,
    height: 100,
    color: Colors.indigo,
  ),
)
```

`Center` 给子组件宽松约束：最小 0，最大是屏幕尺寸。`Container` 选择 200×100，`Center` 把它放在中间。

换成 `Column`：

```dart
// Flutter 3.50
Column(
  children: [
    Text('第一行'),
    Text('第二行'),
  ],
)
```

`Column` 给子组件无界高度（最大高度是无穷），让它们自己决定多高，再从上往下排。子组件里如果有 `Expanded`，约束会变成紧的，由剩余空间决定尺寸。

布局溢出通常来自这里：父组件给了有限高度，子组件却想要更多。`Column` 里放一个很高的 `ListView`，就会报 `RenderFlex overflowed`。给 `ListView` 套 `Expanded`，或者换掉外层结构。

`LayoutBuilder` 能拿到父组件给的约束：

```dart
// Flutter 3.50
LayoutBuilder(
  builder: (context, constraints) {
    return constraints.maxWidth > 600
        ? const WideLayout()
        : const NarrowLayout();
  },
)
```

理解这条规则，后面学 `Row`、`Flex`、`Stack` 会顺很多。Widget 不是“绝对定位的控件”，它们是在约束系统里协商尺寸的参与者。

## 组合优于继承

Dart 里想复用代码，第一反应是继承。Flutter 里第一反应应该是组合。

```dart
// 不推荐
class PaddedText extends Text {
  PaddedText(String data) : super(data);
}
```

`Text` 是 `Widget` 的配置，继承它既拿不到布局能力，也容易被构造函数限制。正确做法是包一层：

```dart
// Flutter 3.50
class PaddedText extends StatelessWidget {
  const PaddedText(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Text(text),
    );
  }
}
```

组合的好处：

- 每个 Widget 只做一件事，读起来清楚。
- 可以自由嵌套、替换。
- 不依赖父类的构造函数和私有实现。
- 重建范围更小。

继承在 Flutter 里主要留给框架：`StatefulWidget`、`State`、`CustomPainter`、`RenderObject`。业务 UI 用组合。

## 不可变配置与重建

Widget 的字段必须是 `final`。它描述“这一刻界面应该是什么样”，不是“界面本身”。

```dart
// Flutter 3.50
class QuoteCard extends StatelessWidget {
  const QuoteCard({
    required this.text,
    required this.author,
    super.key,
  });

  final String text;
  final String author;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Column(
        children: [
          Text(text),
          Text('—— $author'),
        ],
      ),
    );
  }
}
```

每次父组件重建，都会创建一个新的 `QuoteCard` 实例。框架对比新旧配置，只更新变化的部分。

`const` 让相同配置复用同一个实例。实例相同，框架可以直接跳过这棵子树：

```dart
// Flutter 3.50
const QuoteCard(text: '保持简单', author: 'Dart')
```

这是最便宜的性能优化，也是最容易被忽略的。能给 `const` 的构造就加 `const`。

但 `const` 不是越多越好。一个 Widget 依赖运行时数据，就不可能 `const`。为了 `const` 把数据拆成全局常量，反而会让状态更难管。

## 最小程序

Flutter 3.50 把 Material 拆成了独立包 `material_ui`。新项目从 `package:material_ui/material_ui.dart` 导入，不再用旧的 `flutter/material.dart` 入口。

```dart
// Flutter 3.50 / Dart 3.14
import 'package:material_ui/material_ui.dart';

void main() => runApp(const QuoteApp());

class QuoteApp extends StatelessWidget {
  const QuoteApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: '名言卡片',
      theme: ThemeData(
        colorSchemeSeed: Colors.indigo,
        useMaterial3: true,
      ),
      home: const HomePage(),
    );
  }
}

class HomePage extends StatelessWidget {
  const HomePage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('名言卡片')),
      body: const Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Text(
            '种一棵树最好的时间是十年前，其次是现在。',
            style: TextStyle(fontSize: 24, height: 1.6),
          ),
        ),
      ),
    );
  }
}
```

![最小 Flutter 程序的三层](assets/images/ch22-widget-tree.png)

图 22-2 runApp、MaterialApp、Scaffold 的层次（自绘）

### 这段代码在做什么

1. `runApp` 把根 Widget 挂到屏幕上。
2. `MaterialApp` 提供主题、路由和本地化。
3. `Scaffold` 提供页面骨架：顶部栏、主体、浮动按钮。
4. `Center`、`Padding`、`Text` 组合出内容。

每个 Widget 都是不可变对象。`build` 返回一棵描述树，框架负责把它变成屏幕上的像素。

## Widget 不是控件

在 Flutter 里，`Text` 不是“一个文本控件”，而是“一段配置，描述这里要显示什么文字”。

```dart
// Flutter 3.50
const Text('你好')
```

`const` 表示这段配置永远不变。配置不变，框架就能跳过重建。这是 Flutter 性能优化的第一原则。

Widget 分两种：

| 类型 | 用途 | 状态 |
| --- | --- | --- |
| `StatelessWidget` | 只依赖输入 | 无 |
| `StatefulWidget` | 自己会变 | `State` 对象 |

## 有状态的最小例子

```dart
// Flutter 3.50
class Counter extends StatefulWidget {
  const Counter({super.key});

  @override
  State<Counter> createState() => _CounterState();
}

class _CounterState extends State<Counter> {
  int _count = 0;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Text('点击 $_count 次'),
        FilledButton(
          onPressed: () => setState(() => _count++),
          child: const Text('加一'),
        ),
      ],
    );
  }
}
```

`setState` 告诉框架：状态变了，重建这个 Widget。重建只更新变化的部分，不是整棵树重画。

## 热重载的边界

热重载能保留状态，快速看到 UI 改动。但下面这些改动会触发重启：

- 修改 `main` 函数。
- 修改全局变量或静态字段的初始化。
- 修改原生代码、`pubspec.yaml`、资源声明。
- 修改枚举的成员。

状态丢失时，先看终端提示，不要反复按 `r`。

## 和 Dart 命令行程序的差别

| 维度 | Dart CLI | Flutter |
| --- | --- | --- |
| 入口 | `main()` 执行完就结束 | `runApp()` 持续运行 |
| 输出 | `print` / 文件 | Widget 树 |
| 状态 | 变量 | `State` + 框架调度 |
| 生命周期 | 无 | `initState`、`dispose` |
| 错误 | 进程退出 | 红屏 / 错误 Widget |

命令行程序是“我控制流程”，Flutter 是“框架在合适的时机调用你”。`build` 可能被调用很多次，里面不要做网络请求，也不要有副作用。

## 状态放哪里

状态放错位置，是 Flutter 项目变乱的主要原因。按“谁需要读”来放：

| 范围 | 方案 | 例子 |
| --- | --- | --- |
| 只在一个 Widget 内 | `State` + `setState` | 展开/收起、当前 Tab |
| 父子几个 Widget 共享 | 提升到共同父级，回调向下 | 表单值、选中项 |
| 跨页面、跨功能 | `ChangeNotifier` / Riverpod | 登录用户、购物车 |
| 只影响一小块且高频 | `ValueNotifier` | 滚动位置、开关 |

能用局部状态就不要上全局。一个“是否展开”的布尔值放进全局 Store，会让所有订阅者跟着重建，也会让测试多一层依赖。

反过来，登录用户这种跨页面数据放在某个页面的 `State` 里，其他页面只能靠层层传参，最后一定会出现“两个地方各存一份”的问题。

判断标准：这个状态的生命周期，和哪个对象的生命周期一致？

- 和页面一致：放 `State`。
- 和登录会话一致：放应用级状态。
- 和一次请求一致：放 `Future` 或 ViewModel 的局部字段。

状态提升时，数据向下传、事件向上传。父组件持有状态，子组件只接收值和回调，不自己改。

## 生命周期：框架替你安排顺序

Dart CLI 里，代码从上到下执行，结束就退出。Flutter 里，一个 `State` 对象会经历挂载、更新、销毁，每个阶段都有对应的钩子：

| 阶段 | 钩子 | 典型用途 |
| --- | --- | --- |
| 挂载 | `initState` | 创建控制器、发起首次加载 |
| 依赖变化 | `didChangeDependencies` | 读取 `Theme`、`MediaQuery` 后重建派生数据 |
| 配置更新 | `didUpdateWidget` | 父组件传入新参数，重新请求 |
| 销毁 | `dispose` | 释放控制器、取消订阅 |

把 Dart 的 `Future` 接进来，最常见的写法是：

```dart
// Flutter 3.50
class QuotePage extends StatefulWidget {
  const QuotePage({required this.category, super.key});
  final String category;

  @override
  State<QuotePage> createState() => _QuotePageState();
}

class _QuotePageState extends State<QuotePage> {
  late Future<Quote> _quote;

  @override
  void initState() {
    super.initState();
    _quote = fetchQuote(widget.category);
  }

  @override
  void didUpdateWidget(covariant QuotePage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.category != widget.category) {
      _quote = fetchQuote(widget.category);
    }
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Quote>(
      future: _quote,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return Text('加载失败：${snapshot.error}');
        }
        if (!snapshot.hasData) {
          return const CircularProgressIndicator();
        }
        return QuoteCard(quote: snapshot.data!);
      },
    );
  }
}
```

如果不用 `FutureBuilder`，而是自己 `await` 后 `setState`，必须检查 `mounted`：

```dart
// Flutter 3.50
Future<void> _load() async {
  final data = await fetchQuote(widget.category);
  if (!mounted) return;
  setState(() => _quote = data);
}
```

页面在请求返回前被弹出，`State` 已销毁，这时 `setState` 会抛 `setState() called after dispose()`。`mounted` 检查就是防线。

`dispose` 里要成对释放：`TextEditingController`、`ScrollController`、`AnimationController`、`StreamSubscription`、`Timer`。Dart 的 GC 管不了这些注册在框架或原生侧的资源。

## 错误处理：三个入口

Dart CLI 里未捕获异常会打印堆栈并退出进程。Flutter 里进程不能退，错误要分流：

```dart
// Flutter 3.50
import 'dart:ui';
import 'package:material_ui/material_ui.dart';

void main() {
  FlutterError.onError = (details) {
    FlutterError.presentError(details);
    reportToSentry(details.exception, details.stack);
  };

  PlatformDispatcher.instance.onError = (error, stack) {
    reportToSentry(error, stack);
    return true;
  };

  runApp(const QuoteApp());
}
```

`reportToSentry` 是占位，换成你项目里的上报函数，比如 `Sentry.captureException`。

三个入口分工不同：

- `FlutterError.onError` 接框架内部错误：构建失败、布局溢出、手势异常。
- `PlatformDispatcher.instance.onError` 接根 Zone 里的异步错误：未 `await` 的 `Future`、`Timer` 回调。
- `runZonedGuarded` 包住 `runApp`，接管整个 Zone。它能抓到更多错误，但和部分插件冲突，接入前先测。

`return true` 表示“我已经处理”，框架不再打红屏。开发期别这么做，红屏是最快的反馈。

## 测试：同一套断言，不同的驱动

Dart 用 `package:test`，Flutter 用 `flutter_test`，语法几乎一样，多了一个可以驱动界面的 `WidgetTester`：

```dart
// Flutter 3.50
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  testWidgets('卡片显示文字和作者', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: QuoteCard(text: '保持简单', author: 'Dart'),
      ),
    );

    expect(find.text('保持简单'), findsOneWidget);
    expect(find.text('—— Dart'), findsOneWidget);
  });
}
```

`pumpWidget` 建树并渲染一帧，`pump` 推进一帧，`pumpAndSettle` 等到没有动画为止。异步加载的测试要配合 `FakeAsync` 或注入假的 Repository，不要真的等网络。

## 要改掉的 Dart 习惯

| Dart CLI 习惯 | Flutter 里的做法 |
| --- | --- |
| `print` 调试 | `debugPrint`，发布版可关闭 |
| 同步读文件、同步 HTTP | 一律异步，别阻塞 UI 线程 |
| 全局可变变量 | ViewModel、Provider、Riverpod |
| `main` 里 `try/catch` 包一切 | 三个错误入口分工 |
| `exit(0)` 结束程序 | 不要调用，移动端会直接闪退 |
| 顶层代码执行副作用 | 放进 `initState` 或显式初始化流程 |

最后一条特别容易踩。CLI 里顶层写 `final config = loadConfig();` 很自然；Flutter 里这段代码在 `runApp` 之前执行，异常会变成启动黑屏，堆栈还不好看。

## 平台差异

命令行程序只面对一个环境。Flutter App 面对六个平台，每个都有差异。

**生命周期**。App 会切到后台、被系统回收、从后台恢复。需要保存草稿、暂停计时器、刷新 token 时，用 `WidgetsBindingObserver` 监听 `AppLifecycleState`。

**屏幕**。手机、平板、桌面、Web 的尺寸和输入方式都不同。用 `MediaQuery`、`LayoutBuilder` 做响应式，不要写死像素。安全区用 `SafeArea`，刘海和手势条会挡住内容。

**平台通道**。调用相机、定位、文件选择，走的是异步消息。方法通道返回 `Future`，平台侧可能失败、可能不实现。每个调用都要处理 `PlatformException`。

**插件**。同一个功能在不同平台的实现质量不一样。发布前在每个目标平台都跑一遍，不要只在 iOS 模拟器上验证。

**进程**。移动端不要 `exit(0)`。系统认为 App 崩溃，可能会触发恢复流程。要退出界面就 `pop`，要退出 App 就交给系统。

**资源**。图片、字体、配置要声明在 `pubspec.yaml`，路径大小写敏感。Android 和 iOS 的打包规则不同，资源缺失往往在 release 才暴露。

这些差异不需要一次学完。先建立一个意识：Dart 代码是跨平台的，平台能力不是。所有平台相关的东西，都要有失败路径。

类型系统保证代码内部一致，平台差异要靠适配层隔离。先跑通一个平台，再逐个补。

## 接下来学什么

Flutter 卷从这里开始：

1. 环境搭建与第一个 App。
2. Widget 心智模型与布局约束。
3. 状态管理与路由。
4. 网络、数据库、后端。
5. 测试、性能、发布。

你已经有的 Dart 能力会一直用到。接下来新增的是框架规则，不是新语言。

## 从脚本到 App 的迁移清单

拿一个你写过的 Dart CLI 小工具，按下面的清单改成 Flutter App：

1. `print` 的输出变成界面状态。把要显示的数据放进一个不可变模型，再由 Widget 渲染。
2. `stdin` 的输入变成 `TextField` 加提交按钮，输入校验放在提交回调里。
3. 同步文件读写改成异步，加载期间显示进度，失败显示错误和重试。
4. 退出逻辑改成导航。CLI 的 `exit(0)` 在 App 里没有对应语义。
5. 纯逻辑抽成独立函数或类，不 import Flutter。这样它能继续用 `package:test` 测。
6. 需要跨页面共享的状态，提升到共同父级或应用级状态，不要塞进全局变量。
7. 控制器、订阅、定时器在 `dispose` 里释放。
8. 把 CLI 的单元测试保留，再补 Widget 测试覆盖关键交互。

迁移时先保持行为一致，再加新功能。一次改太多，出问题时分不清是迁移错了还是需求变了。

## 常见错误

### 在 build 里发请求

```dart
// 不推荐
Widget build(BuildContext context) {
  fetchQuote(); // 每次重建都发一次
  return const SizedBox();
}
```

`build` 可能一秒钟调用很多次。请求放 `initState`、状态层或事件回调。

### 直接改 Widget 字段

```dart
// 编译错误
widget.text = '新内容';
```

Widget 字段是 `final`。要改显示内容，改上层状态，让框架用新配置重建。

### setState 之前不检查 mounted

```dart
// 不推荐
final data = await load();
setState(() => _data = data);
```

页面可能已经销毁。`await` 之后先 `if (!mounted) return;`。

### 忘记 dispose

```dart
// 不推荐
final controller = TextEditingController();
```

`TextEditingController`、`ScrollController`、`AnimationController`、`StreamSubscription`、`Timer` 都要在 `dispose` 里释放。GC 管不了框架和原生侧注册的资源。

### 跨 await 使用 BuildContext

```dart
// 不推荐
await save();
Navigator.of(context).pop();
```

等待期间页面可能已经不在树上。用 `if (!context.mounted) return;`，或者提前把 `Navigator` 取出来。

### 用 print 调试

```dart
// 不推荐
print('value = $value');
```

发布版里 `print` 仍然输出，可能泄露信息，也影响性能。用 `debugPrint`，或者接日志库按级别输出。

### 以为 build 只调用一次

`build` 的调用次数由框架决定，不是你能控制的。任何“只执行一次”的逻辑，都不该放在 `build` 里。

### late 字段没初始化就使用

```dart
// Dart 3.14
late final Controller controller;
```

声明了 `late` 不等于有值。第一次读取前必须赋值，否则抛 `LateInitializationError`。

## 练习

1. 把最小程序改成显示你自己的三条名言，用 `Column` 排列。
2. 给 `Counter` 加一个“减一”按钮，不允许小于 0。
3. 不看代码，说出 `StatelessWidget` 和 `StatefulWidget` 的区别。

## 检查点

本机 Flutter 3.50.1 已安装。先确认工具链：

```bash
flutter --version
flutter create quote_card
cd quote_card
flutter run
```

预期：

```text
Flutter 3.50.x • channel stable
```

应用启动后显示“名言卡片”标题和一段文字。如果导入 `material_ui` 报找不到包，先确认 Flutter 版本，并执行 `flutter pub add material_ui`。

本章 `main.dart` 是 Flutter 代码，Dart SDK 单独无法解析 Material 依赖，`dart analyze` 不适用。按 `examples/ch22/README.md` 建好 Flutter 工程后，再执行：

```bash
flutter analyze
```

如果当前 SDK 还没有 `material_ui` 包，先换成 SDK 自带的 Material 入口验证行为，等依赖可用再换回来。前 21 章的纯 Dart 示例可以直接在对应目录执行 `dart analyze`。
