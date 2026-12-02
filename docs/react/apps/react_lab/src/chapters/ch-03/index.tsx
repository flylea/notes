import { useState } from "react";
import { Field, Panel } from "../../components/demo-ui";

export function FirstAppDemo() {
  const [name, setName] = useState("Ada");

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
      <Panel title="输入">
        <Field
          label="名字"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="输入名字"
        />
      </Panel>
      <Panel title="输出" tone="accent">
        <p className="pt-3 font-display text-3xl">你好，{name || "陌生人"}。</p>
        <p className="mt-3 text-ink-soft">
          Vite 负责开发服务器和热更新，React 负责把 state 映射成这段文字。
        </p>
      </Panel>
    </div>
  );
}
