# 第 6 章 Widget 基础与 Widget 树

Widget 是 Flutter 对界面的配置描述。它告诉框架这里显示文本、图片、按钮，或者怎样排列子项。Widget 本身不可变，重建时创建新配置，Element 把新旧配置对应到持久节点，RenderObject 负责尺寸和绘制。写界面时接触最多的是 Widget，理解配置、组合和身份，才能解释刷新、复用与 Key。

## 最小 Widget 与 build

`build` 根据当前配置返回一个 Widget：

```dart
import 'package:material_ui/material_ui.dart';

class HelloBadge extends StatelessWidget {
  const HelloBadge({super.key, required this.name});

  final String name;

  @override
  Widget build(BuildContext context) {
    return Text(
      '你好，$name',
      style: Theme.of(context).textTheme.titleMedium,
    );
  }
}
```

`HelloBadge` 不直接绘制文字。它读取 `name` 和当前主题，返回 `Text` 配置。主题变化时，依赖 `Theme.of(context)` 的 Element 会重建，新 `Text` 得到更新后的样式。

`build` 应保持纯净且快速。它适合计算当前状态对应的界面，不适合发起请求、写数据库或启动没有清理路径的定时器。副作用放到事件回调、`initState` 或专门服务。

## 组合 Widget

复杂页面由小 Widget 组合，每个 Widget 承担一个清楚职责：

```dart
class SectionTitle extends StatelessWidget {
  const SectionTitle({super.key, required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Text(
        text,
        style: Theme.of(context).textTheme.titleLarge,
      ),
    );
  }
}
```

`Padding` 负责留白，`Text` 负责文字，`SectionTitle` 组合二者。提取成 Widget 后，页面表达业务结构，不再出现重复的长缩进。只有组合具有稳定含义并被重复使用时才提取，不必为了减少行数提前抽象。

## Widget 树是配置树

`runApp` 接收根 Widget。`MaterialApp` 组合主题、导航与本地化环境，`Scaffold` 提供页面骨架，`Column` 组织子项，子项继续包含文字、图标和按钮，它们构成 Widget 配置树。

配置树随状态变化重新生成，不保证每次重建都创建相等的 Element 树。`Column`、`Row`、`Text` 都是 Widget，但它们的 Element 和 RenderObject 承担不同职责。Widget 是描述，不是屏幕上的原生控件对象。

从职责看，Widget 有三类。组合型 Widget 包括 `StatelessWidget`、`StatefulWidget` 与自定义页面；代理型 Widget 包括 `Padding`、`Center`、`Theme`，它们给子项增加布局或环境；渲染型 Widget 是 `RenderObjectWidget` 子类，实际参与布局和绘制。`Container` 是便利组合 Widget，内部会按参数生成多层布局、装饰和裁剪对象。

## Key 与节点复用

Element 更新时，在相同位置比较新旧 Widget 的运行时类型和 Key。类型相同就更新配置，类型不同就销毁旧节点、创建新节点。列表插入、删除或排序后，仅靠位置匹配可能把旧 State 配给错误项目。

`ValueKey` 用业务值识别节点，适合数据库 ID：

```dart
ListView(
  children: [
    for (final book in books)
      ListTile(
        key: ValueKey(book.id),
        title: Text(book.title),
      ),
  ],
)
```

移动 `book` 时，具有相同 `ValueKey` 的 Element 与 State 会跟随项目。列表稳定后不要每次重建随机生成 Key，否则节点会被全部替换。`UniqueKey` 只在确实需要每次新建时使用；`ObjectKey` 按对象身份比较；`GlobalKey` 用于跨位置保留 State 或访问表单，不应滥用。

Key 只在同一父节点的兄弟之间比较。把 Key 放进 `ListTile` 内部不能替代列表项自身的身份。重复 Key 会产生框架异常或错误复用。

## build 的规则

`build` 必须返回单个 Widget。多个并列内容用 `Row`、`Column`、`Stack`、`Wrap`、`ListView` 等布局组织。不要缓存可变 Widget 实例并试图修改它，每次根据当前状态返回新描述。

`build` 可能由父级重建、`setState`、主题变化、媒体查询变化、依赖的 `InheritedWidget` 更新而执行。代码不能假定它只运行一次。需要读取环境时使用当前 `BuildContext`，不要在构造函数外缓存与上下文相关的对象。

构造函数应为 `const` 并在能够编译期求值时使用。`const` 配置相同，父级重建时可以复用，减少对象分配。运行时参数不能强行写成常量；性能优化要服从正确性。

## 常用基础 Widget

`Text` 显示文字并接收 `TextStyle`，`Icon` 选择图标字体中的字形，`Image` 显示资源、网络或内存图片。它们都产生内容大小，但还要遵守父级约束。

```dart
const Row(
  mainAxisSize: MainAxisSize.min,
  children: [
    Icon(Icons.star),
    SizedBox(width: 8),
    Text('收藏'),
  ],
)
```

按钮把点击回调交给上层。`ElevatedButton`、`FilledButton`、`TextButton`、`OutlinedButton` 和 `IconButton` 的视觉层级不同。`onPressed: null` 表示禁用；传空函数仍然可以点击。基础组件的尺寸、装饰和布局在第 9 章展开。

## 常见错误

**把业务对象做成 Widget。** 数据模型、服务和控制器不应继承 Widget。把展示与业务分开，才方便测试和复用。

**在构造函数执行 I/O。** Widget 可能被多次构造，丢弃的配置也会执行副作用。构造函数只保存不可变参数。

**用 Key 修复所有状态错乱。** 先检查相同位置是否切换了 Widget 类型、条件分支是否改变了 State 身份。Key 是身份声明，不是强制刷新开关。

**依赖 build 执行次数判断性能。** 多次调用 build 不一定绘制多帧，一次调用也可能发生昂贵布局。用 DevTools 看实际 rebuild、layout 和 paint，不靠日志次数猜测。
