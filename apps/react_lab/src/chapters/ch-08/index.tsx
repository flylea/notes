import { useState } from "react";
import { Button, Log, Panel } from "../../components/demo-ui";

export function EventBubblingDemo() {
  const [events, setEvents] = useState<string[]>([]);
  const add = (message: string) => setEvents((current) => [...current, message]);

  return (
    <Panel title="点击按钮，观察调用顺序">
      <div
        className="rounded-lg border border-dashed border-accent/50 bg-accent-soft/25 p-5"
        onClickCapture={() => add("父级捕获")}
        onClick={() => add("父级冒泡")}
      >
        <Button onClick={() => add("子级处理函数")}>点我</Button>
      </div>
      <div className="mt-4">
        <Log items={events} />
      </div>
      <Button className="mt-4" variant="ghost" onClick={() => setEvents([])}>
        清空记录
      </Button>
    </Panel>
  );
}
