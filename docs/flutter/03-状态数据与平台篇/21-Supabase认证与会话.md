# 第 21 章 Supabase 认证与会话

用户登录不是只保存一个布尔值。应用需要知道当前用户是谁、令牌是否有效、会话从本地恢复时是否完成、退出后哪些缓存要清理。Supabase Auth 管理用户、令牌和安全存储，`supabase_flutter` 在客户端恢复并刷新会话。应用根据认证事件决定显示登录页、受限页还是等待状态。

## 初始化与当前会话

第 20 章已经在 `main` 中等待 `Supabase.initialize`。初始化后可以读取全局客户端：

```dart
final supabase = Supabase.instance.client;
final session = supabase.auth.currentSession;
final user = session?.user;
```

`currentSession` 可能为空。应用启动时要先判断已有会话，再决定初始页面。初始化本身异步完成，不能在 `runApp` 前读取会话却不等待初始化。

```dart
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Supabase.initialize(
    url: supabaseUrl,
    publishableKey: supabasePublishableKey,
  );
  runApp(const App());
}
```

`supabase_flutter` 默认持久化会话并在应用运行时刷新令牌。不要自己把 access token 写进 SharedPreferences，也不要仅凭本地缓存的用户 JSON 认定仍已登录。认证状态以 SDK 当前会话为准。

## 邮箱密码注册与登录

创建账号：

```dart
Future<AuthResponse> signUp(String email, String secret) {
  return supabase.auth.signUp(
    email: email.trim(),
    password: secret,
  );
}
```

登录：

```dart
Future<AuthResponse> signIn(String email, String secret) {
  return supabase.auth.signInWithPassword(
    email: email.trim(),
    password: secret,
  );
}
```

密码由用户输入，不在客户端加密后发送给自建接口。客户端使用 HTTPS 连接 Supabase，服务端按当前密码策略校验。界面只显示通用失败信息，避免通过不同提示泄露邮箱是否注册。

`signUp` 返回的会话是否立即存在取决于项目是否要求邮箱确认。要求确认时，用户在邮箱中完成验证后才能登录；不需要确认时，注册可能直接建立会话。业务不能假定 `signUp` 一定返回已登录用户。

## 监听登录状态

`onAuthStateChange` 是广播流，发送初始化、登录、令牌刷新、退出和用户更新等事件。StatefulWidget 保存订阅并在销毁时取消：

```dart
class AuthGate extends StatefulWidget {
  const AuthGate({super.key});

  @override
  State<AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<AuthGate> {
  late final StreamSubscription<AuthState> subscription;
  Session? session;

  @override
  void initState() {
    super.initState();
    session = supabase.auth.currentSession;
    subscription = supabase.auth.onAuthStateChange.listen((state) {
      if (!mounted) return;
      setState(() => session = state.session);
    });
  }

  @override
  void dispose() {
    subscription.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (session == null) {
      return const LoginPage();
    }
    return const AccountPage();
  }
}
```

不要把监听器只写在一个登录页里。用户从深链接恢复会话、令牌刷新或在其他页面退出时，全局认证边界都应收到状态。认证状态变化后，导航到登录页或主页由应用层统一处理，避免多个页面各自跳转。

## 退出与清理

```dart
Future<void> signOut() async {
  try {
    await supabase.auth.signOut();
  } on AuthException catch (error, stackTrace) {
    // 记录不含令牌和密码的错误
    reportError(error, stackTrace);
    rethrow;
  }
}
```

退出成功后，`onAuthStateChange` 会通知当前会话为空。应用还要清理只属于上个用户的本地缓存、图片缓存、内存状态和导航栈，再返回登录界面。只清除页面文字而保留数据库文件，会让下一个用户看到旧数据。

网络失败时退出可能没有在服务端撤销所有会话，应根据产品要求采用本地退出还是撤销全部设备。移动设备丢失时，还需要用户可在服务端撤销会话。

## 邮箱确认、重置与深链接

邮箱确认、找回密码和 OAuth 常把用户从浏览器或邮件带回应用，需要配置 Redirect URL 与深链接。在 Supabase Dashboard 的 Auth URL Configuration 加入应用回调地址，客户端调用时提供 `emailRedirectTo`。

移动端常见自定义协议，例如：

```text
io.example.notes://login-callback/
```

Android 在 `AndroidManifest.xml` 的 Activity 中配置对应 scheme 与 host 的 intent-filter。iOS 在 `Info.plist` 声明 `CFBundleURLTypes`。Web 使用允许的站点回调 URL。协议、host、末尾斜杠必须与 Dashboard 配置一致，否则回到应用时无法匹配。

```dart
await supabase.auth.signInWithOtp(
  email: email.trim(),
  emailRedirectTo: 'io.example.notes://login-callback/',
);
```

`signInWithOtp` 用于邮件魔法链接或一次性验证码。密码重置用 `resetPasswordForEmail`，邮件返回后 SDK 建立恢复会话，应用再让用户输入新密码。恢复会话也是敏感会话，完成重置后应明确回到受保护页面。

## 修改资料与受保护页面

认证只说明用户是谁。用户档案保存在业务表时，用 `auth.uid()` 与档案 `user_id` 关联，并启用 RLS。注册后的档案可由触发器创建，也可以让用户首次登录时写入，但要防止并发创建两条记录。

客户端根据会话显示不同页面，只能改善体验，不能替代服务端权限。未显示删除按钮不代表接口不能删除，RLS 仍要对每个操作检查所有者。页面发起查询时也处理会话过期，捕获认证错误并回到登录流程。

## 认证错误与常见问题

`AuthException.message` 可用于记录，但直接展示给终端用户前要转换成清楚的中文提示。网络异常、凭据错误、邮箱未确认、请求过于频繁和密码不符合策略需要不同恢复动作。

自定义深链接没有回调时，检查 Dashboard Redirect URL、Android intent-filter、iOS URL Types 和 `emailRedirectTo` 四处是否一致。Web 还要检查域名与路径。不要通过关闭邮箱确认掩盖深链接配置问题。

身份验证完成后不要立即假定数据库已有档案。异步触发器可能需要短暂时间，首次读取可能为空。把档案不存在建模成可恢复状态，比用强制解包让页面崩溃更安全。
