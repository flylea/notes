# 03 第一个 App

> 前置：[02 安装 Flutter](02-安装-Flutter.md) ｜ 下一章：[04 项目结构与工程规范](04-项目结构与工程规范.md) ｜ 代码：apps/hello_flutter

环境检查通过后，先不要配第二个平台。创建一个最小项目，让它在你选定的目标上跑起来，再回头理解目录和工具链。

## 创建项目

```bash
flutter create hello_flutter
cd hello_flutter
flutter run
```

`flutter create` 会生成 Android、iOS、Web、桌面目录，以及 `lib/main.dart`。

常用参数：

```bash
flutter create \
  --org com.example \
  --project-name hello_flutter \
  --platforms=android,ios,web \
  hello_flutter
```

`--org` 决定包名，`com.example` 上架前必须改。改包名很麻烦，创建时就定好。

`--project-name` 必须是合法的 Dart 包名：小写、下划线、不以数字开头。

`--platforms` 只生成需要的平台目录。后面想加，跑 `flutter create --platforms=macos .` 补齐。

模板用 `--template=app`（默认）、`package`、`plugin`、`module`。写插件用 `plugin`，嵌入现有原生应用用 `module`。

Flutter 3.50 的新项目默认使用 `material_ui`，`pubspec.yaml` 里能看到：

```yaml
dependencies:
  flutter:
    sdk: flutter
  material_ui: ^1.0.0
```

版本号以 `flutter pub add` 解析结果为准，不要手抄。

### 目录一眼看懂

```text
hello_flutter/
  lib/
    main.dart          // 入口
  android/             // Android 工程
  ios/                 // iOS 工程
  web/                 // Web 入口
  macos/ windows/ linux/
  test/                // Widget 测试
  pubspec.yaml         // 依赖与资源
```

业务代码只写 `lib/`。原生目录一般不动，除非要改权限、签名、启动图。

## 运行模式

`flutter run` 默认是 debug 模式，带断言、支持热重载。

终端里的快捷键：

| 按键 | 作用 |
| --- | --- |
| `r` | 热重载，保留状态 |
| `R` | 热重启，重置状态 |
| `o` | 切换 Android / iOS 渲染风格 |
| `p` | 显示布局边界 |
| `q` | 退出 |

热重载只替换 Dart 代码。改了 `main`、全局初始化、枚举结构，要按 `R`。改了原生代码，两个都不够，停掉重跑。

profile 模式测性能：

```bash
flutter run --profile
```

release 模式验证发布形态：

```bash
flutter run --release
```

向代码里传配置：

```bash
flutter run --dart-define=API_BASE_URL=http://localhost:3000
```

## create 之后先做五件事

模板能用，但不能直接写业务。

第一，改包名。`--org` 写错了，上架前再改要动 Android 的 `applicationId`、iOS 的 Bundle ID、推送配置，很麻烦。

第二，配 lint。把 `analysis_options.yaml` 换成团队规则，跑一次 `flutter analyze` 确认没有遗留警告。

第三，删示例代码。`main.dart` 里的计数器留着，会让人以为那是架构。

第四，`git init` 并提交一次。有了基线，后面的改动才有 diff 可看。

第五，配 CI。哪怕只有 `analyze` 和 `test` 两步，也比没有强。

这五件事半小时能做完，省掉的是后面几个月的返工。

## 第一个界面

把 `lib/main.dart` 改成：

```dart
// Flutter 3.50 / Dart 3.14
import 'package:material_ui/material_ui.dart';

void main() => runApp(const HelloApp());

class HelloApp extends StatelessWidget {
  const HelloApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Flutter 基础示例',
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
      appBar: AppBar(title: const Text('Flutter 基础示例')),
      body: const Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Text(
            '第一个 App 跑起来了。',
            style: TextStyle(fontSize: 28, height: 1.5),
          ),
        ),
      ),
    );
  }
}
```

保存，终端里按 `r` 触发热重载。界面应该立刻变化，不需要重启。

## 设备与运行

```bash
flutter devices
flutter run -d chrome
flutter run -d <device-id>
```

