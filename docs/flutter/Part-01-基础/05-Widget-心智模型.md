# 05 Widget 心智模型

> 前置：[04 项目结构与工程规范](04-项目结构与工程规范.md) ｜ 下一章：[06 基础组件](06-基础组件.md) ｜ 代码：apps/hello_flutter

## 先用 Vue/React 对齐概念

如果你已经写过 Vue 或 React，先不要从“Widget 是什么”背定义。用组件、props、state 这套熟悉的概念对齐，会快很多。

| 你可能熟悉的说法 | Flutter 对应 | 要注意的地方 |
| --- | --- | --- |
| React 只读 `props` 的展示组件 | `StatelessWidget` | 最接近，但 React 函数组件用了 `useState` 后就不对应了 |
| Vue 只接收 `props`、不维护 `data/ref` 的组件 | `StatelessWidget` | 父组件传新 props 时会重建 |
| React `useState` / 类组件 `state` | `StatefulWidget` + `State` | Flutter 的 `State` 是单独对象，跨 `rebuild` 保留 |
| Vue `ref` / `reactive` / `data` | `StatefulWidget` + `State` | Vue 自动追踪，Flutter 要显式通知 |
| 状态提升 | 父组件持有状态 + 回调 | 思路一样，写法更啰嗦 |
| React Context / Pinia | `InheritedWidget` / Provider / Riverpod | `BuildContext` 不是 React Context |

最容易被讲错的是 `StatelessWidget`。它不是“永远不刷新”，而是“不自己持有可变状态”。

```text
React：<QuoteCard quote={quote} />
Vue：  <QuoteCard :quote="quote" />
Flutter：QuoteCard(quote: quote)
```

父组件重建时，`QuoteCard` 会拿到新的 `quote`，界面照样更新。它只是没有自己的 `useState` 或 `ref`。

反过来，React 函数组件一旦写了：

```tsx
const [count, setCount] = useState(0);
```

它就不再适合拿来类比 `StatelessWidget`，而更接近 `StatefulWidget`：

```dart
// Flutter 3.50
class CounterPanel extends StatefulWidget {
  const CounterPanel({super.key});

  @override
  State<CounterPanel> createState() => _CounterPanelState();
}

class _CounterPanelState extends State<CounterPanel> {
  int count = 0;

  @override
  Widget build(BuildContext context) {
    return FilledButton(
      onPressed: () => setState(() => count++),
      child: Text('$count'),
    );
  }
}
```

`StatefulWidget` 本身仍然是不可变配置，真正活下来的是 `_CounterPanelState`。这有点像 React 类组件：组件配置可以换，实例上的 `state` 还在。

还要记住一个差异：Vue 修改 `ref.value` 会自动触发更新；Flutter 不会。你必须调用 `setState`，或者让 `ChangeNotifier` 调 `notifyListeners()`。

## 界面是函数的返回值

命令式界面是“找到控件，改它的属性”：`document.getElementById('title').innerText = ...`，或者 Android 里的 `textView.setText(...)`。

Flutter 不这么干。界面是“根据当前状态算出一棵 Widget 树”：

```text
UI = f(state)
```

状态变，重新调用 `f`，得到新树。框架对比新旧树，把差异应用到屏幕上。你不需要持有控件的引用，也不需要在改完状态后手动刷新。

![Widget 树是组合出来的](../assets/images/ch05-widget-tree.png)

图 05-1 卡片由小 Widget 组合（自绘）

这个模型的好处是“界面一定和状态一致”。只要状态对，界面迟早会对；不会出现改了一个地方、另一个地方忘了更新。

代价是每次都要重新描述整棵子树。听起来很贵，实际上 Widget 只是配置对象，创建成本极低。真正贵的是布局、绘制和图片解码，框架会尽量复用。

## 组合优于继承

```dart
// Flutter 3.50
class QuoteCard extends StatelessWidget {
  const QuoteCard({
    required this.text,
    required this.author,
    super.key,
  });

  final String text;
  final String author;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(text, style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 12),
            Text('—— $author'),
          ],
        ),
      ),
    );
  }
}
```

`QuoteCard` 没有继承 `Card`，它把 `Card`、`Padding`、`Column` 组合起来。要换样式，改组合，不改继承链。

