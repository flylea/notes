import { useDeferredValue, useOptimistic, useState, useTransition } from "react";
import { Button, Field, Panel } from "../../components/demo-ui";

const tasks = Array.from({ length: 600 }, (_, index) => `任务 ${index + 1}`);

export function TransitionDemo() {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const filtered = tasks.filter((task) => task.includes(deferredQuery));
  const [likes, setLikes] = useState(0);
  const [optimisticLikes, addOptimistic] = useOptimistic(likes, (current) => current + 1);
  const [, startTransition] = useTransition();

  const like = () => {
    startTransition(async () => {
      addOptimistic(null);
      await new Promise((resolve) => setTimeout(resolve, 50));
      startTransition(() => {
        setLikes((value) => value + 1);
      });
    });
  };

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_18rem]">
      <Panel title="输入优先，列表稍后跟上">
        <Field
          label="筛选任务"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="输入编号"
        />
        <p className="mt-2 font-mono text-xs text-ink-soft">
          {query !== deferredQuery ? "正在筛选…" : `显示 ${filtered.length} 项`}
        </p>
        <ul className="mt-3 max-h-52 overflow-auto rounded border border-line bg-white/60 p-2 font-mono text-xs">
          {filtered.slice(0, 30).map((task) => (
            <li key={task} className="px-1 py-1">
              {task}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="乐观点赞" tone="accent">
        <p className="text-ink-soft">界面先加 1，等请求完成后再确认。</p>
        <output className="mt-4 block font-mono text-4xl" aria-label="点赞数">
          {optimisticLikes}
        </output>
        <Button className="mt-4" onClick={like}>
          点赞
        </Button>
      </Panel>
    </div>
  );
}
