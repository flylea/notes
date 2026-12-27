# 第 2 章 Flutter 如何工作

Flutter 界面不是一组永久存在的控件对象。每次状态变化时，应用用新的 Widget 配置描述下一帧界面，Flutter 比较新旧配置，复用能继续使用的 Element 和 RenderObject，再计算布局、绘制并合成画面。理解这条路径，才能解释为什么修改字段后界面会变化，为什么 `const` 能减少重建，以及为什么 `setState` 不会立刻执行绘制。

## 从 Dart 代码到屏幕

一个 Flutter 应用启动后，Dart 入口调用 `runApp`，传入根 Widget。框架根据 Widget 创建 Element，再由 Element 创建或更新 RenderObject。RenderObject 负责布局、绘制、命中测试和无障碍语义，引擎把这些结果合成到屏幕上。

用户点击按钮或收到网络响应时，应用状态发生变化。`setState` 或可监听对象通知框架某一部分需要更新。框架在下一帧重建对应 Widget，更新 Element 树，布局发生变化的 RenderObject 重新计算尺寸和位置。画面更新由引擎完成，Dart 代码只提交描述和状态。

官方如何工作的系列把这个过程拆成应用架构、Widget 树、State 生命周期、RenderObject、布局绘制和平台嵌入六部分。这里先建立整体模型，后续章节再逐项展开。

## 分层架构

Flutter 体系从下到上分为平台、引擎、框架和 Dart 应用。平台嵌入层用适合操作系统的语言实现，负责应用入口、窗口、输入、无障碍和消息循环。引擎主要用 C++ 编写，包含图形、文字排版、Dart 运行时和工具链。框架提供基础库、渲染层和 Widget 组合 API。Material 与 Cupertino 组件位于框架之上的独立设计包。

分层让开发者通常只接触 Widget 和 Dart 对象。需要调用平台能力时，通过插件或平台通道跨过边界；需要自定义图形时，可以使用绘制 API；只有开发引擎、嵌入器或底层插件时，才需要直接修改 C++ 或平台工程。

## Widget 树、Element 树和 RenderObject 树

Widget 是对界面的不可变配置。`Text` 保存文本和样式参数，`Padding` 保存内边距和子 Widget，`Column` 保存排列方向与子项。Widget 本身不是长期保留的绘制对象，重建时框架会创建新的配置实例。

Element 是某个位置上的持久节点。它知道当前 Widget 是谁，保存父节点和子节点关系，并决定复用、更新还是替换底层对象。Element 还负责持有 State、注册依赖和安排重建。两个 Widget 是否兼容，要看运行时类型与 `key`，不能只看视觉结果。

RenderObject 负责实际计算和绘制。它接收父节点传来的约束，计算自身大小，摆放子节点，把绘制指令交给图层。`StatelessWidget` 和 `StatefulWidget` 本身不直接绘制，它们组合其他 Widget；真正产生尺寸和绘制行为的是 RenderObjectWidget 对应的 RenderObject。

![Widget、Element 与 RenderObject 的关系](../assets/flutter-three-trees.png)

*图 2-1 Flutter 的 Widget、Element 和 RenderObject 三类树，来源：docs.flutter.dev/resources/architectural-overview。*

一次重建先创建新的 Widget 配置。Element 比较新旧类型与 key，兼容时更新引用并通知子节点；Element 再决定 RenderObject 是否需要更新。不是每次重建都会重新创建 State，也不是每个 Widget 都拥有一个直接绘制屏幕的 RenderObject。

## 声明式界面

命令式界面拿到一个按钮对象，直接调用方法修改文字和颜色。声明式界面把“当前数据应该对应什么界面”写进 `build`：计数是 3，就返回显示 3 的 Widget；计数改变，框架再次调用 `build` 得到新的描述。

```dart
class CounterText extends StatelessWidget {
  const CounterText({super.key, required this.count});

  final int count;

  @override
  Widget build(BuildContext context) {
    return Text('当前计数：$count');
  }
}
```

`CounterText` 不缓存一个长期存在的 `Text` 对象。父组件传入新 `count` 时会创建新的 `CounterText` 配置，其 `build` 返回新的 `Text` 配置。Element 识别两个 `Text` 兼容后更新配置，最终屏幕显示新数字。

声明式模型要求界面是状态的函数。计数显示错误时，应检查状态值和 `build` 的映射。直接保存控件引用再调用 `setText` 会绕过框架的重建过程，后续代码也更难推理。

