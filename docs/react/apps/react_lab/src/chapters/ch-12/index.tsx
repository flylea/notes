import { useState } from "react";
import { Button, Panel } from "../../components/demo-ui";

const docs = [
  { id: "doc-a", title: "发布检查单", body: "检查迁移、环境变量和回滚方案。" },
  { id: "doc-b", title: "任务模板", body: "标题、负责人、优先级、验收标准。" },
];

function Editor({ doc }: { doc: (typeof docs)[number] }) {
  const [draft, setDraft] = useState(doc.body);
  return (
    <div className="rounded border border-line bg-white/70 p-3">
      <h4 className="font-display text-lg">{doc.title}</h4>
      <textarea
        aria-label="正文草稿"
        className="mt-2 min-h-24 w-full rounded border border-line bg-paper p-2 text-sm outline-none focus:border-accent"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <p className="mt-2 text-xs text-ink-soft">草稿只属于当前文档。</p>
    </div>
  );
}

export function StateStructureDemo() {
  const [selectedId, setSelectedId] = useState(docs[0]?.id ?? "");
  const selected = docs.find((doc) => doc.id === selectedId) ?? docs[0];

  if (!selected) return null;

  return (
    <Panel title="选中项由父级持有">
      <div className="mb-3 flex gap-2">
        {docs.map((doc) => (
          <Button
            key={doc.id}
            variant={doc.id === selected.id ? "solid" : "outline"}
            onClick={() => setSelectedId(doc.id)}
          >
            {doc.title}
          </Button>
        ))}
      </div>
      <Editor key={selected.id} doc={selected} />
    </Panel>
  );
}
