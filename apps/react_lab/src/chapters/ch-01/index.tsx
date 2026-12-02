import { useState } from "react";
import { Badge, Button, Field, Panel } from "../../components/demo-ui";

type Task = {
  id: string;
  title: string;
  done: boolean;
};

const initialTasks: Task[] = [
  { id: "task-1", title: "梳理角色权限", done: true },
  { id: "task-2", title: "画出任务流转", done: false },
];

function TaskCard({ task, onToggle }: { task: Task; onToggle: (id: string) => void }) {
  return (
    <li className="flex items-center justify-between gap-3 rounded-md border border-line bg-white/70 px-3 py-2">
      <button
        type="button"
        onClick={() => onToggle(task.id)}
        aria-pressed={task.done}
        className={task.done ? "text-left text-ink-soft line-through" : "text-left"}
      >
        {task.title}
      </button>
      <Badge>{task.done ? "已完成" : "进行中"}</Badge>
    </li>
  );
}

export function WhatIsReactDemo() {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [draft, setDraft] = useState("");
  const remaining = tasks.filter((task) => !task.done).length;

  const addTask = () => {
    const title = draft.trim();
    if (!title) return;
    setTasks((current) => [...current, { id: crypto.randomUUID(), title, done: false }]);
    setDraft("");
  };

  const toggleTask = (id: string) => {
    setTasks((current) =>
      current.map((task) => (task.id === id ? { ...task, done: !task.done } : task)),
    );
  };

  return (
    <Panel title="本周任务">
      <div className="flex items-end gap-2">
        <Field
          label="新任务"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="flex-1"
          placeholder="例如：补监控"
        />
        <Button onClick={addTask}>添加</Button>
      </div>
      <p className="mt-3 font-mono text-xs text-accent">剩余 {remaining} 项</p>
      {tasks.length === 0 ? (
        <p className="mt-4 text-ink-soft">还没有任务，先加一项。</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} onToggle={toggleTask} />
          ))}
        </ul>
      )}
    </Panel>
  );
}