## State 的生命周期

`StatefulWidget` 分成不可变配置和可变 State 两个对象。Widget 每次重建可以更换，State 在 Element 生命周期内保留。State 创建后依次经历以下主要阶段：

1. `createState` 创建 State。
2. 框架把 State 关联到 Element，随后调用 `initState`。这里初始化控制器、订阅和只依赖自身的字段。
3. `didChangeDependencies` 在首次构建前调用，也会在继承的依赖变化时再次调用。依赖 `Theme`、`MediaQuery` 或 `InheritedWidget` 的初始化可以放这里。
4. `build` 根据当前配置和状态返回 Widget 描述。
5. 父组件提供新配置时调用 `didUpdateWidget`，可以比较新旧字段并调整资源。
6. Element 离开树时调用 `dispose`，释放控制器、取消订阅、关闭流监听。

`setState` 标记当前 State 需要重建。回调必须同步修改状态，异步工作应在回调外等待，完成后再调用 `setState`。框架会把多次标记合并到下一帧，所以调用 `setState` 后不能假定下一行已经完成布局或绘制。

## 约束向下，尺寸向上

父 RenderObject 向下传递约束，子节点在约束允许的范围内选择自己的尺寸，再把尺寸报告给父节点。父节点知道子节点大小后决定它的位置。约束描述最小和最大宽高，最终尺寸由子节点与约束共同决定。

![布局约束与尺寸关系](../assets/flutter-constraints-sizes.png)

*图 2-2 约束向下传递，尺寸向上返回，来源：docs.flutter.dev/resources/architectural-overview。*

常见的布局错误来自约束。把可滚动列表直接放进无界高度的 `Column`，列表不知道要占多少高度，就会报告约束错误。用 `Expanded` 要求子项填满剩余空间，也必须放在具有明确主轴方向的 `Row`、`Column` 或 `Flex` 中。

## 绘制与合成

RenderObject 完成布局后生成绘制命令。框架把相邻内容组织到图层，引擎把图层合成到画面。发生变化时，框架尽量只重建被标记的部分，并排除布局结果没有变化的绘制工作。

![Flutter 渲染管线](../assets/flutter-render-pipeline.png)

*图 2-3 Flutter 从 Widget 到帧的渲染管线，来源：docs.flutter.dev/resources/architectural-overview。*

真正性能问题要通过性能视图定位。Widget 重建次数多不一定导致掉帧，昂贵的是重建后发生的布局、绘制、图片解码或主线程阻塞。`const`、`RepaintBoundary` 或列表懒加载都是针对具体环节的工具，不是看到 `build` 被调用就立即添加优化。

## 平台嵌入与通道

移动操作系统不能直接运行一个 Flutter 场景。嵌入器负责创建渲染表面、输入事件循环和系统服务入口。Android 使用 Java 与 C++ 组件，iOS 和 macOS 使用 Swift、Objective-C 与 C++ 组件，Windows 与 Linux 也有对应嵌入器。

需要访问相机、定位或原生 SDK 时，Dart 通过平台通道发送消息。原生端接收方法调用并返回结果，事件流则可由原生端持续发送。通道消息需要序列化，传递高频大块数据会产生成本。官方和社区插件通常已经封装这些工作，只有现有插件不满足需求时才手写平台代码。

![平台通道通信示意](../assets/flutter-platform-channels.png)

*图 2-4 Dart 与宿主平台之间的平台通道，来源：docs.flutter.dev/resources/architectural-overview。*

## 热重载做了什么

调试运行时，Dart 代码在虚拟机上执行。热重载把修改后的源码编译成新内核文件，注入正在运行的应用，再触发 Widget 重建。State 对象通常保留，所以表单输入、滚动位置和计数器值可以继续存在。

热重载有边界。顶层字段只在初始化时求值，修改初始化逻辑后可能仍需热重启。Widget 结构修改若无法沿用旧 Element，会重新创建对应 State。插件注册、原生代码、资源清单和部分静态常量需要重新构建应用。遇到状态与新代码不一致时，先热重启；原生配置变化则重新运行 `flutter run`。

## 工作模型对开发的约束

Flutter 的模型可以概括为：不可变 Widget 描述界面，Element 保留位置与关系，RenderObject 完成布局绘制，State 保存局部可变数据，约束与尺寸双向传递，平台嵌入器连接操作系统。之后的布局、动画、性能和平台章节都会回到这些对象，而不是把 Widget 当成可直接操控的原生控件。
