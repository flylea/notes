import { useState } from "react";
import type { FormEvent } from "react";
import { Button, Field, Panel } from "../../components/demo-ui";

type Todo = { id: string; title: string; done: boolean };

const initial: Todo[] = [
  { id: "todo-1", title: "写迁移脚本", done: false },
  { id: "todo-2", title: "补 RLS 测试", done: true },
];

export function ImmutableUpdatesDemo() {
  const [todos, setTodos] = useState(initial);
  const [title, setTitle] = useState("");

  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = title.trim();
    if (!value) return;
    setTodos((current) => [...current, { id: crypto.randomUUID(), title: value, done: false }]);
    setTitle("");
  };

  return (
    <Panel title="每次更新都产生一个新数组">
      <form className="flex gap-2" onSubmit={add}>
        <Field
          label="新任务"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="输入任务标题"
          className="flex-1"
        />
        <Button className="mt-6 h-10" type="submit">
          添加
        </Button>
      </form>
      <ul className="mt-4 space-y-2">
        {todos.map((todo) => (
          <li key={todo.id} className="flex items-center justify-between gap-3 rounded border border-line bg-white/70 px-3 py-2">
            <button
              type="button"
              className={todo.done ? "text-ink-soft line-through" : "text-ink"}
              onClick={() =>
                setTodos((current) =>
                  current.map((item) =>
                    item.id === todo.id ? { ...item, done: !item.done } : item,
                  ),
                )
              }
            >
              {todo.title}
            </button>
            <Button
              variant="ghost"
              className="text-xs"
              onClick={() => setTodos((current) => current.filter((item) => item.id !== todo.id))}
            >
              删除
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
