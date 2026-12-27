# 第 29 章 Supabase 用户管理应用实战

这一章完整实现 Supabase 官方教程“Build a User Management App with Flutter”中的用户管理应用。用户通过邮箱魔法链接登录，查看并修改个人档案，上传头像；Postgres 保存档案，RLS 限制写入范围，Storage 保存图像。项目把前面各章的身份认证、数据库查询、文件上传、错误处理和生命周期知识放进同一个应用。

![Supabase Flutter 用户管理示例界面](../assets/supabase-flutter-account-page.png)

*图 29-1 Supabase 用户管理应用的账户页，来源：supabase.com/docs/guides/getting-started/tutorials/with-flutter。*

教程使用 Supabase 官方示例的业务流程，并按 2026 年当前稳定实践调整三处：Flutter 端使用 `material_ui` 独立包；客户端通过编译时环境变量读取项目地址和 publishable key；Storage 策略把每个用户限制在自己的目录。完整的数据库结构、RLS 和 Flutter 调用会一起给出。

## 项目结果与准备工作

完成后的账户流程如下：

1. 用户输入邮箱，Supabase Auth 发送登录魔法链接。
2. 用户点击邮件链接，浏览器或系统通过深链接回到 Flutter 应用。
3. `supabase_flutter` 建立并持久化会话，认证边界切换到账户页。
4. 账户页读取 `profiles` 表中当前用户的行。
5. 用户修改用户名和网站，客户端通过 `upsert` 保存到自己的行。
6. 用户从相册选择头像，图片写入 `avatars` 桶的 `用户 ID/` 目录，公开地址写回 `profiles.avatar_url`。

开始前准备一个 Supabase 项目，并确保 Flutter 环境能运行 Web、Android 或 iOS 中的至少一个目标。本文不把 Firebase 作为后端，也不沿用 Firebase 配置文件。Android 与 iOS 还需要能够配置深链接；只在桌面模拟器预览界面无法验证邮件回调。

客户端只需要 Project URL 和 publishable key。publishable key 可以进入客户端，但前提是数据库授权与 RLS 配置正确。`service_role`、数据库密码和 JWT 签名密钥只留在服务端，不能写进 Flutter 项目。

## 创建档案表、触发器和 RLS

登录成功后，`auth.users` 保存认证用户，公开业务数据放在 `public.profiles`。两边的 `id` 相同，`profiles.id` 作为主键引用 `auth.users.id`。用户删除账号时，外键级联删除档案，避免留下无主记录。

在 Supabase Dashboard 的 SQL Editor 新建查询，执行以下 SQL：

```sql
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  full_name text,
  avatar_url text,
  website text,
  updated_at timestamptz default now(),
  constraint username_length check (
    username is null or char_length(username) >= 3
  )
);

alter table public.profiles enable row level security;

revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to anon, authenticated;
grant insert, update on table public.profiles to authenticated;
```

`revoke` 先收回默认授权，再只发回应用需要的操作。访客和登录用户都能读取公开档案；只有登录用户能插入和更新，而且 RLS 进一步限制只能写自己的行。档案删除没有开放给 Flutter 客户端，删除账号由受控服务端流程完成。

接着创建四项策略：

```sql
drop policy if exists "Public profiles are viewable" on public.profiles;
create policy "Public profiles are viewable"
on public.profiles
for select
to anon, authenticated
using (true);

drop policy if exists "Users insert own profile" on public.profiles;
create policy "Users insert own profile"
on public.profiles
for insert
to authenticated
with check ((select auth.uid()) = id);

drop policy if exists "Users view own profile row" on public.profiles;
create policy "Users view own profile row"
on public.profiles
for select
to authenticated
using ((select auth.uid()) = id);

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile"
on public.profiles
for update
to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);
```

前两条 `select` 策略会按“满足任意一条即可”合并。公开读取策略允许任何人查看档案，`Users view own profile row` 也为后续收紧公开读取保留了清晰边界。如果产品要求档案仅自己可见，删除第一条公开策略，只保留自己的行策略即可。写入策略使用 `using` 检查原行归属，再用 `with check` 检查更新后的行仍然属于当前用户，防止把 `id` 改成别人的。

