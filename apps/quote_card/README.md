# 名言卡片

Flutter 教程项目一。对应第 15 到 22 章，基础篇见第 01 到 14 章。

## 运行

```bash
flutter pub get
flutter run -d chrome
```

平台目录（`android/`、`ios/`、`web/`、`macos/`）已经补齐。

## 依赖

| 包 | 用途 |
| --- | --- |
| `material_ui` | Flutter 3.50 的 Material 组件 |
| `go_router` | 路由与深链（第 19 章） |
| `dio` | 网络（第 18 章） |
| `shared_preferences` | 历史、收藏、主题与字号 |
| `package_info_plus` | 关于页版本号 |

## 功能

- 一言 API 拉取，保留旧内容的 loading/error 四态。
- 历史记录、搜索、收藏、清空与本地持久化。
- 主题、字号、关于页、响应式布局、详情页与深链路由。
- 单元测试、Widget 测试和路由测试覆盖核心路径。

## 验证

```bash
flutter analyze
flutter test
flutter build web --release
```
