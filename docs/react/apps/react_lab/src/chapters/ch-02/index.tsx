import { version } from "react";
import { Badge, Panel } from "../../components/demo-ui";

const packages: Array<[string, string]> = [
  ["react", "元素、组件、Hooks 和调度接口"],
  ["react-dom", "浏览器 DOM、事件和 hydration"],
  ["@vitejs/plugin-react", "构建期 JSX 转换和开发刷新"],
  ["babel-plugin-react-compiler", "构建期自动记忆化"],
];

export function ReactAnatomyDemo() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-ink-soft">当前运行时版本</span>
        <Badge>react {version}</Badge>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {packages.map(([name, job]) => (
          <Panel key={name} title={name}>
            <p className="text-ink-soft">{job}</p>
          </Panel>
        ))}
      </div>
    </div>
  );
}
