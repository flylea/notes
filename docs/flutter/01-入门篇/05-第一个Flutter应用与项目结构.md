# 第 5 章 第一个 Flutter 应用与项目结构

第一次运行 Flutter 应用，要确认三件事：项目能创建，目标设备能被识别，修改 Dart 代码后界面能更新。计数器示例代码短，却包含入口、根 Widget、State、`setState`、主题和布局，适合用来认识一个项目的最小闭环。

## 创建并选择运行设备

在终端执行：

```bash
flutter create hello_flutter
cd hello_flutter
flutter devices
flutter run
```

`flutter create` 生成 Dart 代码、测试、各平台宿主工程和 `pubspec.yaml`。`flutter devices` 列出可用设备，例如已启动的 Android 模拟器、iOS 模拟器、Chrome 或桌面设备。存在多个设备时执行 `flutter run -d <device-id>`。

运行时终端会显示调试服务信息。修改 `lib/main.dart` 并保存后，可以输入 `r` 热重载。修改不再适合热重载时输入 `R` 热重启。调试运行在 Dart VM 上，发布构建才会采用提前编译。

## Flutter 3.50 的 Material 导入

从 Flutter 3.50 开始，框架内置的 `package:flutter/material.dart` 已弃用，Material 组件由独立包 `material_ui` 提供。Cupertino 同理使用 `cupertino_ui`。在项目目录添加依赖：

```bash
flutter pub add material_ui
```

新示例统一写：

```dart
import 'package:material_ui/material_ui.dart';
```

需要 iOS 风格组件时再执行 `flutter pub add cupertino_ui`。旧教程若仍导入 `package:flutter/material.dart`，代码可能暂时能运行，但会收到弃用提示。第三方包尚未迁移时，按官方迁移文档使用兼容桥，不要长期把旧导入混进新代码。

## 最小计数器应用

下面的代码实现点击按钮增加计数。应用根、页面、State 和界面全部放在一个文件里，便于观察关系。

```dart
import 'package:material_ui/material_ui.dart';

void main() {
  runApp(const CounterApp());
}

class CounterApp extends StatelessWidget {
  const CounterApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Flutter 计数器',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: Colors.deepPurple,
        ),
      ),
      home: const CounterPage(title: '计数器'),
    );
  }
}

class CounterPage extends StatefulWidget {
  const CounterPage({super.key, required this.title});

  final String title;

  @override
  State<CounterPage> createState() => _CounterPageState();
}

class _CounterPageState extends State<CounterPage> {
  int _count = 0;

  void _increment() {
    setState(() {
      _count++;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Text('你点击了按钮多少次？'),
            const SizedBox(height: 8),
            Text(
              '$_count',
              style: Theme.of(context).textTheme.headlineMedium,
            ),
          ],
        ),
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: _increment,
        tooltip: '增加',
        child: const Icon(Icons.add),
      ),
    );
  }
}
```

`main` 调用 `runApp`，把 `CounterApp` 放进根位置。`MaterialApp` 提供 Material 设计所需的方向、主题、导航和本地化环境。`home` 指向 `CounterPage`。

`CounterPage` 继承 `StatefulWidget`，它保存标题参数并创建 `_CounterPageState`。计数字段 `_count` 放在 State 中，因为按钮点击后会改变它。`_increment` 在 `setState` 回调里增加数字，框架随后重新执行 `build`，新的 `Text` 描述显示更新后的值。

`Scaffold` 提供页面骨架，`AppBar` 是顶部栏，`Center` 和 `Column` 把内容放在中间并纵向排列，`FloatingActionButton` 接收点击回调。布局为什么这样工作会在第 8 章详细解释。

## 项目目录中每一部分的作用

新项目的顶层结构大致如下：

```text
hello_flutter/
├── android/
├── ios/
├── web/
├── linux/
├── macos/
├── windows/
├── lib/
│   └── main.dart
├── test/
│   └── widget_test.dart
├── pubspec.yaml
├── pubspec.lock
├── analysis_options.yaml
└── README.md
```

`lib/` 放 Dart 源码，应用的入口默认是 `lib/main.dart`。`test/` 放单元测试和 Widget 测试。`android/`、`ios/`、`web/` 和桌面目录是各平台宿主工程，权限、签名、包名和启动配置在这里修改。

`pubspec.yaml` 声明项目名称、Dart SDK 约束、Flutter 环境、第三方依赖、开发依赖和资源。`pubspec.lock` 记录实际解析出的依赖版本，应用项目应把它提交到版本控制，保证团队与 CI 使用相同解析结果。库项目对锁文件的策略不同，因为下游应用需要自行解析版本。

`analysis_options.yaml` 配置静态分析和 lint 规则。`README.md` 属于新建应用模板的说明文件，不属于本教程的章节。教程正文不依赖项目 README。

## pubspec 与依赖管理

项目声明示例：

```yaml
name: hello_flutter
description: 第一个 Flutter 应用
publish_to: none
version: 1.0.0+1

environment:
  sdk: ^3.14.0

dependencies:
  flutter:
    sdk: flutter
  material_ui: ^1.14.0

dev_dependencies:
  flutter_test:
    sdk: flutter

flutter:
  uses-material-design: true
```

实际项目通过 `flutter pub add material_ui`、`flutter pub add supabase_flutter` 等命令写入当前可兼容版本，不建议手写 `any` 或照搬旧文章的版本号。带 `dev_dependencies` 的包只用于开发和测试，不进入运行时依赖图。

常用命令如下：

```bash
flutter pub add dio
flutter pub remove dio
flutter pub get
flutter pub outdated
```

升级依赖前先看 changelog 与 breaking changes。`flutter pub upgrade` 会解析允许范围内更新的版本，可能改变直接和传递依赖；升级后要运行静态分析和测试。

## 让项目保持可维护

初学时把所有示例写在 `main.dart` 没有问题。功能增加后，按业务边界拆分页面、Widget、模型和服务，而不是按文件类型建立巨大的 `models/`、`utils/` 文件堆。一个功能目录可以包含自己的页面、组件、数据访问和测试。

平台目录只在需要权限、签名、原生入口或插件配置时修改。可共享的 Dart 代码留在 `lib/`，不要把业务逻辑写进 Android 或 iOS 宿主工程。需要原生能力时用插件接口封装，让上层 Widget 不依赖具体平台实现。

提交前至少运行：

```bash
dart format lib test
flutter analyze
flutter test
```

静态分析能发现类型、导入和 lint 问题，测试只能证明已覆盖的行为。第一次运行成功后，下一步应熟悉 Widget 和布局，而不是继续堆功能。
