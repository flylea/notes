# 第 22 章示例

本章代码是 Flutter 程序，需要 Flutter 3.50 才能运行。Dart SDK 单独无法分析 `material_ui` 依赖。

验证方式：

```bash
flutter create quote_card
# 把本章的 main.dart 覆盖到 lib/main.dart
flutter pub add material_ui
flutter run
```

如果当前 Flutter SDK 或包源还没有 `material_ui`，先用 SDK 自带的 Material 入口跑通界面，等依赖可用后再切回。不要为了跑通改章节里的导入约定。
