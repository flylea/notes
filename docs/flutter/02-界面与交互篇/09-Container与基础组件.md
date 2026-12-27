# 第 9 章 Container 与基础组件

界面由文字、图标、图片、按钮和容器组成。`Container` 看起来简单，实际会按参数组合尺寸、留白、对齐、装饰和裁剪对象。按钮和文本也受主题、布局约束与交互状态共同影响。先掌握这些基础组件的行为，再组合复杂卡片与页面。

## Text 文字

`Text` 接收字符串和可选样式。颜色、字号、字重、行高与溢出规则由 `TextStyle` 和文本参数控制。

```dart
Text(
  'Flutter 教程',
  style: Theme.of(context).textTheme.titleLarge?.copyWith(
        fontWeight: FontWeight.w700,
      ),
  maxLines: 1,
  overflow: TextOverflow.ellipsis,
)
```

优先使用主题的排版等级，再局部覆盖。到处写固定字号会破坏深色模式、大字体和自适应。`ellipsis` 需要有限宽度或 `maxLines`，否则文字仍会继续扩展。`Text.rich` 可在同一段中混排不同样式，例如价格和单位。

## Icon 与 IconButton

`Icon` 选择字体中的字形并应用尺寸、颜色和语义标签。

```dart
const Icon(
  Icons.bookmark,
  size: 20,
  semanticLabel: '已收藏',
)
```

可点击图标用 `IconButton`，它提供点击区域、禁用状态和 tooltip：

```dart
IconButton(
  onPressed: isSaving ? null : save,
  tooltip: '保存',
  icon: const Icon(Icons.save),
)
```

只有 `onPressed: null` 才是禁用。旁边已有可见文字时，避免再提供重复朗读；纯图标操作必须说明含义。

## 按钮的层级与状态

`ElevatedButton` 表示需要抬升的强调操作，`FilledButton` 表示重要确认，`TextButton` 表示低强调动作，`OutlinedButton` 用边框表达次操作，`IconButton` 用于图标。带图标的文字按钮可用 `.icon` 构造。

```dart
Row(
  children: [
    FilledButton(
      onPressed: submitting ? null : submit,
      child: Text(submitting ? '保存中' : '保存'),
    ),
    const SizedBox(width: 12),
    TextButton(
      onPressed: submitting ? null : cancel,
      child: const Text('取消'),
    ),
  ],
)
```

同一区域只保留一个主要操作。提交期间禁用按钮防止重复请求，结束后根据结果恢复或切换页面。把 `onPressed` 设为 `() {}` 不会呈现禁用状态。

## Container 组合什么

`Container` 是便利 Widget，按参数组合 `Padding`、尺寸约束、`Align`、`DecoratedBox`、裁剪和变换。只设置 `child` 时几乎不做额外工作；`color` 与 `decoration` 不能同时设置，因为两者都负责背景。

```dart
Container(
  width: double.infinity,
  padding: const EdgeInsets.all(16),
  decoration: BoxDecoration(
    color: Theme.of(context).colorScheme.surfaceContainer,
    borderRadius: BorderRadius.circular(12),
  ),
  child: const Text('卡片内容'),
)
```

`width: double.infinity` 请求占满父级允许的最大宽度，父级宽度必须有界。只做内边距用 `Padding`，只做颜色与圆角用 `DecoratedBox`，需要组合多项能力时再用 Container。

## BoxDecoration：颜色、边框、圆角与阴影

`BoxDecoration` 描述背景颜色或渐变、边框、圆角和阴影，背景画在子项后面。

```dart
DecoratedBox(
  decoration: BoxDecoration(
    gradient: const LinearGradient(
      colors: [Color(0xFF6750A4), Color(0xFF9A82DB)],
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
    ),
    border: Border.all(color: Colors.white24),
    borderRadius: BorderRadius.circular(16),
    boxShadow: const [
      BoxShadow(
        color: Color(0x26000000),
        blurRadius: 12,
        offset: Offset(0, 4),
      ),
    ],
  ),
  child: const SizedBox(width: 200, height: 96),
)
```

圆角边框不会自动裁剪子项图片，需要 `ClipRRect` 或带圆角的 `Material`。阴影和透明模糊增加绘制成本，长列表中大量复杂卡片要测量滚动性能。深色模式下过重阴影不明显，可改用边框与表面色层级。

## 裁剪图片和内容

`ClipRRect` 用圆角裁剪，`ClipOval` 裁成椭圆，`ClipRect` 裁成矩形，`ClipPath` 使用自定义路径。

```dart
ClipRRect(
  borderRadius: BorderRadius.circular(12),
  child: Image.network(
    imageUrl,
    width: 96,
    height: 96,
    fit: BoxFit.cover,
    errorBuilder: (_, __, ___) => const Icon(Icons.broken_image),
  ),
)
```

`BoxFit.cover` 填满区域并裁掉超出部分，适合封面；`BoxFit.contain` 完整显示并留白。裁剪会产生额外图层或离屏绘制，只给确实越界的图片和背景使用。

## Card、ListTile 与 Divider

`Card` 提供带圆角、表面和抬升效果的材料容器。`ListTile` 把前导、标题、说明、尾部和点击行为组织成标准列表项。

```dart
Card(
  child: ListTile(
    leading: const Icon(Icons.menu_book),
    title: const Text('Flutter 布局'),
    subtitle: const Text('约束向下，尺寸向上'),
    trailing: const Icon(Icons.chevron_right),
    onTap: openLesson,
  ),
)
```

`ListTile` 的点击区域和排版遵循主题规范。内容很多时使用自定义 Row 与 Column，不要把长正文塞进 subtitle。`Divider` 分隔同级项目，分组关系应同时通过间距和标题表达。

## 常见问题

**Container 没有占满宽度。** 没有子项或子项自然尺寸很小时，它只占少量空间。需要占满时给宽度或使用 `SizedBox(width: double.infinity)` 并保证父级有界。

**颜色与 decoration 同时设置。** 两者冲突会触发断言。把颜色放进 `BoxDecoration`。

**点击没有反应。** 检查 `onPressed` 是否为 `null`、是否被 `IgnorePointer` 或 `AbsorbPointer` 遮挡、是否超出可见区域、按钮是否处于加载禁用状态。

**固定高度裁切文字。** 大字体或多行内容需要自然增长。按钮用最小高度约束，不用固定高度锁死内容。
