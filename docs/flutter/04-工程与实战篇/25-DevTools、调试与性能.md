# 第 25 章 DevTools、调试与性能

界面没有按预期更新，应用偶尔掉帧，或者某个页面占用内存持续增长，这些问题需要先观察运行中的真实状态，再定位原因。Flutter 提供 IDE 调试器、Flutter Inspector、DevTools 和多种性能采样工具。工具本身不解决问题，价值在于把“感觉卡”拆成某一帧、某个线程或某段代码的具体耗时。

## 调试模式与构建模式

Flutter 的调试构建保留断言、热重载和调试服务，适合开发与断点调试。Profile 构建以接近发布构建的方式编译代码，同时保留性能追踪信息，适合分析 UI 卡顿和 CPU 使用。Release 构建面向最终发布，不保留调试服务，性能与启动表现应以 Release 或 Profile 构建为准。

性能问题不要在 Debug 模式或模拟器上直接下结论。Debug 模式启用额外断言，Dart 代码采用即时编译；模拟器也不代表真实设备的 CPU、GPU 和内存特征。官方性能指南要求尽量使用真实 Android 或 iOS 设备，并优先选择目标用户中较慢的机型。Web 的性能分析使用 Chrome DevTools，Dart DevTools 的 Performance 视图面向移动端和桌面端。

在命令行启动 Profile 构建：

```bash
flutter run --profile
```

在 VS Code 中可以把调试配置的 `flutterMode` 设为 `profile`，在 Android Studio 或 IntelliJ 中选择 Flutter 的 Profile 运行入口。分析结束后切回 Debug 或 Release，避免长期把性能采样配置当作开发配置。

## 日志、断言和断点

调试的第一层证据来自日志。`debugPrint` 属于 Flutter foundations 库，适合输出可能被系统日志限流的较长文本；`print` 直接写入标准输出；`dart:developer` 的 `log` 支持名称、级别、错误对象和堆栈，DevTools 的 Logging 视图能按类别筛选。

```dart
import 'dart:developer' as developer;

void reportLoadFailure(Object error, StackTrace stackTrace) {
  developer.log(
    '加载数据失败',
    name: 'notes.data',
    error: error,
    stackTrace: stackTrace,
  );
}
```

日志不要包含密码、访问令牌、完整 Supabase session、签名下载地址或用户隐私字段。生产环境可以保留错误类型、请求标识和时间，但需要过滤响应正文和认证头。只在异常捕获处写一句“失败”通常不足以定位，至少要记录操作名称、错误对象和堆栈。

`assert` 在 Debug 模式检查不变量，例如参数范围、对象状态和不可能出现的分支。断言不应承担用户输入校验，也不应替代服务端权限检查。用户提交的错误数据在 Release 模式仍然会出现。

```dart
void setPageSize(int value) {
  assert(value > 0, '每页数量必须大于 0');
  pageSize = value;
}
```

断点适合检查“为什么走到这里”。在 VS Code 或 Android Studio 的行号旁点击即可设置断点，再以 Debug 启动应用。常用操作包括继续执行、单步跳过、单步进入和单步跳出。断点停在异步 `await` 之后时，先确认当前恢复的是哪个异步调用，再查看局部变量；多个并发请求可能让断点命中顺序和界面顺序不同。

DevTools 的 Debugger 也能查看调用栈和变量。需要条件断点时，可以调用 `debugger(when: condition)`，表达式为真才暂停。日志适合连续观察，断点适合在某个状态下细看对象。

## Flutter Inspector 检查布局与 Widget 树

Flutter Inspector 用来查看 Widget 树、选中设备上的 Widget、读取属性和检查布局约束。它与 DevTools 或 IDE 中的 Flutter 工具集成。工具栏中的 Select Widget Mode 会把设备上的点击转换为树节点选择；Show Implementation Widgets 会显示框架内部组合出来的 Widget。

检查溢出和尺寸异常时，先读 `constraints` 与 `size`。父 Widget 传入约束，子 Widget 在约束内确定尺寸。选中一个 `Row`、`Column` 或子项后，Flex Explorer 会显示主轴、交叉轴、`flex`、`fit`、对齐方式和约束冲突。布局结果不符合预期时，优先检查最大宽度、最小宽度、主轴方向和父级约束，不要只看子 Widget 自己的 `width`。

