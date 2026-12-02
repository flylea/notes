import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Field, Panel } from "../../components/demo-ui";

type FormState = { message: string; error: string };

const initialState: FormState = { message: "", error: "" };

async function saveProject(_previous: FormState, formData: FormData): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { message: "", error: "项目名不能为空" };
  await new Promise((resolve) => setTimeout(resolve, 60));
  return { message: `已保存项目「${name}」`, error: "" };
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex rounded-md bg-ink px-3 py-2 text-sm text-paper disabled:opacity-45"
    >
      {pending ? "保存中…" : "保存项目"}
    </button>
  );
}

export function ActionFormDemo() {
  const [state, formAction] = useActionState(saveProject, initialState);

  return (
    <Panel title="Action 自带 pending 与结果">
      <form action={formAction} className="space-y-3">
        <Field label="项目名" name="name" placeholder="例如：协作台" />
        <SubmitButton />
      </form>
      {state.error ? <p className="mt-3 text-sm text-red-700">{state.error}</p> : null}
      {state.message ? <p className="mt-3 text-sm text-accent">{state.message}</p> : null}
    </Panel>
  );
}
