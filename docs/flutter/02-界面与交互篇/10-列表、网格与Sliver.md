# 第 10 章 列表、网格与 Sliver

列表是移动应用最常见也最容易写慢的界面。一次性创建 10,000 个列表项会占用大量内存，稍不注意还会重复解析和布局。Flutter 提供 `ListView`、`GridView` 和基于 Sliver 的滚动模型，用按需构建把可见内容和数据数量分开。

## ListView 的常见构造方式

项目数量少且固定时，可以直接传 `children`：

```dart
ListView(
  padding: const EdgeInsets.all(16),
  children: const [
    ListTile(title: Text('安装 Flutter')),
    ListTile(title: Text('学习 Dart')),
    ListTile(title: Text('创建第一个应用')),
  ],
)
```

这种构造会一次创建全部子项，只适合短列表。几十项以上或有网络数据时，使用 `ListView.builder`，只为当前需要的索引调用 `itemBuilder`。

```dart
ListView.builder(
  itemCount: lessons.length,
  itemBuilder: (context, index) {
    final lesson = lessons[index];
    return ListTile(
      key: ValueKey(lesson.id),
      title: Text(lesson.title),
      subtitle: Text(lesson.summary),
      onTap: () => openLesson(lesson),
    );
  },
)
```

`itemCount` 限制可构建数量。索引始终在 `0` 到 `itemCount - 1` 之间，取值越界应检查数据长度和异步刷新是否不同步。`ListView.separated` 在相邻项目之间生成分隔 Widget，`separatorBuilder` 接收当前索引。

```dart
ListView.separated(
  itemCount: lessons.length,
  itemBuilder: (context, index) => LessonTile(lesson: lessons[index]),
  separatorBuilder: (context, index) => const Divider(height: 1),
)
```

只有当分隔线确实表达结构时使用它。靠分隔线弥补间距问题，会让长列表视觉更拥挤。

## 横向列表与滚动方向

`scrollDirection: Axis.horizontal` 沿水平方向滚动。横向 `ListView` 在主轴方向可无限延伸，因此父级必须给它有限高度。

```dart
SizedBox(
  height: 112,
  child: ListView.separated(
    scrollDirection: Axis.horizontal,
    padding: const EdgeInsets.symmetric(horizontal: 16),
    itemCount: categories.length,
    itemBuilder: (context, index) => CategoryChip(
      label: categories[index],
    ),
    separatorBuilder: (_, __) => const SizedBox(width: 8),
  ),
)
```

如果把横向列表直接放进无限宽的 `Row`，父级无法确定宽度，布局会报错。放在有界屏幕宽度或 `Expanded` 中，同时用外层 `SizedBox` 给高度。

## GridView 网格

`GridView.count` 用固定列数，`GridView.builder` 用 `SliverGridDelegateWithFixedCrossAxisCount` 或 `SliverGridDelegateWithMaxCrossAxisExtent` 控制网格。数据量未知时始终使用 builder 形式。

```dart
GridView.builder(
  padding: const EdgeInsets.all(16),
  gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
    maxCrossAxisExtent: 180,
    mainAxisSpacing: 12,
    crossAxisSpacing: 12,
    childAspectRatio: 0.8,
  ),
  itemCount: books.length,
  itemBuilder: (context, index) => BookCard(
    key: ValueKey(books[index].id),
    book: books[index],
  ),
)
```

最大列宽方案会在宽屏自动增加列数，比固定两列更适合手机和平板。`childAspectRatio` 决定每个网格的宽高比，但它不保证文字一定放得下，仍要测试大字号与较长标题。

网格放在 `Column` 中时默认希望获得无限高度，应使用 `Expanded` 包住，或者给 `GridView` 设置 `shrinkWrap: true` 和 `NeverScrollableScrollPhysics` 让它按内容收缩。后一种会构建所有项目，适合少量内容，不适合长列表。

## ScrollController 与滚动控制

`ScrollController` 可以读取当前位置、监听滚动、跳到指定偏移或平滑滚动。控制器由 State 持有，必须在 `dispose` 释放。

```dart
class LessonListPage extends StatefulWidget {
  const LessonListPage({super.key});

  @override
  State<LessonListPage> createState() => _LessonListPageState();
}

class _LessonListPageState extends State<LessonListPage> {
  final controller = ScrollController();

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  void scrollToTop() {
    if (!controller.hasClients) return;
    controller.animateTo(
      0,
      duration: const Duration(milliseconds: 300),
      curve: Curves.easeOut,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: ListView.builder(
        controller: controller,
        itemCount: lessons.length,
        itemBuilder: (context, index) => LessonTile(lesson: lessons[index]),
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: scrollToTop,
        child: const Icon(Icons.arrow_upward),
      ),
    );
  }
}
```

操作控制器前检查 `hasClients`。页面刚建立或 Widget 被替换时，控制器可能尚未绑定滚动位置。监听滚动并频繁 `setState` 会重建整个列表，应把变化限制在需要响应的部分，或者使用 `ValueListenableBuilder`。

## 懒加载与分页

长列表分页需要记录当前数量、是否加载中、下一页游标和错误。接近底部时请求下一页，不要把网络请求写在 `itemBuilder` 里，因为 builder 可能重复调用。

```dart
bool _onScroll(ScrollNotification notification) {
  final metrics = notification.metrics;
  final nearEnd = metrics.pixels >= metrics.maxScrollExtent - 240;
  if (nearEnd && !loading && hasMore) {
    loadNextPage();
  }
  return false;
}
```

在列表外包 `NotificationListener<ScrollNotification>`。请求开始前设置加载标记，避免滚动回调多次触发重复请求。刷新第一页时替换数据，加载后续页时追加；删除项目后同步更新游标，防止跳项或重复项。

## Sliver：把滚动交给组合结构

Sliver 是滚动视图中的可滚动片段。`ListView` 和 `GridView` 是便利组件，内部也会生成 Sliver。需要顶部栏随滚动折叠、混排标题与网格时，使用 `CustomScrollView` 直接组合 Sliver。

```dart
CustomScrollView(
  slivers: [
    const SliverAppBar(
      pinned: true,
      expandedHeight: 180,
      flexibleSpace: FlexibleSpaceBar(
        title: Text('Flutter 课程'),
      ),
    ),
    SliverPadding(
      padding: const EdgeInsets.all(16),
      sliver: SliverList.builder(
        itemCount: lessons.length,
        itemBuilder: (context, index) => LessonTile(lesson: lessons[index]),
      ),
    ),
  ],
)
```

`SliverAppBar` 随滚动改变高度，`pinned: true` 后折叠时仍保留工具栏，`FlexibleSpaceBar` 放置背景与标题。`SliverList.builder` 只在需要时创建子项。`SliverToBoxAdapter` 可以把普通 Widget 放进 Sliver 组合，但其中内容会整体创建，适合标题或短卡片。

不要把普通 `ListView` 直接放进另一个垂直 `ListView` 来组合滚动。使用 Sliver 在一个 `CustomScrollView` 中统一管理，或给内层明确约束与独立滚动方向。

## 列表状态与 Key

列表应明确区分首次加载、刷新、空数据、错误和已加载状态。空列表时显示说明和重试按钮，而不是无限旋转。刷新期间保留旧数据还是清空，取决于用户是否需要连续上下文。

每个列表项使用稳定 ID 作为 `ValueKey`，删除动画、重排和输入状态才能跟随正确项目。不要使用索引作为可变列表的身份，也不要每次 `build` 创建 `UniqueKey`。Key 只影响框架匹配，数据模型仍要保证 ID 唯一。
