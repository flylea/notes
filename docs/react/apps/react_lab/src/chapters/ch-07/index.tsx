import { useState } from "react";
import { Button, Panel } from "../../components/demo-ui";

const tasks = [
  { id: "t-1", title: "梳理角色", done: true },
  { id: "t-2", title: "补全看板", done: false },
  { id: "t-3", title: "验证 RLS", done: false },
];

export function PureRenderDemo() {
  const [hideDone, setHideDone] = useState(false);
  const visible = hideDone ? tasks.filter((task) => !task.done) : tasks;
  const remaining = tasks.filter((task) => !task.done).length;

  return (
    <Panel title="render 只做计算">
      <p className="text-ink-soft">
        可见任务和剩余数量都从同一份数据算出来。这里没有请求、计时器或 DOM 写入。
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={() => setHideDone((value) => !value)}>
          {hideDone ? "显示全部" : "隐藏已完成"}
        </Button>
        <span className="font-mono text-xs text-ink-soft">剩余 {remaining}</span>
      </div>
      <ul className="mt-4 space-y-2">
        {visible.map((task) => (
          <li key={task.id} className="flex items-center justify-between rounded border border-line bg-white/70 px-3 py-2">
            <span>{task.title}</span>
            <span className="font-mono text-xs text-ink-soft">{task.done ? "done" : "open"}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
