import { useEffect, useEffectEvent, useState } from "react";
import { Button, Log, Panel } from "../../components/demo-ui";

export function EffectCleanupDemo() {
  const [room, setRoom] = useState("general");
  const [messages, setMessages] = useState<string[]>([]);

  const onMessage = useEffectEvent((message: string) => {
    setMessages((current) => [...current, `${room}: ${message}`]);
  });

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      onMessage(detail);
    };
    window.addEventListener("task-message", handler);
    return () => window.removeEventListener("task-message", handler);
  }, [room]);

  return (
    <Panel title="切换频道会重建订阅">
      <div className="flex flex-wrap gap-2">
        {["general", "design", "release"].map((name) => (
          <Button
            key={name}
            variant={room === name ? "solid" : "outline"}
            onClick={() => setRoom(name)}
          >
            {name}
          </Button>
        ))}
        <Button
          variant="ghost"
          onClick={() =>
            window.dispatchEvent(new CustomEvent("task-message", { detail: "新的评论" }))
          }
        >
          模拟消息
        </Button>
      </div>
      <div className="mt-4">
        <Log items={messages} />
      </div>
    </Panel>
  );
}