Flutter 里继承 Widget 只有两个用途：实现 `StatelessWidget` 或 `StatefulWidget` 的协议，或者做很底层的框架扩展。业务组件不要靠继承复用。

继承的问题很实际：父类改一个参数，所有子类都受影响；子类想改一点行为，要么覆盖方法，要么在 `build` 里塞条件。组合没有这些问题，换一个子 Widget 就行。

跨组件复用的逻辑用 mixin 或函数，不要用继承链。`SingleTickerProviderStateMixin` 就是 mixin 的例子。

## Widget 是不可变配置

Widget 的所有字段都应该是 `final`。它描述“这一刻界面应该长什么样”，不是“界面本身”。

```dart
// Flutter 3.50
// 反例：Widget 里存可变状态
class QuoteTile extends StatelessWidget {
  QuoteTile({required this.quote, super.key});

  final Quote quote;
  int tapCount = 0; // 每次重建都会重置
}
```

父组件重建时，会创建新的 `QuoteTile`，`tapCount` 回到 0。Widget 对象本身也可能被框架丢弃，不能当状态容器。

正确的位置：

| 状态范围 | 放哪 |
| --- | --- |
| 单个 Widget 内部 | `State` 字段 |
| 兄弟组件共享 | 提升到共同父级的 `State` |
| 跨页面、跨功能 | ViewModel / `ChangeNotifier` |
| 全局配置 | `InheritedWidget` 或依赖注入 |

Widget 轻量到什么程度？一个页面每秒重建几十次，创建几千个 Widget 对象，通常不是瓶颈。不要为了“少创建对象”把界面写成命令式，那是拿可维护性换不存在的问题。

## 三棵树

`UI = f(state)` 背后有三层对象，分工完全不同：

![三棵树](../assets/images/ch05-three-trees.png)

图 05-2 Widget、Element、RenderObject 的分工（自绘）

| 层 | 对象 | 生命周期 | 职责 |
| --- | --- | --- | --- |
| 配置 | `Widget` | 每次 `build` 重建 | 描述界面长什么样 |
| 实例 | `Element` | 跨帧复用 | 记住位置、持有 `State`、决定是否重建 |
| 渲染 | `RenderObject` | 跨帧复用 | 测量、布局、绘制、命中测试 |

你写的 `build` 每次返回全新的 `Widget` 对象，这很便宜——它们只是不可变配置。框架拿新配置和旧 `Element` 对比，能复用就复用，不能复用才重建子树。

判断能否复用看两条：`runtimeType` 相同，且 `key` 相等。这就是 `Widget.canUpdate` 的逻辑。任何一条不满足，旧 `Element` 连同它的 `State` 一起丢弃。

```dart
// Flutter 3.50
// 状态丢失：三元表达式两侧类型不同
child: isLoading ? const Spinner() : const QuoteCard(),
```

如果 `Spinner` 和 `QuoteCard` 内部都有 `State`，切换时它们不是同一个类型，状态不会保留。这是预期行为。反过来，如果两个分支都是 `QuoteCard` 但配置不同，`State` 会保留，此时要在 `didUpdateWidget` 里响应变化。

`Element` 是真正的“组件实例”。`State` 挂在 `StatefulElement` 上，所以状态能跨帧保留；`RenderObject` 挂在 `RenderObjectElement` 上，所以布局结果能复用。

## Element 的复用与移动

Element 树不是每次重建都推倒重来。框架会尽量复用旧 Element，只更新它的 Widget 引用。

复用的判断发生在同一个父 Element 的子列表里。框架按位置逐个比较旧孩子和新孩子：类型相同、Key 相等，就复用；否则销毁旧的，创建新的。

Key 只在这个比较过程中起作用，所以它只在“同一层兄弟之间”有意义。给不同父级的两个 Widget 加同一个 `ValueKey` 不会冲突，也不会互相影响。

复用时会发生什么：

1. 旧 Element 的 `widget` 字段指向新配置。
2. `StatefulElement` 调用 `State.didUpdateWidget(oldWidget)`。
3. 标记需要重建，下一帧调用 `build`。
4. `State` 对象本身不换，字段值保留。