Inspector 还能启用以下可视化辅助：

- Slow Animations 将动画放慢，便于观察过渡和裁剪边界。
- Show Guidelines 显示布局参考线，Show Baselines 检查文字基线。
- Highlight Repaints 在重绘区域显示彩色边框，用于寻找不必要的重绘。
- Highlight Oversized Images 标出占用内存过大的图片。

这些开关只影响调试显示，不会修改源码。Inspector 中修改部分布局属性也只是临时预览，热重载后会恢复为代码中的值。

## 在代码中转储树结构

当 DevTools 不能连接或需要比较树的变化时，可以调用调试输出函数。`debugDumpApp()` 输出 Widget 树，`debugDumpRenderTree()` 输出 RenderObject 树，`debugDumpLayerTree()` 输出图层树。Render 树中的 `constraints`、`size` 和 `relayoutBoundary` 对布局问题尤其有用。

```dart
import 'package:material_ui/material_ui.dart';

void showDebugTrees() {
  debugDumpApp();
  debugDumpRenderTree();
}
```

这些函数用于本地调试，不应放进常驻业务按钮或生产流程。Widget 树反映不可变声明，Render 树反映布局和绘制对象；先确认是哪一层出了问题，再决定查看哪棵树。

## 性能先看帧时间

Flutter 在 60 Hz 屏幕上按约 16 ms 一帧刷新，在 120 Hz 设备上约为 8 ms。某帧超过预算时会掉帧，用户看到的就是滚动、动画或页面切换卡顿。Flutter 将构建界面和光栅化分开：UI 线程执行 Dart 代码、构建和布局，生成图层树；Raster 线程把图层树交给图形后端绘制。

Performance Overlay 用两条图显示最近帧的耗时。底部通常显示 UI 线程，顶部显示 Raster 线程。白线标示帧预算，红条表示该帧超出预算，但并不直接告诉你是哪行代码慢。应先用 Profile 模式在真机复现，打开 Performance Overlay，判断是 UI 还是 Raster 先出现持续红条。

```text
flutter run --profile
```

运行后可以在 DevTools 的 Performance 视图打开 Performance Overlay，也可以按命令行提示的按键开关。要看某段操作，而不是看整段启动过程：先在应用中反复执行同一滚动、打开页面或提交动作，再在 DevTools 的 Flutter Frames 图中选择慢帧。

Performance 视图提供 Flutter Frames 图、Frame Analysis、Timeline 事件和高级追踪选项。Frame Analysis 会指出被检测到的昂贵操作；Timeline 能展开到具体 Widget 构建、布局、绘制和异步任务。

需要观察哪些 Widget 重建时打开 Track Widget Builds，需要定位布局开销时打开 Track Layouts，需要检查绘制时打开 Track Paints。这些追踪本身有开销，定位结束后应关闭。

在应用入口可以临时开启代码级追踪标志：

```dart
import 'package:flutter/foundation.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';

void main() {
  if (!kReleaseMode) {
    debugProfileBuildsEnabled = true;
    debugProfileLayoutsEnabled = true;
    debugProfilePaintsEnabled = true;
  }
  runApp(const MyApp());
}
```

这些标志会让 Timeline 记录更多事件，也会增加额外开销。它们只在 Debug 和 Profile 模式生效，Release 中会被忽略。

## 找到掉帧来源

如果 UI 图先超预算，优先检查 Dart 侧工作。常见来源包括在 `build()` 中发起网络请求、反复读写文件、解析大 JSON、执行排序或过滤、在没有必要时把 `setState` 放在很高的位置，以及让整个列表在每次动画 tick 时重建。

高频 `setState` 会沿着 State 的后代传播重建；当某个子 Widget 实例与前一次相同，框架可以停止继续向下重建。把变化的范围缩小到真正依赖它的子树，通常比在页面根节点重建更划算。可复用的界面片段优先提取为 `StatelessWidget`，不要用每次 `build` 都重新调用的辅助函数掩盖依赖关系。

