# 第 24 章 Flutter 进阶主题

掌握常用 Widget 后，还要理解 InheritedWidget 的数据传递、RepaintBoundary 的重绘边界、CustomPainter 的自定义绘制和 Flutter 与 Dart 异步模型的衔接。这些主题常被旧教程当作“高级技巧”零散展示。把它们放回三棵树和渲染管线中，才能判断什么时候需要，什么时候只是增加复杂度。

## InheritedWidget 向下共享数据

`InheritedWidget` 把不可变数据放进树中，后代通过 `of(context)` 订阅。Theme、MediaQuery 和方向信息都基于这一机制。自定义应用配置可以写成：

```dart
class AppSettings extends InheritedWidget {
  const AppSettings({
    super.key,
    required this.themeMode,
    required super.child,
  });

  final ThemeMode themeMode;

  static AppSettings of(BuildContext context) {
    final settings =
        context.dependOnInheritedWidgetOfExactType<AppSettings>();
    assert(settings != null, '缺少 AppSettings 祖先');
    return settings!;
  }

  @override
  bool updateShouldNotify(AppSettings oldWidget) {
    return themeMode != oldWidget.themeMode;
  }
}
```

上面的类把主题模式作为不可变数据暴露给后代，`updateShouldNotify` 仅在值变化时触发依赖者重建。把配置放在根附近：

```dart
AppSettings(
  themeMode: themeMode,
  child: const MaterialApp(home: HomePage()),
)
```

把 `AppSettings` 放在 `MaterialApp` 之上，所有后代都能从同一个位置读取配置。后代读取：

```dart
final mode = AppSettings.of(context).themeMode;
```

`dependOnInheritedWidgetOfExactType` 建立依赖。`updateShouldNotify` 返回 true 时，依赖它的后代重建。只在回调中读取一次、不希望订阅更新时使用 `getInheritedWidgetOfExactType`。InheritedWidget 保存的值应引用稳定对象或不可变配置，不应把它当作任意可变全局数据库。

## RepaintBoundary 与重绘范围

`RepaintBoundary` 在父子之间建立新的绘制边界。边界内的内容重绘不一定带动外部，适合频繁变化的小区域，例如动画指示、波形或进度环。

```dart
const Row(
  children: [
    Text('静态标题'),
    RepaintBoundary(
      child: AnimatedProgressRing(),
    ),
  ],
)
```

它不会阻止 Widget 重建或布局，只影响绘制层。每个边界还可能增加合成与内存成本，把 RepaintBoundary 加到所有地方反而变慢。用 DevTools 的 Repaint Rainbow 和性能跟踪确认某层确实反复重绘，再测量添加边界后的结果。

## CustomPainter 自定义绘制

普通布局无法表达图表、波形或特殊背景时，用 `CustomPaint` 和 `CustomPainter` 在画布上绘制。

```dart
class ProgressArc extends StatelessWidget {
  const ProgressArc({super.key, required this.progress});

  final double progress;

  @override
  Widget build(BuildContext context) {
    return CustomPaint(
      size: const Size(80, 80),
      painter: ArcPainter(
        progress: progress.clamp(0, 1),
        color: Theme.of(context).colorScheme.primary,
      ),
    );
  }
}

class ArcPainter extends CustomPainter {
  ArcPainter({required this.progress, required this.color});

  final double progress;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = 8;

    canvas.drawArc(
      rect.deflate(4),
      -math.pi / 2,
      math.pi * 2 * progress,
      false,
      paint,
    );
  }

  @override
  bool shouldRepaint(covariant ArcPainter oldDelegate) {
    return oldDelegate.progress != progress || oldDelegate.color != color;
  }
}
```

`paint` 不创建 Widget，也不应执行异步请求。它只根据输入向 Canvas 提交命令。`shouldRepaint` 在输入不变时返回 false，减少重绘。频繁创建 Paint、Path 或图片解析可能成为开销，应在性能和可读性之间选择。

自定义绘制不自动获得无障碍语义。图表要同时提供文字摘要和语义标签，命中测试需要自行实现时提供足够大的交互区域。手势与绘制坐标都以传入的局部尺寸为准，兼容不同像素密度。

## Flutter 中使用 Future 与 Stream

Dart 的 `Future`、`Stream`、错误传播和取消边界的完整语法放在 [Dart 异步基础](../../dart/12-异步基础.md)与 [Stream 与生成器](../../dart/13-Stream-与生成器.md)。在 Flutter 中还要把它们与生命周期、界面状态和重建连接。

`FutureBuilder` 适合绑定一个已启动的 Future：

```dart
FutureBuilder<Note>(
  future: loadNote(),
  builder: (context, snapshot) {
    if (snapshot.hasError) {
      return ErrorView(onRetry: reload);
    }
    if (!snapshot.hasData) {
      return const Center(child: CircularProgressIndicator());
    }
    return NoteView(note: snapshot.data!);
  },
)
```

不要在 `build` 中直接写 `future: repository.load()`，因为每次重建都会发新请求。Future 在 `initState` 或事件回调创建并保存。FutureBuilder 也不负责取消网络请求，页面关闭后仍可能后台完成。

`StreamBuilder` 订阅持续值，每次收到事件就重建 builder。高频流应只包裹真正显示变化的小区域，并在 State 销毁时取消手动订阅。认证与 Realtime 通道应在业务边界统一管理，不在多个 Widget 各自重复订阅。

## 异步间隙、卸载与并发

任何 `await` 后访问 `BuildContext`，都先检查 `context.mounted`；访问 State 字段或调用 `setState`，先检查 `mounted`。页面关闭后继续导航或显示 SnackBar 是常见崩溃来源。

多次并发请求要明确顺序。搜索输入适合请求序号加防抖，提交表单要禁用重复点击，列表分页只允许一个加载任务。`Future.wait` 会让多个任务并发，但不会在失败时自动取消其他任务，也不会限制并发数量。

CPU 密集计算使用 isolate 的方式放在 [Isolate 与并发](../../dart/19-Isolate-与并发.md)。只把真正阻塞主 isolate 的工作移走，普通网络等待用异步 I/O 即可，不需要每个请求新建 isolate。

## 扩展边界与可维护性

InheritedWidget 适合稳定配置，RepaintBoundary 适合确认过重绘的局部，CustomPainter 适合布局系统无法表达的图形，Builder 适合生命周期限定的异步读取。它们都有明确职责，不应成为绕开状态管理和组件拆分的捷径。

性能优化以测量为前提：先记录问题场景、设备、构建模式与帧时间，再定位 rebuild、layout、paint、图片解码或主线程阻塞。没有测量的“优化”会增加代码复杂度，却未必改善用户看到的结果。