这就是为什么 `didUpdateWidget` 能拿到旧配置：框架在替换 `widget` 之前把它传进来了。

移动 Element 是另一回事。普通 Key 只能匹配“同一个位置附近”的复用，跨父级搬家会销毁重建。`GlobalKey` 可以真正把 Element 从一棵树移到另一棵，`State` 跟着走：

```dart
// Flutter 3.50
final cardKey = GlobalKey();

// 页面 A
QuoteCard(key: cardKey, ...)

// 页面 B，同一帧内
QuoteCard(key: cardKey, ...)
```

它适合做“画中画”“全屏切换”这类动画：同一个组件从卡片位置飞到全屏，状态不断。代价是全局注册、重新挂载、性能开销，普通列表不要用。

`deactivate` 和 `dispose` 的区别也在这里。Element 被移出树时先 `deactivate`，如果同一帧内被 `GlobalKey` 插到别处，会 `activate` 回来；否则帧结束才 `dispose`。在 `deactivate` 里做清理，可能误伤还要复用的状态。

## 什么时候会创建 RenderObject

不是每个 Widget 都对应一个 RenderObject。`StatelessWidget` 和 `StatefulWidget` 只是组合，它们自己不参与布局和绘制。

```text
QuoteCard (StatelessWidget，无 RenderObject)
  → Card (StatelessWidget，无)
    → Material (StatefulWidget，无)
      → ...
        → Padding (RenderObjectWidget，创建 RenderPadding)
          → Text (RenderObjectWidget，创建 RenderParagraph)
```

Widget 树可能很深，RenderObject 树通常浅得多。中间那些组合组件在 `inflate` 之后不产生渲染节点，只是把子节点接上去。

直接创建 RenderObject 的 Widget 叫 `RenderObjectWidget`。常见的有：

| Widget | RenderObject |
| --- | --- |
| `Padding` | `RenderPadding` |
| `SizedBox` | `RenderConstrainedBox` |
| `Opacity` | `RenderOpacity` |
| `Transform` | `RenderTransform` |
| `CustomPaint` | `RenderCustomPaint` |
| `RepaintBoundary` | `RenderRepaintBoundary` |

`RenderObject` 跨帧复用，配置变了就更新属性，必要时 `markNeedsLayout` 或 `markNeedsPaint`。这就是为什么改一个 `Padding` 的数值只触发局部重排，而不是重建整棵树。

理解这一层，排查性能问题会清楚很多：Widget 数量多不等于渲染节点多；真正贵的是布局、绘制、图层和图片。

## BuildContext 是什么

`BuildContext` 是 `Element` 的接口。你在 `build(context)` 里拿到的，就是当前 Element 的句柄。

它最重要的能力是“往上找”：

```dart
// Flutter 3.50
final theme = Theme.of(context);
final media = MediaQuery.of(context);
final router = GoRouter.of(context);
```

这些 `of` 方法内部调用 `dependOnInheritedWidgetOfExactType`，沿着 Element 树往上找最近的 `InheritedWidget`，同时登记依赖。依赖的 Widget 变了，当前 Element 会被标记重建。

只读不订阅，用 `getInheritedWidgetOfExactType`：

```dart
// Flutter 3.50
final theme = context.getInheritedWidgetOfExactType<Theme>();
```

它不登记依赖，值变了不会重建。适合在事件回调里读一次，不适合在 `build` 里决定界面。

其他常用方法：

| 方法 | 用途 | 注意 |
| --- | --- | --- |
| `context.size` | 当前 RenderObject 的尺寸 | 布局完成后才有值 |
| `findAncestorStateOfType<T>()` | 找祖先的 State | 耦合高，少用 |
| `findRenderObject()` | 拿 RenderObject | 调试、测量用 |
| `context.mounted` | Element 是否还在树上 | `await` 之后检查 |

不要把 `BuildContext` 存进长生命周期对象。页面销毁后 context 失效，再用会抛异常。异步回调里用之前先检查 `mounted` 或 `context.mounted`。

## InheritedWidget 与依赖

`Theme.of(context)`、`MediaQuery.of(context)` 背后都是 `InheritedWidget`。它把数据放在树的上层，下层按需订阅。

