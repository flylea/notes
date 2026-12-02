import { Component, lazy, Suspense, useState } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { Button, Panel } from "../../components/demo-ui";

const LazyPanel = lazy(async () => {
  await new Promise((resolve) => setTimeout(resolve, 80));
  return {
    default: function LazyContent() {
      return <p className="rounded border border-accent/30 bg-accent-soft/40 p-3">懒加载评论已到达。</p>;
    },
  };
});

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  override render() {
    if (this.state.error) {
      return (
        <div className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          评论加载失败：{this.state.error.message}
        </div>
      );
    }
    return this.props.children;
  }
}

function Bomb(): ReactNode {
  throw new Error("评论组件崩了");
}

export function SuspenseDemo() {
  const [showBomb, setShowBomb] = useState(false);

  return (
    <Panel title="两种边界，两种失败">
      <div className="space-y-4">
        <Suspense fallback={<p className="font-mono text-xs text-ink-soft">加载评论中…</p>}>
          <LazyPanel />
        </Suspense>
        <Boundary>
          {showBomb ? <Bomb /> : <p className="text-sm text-ink-soft">错误边界当前是安静的。</p>}
        </Boundary>
        <Button variant="outline" onClick={() => setShowBomb(true)}>
          触发渲染错误
        </Button>
      </div>
    </Panel>
  );
}
