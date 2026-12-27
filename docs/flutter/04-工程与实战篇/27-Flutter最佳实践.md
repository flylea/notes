# 第 27 章 Flutter 最佳实践

最佳实践要服务于四个结果：代码容易读，行为容易测，性能问题可以定位，数据权限可以验证。命名风格、Widget 组合、目录结构和错误处理都围绕这些结果展开。只记住几条口号，遇到真实项目仍会做出互相冲突的选择。

## 用工具固定基础风格

Dart 官方风格把类型、扩展和类型参数命名为 `UpperCamelCase`，把变量、函数、参数和常量命名为 `lowerCamelCase`，把包名、目录和源文件命名为 `lowercase_with_underscores`。旧 Flutter 代码常见 `kMaxCount` 形式，当前 Effective Dart 对新代码优先使用 `maxCount`，不再要求常量加 `k` 前缀。

```dart
const maxRetryCount = 3;

class UserProfilePage extends StatelessWidget {
  const UserProfilePage({super.key});
}

void fetchUserData() {}
```

工具能自动处理的问题交给工具：

```bash
dart format lib test
flutter analyze
```

新项目通常带有 `flutter_lints` 和 `analysis_options.yaml`。团队可以在此基础上增加规则，但不要在未修复旧代码前一次性启用大量严苛规则，否则所有同事都要在无关提交里处理历史告警。规则应逐步收紧，新增代码先达到当前标准。

提交前运行格式化、静态分析和测试。`dart format` 只处理空格、换行和尾逗号，不替代码命名，也不检查逻辑。`flutter analyze` 能发现类型错误、不可达代码、错误 import 和部分生命周期问题，但它无法证明 RLS 策略正确或网络流程可用。

## 让 Widget 只负责描述界面

Widget 的 `build()` 方法是根据当前状态返回界面描述。它可能被父 Widget 重建、主题变化、媒体查询变化或动画触发，因此不应在 `build()` 中发网络请求、写文件、执行数据库查询或启动不会释放的监听器。这些动作放在状态对象的生命周期方法、事件回调或仓储中。

可复用的界面片段优先提取为 `StatelessWidget`：

```dart
class PriceLabel extends StatelessWidget {
  const PriceLabel({super.key, required this.amount});

  final int amount;

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    return Text(
      '¥${amount / 100}',
      style: textTheme.titleMedium,
    );
  }
}
```

把一段界面拆成 `Widget buildHeader(BuildContext context)` 辅助函数也能减少一个文件，但函数无法独立拥有 Key、State 或生命周期，重用时容易把整页字段一起带进来。官方性能指南建议优先复用 `StatelessWidget`。拆分粒度按变化范围决定：经常一起变化的放在一起，变化原因不同的分开。

`const` 构造函数能让常量实例复用，减少无意义的对象分配；它不意味着所有 Widget 都必须写成 `const`。真正影响重建范围的是状态所在位置和依赖关系。需要让框架复用子树时，把变化隔离在较小范围，必要时传入相同实例的 `child`。

Key 用来在同一个父节点下区分 Widget 的身份。无状态列表项通常不需要 Key；可排序、可删除、带输入状态或动画状态的列表项应使用稳定的业务 ID：

```dart
ListView.builder(
  itemCount: notes.length,
  itemBuilder: (context, index) {
    final note = notes[index];
    return NoteTile(
      key: ValueKey(note.id),
      note: note,
    );
  },
)
```

不要在 `build` 中使用 `UniqueKey()` 作为持久身份，它每次重建都会生成新身份，反而丢失 State。不要把 Key 当作性能优化开关，也不要在 Widget 上随意重写 `operator ==`；官方性能文档明确指出，这样做可能破坏框架的短路比较，并带来二次方级开销。

## 按职责拆分状态与数据

Flutter 官方推荐的架构核心是关注点分离。界面层负责显示和收集用户动作，数据层负责访问数据库、文件、平台 API 和远程接口。官方指南使用 Views、ViewModels、Repositories 和 Services 四个角色描述这种分层，适用于功能较多、多人协作或需要长期维护的应用。小型页面可以先保持简单，但边界应在复杂度上升前建立。

一个清晰的数据流是：用户点击按钮，View 调用 ViewModel 的命令；ViewModel 修改状态并调用 Repository；Repository 通过 Service 访问 Supabase、本地数据库或平台；结果回到 Repository 和 ViewModel；View 根据新的不可变状态重建。用户动作向数据层流动，最新状态再向界面流动。

