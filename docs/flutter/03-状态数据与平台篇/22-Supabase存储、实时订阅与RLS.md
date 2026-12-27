# 第 22 章 Supabase Storage、Realtime 与 RLS

云端应用除了读写表，还要上传文件、订阅变化和防止越权。Supabase Storage 把文件元数据放进 Postgres，把对象放在存储服务；Realtime 通过订阅把数据库变更推送给客户端；RLS 决定登录用户能看到和修改哪些行。三者的权限模型必须一致，不能只在 Flutter 界面隐藏入口。

## 私有存储桶与对象路径

公共桶适合所有访客都能读取的公开图片，私有桶适合用户文件。头像示例采用私有桶，每个用户的对象放在以用户 UUID 命名的目录下：

```sql
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', false)
on conflict (id) do nothing;
```

Storage 的对象名是 `storage.objects.name`。`storage.foldername(name)` 返回路径段数组，第一段写用户 ID。策略同时检查桶名和目录归属：

```sql
create policy "Users upload to own avatar folder"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "Users read own avatar folder"
on storage.objects for select to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "Users update own avatar folder"
on storage.objects for update to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "Users delete own avatar folder"
on storage.objects for delete to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
```

策略按操作分别写，`with check` 防止用户把新对象写到别人的目录。Bucket 创建和 Storage 策略在 SQL Editor 或迁移中执行。不要给公开桶加一个允许任意上传的 `true` 策略，公共读取不等于公共写入。

## 上传、覆盖与下载

客户端路径由当前用户 ID 生成，避免接收客户端随意传入的目录：

```dart
Future<String> uploadAvatar(Uint8List bytes) async {
  final userId = supabase.auth.currentUser?.id;
  if (userId == null) {
    throw StateError('用户尚未登录');
  }

  final path = '$userId/avatar.jpg';
  await supabase.storage.from('avatars').uploadBinary(
        path,
        bytes,
        fileOptions: const FileOptions(
          contentType: 'image/jpeg',
          upsert: true,
          cacheControl: '3600',
        ),
      );

  return supabase.storage
      .from('avatars')
      .createSignedUrl(path, const Duration(hours: 1));
}
```

`uploadBinary` 接收二进制字节。`upsert: true` 才允许覆盖同路径现有对象；是否允许覆盖还要有更新策略。`createSignedUrl` 生成限时下载链接，适合私有桶。不要在公开日志打印签名 URL，也不要生成数年有效期来逃避权限设计。

删除对象调用 `remove([path])`。删除数据库记录与删除对象分属两个系统，没有自动跨服务事务。业务要定义步骤顺序与失败补偿，例如先标记待删除，再重试清理孤立对象。

## 文件选择、大小与内容校验

界面可以用 `image_picker` 选择图片，但扩展名和 MIME 类型来自客户端，不能信任。上传前限制文件大小、压缩尺寸、检查允许格式；服务端还要限制桶大小与 MIME 类型，或通过 Edge Function 做更严格处理。

不要把用户上传的 HTML、SVG 或其他主动内容当同源页面内嵌。私有文件通过 RLS 和签名访问，公开桶只放允许所有人下载的资产。

## Realtime：订阅表变更

Realtime 的 Postgres Changes 能把 insert、update、delete 推送为事件。订阅前把表加入 publication，项目 Dashboard 的 Database Publications 可完成，也可用 SQL：

```sql
alter publication supabase_realtime add table public.notes;
```

重复添加会报错，应通过迁移脚本管理当前状态。表需要主键，客户端要处理重连、重复事件和初始数据加载。订阅本身不替代第一次查询，连接建立前发生的变化不会自动补齐。

```dart
class NotesRealtime extends StatefulWidget {
  const NotesRealtime({super.key, required this.onChanged});

  final VoidCallback onChanged;

  @override
  State<NotesRealtime> createState() => _NotesRealtimeState();
}

class _NotesRealtimeState extends State<NotesRealtime> {
  RealtimeChannel? channel;

  @override
  void initState() {
    super.initState();
    channel = supabase
        .channel('public-notes-changes')
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'notes',
          callback: (payload) {
            widget.onChanged();
          },
        )
        .subscribe();
  }

  @override
  void dispose() {
    final current = channel;
    if (current != null) {
      supabase.removeChannel(current);
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => const SizedBox.shrink();
}
```

示例只把事件当作“数据已变化”的通知，再重新查询受 RLS 过滤的结果。这样更新、删除和初始状态更容易保持一致，也避免把服务端行直接拼成不可信界面模型。高频业务可以按 payload 精确合并，但要处理旧事件覆盖新状态。

Realtime 连接继承当前用户令牌并遵守 RLS。用户退出或切换账号后要移除旧频道，再以新会话建立订阅。只依靠频道名过滤不能保护数据，数据库 SELECT 策略仍是最终边界。

## RLS 的设计与测试

每张暴露给 Data API 的表都先启用 RLS，再撤销多余授权，按操作授予最小权限。`anon` 只读公开数据，`authenticated` 读写自己的行，`service_role` 绕过 RLS，只能由可信服务端使用。

策略要同时覆盖允许和拒绝。测试至少准备三个身份：未登录访客、用户 A、用户 B。分别验证 A 能读取和修改自己的行，不能读取、更新或删除 B 的行，不能插入 `user_id` 指向 B 的新行。Storage 同样验证跨目录上传和签名下载。

常见错误是只写 SELECT 策略却期待 UPDATE 工作。更新需要相应的读取策略、旧行 `using` 与新行 `with check`。另一个错误是外键和默认值已经安全，就忽略直接传入伪造 `user_id`，写入检查必须拒绝。

## 在线状态与故障恢复

订阅断开时保留当前界面数据并显示可恢复提示，重连成功后重新拉取一个完整快照，再继续接收增量。不要在主界面频繁重建频道，也不要在每个列表项各建一个订阅。

上传失败、实时断线和 RLS 拒绝是不同错误。界面分别提供重试、离线提示或权限说明。权限错误不应重试到成功，网络错误才适合退避重试。所有异步回调查看 `mounted`，销毁后不更新 State。