一个最小的例子：

```dart
// Flutter 3.50
class QuoteScope extends InheritedWidget {
  const QuoteScope({
    required this.repository,
    required super.child,
    super.key,
  });

  final QuoteRepository repository;

  static QuoteRepository of(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<QuoteScope>();
    assert(scope != null, 'QuoteScope 没有找到，检查是否包在树的上层');
    return scope!.repository;
  }

  @override
  bool updateShouldNotify(QuoteScope oldWidget) {
    return repository != oldWidget.repository;
  }
}
```

`dependOnInheritedWidgetOfExactType` 做两件事：往上找最近的 `QuoteScope`，把当前 Element 登记为依赖。`updateShouldNotify` 返回 `true` 时，所有依赖者会被标记重建。

`updateShouldNotify` 写错，界面就不更新。返回 `false`，数据变了依赖者也不知道；返回 `true` 太频繁，整棵子树白重建。比较对象身份通常够用，需要深比较时自己控制。

`of(context)` 里的 `assert` 只在 debug 生效，release 会被去掉。生产环境要么保证一定找得到，要么给一个默认值，不要让 `!` 在用户手里炸。

`InheritedWidget` 适合放“整棵子树都要读、且不经常变”的东西：主题、路由、依赖注入容器、当前用户。不适合放高频变化的状态，因为它会重建所有依赖者。

Provider、Riverpod、`go_router` 的 `InheritedGoRouter` 都建立在这个机制上。理解它，再看这些库的“为什么能 rebuild”，就不会觉得是黑魔法。

`InheritedModel` 是它的细分版本，可以只让依赖某个 aspect 的组件重建。项目一用不上，知道有这个东西即可。

## 生命周期

`StatefulWidget` 的生命周期按顺序走：

```text
createState
  → initState
  → didChangeDependencies
  → build
  → didUpdateWidget（父级重建时）
  → deactivate（被移出树）
  → dispose（彻底销毁）
```

对应到代码：

```dart
// Flutter 3.50
// 教学示意，省略了 DemoViewModel 和 DemoContent 的实现
class _DemoPageState extends State<DemoPage> {
  late final DemoViewModel _viewModel;

  @override
  void initState() {
    super.initState();
    _viewModel = DemoViewModel(repository: widget.repository);
    _viewModel.addListener(_onChanged);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // 主题、MediaQuery、Provider 在这里读
  }

  @override
  void didUpdateWidget(DemoPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.repository != widget.repository) {
      _viewModel.replaceRepository(widget.repository);
    }
  }

  @override
  void dispose() {
    _viewModel.removeListener(_onChanged);
    _viewModel.dispose();
    super.dispose();
  }

  void _onChanged() => setState(() {});

  @override
  Widget build(BuildContext context) {
    return DemoContent(state: _viewModel.state);
  }
}
```

几个关键点：

- `initState` 只跑一次，适合创建控制器、订阅、发起首次加载。
- `didChangeDependencies` 在 `initState` 之后跑一次，之后依赖变化会再跑。读 `Theme`、`MediaQuery`、`InheritedWidget` 放这里。
- `didUpdateWidget` 拿到旧配置，用来比较“父级给了我什么新东西”。
- `deactivate` 是移出树，可能同一帧内又被插回来（`GlobalKey` 搬家）。
- `dispose` 是最后的机会，控制器、订阅、定时器都在这里释放。

`initState` 不能是 `async`，也不能读继承依赖。需要异步初始化时，发起一个 Future，回来检查 `mounted`：

```dart
// Flutter 3.50
@override
void initState() {
  super.initState();
  _load();
}

Future<void> _load() async {
  final data = await repository.fetch();
  if (!mounted) return;
  setState(() => _data = data);
}
```

少了 `mounted` 检查，页面提前退出就会抛：

```text
setState() called after dispose(): _DemoPageState#1a2b3(lifecycle state: defunct)
```

`mounted` 在 `initState` 之后为 `true`，`dispose` 之后为 `false`。它检查的是 Element 是否还挂在树上。

## build 什么时候被调用

`build` 不是“只调用一次”，也不是“状态一变就调用整个 App”。它在这几种情况被调用：