没有真机时，Android 模拟器、iOS Simulator、Chrome 都能跑。Web 最快，适合验证布局；移动端模拟器更接近真实体验。

`flutter devices` 会列出所有可用设备，包括模拟器和已经连接的真机。

Android 无线调试（Android 11 以上）：

```bash
adb pair 192.168.1.10:37000
adb connect 192.168.1.10:5555
```

配对码在手机的“无线调试”里，一次有效。换网络要重新配。

同时连了多台设备时，`flutter run` 会问你要哪一台。直接用 `-d` 指定更快。

`-d all` 会同时推到所有设备，适合验证多端表现，但会占满终端输出。

## 跑不起来时怎么查

不要从“重装”开始。按顺序缩小范围，通常五分钟能定位。

第一步，`flutter doctor -v`。先看目标平台是不是 `[✓]`，不是就先修它。

第二步，`flutter pub get`。依赖没装好，后面的命令全是连锁报错。

第三步，`flutter clean` 再 `pub get`。构建产物损坏时，这一步能解决大部分玄学问题。

第四步，换一个最小项目。`flutter create tmp_check && cd tmp_check && flutter run`。新项目也跑不起来，说明是环境问题；能跑，说明是项目配置问题。

第五步，看完整日志，不要只看最后一行。Flutter 的报错经常把根因放在前面，后面是一串“由此导致”。

第六步，确认版本。`flutter --version`、`java -version`、`pod --version`、`node -v`，四个数字对一遍。

第七步，查 issue。把报错的关键句加上版本号去搜，多半有人踩过。

第八步，才是重装。前面七步都排除了，重装的收益才高。

## 第一次跑通的标志

不是“终端没报错”，是四件事都成立。

界面上出现了你写的内容，不是默认的计数器。

按 `r` 改颜色，界面立刻变，状态还在。

按 `R` 热重启，状态重置，界面仍然是你的内容。

`flutter analyze` 输出 `No issues found!`。

四条都满足，环境才算真的通。只满足第一条，后面还会踩坑。

## 第一次构建在忙什么

第一次 `flutter run` 慢，是因为要做四件事：下载 Dart 依赖、编译引擎绑定、构建原生工程、安装到设备。

Android 侧，Gradle 要下载 AGP、Kotlin 插件和一堆库。缓存之后，增量构建通常几十秒。

iOS 侧，CocoaPods 要解析依赖并编译 Pods。第一次十几分钟很常见。

Web 侧最快，因为不需要原生工具链。改一行代码，两三秒就能看到。

知道时间花在哪，就不会误以为“Flutter 很慢”。慢的是第一次，不是日常。

## 装完之后先别做什么

别急着装十个包。环境刚通，装一堆依赖，出问题分不清是谁的。

别急着上状态管理。先用 `setState` 把界面跑起来，知道状态变化怎么触发重建，再选框架。

别急着改原生工程。先确认默认模板能跑，再动权限、签名、启动图。

别急着配全部平台。一个平台跑通，比六个平台都半通有用。

别急着优化包体积。功能还没写完，优化没有基准。

## 练习

1. 跑 `flutter doctor -v`，把目标平台的未通过项记下来并修掉。
2. 改 `MaterialApp` 的 `colorSchemeSeed`，观察主题色变化。
3. 用 `flutter run -d chrome` 和移动模拟器各跑一次，比较布局差异。
4. 删掉 `main.dart` 的全部模板代码，用 30 行写一个只有标题和一段文字的页面。
5. 故意把 `PATH` 改错，观察报错，再改回来。知道报错长什么样，下次才不会慌。

## 检查点

```bash
flutter --version
flutter doctor
cd apps/hello_flutter
flutter analyze
flutter run -d chrome
```

预期：

```text
Flutter 3.50.x • channel stable
No issues found!
```

浏览器打开后能看到“Flutter 基础示例”标题和居中的文字。终端出现 `Flutter run key commands`，按 `r` 能热重载。

本机 Flutter 3.50.1 工具链已实测：`flutter pub get`、`flutter analyze`、`flutter build web` 均成功。`flutter run -d chrome` 的热重载属于交互检查点，本章未逐一实测。
