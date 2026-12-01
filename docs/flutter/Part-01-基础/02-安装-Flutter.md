# 02 安装 Flutter

> 前置：[01 Flutter 是什么](01-Flutter-是什么.md) ｜ 下一章：[03 第一个 App](03-第一个-App.md) ｜ 代码：apps/hello_flutter

## 先让屏幕上出现东西

环境配置最容易劝退。原因是大家想一次配好所有平台，结果卡在某个 SDK 上。

更快的做法：先配一个平台，跑起来，再补其他。

## 装之前先想清楚

先决定第一目标平台。Windows 上先跑 Android，macOS 上先跑 iOS 或 Chrome，Linux 上先跑 Web 或 Linux 桌面。

不要一开始就配六个平台。每多一个平台，多一套工具链，出错的面也更大。

磁盘留出至少 30GB。Flutter SDK、Android SDK、模拟器镜像、Gradle 缓存、Xcode 加起来很容易超过这个数。

安装路径不要带空格和中文。部分构建脚本对路径处理不好，出错信息还很难懂。

装完把 SDK 路径记下来。换终端、换 IDE、写 CI，都要用到。

![环境配置的推进顺序](../assets/images/ch02-env-check.png)

图 02-1 一次只推进一个平台（自绘）

![从零到第一个界面](../assets/images/ch02-toolchain.png)

图 02-2 安装、检查、创建、运行（自绘）

## 安装 Flutter 3.50

### 方式一：官方压缩包