- 当前 Element 调用了 `setState`。
- 父级重建，且当前 Widget 的配置变了。
- 依赖的 `InheritedWidget` 变了。
- 热重载触发了 reassemble。
- 屏幕尺寸、主题、语言等 `MediaQuery` 依赖变化。

滚动不会自动触发 `build`，除非你监听了滚动位置。动画也不会每帧调用 `build`，`AnimationController` 驱动的是 `RenderObject` 或 `AnimatedBuilder` 的局部重建。

`build` 必须是纯函数：

- 同样的输入，返回同样的树。
- 不修改外部状态。
- 不发请求、不写文件、不创建需要释放的对象。
- 不做重计算。

在 `build` 里 `print` 可以临时调试，但不要留下。它会在每次重建时刷屏，也会拖慢帧率。

## setState 到底做了什么

`setState` 做两件事：执行传入的回调，把当前 Element 标记为 dirty。

```dart
// Flutter 3.50
setState(() {
  _count++;
});
```

框架在下一帧统一处理 dirty 列表，调用 `rebuild`，生成新的 Widget，和旧配置对比，决定复用还是重建。

它不会立刻重建，也不会重建整个 App。范围是当前 Element 及其子树。

```dart
// Flutter 3.50
class _CounterState extends State<Counter> {
  int _count = 0;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text('$_count'),
        const ExpensiveChart(), // const，跳过重建
        FilledButton(
          onPressed: () => setState(() => _count++),
          child: const Text('加一'),
        ),
      ],
    );
  }
}
```

`Text` 会重建，`ExpensiveChart` 是 `const`，配置没变，直接复用。这就是“把 `const` 往下推”的实际收益。

但要注意：`setState` 标记的是当前 Element。如果状态放在很靠上的页面组件里，每次输入都重建整页。输入框这类高频状态，尽量下沉到局部。

几个边界：

- `setState` 的回调必须同步。里面写 `await`，后面的代码会在标记完成之后才跑，容易误判。
- 不能在 `build` 期间调用 `setState`，会抛“setState() or markNeedsBuild() called during build”。
- 传空回调 `setState(() {})` 也能触发重建，但可读性差，不如明确改一个字段。
- 状态没变时不要调 `setState`，白白重建。

## 状态提升的边界

两个兄弟组件要共享状态，最直接的办法是把状态放到共同父级：

```dart
// Flutter 3.50
class _DemoPageState extends State<DemoPage> {
  Quote? _quote;

  void _setQuote(Quote quote) => setState(() => _quote = quote);

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        QuoteCard(quote: _quote, onRefresh: _setQuote),
        HistoryPanel(current: _quote, onSelect: _setQuote),
      ],
    );
  }
}
```

状态在上，数据往下传，事件往上回调。这是 Flutter 最基础的状态共享方式，不依赖任何库。

层级深了会出现“prop drilling”：数据从页面传到第五层，中间三层只是转发。这时有三种选择：

- 把中间层拆掉，让结构更平。
- 用 `InheritedWidget` 让需要的层自己取。
- 用 `ChangeNotifier` + `ListenableBuilder`，把状态对象传下去。

不要一遇到共享就上全局单例。全局状态测试之间互相污染，页面销毁了数据还在，问题很难查。

判断状态该放哪，问三个问题：

1. 只有这个 Widget 用？放 `State`。
2. 兄弟或父子共用？提升到最近共同父级。
3. 跨页面、跨功能、需要持久化？放 ViewModel 或应用级容器。

状态提升的代价是父级变大、参数变多。到了“父级只管转发”的程度，就该引入 `ChangeNotifier` 或状态管理库了。

## 界面状态与业务状态

状态不是只有一种。按“谁需要、活多久”分成两类，放错地方就会又乱又慢。

| 类型 | 例子 | 放哪 | 要不要持久化 |
| --- | --- | --- | --- |
| 界面状态 | 动画进度、输入框焦点、展开/收起 | `State` | 不要 |
| 业务状态 | 当前名言、历史、登录用户 | ViewModel / Repository | 看需求 |
| 偏好设置 | 字号、主题、语言 | 本地存储 + 应用级状态 | 要 |

