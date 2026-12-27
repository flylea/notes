# 第 7 章 StatelessWidget 与 StatefulWidget

StatelessWidget 根据构造参数和上下文返回界面；StatefulWidget 额外持有 State，在对象生命周期内保存会变化的数据并请求重建。选择哪一种，不取决于页面看起来是否复杂，而取决于组件是否拥有跨重建保留、且自身可以修改的状态。

## StatelessWidget：只读配置

无状态 Widget 的字段声明为 `final`。它可以读取父级参数、主题和媒体查询，但这些数据由外部管理。

```dart
class PriceTag extends StatelessWidget {
  const PriceTag({
    super.key,
    required this.price,
    required this.currency,
  });

  final double price;
  final String currency;

  @override
  Widget build(BuildContext context) {
    return Text('$currency ${price.toStringAsFixed(2)}');
  }
}
```

父组件传入新价格时创建新的 `PriceTag`，Element 更新配置并重建，旧价格不在内部保存。标题、展示卡片、格式化文本和纯布局组件通常都是无状态。

无状态不表示界面永远不会变化。主题、语言、屏幕尺寸和父级参数变化都会触发重建。它只表示组件不拥有可以直接修改的 State 对象。

## StatefulWidget 的配置与 State

有状态 Widget 本身仍然不可变，变化数据放在 State：

```dart
class CounterChip extends StatefulWidget {
  const CounterChip({super.key, this.initialValue = 0});

  final int initialValue;

  @override
  State<CounterChip> createState() => _CounterChipState();
}

class _CounterChipState extends State<CounterChip> {
  late int count;

  @override
  void initState() {
    super.initState();
    count = widget.initialValue;
  }

  @override
  Widget build(BuildContext context) {
    return ActionChip(
      label: Text('计数：$count'),
      onPressed: () {
        setState(() {
          count++;
        });
      },
    );
  }
}
```

`CounterChip` 是配置，`_CounterChipState` 在 Element 生命周期内保留。State 通过 `widget` 读取当前配置。父级传入新的 `initialValue` 不会自动重置 `count`；需要响应配置变化时，在 `didUpdateWidget` 比较新旧值。

## State 生命周期

`initState` 只调用一次。这里初始化不依赖继承数据的字段、控制器和订阅，不要在这一阶段用 `context` 查找主题或祖先。

`didChangeDependencies` 在首次构建前调用，主题、媒体查询或其他继承依赖变化时再次调用。依赖祖先的初始化放在这里，并注意它能执行多次。

`build` 在需要产生界面时调用。它只读取当前状态并返回 Widget 描述，不能假定只执行一次。

`didUpdateWidget` 在父级提供新配置时调用。`oldWidget` 是上一次配置，可用于比较字段、重新订阅或同步外部值。

`deactivate` 在 Element 从树中移除或移动时发生。`dispose` 是永久销毁前的清理阶段，必须释放控制器、焦点节点、动画和流订阅。

```dart
@override
void dispose() {
  controller.dispose();
  focusNode.dispose();
  super.dispose();
}
```

释放后继续使用对象会抛异常。订阅取消可能是异步操作，但调用清理方法本身不应遗漏。

## setState 更新界面

`setState` 通知框架状态改变，当前 State 需要重建。修改和标记放在同步回调里：

```dart
void increment() {
  setState(() {
    count++;
  });
}
```

回调不执行网络请求或长计算。异步数据先等待返回，再更新状态：

```dart
Future<void> loadValue() async {
  setState(() => loading = true);
  try {
    final value = await repository.load();
    if (!mounted) return;
    setState(() => count = value);
  } finally {
    if (mounted) {
      setState(() => loading = false);
    }
  }
}
```

`mounted` 表示 State 仍挂在树上。等待期间页面关闭后，返回时必须先检查。请求失败应保存错误状态，不能只打印日志让界面停在旧值。

直接写 `count++` 而不调用 `setState`，字段会改变但框架不知道，界面继续显示旧值。修改列表或模型时也一样，必须通过拥有状态的边界发出更新。

## 状态提升

两个兄弟要共享数据时，把状态提升到共同父级。子组件通过参数读取值，通过回调请求修改：

```dart
class QuantityController extends StatefulWidget {
  const QuantityController({super.key});

  @override
  State<QuantityController> createState() => _QuantityControllerState();
}

class _QuantityControllerState extends State<QuantityController> {
  int quantity = 1;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        QuantityLabel(quantity: quantity),
        QuantityButtons(
          onIncrement: () => setState(() => quantity++),
          onDecrement: () => setState(() {
            if (quantity > 1) quantity--;
          }),
        ),
      ],
    );
  }
}
```

`QuantityLabel` 和 `QuantityButtons` 可以保持无状态。数据向下传，事件向上回传。提升过高会让无关页面一起重建；提升过低时兄弟无法共享。判断依据是数据使用范围和生命周期。

## 何时选择 StatefulWidget

需要 `TextEditingController`、`FocusNode`、`AnimationController`、滚动控制器、流订阅或定时器时，通常要有 StatefulWidget。用户输入、展开状态和仅本页使用的选中项也适合留在 State。

需要跨页面共享、缓存网络结果或集中处理异步状态时，进入状态管理边界。不要把每个请求都塞进页面 State，不要把每个展示组件都改成 StatefulWidget。第 17 章会讲解 `ChangeNotifier` 和 `ListenableBuilder`。