```text
View → ViewModel → Repository → Service
  ↑                                  ↓
  └──────────── 新状态 ←─────────────┘
```

每个数据类型只有一个事实来源。列表来自 Repository，就不要让页面同时保存一份副本、筛选结果再各自修改。页面只保存当前交互所需的状态，例如展开的卡片、输入草稿和请求序号。多个页面共享的登录用户、主题和缓存由共同所有者持有，具体状态边界见第 17 章。

按功能组织目录，比按巨大类型目录堆放文件更容易维护：

```text
lib/
  main.dart
  app.dart
  core/
    supabase.dart
    theme.dart
  features/
    notes/
      note.dart
      notes_page.dart
      note_view_model.dart
      note_repository.dart
      note_service.dart
    auth/
      login_page.dart
      auth_gate.dart
```

`core/` 放跨功能的基础设施，`features/` 放每个业务纵向切片。不是每个功能都必须创建四个文件；如果页面只有一次查询，可以直接由 ViewModel 使用 Repository，不需要为了形式增加一层空服务。只有业务逻辑需要合并多个来源、被多个 ViewModel 复用或复杂到值得独立测试时，再增加领域用例层。

## 用依赖注入改善测试与生命周期

依赖注入指对象从外部接收它依赖的对象，而不是在内部创建隐藏单例。构造函数注入最直接：

```dart
class NotesViewModel extends ChangeNotifier {
  NotesViewModel(this.repository);

  final NoteRepository repository;

  List<Note> notes = const [];
  bool loading = false;
  Object? error;

  Future<void> load() async {
    if (loading) return;
    loading = true;
    error = null;
    notifyListeners();

    try {
      notes = await repository.fetchNotes();
    } catch (cause) {
      error = cause;
    } finally {
      loading = false;
      notifyListeners();
    }
  }
}
```

View 创建 ViewModel 时传入真实 Repository，测试时传入返回固定数据或抛出异常的假 Repository。应用级 Repository 由共同的容器创建并管理，页面级 ViewModel 随页面创建和销毁。谁创建，谁负责释放；`ChangeNotifier`、控制器、订阅和动画资源都有明确所有者。

Provider、Riverpod、Bloc 等库可以管理依赖和监听，但它们不会自动修正错误的所有权。选择前先看当前 Flutter 与 Dart 兼容性、维护频率、测试方式、学习成本和迁移路径。状态管理先掌握 `setState`、`ChangeNotifier` 与 `ListenableBuilder`，等真实复杂度出现后再引入额外框架，能减少把简单问题包装成基础设施的成本。

Supabase 客户端按第 20 章在应用入口初始化一次。页面不要重复调用 `Supabase.initialize`，Repository 也不要让多个部分各自维护不同的登录状态。认证会话由 `supabase_flutter` 管理，应用通过 `onAuthStateChange` 观察；不要把 token 再复制到 SharedPreferences 或全局静态字符串里。

## 异步操作要处理生命周期和竞态

每个 `await` 都可能在页面关闭后才完成。访问 `setState` 或 `BuildContext` 前检查 `mounted`：

```dart
Future<void> save() async {
  await repository.save();
  if (!mounted) return;
  setState(() {
    saved = true;
  });
}
```

搜索和分页要防止旧请求覆盖新请求。为每次加载分配递增序号，响应回来时只接受最新请求；输入防抖减少无效请求；提交按钮在请求进行时禁用，防止重复创建。`Future.wait` 能并发等待多个任务，但其中一项失败不会自动取消其余任务，也不会限制并发数。

取消和超时要分清层次。取消界面订阅可以停止展示更新，不代表服务器已经取消查询或上传。Supabase 查询、Storage 上传和 Edge Function 的网络行为按对应客户端能力和文档处理。页面销毁时至少取消本地订阅、关闭控制器，并阻止过期回调更新界面。

异常分为可恢复业务失败和未预期故障。网络断开、验证码错误、权限拒绝和记录不存在要映射成用户能行动的状态；编程错误要进入日志或错误监控。不要把全部异常都变成“网络错误”，否则用户会重复尝试一个永远不会成功的操作。

## 区分本地错误与全局错误

局部异步操作在调用点捕获并更新页面状态，能把错误显示在相关位置。未被捕获的 Flutter 框架错误进入 `FlutterError.onError`，不在 Flutter 回调栈内的异步错误进入 `PlatformDispatcher.instance.onError`。官方当前建议在这两个入口记录错误，而不是默认用 `runZonedGuarded` 包住整个应用；Flutter 3.10 起还会检测 Zone 不一致，并提示潜在问题。

