# 第 4 章 安装 Flutter 与配置开发环境

安装 Flutter 的目标是得到一套能创建、运行、调试和构建应用的稳定工具链。Flutter SDK 自带对应版本的 Dart SDK，不需要另装一个 Dart 来运行 Flutter。教程基线是 Flutter 3.50.4 与 Dart 3.14.4，正式安装前以官方归档和稳定通道为准。

## 选择操作系统与目标平台

Android、Web 和 Windows 桌面可以在 Windows、macOS 或 Linux 上开发和构建，具体取决于目标工具链。iOS 和 macOS 应用必须在安装了 Xcode 的 macOS 上构建。Linux 桌面构建需要对应系统开发库。只做 Web 练习时，可以先用 Chrome 验证环境，再补 Android 或 iOS 工具链。

Flutter 官方正在推进 Intel Mac 支持退场，未来版本面向 Apple Silicon。仍在使用 Intel Mac 的读者应查阅当前系统要求和支持策略，不要照搬历史教程中的最低 macOS 版本。

## 通过 VS Code 快速安装

官方当前推荐的一条路径是在 VS Code 中安装 Flutter 扩展。扩展会同时安装 Dart 扩展，并能下载 SDK、设置 PATH 和创建项目。

1. 安装 VS Code 或兼容 Code OSS 的编辑器。
2. 打开扩展视图，搜索 Flutter，安装官方 Flutter 扩展。
3. 打开命令面板，执行 `Flutter: New Project`。
4. 编辑器询问 SDK 位置时选择下载，指定 SDK 目录并等待克隆完成。
5. 下载结束后选择把 SDK 加入 PATH。
6. 关闭并重新打开终端和编辑器，让环境变量生效。

Windows 还需要 Git for Windows。macOS 需要 Xcode Command Line Tools，可运行 `xcode-select --install`，然后按系统对话框完成安装。Linux 需要 `curl`、`git`、`unzip`、`xz-utils`、`zip` 和 `libglu1-mesa` 等基础包。具体包管理器命令随发行版不同，先按官方安装页选择系统。

## 手动安装到固定目录

团队或需要多版本切换时，通常手动安装 SDK。先准备 Git，再把官方 stable 分支克隆到没有中文路径和空格的目录：

```bash
git clone https://github.com/flutter/flutter.git -b stable "$HOME/development/flutter"
```

把 `bin` 加入 shell 配置。macOS 使用 zsh 时可把下面一行放入 `~/.zshrc`，Linux 使用 bash 时通常放入 `~/.bashrc`：

```bash
export PATH="$PATH:$HOME/development/flutter/bin"
```

重新打开终端或重新加载配置文件后，执行：

```bash
flutter --version
flutter doctor -v
```

`flutter --version` 显示 Flutter 与 Dart 版本。`flutter doctor -v` 检查 SDK、Android、Xcode、Chrome 和桌面工具链。检查项只对准备开发的平台要求通过。例如不开发 Android，可以先忽略 Android Studio 警告；准备构建 iOS 时，Xcode、CocoaPods 和签名环境必须完整。

## 配置 Android

Android 开发需要 Android Studio、Android SDK、命令行工具和一个可用设备。可以用 Android Studio 安装 SDK，也可以用 VS Code 配合 Android 工具链。创建模拟器后，先启动模拟器，再运行应用。

Flutter 3.50 对构建工具的最低要求明显提高。官方 breaking changes 给出 Android Gradle Plugin 9.1.1、Gradle 9.3.1、Kotlin Gradle Plugin 2.4.10 和 JDK 17 的最低值；Flutter 3.50 模板默认版本更高，并且暂不支持 AGP 10。

升级 Flutter 不会自动修改已有项目的 `android/` 配置。旧项目出现依赖版本校验错误时，应按当前迁移指南更新 AGP、Gradle 和 Kotlin，并重新运行构建。

新项目直接使用当前 Flutter 模板，通常已经包含兼容的工具链版本。不要从旧教程复制 `build.gradle` 中的固定版本，除非项目确实需要迁移步骤。

## 配置 iOS 与 macOS

iOS 构建需要 macOS、完整 Xcode、命令行工具和 CocoaPods。首次运行前在 Xcode 中完成组件安装与许可确认。真机调试还需要 Apple 开发者账号和签名团队。

从 Xcode 运行模拟器或连接真机后，执行 `flutter devices` 查看 Flutter 能否识别。签名失败属于 Xcode 工程与证书问题，Flutter 构建命令无法绕过。先确认用 Xcode 能运行一个最小 iOS 项目，再加 Flutter。

## 配置 Web 与桌面

Web 开发只需要 Chrome 或其他受支持浏览器。执行 `flutter devices` 能看到 Chrome 后，可用 `flutter run -d chrome` 启动调试。浏览器调试方便，但插件行为、跨域、存储和性能仍要用目标浏览器验证。

Windows、Linux 和 macOS 桌面构建先在系统层安装官方列出的编译器与系统库。运行 `flutter doctor -v` 查看缺少的组件，再逐一补齐。桌面目标使用不同的插件实现，移动端可用的包不一定提供桌面实现。

## 验证环境是否真的可用

`flutter doctor` 只检查工具是否存在与基础配置是否正确。最终要以创建和运行项目为准：

```bash
flutter create hello_flutter
cd hello_flutter
flutter run
```

没有检测到设备时，先执行 `flutter devices`。只有一个设备时 `flutter run` 会自动选择；有多个设备时使用 `-d` 指定设备 ID。热重载执行 `r`，热重启执行 `R`，退出运行执行 `q`。

## Android 工具链升级错误

升级 Flutter 后，旧项目可能报告 Android Gradle Plugin 版本低于最低值。先检查 `android/settings.gradle.kts` 或 `android/settings.gradle` 中的插件版本，再检查 `gradle-wrapper.properties` 中的 Gradle 版本。按 Flutter 3.50 迁移文档升级，并确认 AGP 没有进入尚不支持的 10.x。

直接跳过依赖校验只能让构建继续尝试，不能证明项目兼容。生产项目应完成工具链迁移。

## `flutter doctor` 报告多个错误

先处理准备使用的平台，不要一次修所有系统项。只做 Web 时，Chrome 和 Flutter 通过即可开始；准备 Android 时，依次确认 Android Studio、SDK、许可、模拟器与 Java。修改 PATH 后没有生效，通常是当前终端尚未重开，或 shell 配置文件与当前 shell 不一致。

网络受限导致下载失败时，先检查代理、镜像与证书配置。中国大陆网络环境可参考 Flutter 官方中国区说明。不要从网盘下载来历不明的 SDK，也不要关闭所有 TLS 校验。

## 升级与回退

稳定开发使用 stable 通道：

```bash
flutter channel stable
flutter upgrade
```

升级后先运行项目测试与 `flutter doctor -v`，再提交依赖锁文件。需要复现旧版本问题时，使用官方 SDK 归档安装指定版本，或通过版本管理工具切换。团队项目应在 CI 和文档中固定同一 SDK 版本，避免“本机可以构建、流水线失败”。