界面状态的特点是“离开这个页面就没意义”。展开状态、滚动位置、输入框里的临时文字，都属于这一类。放进全局容器，只会让清理变麻烦。

业务状态的特点是“换个页面还要用”。当前名言、历史列表、收藏，属于这一类。它们要跨页面，还要能被测试，所以放 ViewModel。

偏好设置更持久，重启也要保留。它需要本地存储，启动时读回来，改的时候写回去。

一个常见错误是把所有状态都提升到最顶层。结果是任何一个输入框敲一下，整个 App 重建。另一个极端是全部塞进 `State`，兄弟组件想读只能靠 `GlobalKey`。按上面的表分，基本不会错。

## const 与重建

```dart
// Flutter 3.50
const a = SizedBox(height: 12);
const b = SizedBox(height: 12);
print(identical(a, b)); // true
```

相同的 `const` 表达式在编译期合并成同一个实例。框架对比时直接命中“同一个对象”，连字段比较都省了。

前提是构造函数声明为 `const`，且所有字段都是 `final`。`StatelessWidget` 默认可以加 `const`，`StatefulWidget` 也可以——`const` 约束的是配置对象，不是 `State`。

`const` 的边界：

```dart
// Flutter 3.50
const Text('固定文案'); // 可以
Text(dynamicText);      // 不可以，值来自运行时
const Padding(padding: EdgeInsets.all(8), child: Text(dynamicText)); // 不可以
```

父级是 `const`，子级全是常量，整棵子树才能 `const`。中间有一个动态值，断点以上都不能加。

不要为了 `const` 把动态数据写死，也不要把所有东西都拆成 `const` 小段。可读性优先，`const` 是顺手加的习惯，不是任务。

## 热重载与状态

热重载保留 `State`，重新执行 `build`。适合调样式、改文案、调布局。

不会重新执行的东西：

- 字段初始化式。
- `initState`。
- `dispose`。
- 已经注册的监听和定时器。

把 `final count = 0` 改成 `final count = 10`，热重载后还是 0。旧的 `State` 没被重建，新的初始化式不会跑。要看到新值，热重启。

会触发重启的改动：

- `main` 函数。
- 全局变量、静态字段的初始化。
- 枚举成员。
- `pubspec.yaml`、原生代码、资源清单。

热重载只替换类的定义，不重新执行 `main`，也不重建已经存在的对象。所以改构造函数参数、改字段类型、改枚举，可能让运行中的对象和新代码对不上。框架检测到不一致时，会提示需要热重启。

调试“改了没生效”时，先看终端是 `Reloaded` 还是 `Restarted`，再怀疑代码。

## Key 什么时候用

默认情况下，框架按位置和类型复用 Element。列表顺序变化时，可能把状态复用到错误的项上。

```dart
// Flutter 3.50
ListView.builder(
  itemCount: quotes.length,
  itemBuilder: (context, index) {
    final quote = quotes[index];
    return QuoteTile(key: ValueKey(quote.id), quote: quote);
  },
)
```

没有 Key 时，删除第一项，第二项会补到位置 0，Element 被复用，`QuoteTile` 内部的展开状态就跑到“新第一项”身上。加了 `ValueKey(id)`，框架按 id 匹配，状态跟着数据走。

需要 Key 的场景：

- 列表项会增删、排序。
- 同一个位置会切换不同类型的 Widget。
- 需要保留某个子组件的状态。
- 需要用 `GlobalKey` 跨树移动状态。

不需要 Key 的场景：固定的静态树、纯展示、没有内部状态。给所有东西加 Key 只会增加噪音。

| Key | 判等依据 | 适用场景 |
| --- | --- | --- |
| `ValueKey(value)` | `==` | 业务 ID、枚举、字符串 |
| `ObjectKey(object)` | 对象身份 | 同一个对象可能换内容 |
| `UniqueKey()` | 每次新建都不同 | 强制丢弃旧状态 |
| `GlobalKey()` | 全局唯一注册 | 跨树移动状态、访问子组件 |

`UniqueKey` 最容易被误用：

```dart
// Flutter 3.50
ListView.builder(
  itemBuilder: (context, index) => QuoteTile(
    key: UniqueKey(), // 每次 build 都是新 key
    quote: quotes[index],
  ),
)
```

