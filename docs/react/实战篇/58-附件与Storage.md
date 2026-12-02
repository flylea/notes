<!-- status: verified -->

# 附件、私有 Storage 与签名 URL

附件上传成功后，页面把 `getPublicUrl()` 的地址复制到了任务评论里。任何人拿到这个地址都能下载文件，即使他已经不在组织里。

公开 URL 不经过登录检查。私有附件必须放在私有 bucket，读取时由服务端确认权限，再签发短时 URL。对象路径、Storage 策略和附件元数据要一起设计，任何一层放松都会让文件绕过项目权限。

## 私有 bucket 和对象路径

在 Supabase Storage 创建 bucket 时关闭 public。对象路径包含完整范围：

```text
<organization_id>/<project_id>/<task_id>/<attachment_id>.<ext>
```

路径不是装饰，它是 Storage 策略判断权限的依据。只写文件名，策略无法知道文件属于哪个项目；把用户 id 放第一段，又无法按项目共享。

附件表保存元数据：

```sql
create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  uploaded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
```

`storage_path` 唯一，防止同一对象被两条记录引用。`project_id` 用于权限查询，`task_id` 允许附件挂在任务下。文件类型和大小在数据库也检查，不能只信浏览器。

## Storage 策略检查路径

```sql
create policy "project members can read attachments"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'attachments'
  and private.can_read_project(
    ((storage.foldername(name))[2])::uuid,
    (select auth.uid())
  )
);
```

`storage.foldername(name)` 把对象路径拆成数组。第二段是项目 id，函数再查当前用户是否属于该项目。上传、更新、删除分别写策略，不要只写读取。

上传策略还要检查第一段组织与第二段项目是否匹配，避免用户把文件传到别的组织路径下。路径由客户端拼接时可能伪造，策略必须重新解析。

删除对象需要管理能力或上传者本人。只允许上传者删除会让项目管理员无法清理违规文件；只允许管理员删除又会让普通成员无法撤回误传。按产品规则明确。

## 上传前先校验

```ts
const MAX_SIZE = 10 * 1024 * 1024;
const allowedTypes = new Set(["image/png", "image/jpeg", "application/pdf"]);

async function uploadAttachment(file: File, taskId: string) {
  if (file.size > MAX_SIZE) throw new Error("文件不能超过 10 MB");
  if (!allowedTypes.has(file.type)) throw new Error("不支持的文件类型");

  const attachmentId = crypto.randomUUID();
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "bin";
  const path = `${organizationId}/${projectId}/${taskId}/${attachmentId}.${extension}`;

  const { error } = await supabase.storage
    .from("attachments")
    .upload(path, file, {
      contentType: file.type,
      upsert: false,
    });

  if (error) throw error;
  return { attachmentId, path };
}
```

浏览器校验改善体验，服务端仍然要限制 bucket 的文件大小和 MIME 类型。攻击者可以绕过前端直接调用 Storage API。可执行文件、SVG 和 HTML 要谨慎允许，它们可能携带脚本。

文件名只用于展示，不参与路径。用户上传同名文件时，用生成的 attachment id 区分。原始文件名里的斜杠、引号和路径穿越字符要清理。

## 上传和元数据要一致

对象上传成功后再插入附件记录。两步都可能失败：

- 对象成功，元数据失败：文件成为孤儿。
- 元数据成功，对象失败：记录指向不存在的文件。

更稳妥的顺序是先上传对象，再插入元数据；元数据失败时删除对象。删除失败就记录待清理任务，不要让孤儿永久占用空间。

```ts
const uploaded = await uploadAttachment(file, taskId);

const { error } = await supabase.from("attachments").insert({
  id: uploaded.attachmentId,
  project_id: projectId,
  task_id: taskId,
  storage_path: uploaded.path,
  file_name: file.name,
  mime_type: file.type,
  size_bytes: file.size,
});

if (error) {
  await supabase.storage.from("attachments").remove([uploaded.path]);
  throw error;
}
```

插入附件记录也要经过 RLS，确认当前用户有 `attachment:upload` 能力。Storage 策略和表策略是两道门，不能只开一道。

![私有附件的上传与下载](../assets/实战篇/ch-58/storage-attachments-concept.svg)

*图 58-1：对象放在私有 bucket，Storage 策略检查路径，下载使用短时签名 URL。*

## 下载使用签名 URL

```ts
const { data, error } = await supabase.storage
  .from("attachments")
  .createSignedUrl(storagePath, 60);

if (error) throw error;
window.open(data.signedUrl, "_blank", "noopener,noreferrer");
```

签名 URL 默认短时有效，适合一次性下载和图片预览。不要把签名 URL 存进数据库或长期缓存。链接过期后重新申请，而不是延长有效期。

批量附件可以一次签发多个 URL，但要控制数量。页面加载时给所有附件签一小时链接，会把短期凭证变成事实上的长期公开地址。用户点击下载时再签，权限变化能立即生效。

图片预览可以用签名 URL 作为 `img src`，但要在组件卸载时释放 object URL（如果使用本地预览）并取消未完成的请求。签名 URL 本身不需要 revoke。

## 附件列表和权限

附件查询按任务或项目过滤，queryKey 带项目范围：

```ts
export const attachmentKeys = {
  all: ["attachments"] as const,
  task: (projectId: string, taskId: string) =>
    [...attachmentKeys.all, projectId, taskId] as const,
};
```

