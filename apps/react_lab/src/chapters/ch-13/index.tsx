import { useReducer, useState } from "react";
import type { FormEvent } from "react";
import { Button, Field, Panel } from "../../components/demo-ui";

type Task = { id: number; title: string; done: boolean };
type State = { tasks: Task[]; nextId: number };
type Action = { type: "add"; title: string } | { type: "toggle"; id: number } | { type: "clear" };

const initial: State = { tasks: [], nextId: 1 };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "add":
      return {
        tasks: [...state.tasks, { id: state.nextId, title: action.title, done: false }],
        nextId: state.nextId + 1,
      };
    case "toggle":
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id ? { ...task, done: !task.done } : task,
        ),
      };
    case "clear":
      return { ...state, tasks: state.tasks.filter((task) => !task.done) };
  }
}

export function ReducerDemo() {
  const [state, dispatch] = useReducer(reducer, initial);
  const [title, setTitle] = useState("");

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = title.trim();
    if (!value) return;
    dispatch({ type: "add", title: value });
    setTitle("");
  };

  return (
    <Panel title="所有状态变化都走 dispatch">
      <form className="flex gap-2" onSubmit={submit}>
        <Field
          label="任务"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="flex-1"
        />
        <Button className="mt-6 h-10" type="submit">
          添加
        </Button>
      </form>
      <ul className="mt-4 space-y-2">
        {state.tasks.length === 0 ? <li className="text-sm text-ink-soft">还没有任务</li> : null}
        {state.tasks.map((task) => (
          <li key={task.id}>
            <button
              type="button"
              className={task.done ? "text-ink-soft line-through" : "text-ink"}
              onClick={() => dispatch({ type: "toggle", id: task.id })}
            >
              {task.title}
            </button>
          </li>
        ))}
      </ul>
      <Button className="mt-4" variant="outline" onClick={() => dispatch({ type: "clear" })}>
        清除已完成
      </Button>
    </Panel>
  );
}