动画中不要用 `Opacity` 包住复杂子树，优先用半透明颜色或 `FadeInImage`。`Opacity`、`saveLayer()`、裁剪、阴影和重叠半透明图层都会增加 Raster 侧成本。`saveLayer()` 会分配离屏缓冲区，切换渲染目标在移动 GPU 上代价高。如果在动画里使用 `AnimatedBuilder`，把不依赖动画的子树作为 `child` 传入，避免每个 tick 重复构建它。

列表和网格使用懒构建方法：

```dart
ListView.builder(
  itemCount: notes.length,
  itemBuilder: (context, index) {
    return NoteTile(note: notes[index]);
  },
)
```

`ListView.builder` 与 `GridView.builder` 只构建可见区域附近的项。`children` 构造函数会先创建整组 Widget，长列表容易在进入页面前就产生大量构建工作。网格和列表还可能触发 intrinsic 布局，为了计算统一单元格尺寸而要求所有项返回固有尺寸；固定尺寸或自定义 RenderObject 可以减少第二遍布局，但应先测量再决定。

在构建字符串时，多次循环拼接优先使用 `StringBuffer`。图片要按实际显示尺寸解码，列表缩略图不要读取原始大图后再硬塞进小方框。CPU 密集的解析、图像处理或加密工作可以考虑放到 Isolate；普通网络等待本身已经是异步 I/O，不需要为每个请求新建 Isolate。

## 使用 DevTools 的步骤

一次可复查的性能排查可以按以下顺序进行：

1. 在真实设备安装 Profile 构建，并关闭与问题无关的调试日志。
2. 记录设备、系统版本、屏幕刷新率、复现步骤和当前数据规模。
3. 打开 Performance Overlay，确认是 UI 还是 Raster 持续超预算。
4. 在 DevTools 的 Flutter Frames 图中选中一个慢帧，查看 Frame Analysis。
5. 在 Timeline 中展开构建、布局、绘制、图片解码或网络事件，确认耗时点。
6. 只改一个原因，重复相同步骤，比较同一帧或同一次操作的耗时。
7. 关闭额外追踪，运行单元测试、Widget 测试和 Release 回归。

DevTools 还提供 Memory 和 Logging 视图。Memory 视图可以查看堆对象、内存快照和引用保留路径。持续增长不一定是泄漏，缓存和图片也可能合理占用内存；真正需要处理的是不再使用却仍被长生命周期对象引用的对象。泄漏常见于未释放的 `TextEditingController`、`FocusNode`、动画控制器、`StreamSubscription`、`ChangeNotifier` 和平台监听器。

对象定义 `dispose()` 时，创建它的 State 或容器必须在不再使用时调用。一个长生命周期对象持有闭包时，要确认闭包没有捕获短生命周期的页面 `BuildContext`。闭包只捕获主题或配置的稳定对象，通常比捕获整个页面更安全。

## 常见故障与恢复

界面不更新时，先确认状态是否真的改变，再确认界面是否监听这份状态。局部 State 修改字段后要调用 `setState`；共享的 `ChangeNotifier` 要调用 `notifyListeners`；`ValueNotifier` 要在值变化后通知；异步 Stream 要有监听者。只在 State 字段里改值，UI 不会自动知道。

如果 `setState` 后界面仍不更新，检查是否在 `await` 返回后访问了已销毁的 State，或是否在同一个对象上原地修改集合导致引用没有变化。还要检查 `dispose` 是否取消了订阅，避免订阅把更新写到已经销毁的对象上。

遇到 `setState() called after dispose()`，修复方式是异步间隙后检查 `mounted`，而不是在 `dispose` 后强制调用。遇到布局溢出，不要先加 `SingleChildScrollView` 把问题藏起来；先用 Inspector 检查约束、最小尺寸、Flex 因子和文本换行。遇到 Raster 卡顿，先看是否有大图、阴影、裁剪和 `saveLayer()`，再决定是否引入 `RepaintBoundary`。每个重绘边界都会增加合成和内存成本，不能替代测量。

排查结束时，保留可复现步骤、慢帧位置、改动前后对比和仍存在的限制。不要根据“看起来更流畅”宣布优化完成，也不要为了追求数字删除正确的加载、空数据和失败状态。
