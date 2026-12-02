import { useState } from "react";
import { Button, Panel } from "../../components/demo-ui";

type Item = { id: string; label: string };

const initial: Item[] = [
  { id: "task-a", label: "A 设计评审" },
  { id: "task-b", label: "B 接口联调" },
  { id: "task-c", label: "C 回归测试" },
];

function Row({ label }: { label: string }) {
  const [note, setNote] = useState("");
  return (
    <li className="flex items-center gap-2 rounded border border-line bg-white/70 p-2">
      <span className="w-32 shrink-0 text-xs">{label}</span>
      <input
        aria-label={`${label} 备注`}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        className="min-w-0 flex-1 rounded border border-line bg-paper px-2 py-1 text-xs outline-none focus:border-accent"
        placeholder="输入备注"
      />
    </li>
  );
}

export function KeyedListDemo() {
  const [items, setItems] = useState(initial);
  const removeFirst = () => setItems((current) => current.slice(1));

  return (
    <div className="space-y-4">
      <Button variant="outline" onClick={removeFirst}>
        删除第一项
      </Button>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="用 index 当 key">
          <ul className="space-y-2">
            {items.map((item, index) => (
              <Row key={index} label={item.label} />
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-soft">删除后，备注会留在原来的位置，标签却换了。</p>
        </Panel>
        <Panel title="用稳定 id 当 key" tone="accent">
          <ul className="space-y-2">
            {items.map((item) => (
              <Row key={item.id} label={item.label} />
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-soft">备注跟着任务走，删除其他项不会把它留在原位。</p>
        </Panel>
      </div>
    </div>
  );
}
