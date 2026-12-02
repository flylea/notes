<!-- status: verified -->

# 评论、Realtime 与订阅清理

任务详情打开几次后，同一条评论出现了三遍。控制台里还有多个 WebSocket 订阅仍然活着，组件卸载后继续往已经消失的页面写数据。

评论写入本身不复杂，难的是实时同步。订阅要在正确的生命周期建立，消息要按 id 去重，组件卸载要退订，断线重连后还要补齐漏掉的消息。

## 先按任务读取评论

```ts
export const commentKeys = {
  all: ["comments"] as const,
  list: (taskId: string) => [...commentKeys.all, taskId] as const,
};

export function commentsQuery(taskId: string) {
  return queryOptions({
    queryKey: commentKeys.list(taskId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("comments")
        .select("id, task_id, author_id, body, created_at")
        .eq("task_id", taskId)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });
}
```

queryKey 按任务区分。不同任务的评论不能共用缓存；切换任务时，旧评论不应该短暂出现在新任务下面。

评论正文不要直接渲染 HTML。用户输入按纯文本显示，需要富文本时使用受控的 Markdown 渲染器并做清洗。`dangerouslySetInnerHTML` 会把脚本注入带回页面。

## 提交评论

```tsx
const submit = useMutation({
  mutationFn: async (body: string) => {
    const { data, error } = await supabase
      .from("comments")
      .insert({ task_id: taskId, body })
      .select()
      .single();
    if (error) throw error;
    return data;
  },
  onSuccess: (comment) => {
    queryClient.setQueryData<Comment[]>(
      commentKeys.list(taskId),
      (current) =>
        current?.some((item) => item.id === comment.id)
          ? current
          : [...(current ?? []), comment],
    );
  },
});
```

插入时只传 `task_id` 和 `body`，作者由数据库策略或触发器写入。不要相信客户端传来的 `author_id`。如果数据库没有默认作者，插入策略要检查 `author_id = auth.uid()`。

成功后先把返回的评论写入缓存，再让 Realtime 或后台刷新补齐。写入和实时事件可能同时到达，按 id 去重就不会插入两次。

## 订阅只处理当前任务

```tsx
useEffect(() => {
  const channel = supabase
    .channel(`comments:${taskId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "comments",
        filter: `task_id=eq.${taskId}`,
      },
      (payload) => {
        onCommentInsert(payload.new as Comment);
      },
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}, [taskId]);
```

频道名带任务 id，避免不同任务共用同一个频道。`filter` 让服务端只推送当前任务，客户端不需要接收全表消息。

清理函数必须调用 `removeChannel`。只调用 `unsubscribe` 有时不够，频道对象仍然占用连接。StrictMode 在开发环境会执行两次 Effect，如果清理不彻底，一次进入页面就会留下两个订阅。

## 用 useEffectEvent 读取最新回调

订阅回调如果直接依赖组件里的函数，Effect 每次渲染都要重新订阅。React 19 的 `useEffectEvent` 可以把“读取最新值”与“建立订阅”分开：

```tsx
const onCommentInsert = useEffectEvent((comment: Comment) => {
  queryClient.setQueryData<Comment[]>(
    commentKeys.list(taskId),
    (current) =>
      current?.some((item) => item.id === comment.id)
        ? current
        : [...(current ?? []), comment],
  );
  setUnreadCount((count) => count + 1);
});

