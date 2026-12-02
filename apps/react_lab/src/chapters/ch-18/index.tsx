import { useEffect, useState } from "react";
import { Badge, Panel } from "../../components/demo-ui";

function useOnlineStatus() {
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return online;
}

export function CustomHookDemo() {
  const online = useOnlineStatus();

  return (
    <Panel title="useOnlineStatus 只复用逻辑">
      <div className="flex items-center gap-3">
        <Badge>{online ? "online" : "offline"}</Badge>
        <span className="text-ink-soft">
          这个 Hook 在每个组件里都有一份独立的 state 和 Effect。
        </span>
      </div>
    </Panel>
  );
}
