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

评论稳定后，下一章处理附件。文件比文本更敏感：对象路径、私有 bucket、签名 URL 和 Storage 策略都要一起设计。