每次重建 key 都变，`Element` 无法复用，列表里所有状态（展开、动画、输入）全部重置。它只在“我确实想重置”时用。

`GlobalKey` 的成本最高：它要在全局注册表里登记，跨树移动时还要重新挂载 `Element` 和 `RenderObject`。它能做到别的方式做不到的事，比如在两个页面之间移动同一个 `State`，或者从外部拿 `FormState` 校验表单：

```dart
// Flutter 3.50
final formKey = GlobalKey<FormState>();

Form(
  key: formKey,
  child: ...,
)

// 提交时
if (formKey.currentState?.validate() ?? false) { ... }
```

除此之外，优先用状态提升、`ValueKey`、回调。

## 重建、重布局、重绘

一帧分三步，成本依次上升：

| 阶段 | 做什么 | 触发方式 |
| --- | --- | --- |
| build | 生成新的 Widget 配置 | `setState`、父级重建、依赖变化 |
| layout | 算尺寸和位置 | 约束变化、子节点变化 |
| paint | 画像素、合成图层 | 视觉属性变化、重绘区域 |

`setState` 只保证 build 会跑一遍。如果新配置的尺寸没变，layout 可能被跳过；如果颜色没变，paint 也可能被跳过。框架会尽量少做。

重建和重绘是两件事。一个动画每秒重绘 60 次，如果它和整页在同一个图层，整页都要跟着重绘。

`RepaintBoundary` 把子树切成独立图层：

```dart
// Flutter 3.50
RepaintBoundary(
  child: AnimatedQuote(text: quote),
)
```

适合包住：持续动画、频繁变化的进度条、长列表里的单项。但它会增加图层和显存，包得太多反而更慢。先用 DevTools 的“Repaint Rainbow”确认谁在重绘，再决定包哪里。

局部更新还可以用 `AnimatedBuilder`、`ValueListenableBuilder`、`ListenableBuilder`，把重建范围缩到监听器内部：

```dart
// Flutter 3.50
ValueListenableBuilder<int>(
  valueListenable: count,
  builder: (context, value, child) {
    return Text('$value');
  },
)
```

`child` 参数可以传不随值变化的部分，避免每次重建。这是“重建范围”思维的典型用法。

## 重建范围怎么判断

不要凭感觉猜哪里在重建。打开：

```dart
// Flutter 3.50，仅调试
debugPrintRebuildDirtyWidgets = true;
```

每次有 Widget 因为 dirty 而重建，控制台会打印它的类型和位置。点一次按钮，看输出了几行，就知道范围有多大。

DevTools 的 Performance 面板有“Track Widget Rebuilds”，能把重建次数标在时间线上。比读日志直观。

如果点一个输入框，整页都在重建，说明状态放太高。把监听范围缩小：

```dart
// Flutter 3.50
Column(
  children: [
    const Header(),
    ListenableBuilder(
      listenable: viewModel,
      builder: (context, _) => QuoteBody(state: viewModel.state),
    ),
    const Footer(),
  ],
)
```

只有 `QuoteBody` 跟着状态重建，`Header` 和 `Footer` 保持 `const` 配置。页面结构没变时，这是最省的做法。

`setState` 放在页面级也能工作，因为 `Header`、`Footer` 是 `const`，框架会跳过它们的子树。但页面级的 `build` 本身还是会跑，组合逻辑越多，浪费越大。

重建范围不是越小越好。为了局部更新把组件拆得七零八落，读代码更累。先让范围合理，再谈微调。

重建本身很便宜，贵的是重建之后引发的布局和绘制。判断范围要结合 DevTools 的帧时间，不只看打印行数。

只改颜色，重建范围大一点也不一定重排；改尺寸，范围小也可能布局很贵。两类成本分开看，先看帧时间，再决定要不要拆。

拆之前先确认瓶颈在重建，不要在布局和绘制上花错功夫，否则只是换个地方浪费，先测量。

## 从命令式迁移过来

如果你写过 jQuery、Android View 或早期前端框架，需要放弃几个习惯：