从 [docs.flutter.dev/get-started/install](https://docs.flutter.dev/get-started/install) 下载对应系统的 stable 包，解压到固定目录，把 `flutter/bin` 加进 `PATH`。

```bash
export PATH="$PATH:$HOME/development/flutter/bin"
```

写进 `~/.zshrc`，新开终端生效。

### 方式二：FVM

同时维护多个 Flutter 版本时，用 FVM：

```bash
dart pub global activate fvm
fvm install 3.50.0
fvm use 3.50.0
```

FVM 会在项目里生成 `.fvmrc`，团队按同一个版本跑。第 38 章会展开。

### 国内镜像

```bash
export PUB_HOSTED_URL=https://pub.flutter-io.cn
export FLUTTER_STORAGE_BASE_URL=https://storage.flutter-io.cn
```

镜像可能滞后。装不到某个版本时，先临时去掉镜像。

## macOS 从零装一遍

顺序很重要，先装底层工具，再装 Flutter。

第一步，命令行工具：

```bash
xcode-select --install
```

它会装 clang、git 等基础工具。没有它，后面编译原生代码会失败。

第二步，Xcode。从 App Store 或开发者网站装 Xcode 27，装完执行一次：

```bash
sudo xcode-select --switch /Applications/Xcode.app
sudo xcodebuild -runFirstLaunch
```

只做 iOS 的话，Xcode 必须有。只做 Android 和 Web，可以跳过。

第三步，JDK 17。Android Gradle 需要它：

```bash
brew install openjdk@17
```

装完 `java -version` 应该显示 17。系统里有多个 JDK 时，用 `JAVA_HOME` 指定。

第四步，Android Studio。它带 SDK 管理器和模拟器，比自己拼命令行省事。

第一次打开会走安装向导，让它装 SDK Platform、Build-Tools、Platform-Tools 和一份模拟器镜像。

第五步，Flutter SDK，解压到固定目录并写进 `PATH`。

第六步，CocoaPods：

```bash
sudo gem install cocoapods
```

如果项目用 Swift Package Manager，CocoaPods 只在个别老插件上才需要。

## Windows 与 Linux

Windows 需要三样：Git、Android Studio（带 JDK）、Flutter SDK。

装完把 `flutter\bin` 加进系统环境变量 `Path`，不是在某个终端里 `set` 一下。后者重启就没了。

Windows 上跑桌面版还需要 Visual Studio，安装时勾选“使用 C++ 的桌面开发”。

Linux 用 snap 或者直接解压：

```bash
sudo snap install flutter --classic
```

桌面版需要 clang、cmake、ninja、GTK 开发库。缺哪个，`flutter doctor` 会写出来。

Linux 上 Android 设备要配 udev 规则，否则 `adb devices` 看不到手机。这个坑很常见，文档里有现成的规则文件。

## JDK 与 Android SDK

Android 构建失败，一半是版本问题。

Flutter 3.50 的基线是 Java 17、AGP 9.3、Gradle 9.5、compileSdk 36、minSdk 24。四个数字要配套。

检查 JDK：

```bash
flutter doctor -v | grep -i java
java -version
```

让 Flutter 用指定 JDK：

```bash
flutter config --jdk-dir="/Library/Java/JavaVirtualMachines/temurin-17.jdk/Contents/Home"
```

Android SDK 的位置同理：

```bash
flutter config --android-sdk="$HOME/Library/Android/sdk"
```

用命令行装 SDK 组件：

```bash
sdkmanager --install "platform-tools" "platforms;android-36" "build-tools;36.0.0"
sdkmanager --licenses
```

许可证要逐条接受，跳过一个，构建时就会报 `license status unknown`。

`ANDROID_HOME` 和 `ANDROID_SDK_ROOT` 设一个就行，两个都设且不一致，反而会出问题。

## iOS 真机

模拟器不需要账号，真机需要签名。

免费 Apple ID 也能装，但证书七天过期，到期要重新签。适合自己试，不适合团队。

步骤：Xcode 里登录账号，选 Team，Bundle ID 要唯一（比如 `com.yourname.quotecard`），连上手机，信任开发者证书。

手机设置里“通用 → VPN 与设备管理”要手动点信任。不点，应用装上了也打不开。

报 `No profiles for 'com.example.app' were found`，说明 Bundle ID 被别人占了，换一个。

报 `Unable to launch because the device is locked`，解锁手机再跑。

团队开发用 App Store Connect API Key，不要共用一个人的 Apple ID。

## flutter doctor

```bash
flutter doctor -v
```

输出会逐项检查：

```text
[✓] Flutter (Channel stable, 3.50.x, on macOS ...)
[✓] Android toolchain - develop for Android devices
[!] Xcode - develop for iOS and macOS
[✓] Chrome - develop for the web
[✓] Android Studio
[✓] VS Code
[✓] Connected device
```

`[!]` 不一定要马上修。先看你要跑哪个平台：

| 目标 | 必须满足 |
| --- | --- |
| Android | Android SDK、Java 17、一台模拟器或真机 |
| iOS | Xcode 27、CocoaPods 或 SwiftPM、开发者账号 |
| Web | Chrome |
| 桌面 | 对应平台的编译工具链 |

修完再跑一次，直到目标平台是 `[✓]`。

`[!]` 里最容易被忽略的是“Android license status unknown”和“CocoaPods not installed”。前者跑一次许可证命令就好，后者影响 iOS 构建。

`flutter doctor` 偶尔会误报。比如 Xcode 装了但没运行过，它认为组件缺失。打开一次 Xcode，等它装完组件，再跑一次。

doctor 不是装完跑一次就结束。升级 SDK、换 Xcode、装新插件后都要再跑，问题早发现早修。

团队可以把 doctor 的输出放进 issue 模板，省一轮来回。

## 版本号怎么看

`flutter --version` 会打印四行：

```text
Flutter 3.50.1 • channel stable • https://github.com/flutter/flutter.git
Framework • revision ...
Engine • revision ...
Tools • Dart 3.14.0 • DevTools 2.x
```

第一行是版本、通道和仓库地址。版本对不上，先看通道是不是 stable。

Framework revision 是框架代码的提交号，Engine revision 是引擎的提交号。两个号一起，才能唯一确定一个 SDK。

Tools 行写的是 Dart 版本。Flutter 和 Dart 的版本是绑定的，不能单独升级其中一个。

报构建问题时，四个数字都要给。只给“Flutter 3.50”，维护者无法复现。

机器可读的版本：

```bash
flutter --version --machine
```

输出 JSON，CI 里解析版本、做产物标记很方便。

CI 产物里带上这个 JSON，出问题时能对上是哪次构建。

本地调试也可以先对齐版本号，再讨论问题。

两个版本之间的行为差异，往往就是问题本身。

把版本写进 bug 模板，是最省事的一步。

## 编辑器

VS Code 轻，Android Studio 全。两个都装也没问题。

VS Code 需要两个扩展：Dart 和 Flutter。装完打开项目，状态栏会出现设备选择和热重载按钮。

推荐设置：

- 保存时格式化。
- 保存时执行 `flutter analyze` 的快速修复。
- 打开 `dart.previewFlutterUiGuides`，能看到 Widget 层级参考线。

Android Studio 自带 Dart 和 Flutter 插件，调试原生代码更方便。

不管用哪个，命令行都要会。CI、远程服务器、别人机器上，只有命令行。

IDE 找不到 SDK 时，检查它指向的是不是 FVM 的路径。全局 SDK 和项目 SDK 不一致，症状是命令行能过、编辑器报红。

## 模拟器与真机

Android 模拟器在 Android Studio 的 Device Manager 里建。选 API 36 的镜像，别选带 Google Play 的巨大镜像，除非要测支付。

模拟器要开硬件加速。macOS 用 Hypervisor，Windows 用 WHPX 或 HAXM。没开，启动慢到无法使用。

真机打开开发者模式和 USB 调试。连接后 `flutter devices` 能看到，看不到就跑 `adb devices` 排查。

iOS 模拟器从 Xcode 的 Simulator 启动。它没有真实相机、没有蜂窝网络，性能也比真机好。

Chrome 直接 `flutter run -d chrome`。它启动最快，适合调布局。

## 升级与降级

```bash
flutter upgrade
flutter downgrade
flutter channel stable
```

`upgrade` 升到当前通道最新。`downgrade` 回到上一个版本，只能退一步。

想停在一个具体版本，用 FVM 或者手动切 tag。团队项目建议用 FVM，写进 `.fvmrc`。

升级后先跑 `flutter doctor`，再跑 `flutter pub get`，最后跑测试。三步都过再提交。

升级失败想回退，把 SDK 目录切回旧版本，再 `flutter pub get` 一次。缓存的构建产物可能不兼容，必要时 `flutter clean`。

## 网络与代理

Flutter 的下载分三块：SDK、pub 包、原生依赖。三块走的域名不同，配一个不一定管用。

SDK 和 pub 用官方镜像：

```bash
export PUB_HOSTED_URL=https://pub.flutter-io.cn
export FLUTTER_STORAGE_BASE_URL=https://storage.flutter-io.cn
```

Gradle 依赖走 `maven.google.com` 和 Maven Central，国内经常超时。在 `settings.gradle.kts` 里换镜像源，或者给 Gradle 配代理。

CocoaPods 的 spec 仓库很大，第一次 `pod install` 会拉很久。换镜像或者用 CDN 源能快很多。

公司网络有代理时，git、curl、Gradle 要分别配。只配系统代理，命令行工具不一定认。

证书拦截是另一个坑。网关替换了 HTTPS 证书，`flutter pub get` 会报证书错误。把公司根证书装进系统钥匙串，并让 Dart 信任它。

诊断顺序：先用浏览器打开报错的域名。能打开说明是工具配置问题，打不开说明是网络问题。

## 卸载与重装

环境坏了，重装往往比修快。

Flutter SDK 是绿色的，删目录就行。但要同时清三处缓存：`~/.pub-cache`、项目里的 `.dart_tool`、`build/`。

Android SDK 在 `~/Library/Android/sdk`（macOS）或 `%LOCALAPPDATA%\Android\Sdk`（Windows）。删之前确认没有别的项目在用。

Gradle 缓存在 `~/.gradle`，CocoaPods 在 `~/.cocoapods`。这两个目录很大，清理能腾空间，但下次构建会重新下载。

重装后按“目标平台优先”的顺序再走一遍，不要一次配全。

## 团队怎么共用环境

每个人自己装，版本一定不一致。

项目根目录放 `.fvmrc`，写清楚 Flutter 版本。README 里写清楚 JDK、Android SDK、Xcode 的最低版本。

CI 的版本和 `.fvmrc` 保持一致。CI 用 3.50.1，本地用 3.50.0，构建结果可能不同。

报环境问题时，要求附 `flutter doctor -v` 的完整输出。只贴一句“跑不起来”，谁也帮不了。

新成员入职，先跑通一个最小项目，再拉业务代码。业务代码跑不起来，分不清是环境问题还是代码问题。

升级 SDK 由一个人统一做，跑通后通知大家。各自升级，问题会同时爆发，还很难对齐。

## 常用命令

早期只需要记住这几条，其余的用到再查。

| 命令 | 作用 |
| --- | --- |
| `flutter doctor -v` | 检查环境 |
| `flutter devices` | 列出设备 |
| `flutter create` | 新建项目 |
| `flutter pub get` | 装依赖 |
| `flutter pub add <包>` | 加依赖并解析版本 |
| `flutter run -d <设备>` | 运行 |
| `flutter analyze` | 静态检查 |
| `flutter test` | 跑测试 |
| `flutter build web` | 构建 Web |
| `flutter clean` | 清构建产物 |

`flutter pub add` 会自己选一个兼容版本并写进 `pubspec.yaml`。不要手抄网上文章里的版本号，那个号可能已经不存在了。

## 装完之后先做什么

把默认模板改成一句话界面，跑通热重载。

加一个按钮，点一下数字加一，确认状态变化能驱动界面。

改一次主题色，确认 `ThemeData` 生效。

加一个页面跳转，确认路由能用。

这四步做完，你就有了一个可以开始写业务的最小环境。

## 常见错误

### `flutter: command not found`

`PATH` 没配好。确认 `flutter/bin` 在 `PATH` 里，再新开终端。

### `CocoaPods not installed`

iOS 构建需要 CocoaPods。执行：

```bash
sudo gem install cocoapods
```

如果项目已启用 Swift Package Manager，按 Xcode 27 的提示处理，不要同时开两套依赖管理。

### `Android license status unknown`

```bash
flutter doctor --android-licenses
```

逐条接受。需要 Java 17，版本不对会在这里报错。

### 第一次构建很慢

Gradle 要下载依赖，Xcode 要编译 Pods。第一次十分钟很正常，之后有缓存会快很多。

### `Unable to locate Android SDK`

SDK 装了但 Flutter 不知道在哪。跑 `flutter config --android-sdk=<路径>`，或者设 `ANDROID_HOME`。

### `Unsupported class file major version`

JDK 版本和 Gradle 不匹配。Flutter 3.50 用 Java 17，装了 Java 21 或 11 都可能报这个。

### `CocoaPods could not find compatible versions`

`Podfile.lock` 和 `pubspec.lock` 不一致。删掉 `ios/Pods` 和 `Podfile.lock`，重新 `pod install`。

### 模拟器启动黑屏

先等两分钟，冷启动就是慢。一直黑就删掉模拟器重建，或者换一个系统镜像。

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
```

预期：

```text
Flutter 3.50.x • channel stable
Doctor summary: no issues found
```

浏览器打开后能看到“名言卡片”标题和居中的文字。终端出现 `Flutter run key commands`，按 `r` 能热重载。

本机 Flutter 3.50.1 工具链已实测：`flutter pub get`、`flutter analyze`、`flutter build web` 均成功。`flutter run -d chrome` 的热重载属于交互检查点，本章未逐一实测。
