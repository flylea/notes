<!-- status: verified -->

# commit：副作用、DOM 与布局

提交阶段的入口和关键函数可以用一条命令定位：

```bash
grep -n "function commitRoot\|function commitMutationEffectsOnFiber\|function commitLayoutEffectOnFiber" \
  node_modules/.pnpm/react-dom@19.3.1_react@19.3.1/node_modules/react-dom/cjs/react-dom-client.development.js
```

输出：

```text
15029:    function commitLayoutEffectOnFiber(finishedRoot, current, finishedWork) {
15797:    function commitMutationEffectsOnFiber(finishedWork, root, lanes) {
19522:    function commitRoot(root, finishedWork) {
```

这些函数一旦开始执行，就必须同步走完。渲染阶段可以暂停、丢弃、重来，提交阶段不能，因为用户已经能看到中间状态。

## 为什么变更集中提交

渲染阶段只计算 Fiber 树和标记，不碰 DOM。这样做有三个好处：

1. 计算可以中断，不会让页面出现半成品。
2. 优先级更高的更新可以插队，丢弃低优先级草稿。
3. 所有 DOM 变更集中执行，减少布局抖动和重复绘制。

提交阶段按固定顺序执行，每个阶段有明确的职责。

## 四个阶段

![commit 的三个同步阶段](../assets/源码与实验篇/ch-72/commit-phases-concept.svg)

*图 72-1：beforeMutation、mutation、layout 同步执行，passive Effect 在绘制后异步执行。*

### beforeMutation

在 DOM 变化前执行。主要工作：

- 调用类组件的 `getSnapshotBeforeUpdate`。
- 在变更前读取滚动位置、尺寸等布局信息。
- 处理 View Transition 的前置快照。

此时 DOM 还是旧界面。需要“改动前最后一眼”的逻辑放在这里，读到的值才和旧界面一致。

### mutation

真正修改 DOM 的阶段：

- 删除节点，解绑被删除子树的 ref。
- 插入新节点，移动需要换位的节点。
- 更新属性、文本、样式。
- 解绑即将变化的 ref。
- 执行 layout Effect 的销毁函数。

删除先于插入，避免新旧节点同时存在导致布局跳动。DOM 引用在这一阶段可能失效。

React 19.3 的构建里还能看到 `commitAfterMutationEffectsOnFiber`，用于 View Transition 在 DOM 变更后、布局阶段前介入。它属于较新的提交阶段，普通组件不需要直接使用。

commit 的遍历方式与 render 不同。render 需要构建整棵树，commit 只沿有标记的子树向下：

```ts
function recursivelyTraverseMutationEffects(root, parentFiber, lanes) {
  const deletions = parentFiber.deletions;
  if (deletions !== null) {
    for (const child of deletions) {
      commitDeletionEffects(root, parentFiber, child);
    }
  }

  if (parentFiber.subtreeFlags & MutationMask) {
    for (let child = parentFiber.child; child !== null; child = child.sibling) {
      commitMutationEffectsOnFiber(child, root, lanes);
    }
  }
}
```

`subtreeFlags` 决定是否进入子树。没有标记的分支直接跳过，提交成本与发生变化的节点数量相关，而不是与整棵树的大小相关。

删除操作单独处理，因为被删除的节点已经从新树里消失，无法通过 `child` 指针找到。它们保存在父节点的 `deletions` 数组里，提交时先解绑 ref 和 Effect，再移除 DOM。

### layout

DOM 已经更新，但浏览器还没绘制。主要工作：

- 调用 `componentDidMount`、`componentDidUpdate`。
- 执行 `useLayoutEffect` 的创建函数。
- 挂载新的 ref，调用 ref 回调或清理函数。
- 处理布局阶段的同步更新。

在 layout 阶段读取布局，拿到的是刚写入的新值。修改 state 会同步再渲染一次，仍然赶在绘制前完成。

### passive

`useEffect` 不在提交时立即执行。React 用 Scheduler 安排一次普通优先级任务，等浏览器完成绘制后再执行：

```ts
useEffect(() => {
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);
}, []);
```

这避免了阻塞绘制，代价是 Effect 执行时用户可能已经看到新界面。依赖 DOM 尺寸的同步逻辑应使用 `useLayoutEffect`。