新用户注册时自动创建档案，可以省掉“第一次打开账户页必须手动插入”的步骤。触发函数由数据库所有者执行：

```sql
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();
```

函数设置空 `search_path`，表名全部写完整 schema。`security definer` 让触发器在插入认证用户时拥有写入档案表的权限；客户端仍然不能绕过 RLS 直接调用这个权限。`on conflict do nothing` 让重复事件不会制造重复档案。邮箱登录创建用户后，如果账户页暂时读不到档案，先检查触发器是否执行，再用下面的 `upsert` 路径保证保存可以恢复。

## 创建公开头像桶与目录策略

官方示例把头像放进公开桶，账户页可以直接显示图片。执行：

```sql
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = excluded.public;
```

公开桶适合头像和公开封面。任何拿到公开 URL 的人都可以访问对象，因此不要上传证件、私人文件和带敏感信息的截图。私有文件应使用私有桶和签名 URL，具体做法见第 22 章。

每个用户的对象路径使用 `<用户 UUID>/avatar.<扩展名>`。策略检查路径第一段是否等于当前用户 ID：

```sql
drop policy if exists "Public avatar images are readable" on storage.objects;
create policy "Public avatar images are readable"
on storage.objects
for select
to anon, authenticated
using (bucket_id = 'avatars');

drop policy if exists "Users upload own avatar" on storage.objects;
create policy "Users upload own avatar"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Users update own avatar" on storage.objects;
create policy "Users update own avatar"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Users delete own avatar" on storage.objects;
create policy "Users delete own avatar"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
```

只写一个 `bucket_id = 'avatars'` 的 INSERT 策略会让任何登录用户覆盖别人的头像。路径检查把写入约束在当前用户目录内，`upsert: true` 还需要对应的 UPDATE 策略。SELECT 公开策略允许读取公开桶对象列表和元数据；直接获取公开 URL 还受桶的 `public` 属性控制。

## 创建 Flutter 项目与依赖

创建项目并安装当前兼容版本：

```bash
flutter create supabase_quickstart
cd supabase_quickstart
flutter pub add material_ui supabase_flutter image_picker "flutter_web_plugins@{sdk: flutter}"
```

Flutter 3.50 新建项目中的 Material 库来自 `material_ui`，Cupertino 库来自 `cupertino_ui`。本项目只使用 Material 组件。`flutter_web_plugins` 来自 Flutter SDK，用来在 Web 启用 path URL 策略；把它显式写入依赖，静态分析才能解析 `main.dart` 的导入。`supabase_flutter` 当前稳定版是 2.18.6，`image_picker` 按 `flutter pub add` 解析出的兼容版本使用。

`image_picker` 在 Android、iOS、Web 和桌面上的权限或能力配置不同。按 pub.dev 当前 README 配置目标平台；例如 macOS 需要网络或文件访问 entitlement 时，要在宿主工程声明。不要只在一端测试后假设所有平台行为一致。

### 用编译时参数传入项目地址

在 Flutter 项目中创建一个不提交到 Git 的 `env.json`：

```json
{
  "SUPABASE_URL": "https://你的项目标识.supabase.co",
  "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_你的公开密钥"
}
```

在 `.gitignore` 加入 `env.json`。启动或构建时传入：

```bash
flutter run --dart-define-from-file=env.json
```

Dart 代码通过 `String.fromEnvironment` 读取这两个编译时常量。移动应用不会像浏览器打包器那样在运行时注入 `.env`，所以必须采用 Flutter 的构建参数机制。CI 可以把这两个值放在构建环境变量中生成临时文件，任务结束后删除。文件中仍然只能放 publishable key，不能放 `service_role`。

## 配置登录回跳深链接

本示例使用自定义 scheme：

```text
io.supabase.flutterquickstart://login-callback/
```

