import { useState } from "react";
import { demos } from "./chapters/registry";

type Chapter = {
  number: string;
  title: string;
  summary: string;
};

const chapters: Chapter[] = [
  { number: "01", title: "什么是 React", summary: "从组件、props 和 state 拼出一张任务板" },
  { number: "02", title: "React 的组成", summary: "react、react-dom 与工具链的边界" },
  { number: "03", title: "第一个应用", summary: "Vite 项目的最小闭环" },
  { number: "04", title: "JSX 与元素", summary: "从 JSX 到 ReactElement" },
  { number: "05", title: "组件与组合", summary: "props、children 和界面拼装" },
  { number: "06", title: "列表与 key", summary: "组件身份如何影响状态" },
  { number: "07", title: "纯渲染", summary: "render 阶段能做什么" },
  { number: "08", title: "事件", summary: "冒泡、捕获和处理函数" },
  { number: "09", title: "state 快照", summary: "一次事件里的更新队列" },
  { number: "10", title: "不可变更新", summary: "对象和数组怎样安全复制" },
  { number: "11", title: "表单", summary: "受控与非受控输入" },
  { number: "12", title: "状态结构", summary: "提升、拆分和重置" },
  { number: "13", title: "useReducer", summary: "把状态变化收进动作" },
  { number: "14", title: "Context", summary: "跨层传递与重渲染边界" },
  { number: "15", title: "ref", summary: "直接访问 DOM 的时机" },
  { number: "16", title: "Effect", summary: "同步外部系统" },
  { number: "17", title: "Effect 清理", summary: "订阅、依赖与 useEffectEvent" },
  { number: "18", title: "自定义 Hook", summary: "复用有状态逻辑" },
  { number: "19", title: "Suspense", summary: "加载和错误的边界" },
  { number: "20", title: "Actions", summary: "表单提交与 pending" },
  { number: "21", title: "Transition", summary: "让慢更新不阻塞输入" },
];

export function App() {
  const [active, setActive] = useState("01");
  const chapter =
    chapters.find((item) => item.number === active) ?? {
      number: "01",
      title: "什么是 React",
      summary: "手动改 DOM 与状态驱动界面的差别",
    };
  const Demo = demos[chapter.number];

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[19rem_1fr]">
      <aside className="border-b border-line bg-paper-deep/70 px-5 py-6 lg:min-h-screen lg:border-r lg:border-b-0">
        <p className="font-mono text-[11px] tracking-[0.22em] text-accent uppercase">React 19.3</p>
        <h1 className="mt-2 font-display text-3xl leading-tight">通关实验台</h1>
        <p className="mt-3 text-sm leading-6 text-ink-soft">
          每个示例对应第一卷的一章。先动手，再回到正文解释。
        </p>
        <nav aria-label="章节" className="mt-6 grid grid-cols-2 gap-1 lg:grid-cols-1">
          {chapters.map((item) => (
            <button
              key={item.number}
              type="button"
              onClick={() => setActive(item.number)}
              aria-current={active === item.number ? "page" : undefined}
              className={`rounded-md px-2.5 py-2 text-left text-sm transition ${
                active === item.number
                  ? "bg-ink text-paper"
                  : "text-ink-soft hover:bg-white/60 hover:text-ink"
              }`}
            >
              <span className="mr-2 font-mono text-xs opacity-60">{item.number}</span>
              {item.title}
            </button>
          ))}
        </nav>
      </aside>

      <main className="px-5 py-8 sm:px-8 lg:px-12 lg:py-12">
        <div className="mx-auto max-w-4xl">
          <p className="font-mono text-xs text-accent">第 {chapter.number} 章</p>
          <h2 className="mt-2 font-display text-4xl leading-tight sm:text-5xl">{chapter.title}</h2>
          <p className="mt-3 max-w-2xl text-base leading-7 text-ink-soft">{chapter.summary}</p>
          <div className="mt-8 rounded-xl border border-line bg-white/55 p-5 shadow-[0_18px_60px_-40px_rgba(28,27,24,0.55)] sm:p-8">
            {Demo ? <Demo /> : <p className="text-sm text-ink-soft">这一章还没有交互示例。</p>}
          </div>
        </div>
      </main>
    </div>
  );
}