## Effect 链表

Hook 上的 Effect 不会按组件逐个立即执行。React 在渲染阶段把需要执行的 Effect 挂到函数组件 Fiber 的更新队列上，形成一个环形链表，并在 Fiber 上标记 `Passive`。

每个 Effect 对象至少包含：

| 字段 | 含义 |
| --- | --- |
| `tag` | 是否执行创建、是否执行销毁 |
| `create` | Effect 回调 |
| `destroy` | 上一次返回的清理函数 |
| `deps` | 依赖数组 |
| `next` | 环上下一个 Effect |

提交完成后，`flushPassiveEffects` 遍历这条链表。先执行所有销毁，再执行所有创建，顺序与组件树一致。环形链表让插入和遍历都不需要额外数组。

依赖数组为 `undefined` 时，每次渲染都执行；为空数组时，只在挂载和卸载执行；有依赖时逐项用 `Object.is` 比较。比较发生在渲染阶段，决定这个 Effect 是否需要标记。

Effect 的执行顺序按 Fiber 树深度优先，不按代码书写顺序。多个兄弟组件的 Effect 按它们在树中的位置执行，父组件的 Effect 在子组件之后。依赖顺序的逻辑不要跨组件假设，需要在同一组件内完成。

需要跨组件协调时，把共享逻辑提升到共同父级，或者用显式状态传递，而不是依赖 Effect 的偶然顺序。

## 一次更新的执行顺序

```tsx
function Panel() {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    console.log("layout", ref.current?.offsetHeight);
  }, []);

  useEffect(() => {
    console.log("passive");
  }, []);

  return <div ref={ref}>面板</div>;
}
```

【预期输出】首次挂载依次打印 `layout 48`、`passive`。具体高度取决于样式，顺序固定：layout 在绘制前，passive 在绘制后。

如果父组件同时有 layout Effect，执行顺序是子先父后。Effect 的清理顺序则相反，父先子后。

完整顺序可以记成：

```text
render 子 → render 父
mutation：父的 layout 清理 → 子的 layout 清理
layout：子的 layout 创建 → 父的 layout 创建
passive：子的 effect 创建 → 父的 effect 创建
```

实际实现按 Fiber 遍历，不是简单的“子先父后”四个字能覆盖。删除子树时先清理后代；插入子树时先执行后代。理解原则即可：依赖方先建立，释放方后释放。

## 在 layout 阶段更新状态

`useLayoutEffect` 里调用 `setState` 会触发一次同步重渲染：

```tsx
useLayoutEffect(() => {
  if (width < 600) {
    setCompact(true);
  }
}, [width]);
```

这次更新在浏览器绘制前完成，用户看不到中间的桌面布局。代价是渲染时间变长，连续多次布局更新会拖慢首屏。

`useEffect` 里更新状态则发生在绘制后，用户可能先看到旧布局再看到新布局。选择哪个取决于“能否接受一帧闪烁”，而不是个人偏好。

## 严格模式下的重复执行

开发模式下，`StrictMode` 会故意重复执行某些阶段：

- 组件函数执行两次，检查是否有副作用。
- Effect 挂载、清理、再挂载，检查清理是否完整。
- ref 回调可能挂载、清理、再挂载。

这些重复只发生在开发构建。它模拟的是“组件被卸载后重新挂载”，帮助发现没有清理的订阅、计时器和请求。

如果 Effect 没有清理函数，重复执行会留下两份订阅。上线后虽然只执行一次，但用户切换页面时仍会泄漏。严格模式把问题提前暴露，而不是制造问题。

## 提交阶段的错误

提交阶段抛错时，React 不能回滚已经写入的 DOM。它会：

1. 捕获错误，记录到根节点。
2. 尝试继续执行剩余的提交工作。
3. 把根节点标记为 errored，安排一次恢复渲染。
4. 由最近的错误边界显示降级 UI。

如果错误发生在 ref 回调或 layout Effect 里，错误边界仍能捕获。发生在 passive Effect 里的错误也会被捕获，但此时浏览器已经绘制，用户可能看到过新界面。

这就是为什么提交阶段要尽量少做可能失败的操作。网络请求、解析大 JSON、访问可能不存在的 DOM，都应该移到 Effect 里并显式处理失败。

