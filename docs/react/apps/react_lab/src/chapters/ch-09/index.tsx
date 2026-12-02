import { useState } from "react";
import { Button, Panel } from "../../components/demo-ui";

export function StateSnapshotDemo() {
  const [count, setCount] = useState(0);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Panel title="直接读 count">
        <p className="text-ink-soft">三次更新都基于同一次 render 的 count。</p>
        <output className="mt-4 block font-mono text-4xl">{count}</output>
        <Button
          className="mt-4"
          variant="outline"
          onClick={() => {
            setCount(count + 1);
            setCount(count + 1);
            setCount(count + 1);
          }}
        >
          连续 +3
        </Button>
        <p className="mt-3 font-mono text-xs text-accent">预期只增加 1</p>
      </Panel>
      <Panel title="函数式更新" tone="accent">
        <p className="text-ink-soft">每个 updater 读取队列里的前一个结果。</p>
        <output className="mt-4 block font-mono text-4xl">{count}</output>
        <Button
          className="mt-4"
          onClick={() => {
            setCount((value) => value + 1);
            setCount((value) => value + 1);
            setCount((value) => value + 1);
          }}
        >
          连续 +3
        </Button>
        <p className="mt-3 font-mono text-xs text-accent">预期增加 3</p>
      </Panel>
    </div>
  );
}
