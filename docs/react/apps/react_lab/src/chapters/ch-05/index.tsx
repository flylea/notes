import type { ReactNode } from "react";
import { Badge, Panel } from "../../components/demo-ui";

function Card({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <article className="rounded-lg border border-line bg-white/75 p-4">
      <header className="flex items-center justify-between gap-3">
        <h4 className="font-display text-lg">{title}</h4>
        {actions}
      </header>
      <div className="mt-3 text-sm text-ink-soft">{children}</div>
    </article>
  );
}

function TaskSummary() {
  return (
    <div className="space-y-1">
      <p>把任务从 todo 拖到 review。</p>
      <p className="text-xs">负责人：林舟</p>
    </div>
  );
}

export function CompositionDemo() {
  return (
    <Panel title="页面由组件拼出来">
      <div className="grid gap-3">
        <Card title="本周目标" actions={<Badge>3 项</Badge>}>
          <p>先把任务看板的结构定下来，再补权限和协作。</p>
        </Card>
        <Card title="待处理">
          <TaskSummary />
        </Card>
      </div>
    </Panel>
  );
}