useEffect(() => {
  const channel = supabase
    .channel(`comments:${taskId}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "comments", filter: `task_id=eq.${taskId}` },
      (payload) => onCommentInsert(payload.new as Comment),
    )
    .subscribe();

  return () => void supabase.removeChannel(channel);
}, [taskId]);
```

`onCommentInsert` 不放进依赖数组。Effect 只依赖 `taskId`，回调内部始终能读到最新的 queryClient 和未读计数。

## 断线重连要补齐

Realtime 连接可能因为网络切换、休眠或服务端维护断开。订阅状态变化时，不要假装一切正常：

```ts
.subscribe((status) => {
  if (status === "SUBSCRIBED") {
    void queryClient.invalidateQueries({
      queryKey: commentKeys.list(taskId),
    });
  }
});
```

重连成功后重新取一次评论，补齐断线期间漏掉的消息。只依赖实时推送，断线期间的新评论永远不会出现。

界面可以显示“正在重新连接”，但不要阻塞已经加载的评论。旧评论仍然可读，新消息恢复后再合并。

![一条评论从数据库到页面](../assets/实战篇/ch-57/comments-realtime-concept.svg)

*图 57-1：写入评论后，Realtime 推送变更，客户端按 id 去重并合并到当前任务缓存。*

## 分页与实时追加

评论很多时，首次只加载最近一页。Realtime 新评论可以直接追加到列表顶部或底部，但要和分页方向一致。按时间倒序显示时，新评论插到最前面；按正序显示时，追加到末尾。

“加载更早评论”使用游标，不要用 offset。新评论插入后，offset 会整体后移，第二页可能重复或漏掉。游标使用 `created_at, id`，和分页章节的 keyset 思路一致。

实时消息不要触发整页骨架屏。已经有评论时，新消息只是往列表里加一条；只有首次加载才显示骨架。

## 失败与权限

评论提交失败时保留输入内容，显示可重试错误。403 说明用户已经失去评论权限，不能一直让按钮转圈；404 说明任务已被删除，应该返回看板。

被移除的成员不应该继续收到任务评论。退订发生在客户端，服务端 RLS 才是最终边界。即使旧订阅还收到一条消息，查询和写入也会被拒绝。

## 乐观评论与临时 id

评论延迟很低时，可以等服务器返回再显示。网络慢时，先插入一条临时评论能改善反馈，但必须处理失败和重复：

```ts
const optimistic: Comment = {
  id: `temp-${crypto.randomUUID()}`,
  task_id: taskId,
  author_id: currentUserId,
  body,
  created_at: new Date().toISOString(),
};
```

成功后用真实评论替换临时项；失败时删除临时项并保留输入。Realtime 推送到同一条真实评论时，按 id 去重。临时 id 不能用于编辑、删除或链接。

评论内容有敏感信息时，不要乐观显示后再撤回。先等服务端成功，避免用户误以为已经发布。

## 编辑和删除评论

编辑评论需要 `author_id = auth.uid()` 或管理员能力。更新策略同时检查旧作者和新作者，防止用户把评论改到别人名下。删除可以软删除，保留 `deleted_at`，界面显示“评论已删除”。

编辑后更新缓存中的对应项，其他用户通过 Realtime 的 UPDATE 事件收到新内容。不要整页刷新，否则正在阅读的评论会跳动。

删除评论后，如果当前用户是作者，可以立即从列表移除；其他人收到事件后再移除。删除失败要恢复原位置，不要留下一个消失但实际仍存在的评论。

## 提及与未读

评论里可以解析 `@名字`，但不要只靠前端字符串匹配生成通知。服务端要验证被提及的人属于项目，再写入通知记录。用户改了昵称，旧评论里的文本仍然保留，通知按用户 id 关联。

未读数按任务或项目聚合，不要为每条评论单独查一次。当前打开的任务可以把未读清零，其他任务保留计数。清零操作也要写服务端，不能只改本地徽标。

## 订阅跟随路由生命周期

任务详情打开时建立评论订阅，离开时清理。不要在一个全局 Provider 里订阅所有任务，消息量会随项目增长，过滤和缓存也难管理。

如果详情页有标签页切换，评论面板隐藏时可以保留订阅，但停止未读动画；页面真正卸载时再退订。用路由层决定生命周期，不要用 `display: none` 永久挂着所有面板。

多个组件需要同一任务的评论时，Query 缓存共享，订阅只建一份。把订阅放进一个明确的自定义 Hook，避免每个评论组件各建一个频道。

## 内容安全和频率限制

评论正文限制长度，禁止空内容。服务端按用户和任务做短时间频率限制，防止脚本刷屏。富文本需要白名单清洗，链接加 `rel="noreferrer noopener"`。

举报和屏蔽可以先留字段，不必第一版做完整后台。至少保留作者、时间和原文，后续处理时有依据。删除用户时评论可以保留但显示“已注销用户”，不要级联删掉整个讨论历史。

## 消息顺序与去重

Realtime 消息不保证和数据库提交顺序完全一致。评论列表最终按 `created_at, id` 排序，收到消息后重新排序，而不是简单追加。时间相同用 id 作为稳定排序键。

去重不能只比较正文和作者。两个用户可能在同一秒发出相同内容，id 才是唯一身份。临时评论用临时 id，服务端返回后替换；Realtime 再推送真实 id 时，检查是否已经存在。

如果一次重连补发多条消息，按批合并后只触发一次渲染。逐条 `setState` 会让长列表反复重排，用户看到明显闪烁。

## 订阅状态要显示给用户

频道状态可以是连接中、已连接、重连中和失败。已经加载的评论继续可读，顶部显示一个轻量状态条。不要因为实时连接断开就清空整个列表。

重连失败时提供手动刷新按钮。用户可以通过刷新拿到最新评论，即使实时通道暂时不可用。实时是增强，不是读取评论的唯一方式。

## 评论输入框的细节

输入框支持换行但限制高度，提交快捷键要写清楚。中文输入法组合期间不要触发提交，检查 `event.nativeEvent.isComposing`。提交后清空输入并保持焦点。

草稿可以按任务保存在本地，切换任务再回来时恢复。草稿包含敏感内容时不要写入长期存储，页面关闭后清除。发送成功后删除对应草稿。

## 评论查询的权限失败

任务存在但用户没有评论权限时，查询可能返回空数组。页面要结合项目能力显示“你可以查看任务，但不能发表评论”，而不是显示一个永远提交失败的表单。

如果任务本身不可见，直接显示无权限页。不要通过评论数量或作者信息推断任务内容，RLS 已经隐藏的数据不应该在界面提示里泄露。

## 评论数量和首屏成本

任务详情默认只加载最近一页评论。评论区显示总数，但总数用单独聚合查询或缓存字段，不要把全部评论拉到前端再 `length`。评论多时，首屏只渲染可见项，展开更早评论再取下一页。

Realtime 只订阅当前任务的 INSERT 和 UPDATE，不订阅全表。频道过滤条件写清楚，断线重连后先取一次最新页，再恢复增量。

评论数量很多时，未读徽标数量也要分页或聚合，不要为每个任务单独建立订阅。

徽标只显示未读数量，不加载评论正文。

点击徽标再进入任务详情，避免在通知面板里渲染完整评论列表。

通知面板只保留最近几条评论摘要。

完整内容留在任务详情中。

摘要也要遵循同一套权限规则与过滤条件。

评论稳定后，下一章处理附件。文件比文本更敏感：对象路径、私有 bucket、签名 URL 和 Storage 策略都要一起设计。
