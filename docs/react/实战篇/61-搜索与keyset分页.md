<!-- status: verified -->

# 搜索、keyset 分页与大数据列表

用户翻到任务列表第三页，发现第一页出现过的一条任务又出现了，另一条任务从未出现。期间有人新建了任务，offset 分页的整体位置向后移动，数据库只好把边界上的行重复返回。

分页要稳定，排序键必须唯一且不可变。搜索还要有合适的索引，不能对每一行做 `%关键词%` 全表扫描。

## 搜索索引先看语言

PostgreSQL 的全文搜索适合英文和空格分词的语言。中文没有空格，`to_tsvector` 需要分词器或外部扩展。Supabase 默认环境可以使用 `pg_trgm` 做三元组模糊匹配：

```sql
create extension if not exists pg_trgm;

create index tasks_title_trgm_idx
  on public.tasks
  using gin (title gin_trgm_ops);
```

查询：

```sql
select id, title, updated_at
from public.tasks
where project_id = $1
  and title ilike '%' || $2 || '%'
order by updated_at desc, id desc
limit 20;
```

`ilike` 配合 trigram 索引可以处理中文子串。数据量很大或需要相关度排序时，再引入专门的分词方案。第一版不要为了“全文搜索”引入一个需要同步的搜索服务。

## keyset 游标

```sql
select id, title, status, updated_at
from public.tasks
where project_id = $1
  and (updated_at, id) < ($2, $3)
order by updated_at desc, id desc
limit 20;
```

`(updated_at, id)` 是复合游标。时间相同用 id 打破平局，结果稳定。下一页把最后一行的时间和 id 传回来，不从第一页重新数。

索引要匹配排序：

```sql
create index tasks_keyset_idx
  on public.tasks (project_id, updated_at desc, id desc);
```

如果经常按状态筛选，再加 `(project_id, status, updated_at desc, id desc)`。索引列顺序要跟查询条件一致，否则数据库仍然要排序。

## 游标编码

```ts
type TaskCursor = {
  updatedAt: string;
  id: string;
};

export function encodeCursor(cursor: TaskCursor) {
  return btoa(JSON.stringify(cursor));
}

export function decodeCursor(value: string | null): TaskCursor | null {
  if (!value) return null;
  try {
    return JSON.parse(atob(value)) as TaskCursor;
  } catch {
    return null;
  }
}
```

游标是客户端可读的，不要放敏感信息。它只表示位置，不是权限凭证。解析失败按第一页处理，或者返回明确的参数错误。

## 无限加载与查询键

```ts
useInfiniteQuery({
  queryKey: taskKeys.search(orgSlug, projectId, { keyword, status }),
  queryFn: ({ pageParam }) => searchTasks({ keyword, status, cursor: pageParam }),
  initialPageParam: null,
  getNextPageParam: (lastPage) => lastPage.nextCursor,
});
```

queryKey 必须包含关键词和筛选，否则换了搜索词会命中旧缓存。`pageParam` 只是游标，不要把整页数组塞进去。

页面用 `data.pages.flatMap(page => page.items)` 渲染。新搜索开始时旧页应该清空，不要让上一组关键词的结果残留。

## 输入延迟与请求取消

搜索框每次按键都请求会让网络和数据库抖动。可以用 `useDeferredValue` 让输入先响应，再把延迟后的值用于查询：

```tsx
const [keyword, setKeyword] = useState("");
const deferredKeyword = useDeferredValue(keyword);

const query = useInfiniteQuery({
  queryKey: taskKeys.search(orgSlug, projectId, {
    keyword: deferredKeyword,
    status,
  }),
  queryFn: ({ pageParam, signal }) =>
    searchTasks({ keyword: deferredKeyword, status, cursor: pageParam, signal }),
  initialPageParam: null,
  getNextPageParam: (lastPage) => lastPage.nextCursor,
});
```

`useDeferredValue` 不防抖，它只是降低更新优先级。需要减少请求数量时，再配合 300 毫秒防抖。两者都加上时，注意不要把输入值也延迟，输入框必须立即显示用户输入。

请求函数接收 `signal`，新关键词出现时取消旧请求。旧响应回来不能覆盖新结果。

![keyset 分页怎样继续下一页](../assets/实战篇/ch-61/search-keyset-pagination-concept.svg)

*图 61-1：排序键和 id 组成游标，下一页从游标之后继续扫描索引。*

## 中文搜索的取舍

PostgreSQL 自带的全文搜索按空格分词，中文句子常常被当成一个长词。`pg_trgm` 用三个字符的滑动窗口建立索引，更适合中文子串匹配，但它不提供语义相关度。

任务标题和描述可以分别建 trigram 索引。标题权重更高，搜索时先匹配标题，再匹配描述。结果按更新时间排序，用户通常更关心最近改动的任务。

需要分词、同义词和拼音时，可以引入外部搜索服务，但要接受同步延迟和额外运维。第一版先用数据库能解决的方案，等搜索质量真正成为瓶颈再升级。

## 游标的稳定性

游标排序键必须唯一。只用 `updated_at` 时，两条任务同一毫秒更新，下一页可能重复或跳过。加上 id 组成复合键，排序才稳定。

用户修改任务标题会改变 `updated_at`，正在翻页的列表可能看到任务跳到前面。这是正常现象：数据变了，位置也会变。需要“冻结搜索结果”时，记录一次查询快照或使用搜索服务，不要假装实时列表永远不变。

