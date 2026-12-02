import { useState } from "react";
import type { FormEvent } from "react";
import { Button, Field, Panel } from "../../components/demo-ui";

export function FormsDemo() {
  const [email, setEmail] = useState("");
  const [summary, setSummary] = useState("");

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSummary(`受控 email=${email || "空"}，非受控 nickname=${String(data.get("nickname") || "空")}`);
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Panel title="两种输入放在同一张表单里">
        <form className="space-y-3" onSubmit={submit}>
          <Field
            label="Email（受控）"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
          />
          <Field label="Nickname（非受控）" name="nickname" defaultValue="林舟" />
          <Button type="submit">提交</Button>
        </form>
      </Panel>
      <Panel title="提交结果" tone="accent">
        <p className="font-mono text-xs leading-6">{summary || "提交后显示两种读取方式的结果。"}</p>
      </Panel>
    </div>
  );
}