在 Supabase Dashboard 的 Authentication → URL Configuration 中，把 `io.supabase.flutterquickstart://login-callback/` 加入 Redirect URLs。Web 再把正式站点地址和本地开发地址加入 Site URL 与 Redirect URLs。协议、host 和末尾斜杠要与应用配置一致。

Android 在 `android/app/src/main/AndroidManifest.xml` 的 `MainActivity` 内加入：

```xml
<intent-filter>
  <action android:name="android.intent.action.VIEW" />
  <category android:name="android.intent.category.DEFAULT" />
  <category android:name="android.intent.category.BROWSABLE" />
  <data
    android:scheme="io.supabase.flutterquickstart"
    android:host="login-callback" />
</intent-filter>
```

生产构建访问 Supabase 时，还要在 `<manifest>` 下声明：

```xml
<uses-permission android:name="android.permission.INTERNET" />
```

iOS 在 `ios/Runner/Info.plist` 的顶层 `<dict>` 中加入：

```xml
<key>CFBundleURLTypes</key>
<array>
  <dict>
    <key>CFBundleTypeRole</key>
    <string>Editor</string>
    <key>CFBundleURLSchemes</key>
    <array>
      <string>io.supabase.flutterquickstart</string>
    </array>
  </dict>
</array>
```

Web 使用 path URL 策略，避免 Supabase 回调和路由路径被默认 hash 策略截断。下面在 `main` 中只对 Web 调用。

## 初始化和认证边界

创建 `lib/main.dart`。`main` 先初始化绑定和 Supabase，再启动应用；`AuthGate` 统一监听会话变化，登录页和账户页只负责各自内容：

```dart
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_web_plugins/url_strategy.dart';
import 'package:material_ui/material_ui.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:supabase_quickstart/pages/account_page.dart';
import 'package:supabase_quickstart/pages/login_page.dart';

const supabaseUrl = String.fromEnvironment('SUPABASE_URL');
const supabasePublishableKey = String.fromEnvironment(
  'SUPABASE_PUBLISHABLE_KEY',
);

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  if (kIsWeb) {
    usePathUrlStrategy();
  }

  if (supabaseUrl.isEmpty || supabasePublishableKey.isEmpty) {
    throw StateError('缺少 SUPABASE_URL 或 SUPABASE_PUBLISHABLE_KEY');
  }

  await Supabase.initialize(
    url: supabaseUrl,
    publishableKey: supabasePublishableKey,
  );

  runApp(const MyApp());
}

final supabase = Supabase.instance.client;

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Supabase Flutter',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: Colors.green),
      ),
      home: const AuthGate(),
    );
  }
}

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
    return session == null ? const LoginPage() : const AccountPage();
  }
}

extension ContextExtension on BuildContext {
  void showSnackBar(String message, {bool isError = false}) {
    final colorScheme = Theme.of(this).colorScheme;
    ScaffoldMessenger.of(this).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: isError ? colorScheme.error : null,
      ),
    );
  }
}
```

`AuthGate` 先读取本地恢复的 `currentSession`，再订阅 `onAuthStateChange`。魔法链接回到应用、令牌刷新或退出登录时，会话边界会切换到正确页面。页面不各自维护登录布尔值，也不重复建 Supabase 客户端。

本项目登录页不显示密码。`signInWithOtp` 向邮箱发送魔法链接；Supabase 项目若关闭“新用户自动注册”，首次登录需要先在 Dashboard 创建用户。邮件到达后，链接由系统或浏览器交回应用。没有看到回调时，先核对 Dashboard 的 Redirect URL、`emailRedirectTo`、Android intent-filter 和 iOS URL Types。

## 编写邮箱登录页

创建 `lib/pages/login_page.dart`：

