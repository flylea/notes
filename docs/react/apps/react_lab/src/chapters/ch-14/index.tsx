import { createContext, use, useState } from "react";
import type { ReactNode } from "react";
import { Button, Panel } from "../../components/demo-ui";

type ThemeValue = { theme: "light" | "dark"; toggle: () => void };
const ThemeContext = createContext<ThemeValue | null>(null);

function useTheme(): ThemeValue {
  const value = use(ThemeContext);
  if (!value) throw new Error("ThemeContext 缺少 Provider");
  return value;
}

function ThemeSwitch() {
  const { theme, toggle } = useTheme();
  return (
    <Button variant="outline" onClick={toggle}>
      当前 {theme}，点击切换
    </Button>
  );
}

function DeepPanel() {
  const { theme } = useTheme();
  return (
    <div
      className={`rounded border p-3 ${
        theme === "dark" ? "border-ink bg-ink text-paper" : "border-line bg-white/70 text-ink"
      }`}
    >
      深层组件读取到 {theme}
    </div>
  );
}

function Provider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  return (
    <ThemeContext value={{ theme, toggle: () => setTheme((value) => (value === "light" ? "dark" : "light")) }}>
      {children}
    </ThemeContext>
  );
}

export function ContextDemo() {
  return (
    <Provider>
      <Panel title="Provider 包住需要同一主题的子树">
        <div className="space-y-3">
          <ThemeSwitch />
          <DeepPanel />
        </div>
      </Panel>
    </Provider>
  );
}