用户被移出项目后，旧附件缓存不能继续显示下载按钮。下一次请求会被拒绝，前端收到 403 后清空该项目的附件缓存并显示无权限提示。

附件数量多时，列表只返回元数据，不批量签发 URL。用户展开某项时再请求下载地址。缩略图可以单独生成小尺寸版本，避免列表加载原图。

## 图片预览和缩略图

图片附件可以在上传后生成缩略图，列表只加载缩略图，点开再取原图。缩略图同样放在私有 bucket，路径加 `thumb/` 段，Storage 策略仍然按项目校验。

前端本地预览用 `URL.createObjectURL(file)`，组件卸载或换图时调用 `URL.revokeObjectURL`。不释放会在长会话里积累内存，尤其是频繁切换附件时。

图片的 `alt` 使用原始文件名或用户填写的描述，不要写“图片”。装饰性预览可以标为空 alt，但下载按钮仍然要有可读名称。

## 大文件和断点续传

十兆以内的文件可以直接上传。更大的文件需要断点续传和进度反馈，普通 `upload` 在弱网下容易超时。使用支持分片的上传方案，记录已完成分片，失败后从断点继续。

上传过程中显示进度、已上传大小和取消按钮。取消后删除已上传分片，避免留下半个对象。页面关闭前提示还有未完成上传，不要静默丢失。

服务端仍然限制最大文件大小。前端显示“最大 100 MB”，bucket 配置也要设成 100 MB。只改前端限制，直接调用 API 仍然可以传更大文件。

## 下载审计和敏感文件

附件下载可以记录一条审计事件：谁在什么时候下载了哪个项目的哪个文件。记录放在活动表或单独的下载日志，不阻断正常下载。

敏感文件可以要求更高能力，例如合同只允许项目 manager 下载。Storage 策略和附件表策略都要检查同一个能力，不能只在界面上隐藏下载按钮。

下载响应不要带可缓存的永久地址。签名 URL 过期后必须重新申请，浏览器缓存也应该遵守短时策略。

## 签名 URL 的缓存边界

签名 URL 可以在内存里缓存到过期前几十秒，减少重复签发。不要写进 localStorage、IndexedDB 或服务端数据库。页面关闭后缓存自然消失。

用户权限变化时，清空附件 URL 缓存。已经签发的链接在过期前仍然有效，所以有效期越短，权限撤销越及时。高敏感文件使用更短的有效期。

## 上传失败的恢复

上传失败时区分网络错误、权限错误和文件错误。网络错误可以重试同一路径，权限错误要提示用户联系管理员，文件错误让用户更换文件。不要把所有失败都显示成“上传失败”。

重试前检查对象是否已经存在。`upsert: false` 遇到同名对象会失败，说明上一次可能已经上传成功但响应丢失。先查询附件表，再决定继续上传还是只补元数据。

## 对象和记录的回收

删除附件时先删除记录还是先删除对象，要有一致策略。先删记录再删对象，失败会留下孤儿对象；先删对象再删记录，失败会留下指向空文件的记录。记录待清理状态，后台任务重试。

定期扫描 bucket 中没有元数据引用的对象，以及元数据指向不存在对象的记录。扫描按项目和日期分批，不要在高峰期遍历整个 bucket。

## 权限撤销后的链接

用户被移出项目时，已经签发的签名 URL 在过期前仍然可以下载。高敏感文件使用一分钟以内的有效期，并在成员移除后清空前端 URL 缓存。

如果业务要求立即失效，就不能只依赖签名 URL。下载请求经过 Edge Function，每次重新检查成员关系，再返回文件流或新的短链接。代价是带宽和函数调用增加，按文件敏感程度选择。

## 下载文件名和内容类型

对象路径使用 id，下载时通过 `download` 参数恢复原始文件名。文件名要做 URL 编码，去掉路径分隔符和控制字符。服务端响应设置正确的 `Content-Type` 和 `Content-Disposition`，避免浏览器把 PDF 当 HTML 执行。

用户重命名附件只改元数据，不移动 Storage 对象。移动对象会改变路径，旧链接和缓存全部失效，收益很小。

下载名也不能直接使用用户输入，仍然要清洗。

清洗后的名称还要限制长度。

展示名不要包含完整路径。

只保留文件名本身。

文件名也不参与权限判断。

## 常见故障

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 上传 403 | Storage 策略或 bucket 私有 | 检查路径与成员关系 |
| 下载 400 | 签名 URL 过期 | 重新签发 |
| 文件存在但列表没有 | 元数据插入失败 | 补记录或清理孤儿 |
| 列表有记录但下载 404 | 对象被删 | 标记附件失效并清理记录 |
| 图片不显示 | MIME 或内容类型错误 | 上传时设置正确类型 |
| 跨项目可下载 | 路径未校验项目 | 收紧 Storage 策略 |

排查时先看请求打到哪个 bucket 和路径，再看 Storage 策略，最后看附件表。不要一上来重装客户端或换 key。

## 清理和保留策略

删除任务时，附件记录可以级联删除，Storage 对象不会自动跟着消失。需要一个后台任务按记录清理对象，或者使用数据库 webhook 触发删除。

软删除附件时保留对象一段时间，方便恢复；超过保留期再物理删除。清理任务要幂等，重复执行不会报错。删除对象前先确认没有其他记录引用同一路径。

附件稳定后，下一章处理 Presence 和 typing。在线状态与输入提示是瞬时信息，不能像任务一样持久化。