## 提交阶段不能中断

渲染阶段可以暂停，因为用户还看不到结果。提交阶段一旦开始，DOM 会逐步变化，暂停会让页面处于不一致状态。

因此 commit 里的代码必须快速、同步、可预测。大量计算、长时间循环、同步请求都会直接阻塞绘制。需要处理大数据时，先在渲染阶段算好，或者放到 Web Worker。

理解这条边界，就能解释很多性能问题：同样的计算放在 render 里可能被时间切片，放在 layout Effect 里则一定阻塞绘制。

## ref 的挂载时机

ref 在 layout 阶段挂载，在 mutation 阶段解绑。class 组件的 ref 指向实例，宿主组件的 ref 指向 DOM 节点，函数组件需要显式暴露接口。

React 19 支持 ref 清理函数：

```tsx
function Video({ src }: { src: string }) {
  return (
    <video
      ref={(node) => {
        if (!node) return;
        node.play();
        return () => node.pause();
      }}
      src={src}
    />
  );
}
```

节点挂载时执行回调，卸载或 ref 变化时执行返回的清理函数。清理发生在 DOM 移除前，仍能访问节点。

## 同步刷新

`flushSync` 会强制把一次更新同步提交：

```tsx
flushSync(() => {
  setOpen(true);
});

dialogRef.current?.showModal();
```

更新在 `flushSync` 返回前已经写入 DOM，下一行能读到新节点。代价是打断 React 的调度，频繁使用会让页面失去并发能力。只在必须立刻拿到 DOM 的边界使用。

## 焦点与选区的恢复

删除或替换节点时，浏览器会丢失焦点和文本选区。React 在 mutation 阶段前记录当前焦点元素和选区范围，提交后如果原元素还在，就恢复焦点和光标位置。

这段逻辑在开发构建的 `commitMutationEffectsOnFiber` 之后可以看到：读取 `selectionInformation`，比较 `activeElement`，再按 `selectionStart`、`selectionEnd` 恢复。

它只处理同一文档内仍然存在的元素。如果整个输入框被卸载，焦点无法恢复，需要业务代码在显示新界面后主动聚焦。

## View Transition 的提交阶段

React 19.3 支持与浏览器 View Transition API 协作。提交过程会多出一个 afterMutation 阶段：

1. beforeMutation 记录旧界面的快照。
2. mutation 更新 DOM。
3. afterMutation 让浏览器捕获新界面。
4. layout 执行布局 Effect。
5. 浏览器在两张快照之间做过渡动画。

`<ViewTransition>` 组件通过 `document.startViewTransition` 包裹更新。过渡期间 DOM 仍然可用，但动画由浏览器合成，不占用 React 的渲染循环。

不是所有浏览器都支持这个 API。不支持时 React 会退化成普通更新，界面直接切换，不会报错。需要动画的关键路径要提供降级样式。

## 提交阶段的 DOM 引用

提交过程中保存的 `stateNode` 在 mutation 后可能失效。父组件删除子节点时，子组件的 DOM 已经移除，但 Fiber 上仍然挂着旧引用。提交结束前不要跨阶段复用这些引用。

需要在新界面渲染后访问 DOM，用 ref 或 `useLayoutEffect`，它们都在 layout 阶段执行。需要访问旧界面的 DOM，用 `getSnapshotBeforeUpdate` 或 beforeMutation 阶段的逻辑。

把“读旧界面”和“写新界面”分开，就不会在错误的阶段拿到 `null` 或过期节点。

## 常见错误

在 mutation 阶段读取布局会拿到旧值，还可能触发强制同步布局。不要在自定义渲染器之外直接操作这个阶段。

在 `useEffect` 里测量元素再设置 state，会先绘制一次错误位置，再修正，用户会看到闪烁。需要测量后立即定位时用 `useLayoutEffect`。

在 Effect 清理里访问已经被删除的 DOM，会得到 `null`。清理函数应该在节点仍存在时完成解绑，或者保存需要的引用副本。

提交阶段把“计算”变成“可见结果”。到这里，一次同步渲染的完整链路已经走通。下一章看 React 怎样把这条链路切成时间片，让长任务不阻塞输入。