```dart
import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:supabase_quickstart/main.dart';

class LoginPage extends StatefulWidget {
  const LoginPage({super.key});

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final formKey = GlobalKey<FormState>();
  final emailController = TextEditingController();
  bool isLoading = false;

  Future<void> signIn() async {
    if (isLoading || !(formKey.currentState?.validate() ?? false)) {
      return;
    }

    setState(() => isLoading = true);

    try {
      await supabase.auth.signInWithOtp(
        email: emailController.text.trim(),
        emailRedirectTo: kIsWeb
            ? null
            : 'io.supabase.flutterquickstart://login-callback/',
      );

      if (!mounted) return;
      context.showSnackBar('登录链接已发送，请检查邮箱。');
      emailController.clear();
    } on AuthException catch (error) {
      debugPrint('AuthException: ${error.message}');
      if (mounted) {
        context.showSnackBar('发送登录链接失败，请稍后重试。', isError: true);
      }
    } catch (error) {
      debugPrint('Unexpected sign-in error: $error');
      if (mounted) {
        context.showSnackBar('发送登录链接失败，请稍后重试。', isError: true);
      }
    } finally {
      if (mounted) {
        setState(() => isLoading = false);
      }
    }
  }

  @override
  void dispose() {
    emailController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('登录')),
      body: Form(
        key: formKey,
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            const Text('输入邮箱，我们会发送一次性登录链接。'),
            const SizedBox(height: 24),
            TextFormField(
              key: const Key('email_field'),
              controller: emailController,
              keyboardType: TextInputType.emailAddress,
              textInputAction: TextInputAction.done,
              autofillHints: const [AutofillHints.email],
              decoration: const InputDecoration(
                labelText: '邮箱',
                prefixIcon: Icon(Icons.mail_outline),
              ),
              validator: (value) {
                final email = value?.trim() ?? '';
                if (email.isEmpty || !email.contains('@')) {
                  return '请输入有效邮箱';
                }
                return null;
              },
              onFieldSubmitted: (_) => signIn(),
            ),
            const SizedBox(height: 24),
            FilledButton(
              key: const Key('send_link_button'),
              onPressed: isLoading ? null : signIn,
              child: Text(isLoading ? '发送中……' : '发送登录链接'),
            ),
          ],
        ),
      ),
    );
  }
}
```

提交时禁用按钮，防止用户连续点击发送多封邮件。`AuthException` 的具体内容只写调试日志，界面显示可操作的通用提示。`finally` 恢复按钮状态前检查 `mounted`，页面关闭后不会更新已销毁的 State。

Web 的 `emailRedirectTo` 传 `null`，Supabase 使用项目的 Site URL。移动端传入自定义 scheme。把 `io.supabase.flutterquickstart` 换成自己的唯一标识时，Dashboard、Android、iOS 和 `emailRedirectTo` 必须同步修改。

## 编写账户页与档案保存

创建 `lib/pages/account_page.dart`。页面在 `initState` 读取当前用户档案，保存时写入 `profiles`，退出时只调用 Auth，页面切换交给 `AuthGate`：