| 旧习惯 | Flutter 里的做法 |
| --- | --- |
| 持有控件引用，改属性 | 改状态，重新 build |
| 手动显示/隐藏 | 条件返回 `SizedBox.shrink()` 或不同 Widget |
| 手动刷新列表 | 更新列表状态，重建 |
| 在回调里找 DOM | 用状态和回调传递数据 |
| 用全局变量做事件总线 | 状态提升或 `ChangeNotifier` |

不要写 `_cardKey.currentState!.setText(...)`。这等于把声明式框架用成命令式，状态和界面会各说各话。

刚迁移过来时，最容易犯的错是“拿不到控件”。拿不到是对的，你本来就不该拿。把要改的东西变成状态，界面自然跟着变。

## 常见错误

### 在 build 里 new 控制器

每次重建都创建新控制器，输入框光标会跳，旧的还没释放。控制器放 `State` 字段。

### 用 GlobalKey 解决一切

`GlobalKey` 成本高，还会让树难以复用。优先用状态提升、`ValueKey`、回调。

### Widget 太碎

每个 `Padding` 都抽一个类，文件翻十倍，读起来更累。只在有复用价值或逻辑复杂时抽。

### 把状态存在 Widget 字段里

```dart
// 错误：Widget 会被频繁重建，字段跟着重置
class QuoteTile extends StatelessWidget {
  int tapCount = 0;
}
```

`Widget` 是不可变配置，每次 `build` 都可能换新实例。可变数据放 `State`，跨组件放 ViewModel。

### 在 initState 里依赖 context 的祖先

`initState` 阶段还不能安全地查 `Theme`、`MediaQuery`、Provider。需要这些值，放到 `didChangeDependencies`，它会在依赖变化时再次调用。

### 同一个 GlobalKey 用两次

```text
Multiple widgets used the same GlobalKey.
```

同一个 `GlobalKey` 在树里只能出现一次。常见于把 key 存成全局变量，又在两个页面同时使用。每个实例一个 key，或者改用 `ValueKey`。

### 在 build 里改状态

```text
setState() or markNeedsBuild() called during build.
```

`build` 里不能 `setState`。需要根据新配置调整状态，放 `didUpdateWidget`；需要等一帧，放 `addPostFrameCallback`。

### 忘记 mounted

异步回来直接 `setState`，页面已销毁就报错。每个 `await` 后面补一次检查。

### 直接改列表再 setState

```dart
// 不推荐：原地修改
_quotes.add(quote);
setState(() {});
```

能跑，但状态变化不可追踪，测试也难写。创建新列表：

```dart
// Flutter 3.50
setState(() {
  _quotes = [..._quotes, quote];
});
```

### 用 setState 驱动每帧动画

`AnimationController` 每秒通知 60 次，每次 `setState` 都重建整棵子树。用 `AnimatedBuilder` 或 `FadeTransition`，只重建或重绘需要变的部分。

### 把界面状态放进全局容器

展开/收起、焦点、临时输入放进全局，页面退出后还留着，下次进来状态错乱。这类状态留在 `State`，随页面一起销毁。

## 练习

1. 把 `QuoteCard` 拆成 `QuoteText` 和 `QuoteAuthor` 两个 Widget。
2. 给历史列表加 `ValueKey`，删除中间一项，观察状态是否正确。
3. 找出项目里三个可以加 `const` 的地方。
4. 在 `initState` 里启动定时器，`dispose` 里取消，验证退出页面后不再打印。
5. 故意在 `build` 里 `print`，连续点按钮，数一数输出次数。
6. 用 `didUpdateWidget` 监听父级传入的 `quote` 变化，打印旧值和新值。
7. 用 `GlobalKey` 从一个页面读取另一个页面的 `State`，再改成状态提升，比较两种写法。
8. 打开 `debugPrintRebuildDirtyWidgets`，记录点一次“换一条”重建了哪些 Widget。
9. 用 `ListenableBuilder` 把重建范围缩到内容区，对比前后输出行数。

## 检查点

```bash
cd apps/hello_flutter
flutter analyze
flutter run -d chrome
```

预期：

```text
No issues found!
```

卡片居中显示，文字换行正常。热重载改文案，界面立即更新。本机 Flutter 3.50.1 已安装，这一交互未单独实测。
