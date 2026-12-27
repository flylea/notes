# 第 20 章 Supabase 项目接入与 Postgres

Supabase 以 Postgres 为数据核心，并提供 Auth、Storage、Realtime 和自动生成的数据 API。Flutter 客户端通过 `supabase_flutter` 连接项目，查询使用公开的 Project URL 和 publishable key。客户端密钥可以被查看，真正的数据权限必须由 Postgres 授权和行级安全策略控制。

## 创建项目并添加 Flutter 依赖

在 Supabase Dashboard 创建项目，等待数据库就绪。进入项目的 Connect 面板选择 Flutter，可看到当前 Project URL 和 publishable key。不要把 `service_role` 等管理密钥放进应用。

```bash
flutter create supabase_notes
cd supabase_notes
flutter pub add supabase_flutter material_ui
```

`supabase_flutter` 官方当前说明支持 Web、iOS、Android、macOS 和 Windows，各平台有额外权限和构建配置。Android 发布配置需要网络权限，macOS 需要相应 entitlements，启用登录重定向时还要配置深链接。

## 构建时注入项目地址与可公开密钥

移动应用没有浏览器 bundler 的运行时环境变量，Flutter 常用 `--dart-define-from-file` 或 `--dart-define` 在构建时注入。创建不提交到版本控制的 `env/development.json`：

```json
{
  "SUPABASE_URL": "https://your-project.supabase.co",
  "SUPABASE_PUBLISHABLE_KEY": "your-publishable-key"
}
```

应用入口读取编译期常量：

```dart
import 'package:flutter/widgets.dart';
import 'package:material_ui/material_ui.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

const supabaseUrl = String.fromEnvironment('SUPABASE_URL');
const supabasePublishableKey = String.fromEnvironment(
  'SUPABASE_PUBLISHABLE_KEY',
);

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  if (supabaseUrl.isEmpty || supabasePublishableKey.isEmpty) {
    throw StateError('缺少 Supabase 构建配置');
  }

  await Supabase.initialize(
    url: supabaseUrl,
    publishableKey: supabasePublishableKey,
  );

  runApp(const NotesApp());
}

final supabase = Supabase.instance.client;
```

运行时传入：

```bash
flutter run --dart-define-from-file=env/development.json
```

URL 和 publishable key 会进入构建产物，不应当作秘密。`service_role`、数据库密码、JWT secret 和服务器密钥只存在服务端。仓库提供示例配置模板，真实值不提交。

## 云端项目与本地 Supabase

云端项目直接在 Dashboard 的 SQL Editor 建表。需要本地开发和可重复迁移时，可以安装 Supabase CLI，并使用 Docker 运行本地服务：

```bash
supabase init
supabase start
supabase status
```

`supabase start` 需要本机 Docker 正常运行。`supabase status` 显示本地 API URL 和密钥，把它们放进只用于本地的 `--dart-define-from-file`。本地数据与云端项目是两套环境，不要把本地密钥和云端密钥混用。

数据库结构应写成迁移文件，本地验证后再推送到云端：

```bash
supabase migration new create_notes
supabase db reset
supabase db push
```

命令会修改数据库，执行前确认目标环境。团队和 CI 使用相同迁移，避免只在某人的 Dashboard 手工建表。

## 建表、约束与所有权

笔记表保存用户留言，每个用户只能读写自己的记录。`auth.users` 的主键是 UUID，业务表用外键引用：

```sql
create table public.notes (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  title text not null
    check (char_length(title) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

`user_id` 默认取当前登录用户，删除用户时级联删除笔记。`not null`、长度检查和默认时间由数据库执行，任何客户端都绕不过。业务规则需要跨字段或查其他表时，用数据库约束、触发器或服务端函数。

## 授权与行级安全

先撤销宽泛权限，再只给已登录角色必要操作。启用 RLS 后，没有策略的行不可通过 Data API 读取。每个操作写独立策略，明确读取旧行与写入新行分别检查什么。

```sql
alter table public.notes enable row level security;

revoke all on table public.notes from anon, authenticated;
grant select, insert, update, delete on table public.notes to authenticated;
grant usage, select on sequence public.notes_id_seq to authenticated;

create policy "Users can read own notes"
on public.notes for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can create own notes"
on public.notes for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update own notes"
on public.notes for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete own notes"
on public.notes for delete to authenticated
using ((select auth.uid()) = user_id);
```

`using` 决定哪些已有行可见或可操作，`with check` 决定写入后的新行是否允许。更新同时使用时，阻止用户把自己的记录改到别人的 `user_id`。仅撤销 anon 权限不能让 authenticated 自动只读自己的数据，两套机制都要配置。

## 从 Flutter 查询 CRUD

查询会带上当前会话令牌，数据库按角色和 RLS 过滤：

```dart
Future<List<Note>> fetchNotes() async {
  final rows = await supabase
      .from('notes')
      .select('id, title, created_at, updated_at')
      .order('created_at', ascending: false);

  return rows.map(Note.fromJson).toList();
}

Future<Note> createNote(String title) async {
  final row = await supabase
      .from('notes')
      .insert({'title': title.trim()})
      .select('id, title, created_at, updated_at')
      .single();
  return Note.fromJson(row);
}

Future<void> renameNote(int id, String title) async {
  await supabase.from('notes').update({
    'title': title.trim(),
    'updated_at': DateTime.now().toUtc().toIso8601String(),
  }).eq('id', id);
}

Future<void> deleteNote(int id) async {
  await supabase.from('notes').delete().eq('id', id);
}
```

模型把查询结果从动态 Map 转成具体类型：

```dart
class Note {
  const Note({
    required this.id,
    required this.title,
    required this.createdAt,
  });

  final int id;
  final String title;
  final DateTime createdAt;

  factory Note.fromJson(Map<String, dynamic> json) {
    return Note(
      id: (json['id'] as num).toInt(),
      title: json['title'] as String,
      createdAt: DateTime.parse(json['created_at'] as String),
    );
  }
}
```

更新和删除默认只影响 RLS 允许的行。受影响行为零不一定是网络失败，可能是 ID 不存在或当前用户无权操作。需要区分时查询返回行数或由服务端返回明确结果。

## 异常处理与边界

SDK 可能抛出 `AuthException`、`PostgrestException`、`StorageException` 和网络异常。界面层把 401、403、冲突、校验失败与临时网络错误转换成可恢复状态。不要在日志输出完整会话和查询参数中的隐私。

RLS 是默认拒绝模型：先启用，再按需开放。策略错误可能导致登录用户查不到自己的行，也可能因 `with check` 缺失允许伪造所有者。每次改表、策略和授权后，分别用未登录、用户 A、用户 B 验证读取、插入、更新与删除结果。