删除任务也会让游标指向不存在的行。下一页查询仍然从该位置之后继续，不会因为锚点消失而从头开始。游标只保存值，不依赖行还存在。

## 组合筛选的索引

状态、负责人、关键词和时间可以组合。为每个组合建索引不现实，先覆盖最常见的两三种：

- 项目 + 状态 + 时间。
- 项目 + 负责人 + 时间。
- 项目 + 标题 trigram。

查询时把选择性高的条件放前面，例如先限定项目和状态，再匹配关键词。`explain analyze` 看是否走索引，数据量小时全表扫描可能更快，不要为了“看起来优化”强行加索引。

## 虚拟列表和滚动恢复

虚拟列表只渲染视口附近的任务，DOM 数量保持稳定。滚动位置要按任务 id 恢复，不要按像素恢复；图片加载或字体变化会改变高度。

从详情页返回列表时，保存当前滚动任务 id 和偏移，恢复后把该任务滚到可见区域。筛选变化时重置到顶部，不要保留上一组结果的滚动位置。

## 错误和重试

搜索失败时保留输入关键词和已有结果，显示“搜索失败，重试”按钮。不要清空列表，让用户以为没有结果。游标解析失败按第一页处理，并在开发环境记录警告。

加载下一页失败时保留已加载的页，重试只请求失败的那一页。重复点击“加载更多”要禁用按钮，避免同一游标发多次请求。

## 搜索历史和快捷键

搜索框可以保存最近几次关键词，按用户和项目隔离。历史只存在本地，不写入共享数据库。按 `/` 聚焦搜索框，按 Esc 清空并退出搜索，键盘用户不需要找鼠标。

快捷键要避让输入框和组合输入。用户正在编辑任务时按 `/`，应该输入字符而不是跳转搜索。

## 结果高亮和摘要

标题命中关键词时高亮匹配片段，但不要直接拼 HTML。按匹配区间拆分文本节点，逐段渲染。高亮颜色要满足对比度，不能只靠背景色区分。

描述命中时返回一段上下文摘要，由服务端截取，不要把整段长描述传到列表。摘要同样做转义，避免把用户输入当标签。

## 空查询和最近任务

搜索框为空时显示最近更新的任务，而不是空白页。最近任务是另一种查询，queryKey 与搜索不同。用户清空关键词后回到最近任务，不需要重新输入。

没有搜索权限或项目被归档时，给出明确提示，不要显示“没有结果”。结果为空和不能搜索是两件事。

## 搜索性能看两个指标

一是首屏结果出现时间，二是翻页时是否稳定。数据库慢查询日志里关注扫描行数和排序开销，前端 Performance 里关注输入到结果更新的延迟。

关键词很短时，trigram 索引可能不生效；关键词很长时，匹配范围又太大。限制最小长度，或者对单字符搜索使用标题前缀匹配。不要对所有输入都执行同一条昂贵查询。

## 搜索结果缓存

相同关键词和筛选的结果可以缓存几十秒，减少重复请求。queryKey 包含关键词、筛选、项目和时间范围，不能只按关键词缓存。

用户修改任务后，失效当前项目的搜索缓存。不要把搜索结果永久存进 Zustand，数据一变就会显示旧标题。

搜索缓存要设置最大条数，避免长期积累。

退出登录时清空全部搜索缓存。

## 搜索结果的去重

同一个任务可能因为 join 多个标签或成员出现多次。查询时用 `distinct on` 或聚合，保证一行任务只返回一次。前端再按 id 去重只是兜底，数据库重复会浪费时间。

如果搜索命中评论内容，结果要按任务聚合，显示命中的评论摘要，而不是把同一条任务列多次。

聚合查询也要限制返回行数。

摘要字段不要超过一屏。

摘要中命中词最多高亮三处。

高亮区间按字符索引计算。

不要用正则替换整段 HTML。

匹配区间来自服务端或纯文本查找。

重叠区间先合并再渲染。

高亮不要改变文本复制结果。

复制时保留原始关键词。

高亮节点不要拆散可读的句子。

读屏仍然按原文朗读。

高亮容器不能被读屏重复播报。

## 大数据列表只渲染可见项

任务达到几千条时，一次渲染全部卡片会阻塞主线程。使用虚拟列表只渲染视口附近的项目：

```tsx
const virtualizer = useVirtualizer({
  count: tasks.length,
  getScrollElement: () => scrollRef.current,
  estimateSize: () => 88,
  overscan: 6,
});
```

虚拟列表要求每项高度可估算，动态高度需要测量。任务卡展开、图片和评论会改变高度，先做固定高度或限制展开内容。

搜索时不要一次性请求所有结果再虚拟化。分页仍然按游标取，虚拟列表只负责渲染当前页。

## 组合筛选和索引

状态、负责人、关键词可以组合。索引不可能覆盖所有组合，先按最常用查询建：

- 项目 + 状态 + 时间。
- 项目 + 负责人 + 时间。
- 项目 + 标题 trigram。

查询条件顺序不影响结果，但影响优化器选择索引。用 `explain analyze` 看是否命中，不要凭感觉加索引。索引太多会拖慢写入。

## 空结果和结束状态

搜索没有结果时显示关键词和清除按钮，不要显示“项目没有任务”。已经到最后一页时停止请求，显示“没有更多了”。加载下一页失败保留已有页，提供重试，不要清空整个列表。

搜索稳定后，下一章做上线前的性能、可访问性和国际化收口。