```dart
import 'dart:ui';

import 'package:material_ui/material_ui.dart';

void installErrorHandlers(void Function(Object, StackTrace) report) {
  FlutterError.onError = (details) {
    FlutterError.presentError(details);
    report(details.exception, details.stack ?? StackTrace.current);
  };

  PlatformDispatcher.instance.onError = (error, stack) {
    report(error, stack);
    return true;
  };
}
```

`FlutterError.presentError` 保留控制台日志，再交给自定义上报入口。`return true` 表示该错误已经处理；全局处理器只记录可诊断信息，不在里面弹对话框、跳转页面或调用 `setState`，因为此时 Widget 树可能正处在不一致状态。

构建阶段抛错时，框架会用 `ErrorWidget.builder` 生成替代界面。开发环境默认显示红色错误页，Release 默认显示灰色区域。生产环境可以替换成与视觉风格一致的提示，但不能把异常吞掉；仍要上报原始错误和堆栈。包含敏感值的请求体、令牌和密码不能发送到分析服务。

## 把性能和资源释放变成习惯

性能规则应体现在日常写代码的方式里。长列表用 `ListView.builder` 或 `GridView.builder`；在 `build` 中避免重复解析、排序和网络请求；动画使用尽量小的重建范围；不滥用 `Opacity`、裁剪和 `saveLayer()`；大图按显示尺寸解码。以上原因和测量方法见第 25 章。

资源释放同样属于日常习惯。`TextEditingController`、`FocusNode`、`ScrollController`、`AnimationController`、`StreamSubscription` 和自定义 `ChangeNotifier` 都需要在所有者结束时释放。使用 `dispose` 方法配对的资源，就不要只依赖垃圾回收。

不要把所有东西缓存到静态变量。全局缓存没有页面边界，容易持有旧用户数据，也会让测试相互污染。确实需要应用级缓存时，给它明确的所有者、失效策略和退出登录时的清理方法。

## 安全和依赖管理守住边界

Flutter 客户端中的常量会被打包进应用，反编译后可以读取。可公开的 Supabase publishable key 可以进入客户端，但前提是数据库启用了 RLS，授权范围符合业务。`service_role`、JWT 签名密钥、OAuth client secret、支付密钥和第三方管理令牌绝不能写入 Flutter 源码、资源文件、Web 构建产物或客户端 CI 变量。

授权要在数据库和服务端完成。隐藏按钮、只在本地校验字段、只在客户端检查 `user_id` 都不能阻止直接调用 API。每张暴露给 Data API 的表都要检查授权和 RLS；每个 Storage 桶都要检查操作策略；Realtime 订阅也继承用户的读取权限。安全边界的具体 SQL 和测试方法见第 20 至 22 章。

依赖不是越多越好。新增包前检查发布者、最近发布时间、维护状态、平台支持、许可证、issue、包体大小和当前 Flutter 兼容性。能用 Flutter SDK 完成的下拉刷新、主题、导航和动画，不需要为了一个常见交互引入额外框架。旧教程中的 GetX、Hive、`pull_to_refresh` 等是否仍适合项目，要以当前维护状态和实际需求为准，不能因为曾经流行就直接加入。

```bash
flutter pub outdated
flutter pub deps
```

升级依赖前阅读 changelog 和 breaking changes，升级后运行静态分析、测试和关键平台构建。代码修改与依赖升级尽量分开提交，出现回归时才能判断原因。

## 提交流程保持可恢复

一次可合并的改动应包含相关代码、测试和必要文档，不携带调试输出、临时文件、构建产物和密钥文件。提交前检查：

```bash
dart format --output=none --set-exit-if-changed lib test integration_test
flutter analyze
flutter test
```

数据库结构变化写入 Supabase 迁移或 SQL 文件，并与 Flutter 调用代码同步评审。只改客户端字段名而不更新表或 RLS，会让功能在开发环境失败，或把错误推迟到生产环境。发布相关配置按第 28 章检查，签名文件和 `key.properties` 不进入 Git。

代码评审时优先问四个问题：状态是否只有一个所有者，外部依赖是否可替换，错误是否有恢复路径，权限是否由服务端和 RLS 保证。能回答这四点，再讨论命名、目录和组件拆分。最佳实践的价值在于减少未来修改时的阻力，不是让项目看起来更复杂。
