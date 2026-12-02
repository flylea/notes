import { createElement } from "react";
import { Button, Panel } from "../../components/demo-ui";

const element = createElement(
  Button,
  { type: "button", onClick: () => undefined },
  "保存",
);

export function JsxElementDemo() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Panel title="创建出来的元素">
        <dl className="space-y-2 font-mono text-xs">
          <div>
            <dt className="text-ink-soft">type</dt>
            <dd>
              {typeof element.type === "function"
                ? ((element.type as { name?: string }).name ?? "component")
                : element.type}
            </dd>
          </div>
          <div>
            <dt className="text-ink-soft">key</dt>
            <dd>{String(element.key)}</dd>
          </div>
          <div>
            <dt className="text-ink-soft">props</dt>
            <dd className="break-all">{JSON.stringify(element.props)}</dd>
          </div>
        </dl>
      </Panel>
      <Panel title="真正渲染" tone="accent">
        <p className="mb-4 text-ink-soft">元素只是描述。把它交给根节点后，才会得到 DOM。</p>
        {element}
      </Panel>
    </div>
  );
}