```dart
import 'package:material_ui/material_ui.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:supabase_quickstart/components/avatar.dart';
import 'package:supabase_quickstart/main.dart';

class AccountPage extends StatefulWidget {
  const AccountPage({super.key});

  @override
  State<AccountPage> createState() => _AccountPageState();
}

class _AccountPageState extends State<AccountPage> {
  final usernameController = TextEditingController();
  final websiteController = TextEditingController();

  String? avatarUrl;
  bool loadingProfile = true;
  bool saving = false;

  @override
  void initState() {
    super.initState();
    loadProfile();
  }

  Future<void> loadProfile() async {
    final user = supabase.auth.currentUser;
    if (user == null) {
      if (mounted) setState(() => loadingProfile = false);
      return;
    }

    try {
      final data = await supabase
          .from('profiles')
          .select()
          .eq('id', user.id)
          .maybeSingle();

      if (!mounted) return;
      usernameController.text = (data?['username'] ?? '') as String;
      websiteController.text = (data?['website'] ?? '') as String;
      avatarUrl = data?['avatar_url'] as String?;
    } on PostgrestException catch (error) {
      debugPrint('PostgrestException: ${error.message}');
      if (mounted) {
        context.showSnackBar('读取档案失败，可以直接填写后保存。', isError: true);
      }
    } catch (error) {
      debugPrint('Unexpected profile load error: $error');
      if (mounted) {
        context.showSnackBar('读取档案失败，可以直接填写后保存。', isError: true);
      }
    } finally {
      if (mounted) {
        setState(() => loadingProfile = false);
      }
    }
  }

  Future<void> updateProfile() async {
    if (saving) return;

    final user = supabase.auth.currentUser;
    if (user == null) return;

    final username = usernameController.text.trim();
    final website = websiteController.text.trim();

    if (username.isNotEmpty && username.length < 3) {
      context.showSnackBar('用户名至少需要 3 个字符。', isError: true);
      return;
    }

    setState(() => saving = true);

    try {
      await supabase.from('profiles').upsert({
        'id': user.id,
        'username': username.isEmpty ? null : username,
        'website': website.isEmpty ? null : website,
        'updated_at': DateTime.now().toUtc().toIso8601String(),
      });

      if (!mounted) return;
      context.showSnackBar('档案已保存。');
    } on PostgrestException catch (error) {
      debugPrint('PostgrestException: ${error.message}');
      if (mounted) {
        final message = error.code == '23505'
            ? '这个用户名已被占用。'
            : '保存失败，请稍后重试。';
        context.showSnackBar(message, isError: true);
      }
    } catch (error) {
      debugPrint('Unexpected profile save error: $error');
      if (mounted) {
        context.showSnackBar('保存失败，请稍后重试。', isError: true);
      }
    } finally {
      if (mounted) {
        setState(() => saving = false);
      }
    }
  }

  Future<void> saveAvatarUrl(String imageUrl) async {
    final user = supabase.auth.currentUser;
    if (user == null) return;

    try {
      await supabase.from('profiles').upsert({
        'id': user.id,
        'avatar_url': imageUrl,
        'updated_at': DateTime.now().toUtc().toIso8601String(),
      });

      if (!mounted) return;
      setState(() => avatarUrl = imageUrl);
      context.showSnackBar('头像已更新。');
    } on PostgrestException catch (error) {
      debugPrint('PostgrestException: ${error.message}');
      if (mounted) {
        context.showSnackBar('头像已上传，但档案保存失败，请重试保存。', isError: true);
      }
    } catch (error) {
      debugPrint('Unexpected avatar save error: $error');
      if (mounted) {
        context.showSnackBar('头像已上传，但档案保存失败，请重试保存。', isError: true);
      }
    }
  }

  Future<void> signOut() async {
    try {
      await supabase.auth.signOut();
    } on AuthException catch (error) {
      debugPrint('AuthException: ${error.message}');
      if (mounted) {
        context.showSnackBar('退出登录失败，请检查网络后重试。', isError: true);
      }
    } catch (error) {
      debugPrint('Unexpected sign-out error: $error');
      if (mounted) {
        context.showSnackBar('退出登录失败，请检查网络后重试。', isError: true);
      }
    }
  }

  @override
  void dispose() {
    usernameController.dispose();
    websiteController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (loadingProfile) {
      return const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('个人档案')),
      body: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Center(
            child: Avatar(
              imageUrl: avatarUrl,
              onUpload: saveAvatarUrl,
            ),
          ),
          const SizedBox(height: 24),
          TextFormField(
            controller: usernameController,
            decoration: const InputDecoration(labelText: '用户名'),
          ),
          const SizedBox(height: 16),
          TextFormField(
            controller: websiteController,
            keyboardType: TextInputType.url,
            decoration: const InputDecoration(labelText: '个人网站'),
          ),
          const SizedBox(height: 24),
          FilledButton(
            onPressed: saving ? null : updateProfile,
            child: Text(saving ? '保存中……' : '保存'),
          ),
          const SizedBox(height: 12),
          OutlinedButton(
            onPressed: saving ? null : signOut,
            child: const Text('退出登录'),
          ),
        ],
      ),
    );
  }
}
```

