import { useEffect, useState } from "react";
import { Button, Panel } from "../../components/demo-ui";

export function EffectSyncDemo() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    document.title = `(${count}) 任务台`;
    return () => {
      document.title = "React 19 实验台";
    };
  }, [count]);

  return (
    <Panel title="同步浏览器标题">
      <p className="text-ink-soft">
        标题不是 React 管的 DOM，所以用 Effect 把它和 state 同步。打开开发者工具的 Elements 面板看 title。
      </p>
      <output className="mt-4 block font-mono text-4xl">{count}</output>
      <Button className="mt-4" onClick={() => setCount((value) => value + 1)}>
        +1
      </Button>
    </Panel>
  );
}
