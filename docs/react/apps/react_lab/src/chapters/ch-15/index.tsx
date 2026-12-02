import { useRef } from "react";
import type { ComponentProps } from "react";
import { Button, Panel } from "../../components/demo-ui";

function SearchInput(props: ComponentProps<"input">) {
  return (
    <input
      {...props}
      className="w-full rounded-md border border-line bg-white/80 px-3 py-2 text-sm outline-none focus:border-accent"
    />
  );
}

export function RefAsPropDemo() {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <Panel title="ref 作为普通 prop 传到宿主节点">
      <SearchInput ref={inputRef} defaultValue="RLS 策略" aria-label="搜索任务" />
      <div className="mt-3 flex gap-2">
        <Button onClick={() => inputRef.current?.focus()}>聚焦</Button>
        <Button variant="outline" onClick={() => inputRef.current?.select()}>
          全选
        </Button>
      </div>
      <p className="mt-3 text-xs text-ink-soft">
        组件本身不读取输入值，只在需要时把命令交给 DOM。
      </p>
    </Panel>
  );
}