读取使用 `maybeSingle`，触发器的档案还未出现时返回 `null`，不会让页面崩溃。保存使用 `upsert`：已有行时按主键更新，没有行时插入当前用户自己的行。`id` 始终来自 `currentUser`，不接收界面传入的用户 IDs。数据库仍会用 RLS 检查 `id = auth.uid()`，所以客户端逻辑只是正常路径，不是安全边界。

退出失败时不跳转页面。`AuthGate` 只有在 Supabase 会话真的清空后才切回登录页，网络失败不会制造“界面退出但后端会话仍在”的假象。退出成功后如果应用缓存过上个用户的业务数据，还要在对应缓存所有者中清理。

## 上传头像并更新公开地址

创建 `lib/components/avatar.dart`。组件只负责选图、压缩尺寸、上传和生成公开 URL；档案表写入由账户页完成：

```dart
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:supabase_quickstart/main.dart';

class Avatar extends StatefulWidget {
  const Avatar({
    super.key,
    required this.imageUrl,
    required this.onUpload,
  });

  final String? imageUrl;
  final Future<void> Function(String imageUrl) onUpload;

  @override
  State<Avatar> createState() => _AvatarState();
}

class _AvatarState extends State<Avatar> {
  bool uploading = false;

  String? imageExtension(String fileName) {
    final dot = fileName.lastIndexOf('.');
    if (dot < 0 || dot == fileName.length - 1) return null;

    final extension = fileName.substring(dot + 1).toLowerCase();
    const allowed = {'jpg', 'jpeg', 'png', 'webp'};
    return allowed.contains(extension) ? extension : null;
  }

  Future<void> upload() async {
    final user = supabase.auth.currentUser;
    if (user == null || uploading) return;

    final image = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      maxWidth: 512,
      maxHeight: 512,
    );
    if (image == null) return;

    final extension = imageExtension(image.name);
    if (extension == null) {
      if (mounted) {
        context.showSnackBar('请选择 JPG、PNG 或 WebP 图片。', isError: true);
      }
      return;
    }

    if (!mounted) return;
    setState(() => uploading = true);

    try {
      final bytes = await image.readAsBytes();
      final path = '${user.id}/avatar.$extension';

      await supabase.storage.from('avatars').uploadBinary(
        path,
        bytes,
        fileOptions: FileOptions(
          contentType: image.mimeType,
          upsert: true,
        ),
      );

      final publicUrl = supabase.storage.from('avatars').getPublicUrl(
        path,
        cacheNonce: DateTime.now().millisecondsSinceEpoch.toString(),
      );

      await widget.onUpload(publicUrl);
    } on StorageException catch (error) {
      debugPrint('StorageException: ${error.message}');
      if (mounted) {
        context.showSnackBar('头像上传失败，请检查网络或权限后重试。', isError: true);
      }
    } catch (error) {
      debugPrint('Unexpected avatar upload error: $error');
      if (mounted) {
        context.showSnackBar('头像上传失败，请稍后重试。', isError: true);
      }
    } finally {
      if (mounted) {
        setState(() => uploading = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final imageUrl = widget.imageUrl;

    return Column(
      children: [
        ClipOval(
          child: SizedBox(
            width: 144,
            height: 144,
            child: imageUrl == null || imageUrl.isEmpty
                ? ColoredBox(
                    color: Theme.of(context).colorScheme.surfaceContainerHighest,
                    child: const Icon(Icons.person, size: 72),
                  )
                : Image.network(
                    imageUrl,
                    key: ValueKey(imageUrl),
                    fit: BoxFit.cover,
                    errorBuilder: (context, error, stackTrace) {
                      return const Center(
                        child: Icon(Icons.broken_image_outlined, size: 48),
                      );
                    },
                  ),
          ),
        ),
        const SizedBox(height: 12),
        OutlinedButton.icon(
          onPressed: uploading ? null : upload,
          icon: uploading
              ? const SizedBox.square(
                  dimension: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.photo_library_outlined),
          label: Text(uploading ? '上传中……' : '更换头像'),
        ),
      ],
    );
  }
}
```

文件路径以 `user.id` 开头，才符合 Storage 策略。上传前把宽高压到 512 像素以内，减少流量和头像解码内存。`upsert: true` 允许同一用户覆盖自己的 `avatar.<扩展名>`；若扩展名变化，新文件会写入另一个对象路径。公开 URL 附带时间 `cacheNonce`，避免 CDN 或图片缓存继续显示旧头像。

客户端检查扩展名只防止误选常见文件，不能替代服务端安全。公开桶不能存放秘密文件；若业务要求更严格的 MIME 检查、文件病毒扫描或 private 访问，需要增加 Storage 桶限制、私有桶和服务端处理。

## 运行并验证完整流程

使用带环境变量的命令启动目标平台：

```bash
flutter run --dart-define-from-file=env.json
```

Web 使用：

```bash
flutter run -d chrome --dart-define-from-file=env.json
```

按以下顺序验证：

1. 输入邮箱并发送链接，界面显示发送状态，按钮在请求期间禁用。
2. 在邮箱点击链接，应用收到回调并进入账户页。
3. 新用户的档案行由触发器创建，页面显示空字段；若触发器未安装，填写后保存会用 `upsert` 创建。
4. 修改用户名与网站，刷新页面或重新登录后仍能读到新值。
5. 选择一个 JPG、PNG 或 WebP 头像，上传后账户页显示新图，刷新后仍可见。
6. 退出登录后返回登录页；再次使用同一邮箱登录，仍能读到原档案和头像。

接着用第二个账号验证权限。账号 A 只能更新自己的 `profiles` 行，不能把 `id` 改为 B；A 只能写入 `avatars/<A 的 ID>/`，不能上传到 B 的目录。可以在独立测试项目用 SQL 或带身份的客户端请求验证，不能只根据界面没有按钮判断权限正确。RLS 的服务端测试方法见第 22 章。

## 常见故障与恢复

点击邮件链接后回到浏览器而不是应用，常见原因是 Redirect URL、`emailRedirectTo` 或平台配置不一致。逐项核对协议、host、大小写和末尾斜杠；修改原生配置后重新构建应用，热重载不会更新 AndroidManifest 或 Info.plist。

邮件发送成功但收不到链接，检查垃圾邮件、发件人配置和项目 Auth 限流。开发阶段频繁测试会触发频率限制，等待冷却或使用专门的测试账号。不要把“关闭邮箱确认”当作深链接问题的修复方法。

账户页提示读取失败但表单还能填写，通常是 PostgreSQL 请求被 RLS 拒绝、授权缺失或项目网络不可达。先在 Dashboard 用 SQL 确认表、授权和策略存在，再检查客户端 URL 与 publishable key。把 `service_role` 放入客户端来绕过错误会扩大泄露风险。

头像上传返回 403，检查对象路径第一段是否等于当前用户 ID、Storage 的 INSERT/UPDATE 策略是否同时存在，以及登录会话是否有效。覆盖已有头像需要 UPDATE 策略；公开 URL 图片不更新时，确认使用了新的 `cacheNonce`，并清理客户端图片缓存只作为辅助手段。

头像上传成功但档案保存失败时，文件已经进入 Storage，`avatar_url` 仍指向旧值。界面提示用户重试保存，同时保留新文件路径信息用于恢复。正式项目可以在服务端安排孤立对象清理任务，或在表更新成功后异步删除旧版本；数据库和 Storage 不在同一个跨服务事务里，不能假设两步自动回滚。

退出登录提示网络失败时，应用继续保持已登录界面，让用户重试。如果产品要求离线时也能本地退出，需要明确采用本地范围退出并同步撤销服务端会话的策略，不能只清空内存布尔值却让令牌继续留在安全存储中。

完成主流程后，再从第 26 章补充组件测试，把网络和 Storage 替换为假实现；从第 28 章执行 Android、iOS 或 Web 发布构建。教程项目的目标是让认证、数据库、RLS、Storage 和界面生命周期形成完整闭环，而不是用硬编码密钥或关闭权限来让演示“看起来能跑”。
