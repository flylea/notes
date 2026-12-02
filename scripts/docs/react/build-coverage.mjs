import { readFileSync } from "node:fs";
import { chapters, volumes } from "./outline.mjs";
import { toolPath, writeTsvTool } from "./lib.mjs";

const chapterKeywords = {
  "01": ["声明式", "手写 dom", "ui = f(state)", "组件树", "命令式"],
  "02": ["react-dom", "react dom", "编译器", "compiler", "包结构"],
  "03": ["vite", "createRoot", "项目", "脚手架", "第一个"],
  "04": ["jsx", "createElement", "reactelement", "元素对象"],
  "05": ["props", "children", "组合", "组件"],
  "06": ["条件渲染", "列表", "key", "map"],
  "07": ["纯函数", "strictmode", "副作用", "render"],
  "08": ["事件", "冒泡", "捕获", "event"],
  "09": ["usestate", "快照", "批处理", "更新队列", "setstate"],
  "10": ["不可变", "对象", "数组", "展开"],
  "11": ["表单", "受控", "非受控", "input"],
  "12": ["状态提升", "重置", "状态结构", "key"],
  "13": ["usereducer", "reducer", "状态机"],
  "14": ["context", "上下文", "重渲染"],
  "15": ["ref", "dom", "命令式", "useref"],
  "16": ["useeffect", "effect", "外部系统", "同步"],
  "17": ["清理", "依赖", "useeffectevent", "订阅"],
  "18": ["自定义 hook", "custom hook", "闭包"],
  "19": ["suspense", "lazy", "error boundary", "错误边界"],
  "20": ["action", "useactionstate", "useformstatus", "表单提交"],
  "21": ["transition", "deferred", "optimistic", "并发"],
  "22": ["目录", "架构", "依赖方向", "feature", "工程化"],
  "23": ["typescript", "类型", "泛型", "props"],
  "24": ["router", "路由", "loader"],
  "25": ["tanstack query", "react-query", "query", "缓存"],
  "26": ["mutation", "乐观更新", "缓存失效"],
  "27": ["zustand", "全局状态", "选择器"],
  "28": ["signals", "signal", "细粒度"],
  "29": ["react-hook-form", "zod", "校验", "表单"],
  "30": ["tailwind", "样式", "设计令牌", "css"],
  "31": ["复合组件", "compound", "headless", "render props", "hoc", "组件模式"],
  "32": ["storybook", "组件库", "组件实战", "组件封装"],
  "33": ["可访问性", "无障碍", "aria", "焦点", "a11y"],
  "34": ["国际化", "i18n", "rtl", "日期格式"],
  "35": ["动画", "motion", "viewtransition", "activity", "转场"],
  "36": ["可视化", "图表", "虚拟列表", "海量数据"],
  "37": ["测试", "vitest", "testing library", "jest", "单测"],
  "38": ["msw", "集成测试", "mock"],
  "39": ["playwright", "e2e", "视觉回归", "端到端"],
  "40": ["react compiler", "profiler", "性能", "memo", "优化"],
  "41": ["error boundary", "错误边界", "错误上报", "可观测性"],
  "42": ["构建", "代码分割", "打包", "组件库构建", "发布"],
  "43": ["ssr", "hydration", "流式渲染", "服务端渲染"],
  "44": ["rsc", "server component", "server function", "use client", "use server"],
  "45": ["next.js", "app router", "nextjs"],
  "46": ["需求", "角色", "验收", "多租户"],
  "47": ["路由树", "状态边界", "url 状态"],
  "48": ["supabase", "cli", "环境变量"],
  "49": ["postgres", "schema", "迁移", "migration", "数据库"],
  "50": ["auth", "登录", "oauth", "github oauth", "密码", "会话"],
  "51": ["better auth", "oidc", "jwt", "jwks"],
  "52": ["组织", "成员", "邀请", "角色"],
  "53": ["rls", "row level security", "策略", "越权"],
  "54": ["项目", "权限矩阵", "项目成员"],
  "55": ["任务", "看板", "crud", "筛选"],
  "56": ["拖拽", "排序", "position", "并发", "冲突", "version"],
  "57": ["评论", "realtime", "订阅", "实时"],
  "58": ["附件", "storage", "签名 url", "上传"],
  "59": ["presence", "typing", "broadcast", "在线"],
  "60": ["通知", "活动日志", "未读"],
  "61": ["搜索", "分页", "keyset", "大数据"],
  "62": ["性能", "可访问性", "国际化", "收口"],
  "63": ["测试金字塔", "集成测试", "数据层"],
  "64": ["rls", "安全测试", "多角色"],
  "65": ["playwright", "多用户", "协作", "e2e"],
  "66": ["ci/cd", "ci", "vercel", "部署", "github actions"],
  "67": ["监控", "故障", "复盘", "报警"],
  "68": ["源码", "仓库结构", "版本标签", "source"],
  "69": ["jsx runtime", "jsx", "createelement", "reactelement"],
  "70": ["fiber", "双缓存", "workinprogress", "current"],
  "71": ["beginwork", "completework", "协调", "reconcile"],
  "72": ["commit", "副作用", "dom", "布局"],
  "73": ["scheduler", "调度", "时间片"],
  "74": ["lane", "位运算", "优先级"],
  "75": ["hooks", "hook 链表", "dispatcher", "usestate 原理"],
  "76": ["context", "ref", "usesyncexternalstore"],
  "77": ["suspense", "offscreen", "activity"],
  "78": ["事件系统", "合成事件", "事件委托"],
  "79": ["concurrent", "transition", "actions", "并发"],
  "80": ["rsc", "flight", "流式", "cache"],
  "81": ["mini react", "最小实现", "设计"],
  "82": ["mini react", "createelement", "fiber"],
  "83": ["mini react", "reconcile", "commit", "key"],
  "84": ["mini react", "hooks", "更新队列"],
  "85": ["mini react", "scheduler", "messagechannel"],
  "86": ["mini react", "react 19", "对照"],
  "87": ["playground", "编辑器", "编译", "沙箱"],
  "88": ["低代码", "json", "拖拽", "属性面板"],
  "89": ["react flow", "xyflow", "web audio", "节点"],
  "90": ["three", "react three fiber", "3d", "webgl"],
};

const byId = new Map(chapters.map((item) => [item.n, item]));
const chapterHints = new Map(
  Object.entries(chapterKeywords).map(([number, words]) => [
    number,
    words.map((word) => word.toLowerCase()),
  ]),
);

const sources = readFileSync(toolPath("sources.tsv"), "utf8")
  .split("\n")
  .filter(Boolean)
  .slice(1)
  .map((line) => {
    const [id, kind, locator, sha, title, topics, status, license] = line.split("\t");
    return { id, kind, locator, sha, title, topics, status, license };
  });

const sourceText = (source) => {
  if (source.kind === "juejin" && locatorReadable(source.locator)) {
    try {
      return `${source.title}\n${readFileSync(source.locator, "utf8").slice(0, 12000)}`;
    } catch {
      return source.title;
    }
  }
  return `${source.title} ${source.locator} ${source.topics}`;
};

function locatorReadable(locator) {
  return locator.endsWith(".md");
}

const score = (text, hints) => {
  const lower = text.toLowerCase();
  let value = 0;
  for (const hint of hints) {
    let index = lower.indexOf(hint);
    while (index !== -1) {
      value += 1;
      index = lower.indexOf(hint, index + hint.length);
    }
  }
  return value;
};

const repoMap = {
  "enaqx/awesome-react": ["01", "24", "25", "27", "28", "30", "37", "45", "68"],
  "typescript-cheatsheets/react": ["23"],
  "reactjs/react.dev": ["01", "04", "09", "16", "19", "20", "21", "43", "44"],
  "react/react": ["68", "69", "70", "71", "72", "73", "74", "75", "77", "79", "80"],
  "alan2207/bulletproof-react": ["22", "24", "25", "27", "32", "41", "42"],
  "Asabeneh/30-Days-Of-React": ["01", "05", "06", "08", "09", "11", "16"],
  "sudheerj/reactjs-interview-questions": ["01", "02", "09", "14", "16", "18", "68", "75"],
  "kentcdodds/react-fundamentals": ["01", "05", "09", "10", "11", "13", "16"],
  "kentcdodds/advanced-react-patterns": ["18", "31", "32"],
  "BetaSu/big-react": ["68", "70", "71", "72", "75", "81", "82", "83", "84"],
  "remix-run/react-router": ["24", "47"],
  "TanStack/query": ["25", "26"],
  "pmndrs/zustand": ["27"],
  "preactjs/signals": ["28"],
  "better-auth/better-auth": ["51"],
  "pmndrs/react-three-fiber": ["90"],
  "vercel/next.js": ["43", "44", "45"],
  "supabase/supabase": ["48", "49", "50", "53", "57", "58"],
  "tailwindlabs/tailwindcss": ["30", "32"],
  "xyflow/xyflow": ["89"],
};

const coverage = [];
const mapped = new Map();

const add = (source, number, use, note) => {
  if (!byId.has(number)) return;
  const key = `${source.id}:${number}`;
  if (mapped.has(key)) return;
  mapped.set(key, true);
  coverage.push([source.id, number, use, note]);
};

for (const source of sources) {
  if (source.kind === "github") {
    const repo = source.title;
    const targets = repoMap[repo] ?? ["22"];
    targets.forEach((number, index) => add(source, number, index === 0 ? "path" : "example", "GitHub 仓库主题定位"));
    continue;
  }
  if (source.kind === "react-source") {
    ["68", "69", "70", "72", "73", "75", "79", "80"].forEach((number) =>
      add(source, number, "source", "React 19.3.1 固定标签"),
    );
    continue;
  }
  const text = sourceText(source);
  const ranked = [...chapterHints.entries()]
    .map(([number, hints]) => [number, score(text, hints)])
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2);
  if (ranked.length === 0) {
    const fallback = source.kind === "official" ? "01" : "22";
    add(source, fallback, "background", "主题未命中专用关键词，作为背景资料");
  } else {
    ranked.forEach(([number], index) =>
      add(source, number, index === 0 ? "path" : "example", "标题与正文关键词匹配"),
    );
  }
}

const volumeFallback = {
  foundations: ["doc-001", "jj-001"],
  engineering: ["doc-001", "gh-01"],
  collaboration: ["gh-18", "gh-15"],
  internals: ["react-source-v19.3.1", "gh-04"],
};

for (const volume of volumes) {
  const candidates = volumeFallback[volume.id];
  for (let number = volume.range[0]; number <= volume.range[1]; number += 1) {
    const id = String(number).padStart(2, "0");
    const has = coverage.some((row) => row[1] === id);
    if (has) continue;
    const sourceId = candidates.find((candidate) => sources.some((source) => source.id === candidate));
    const source = sources.find((item) => item.id === sourceId);
    if (source) add(source, id, "background", "章节背景与交叉引用");
  }
}

const unresolved = sources.filter((source) => !coverage.some((row) => row[0] === source.id));
if (unresolved.length > 0) {
  throw new Error(`有 ${unresolved.length} 个来源未映射：${unresolved.map((x) => x.id).join(",")}`);
}

writeTsvTool(
  "coverage.tsv",
  ["source_id", "chapter", "use", "note"],
  coverage,
);

const sourceCount = new Set(coverage.map((row) => row[0])).size;
const chapterCount = new Set(coverage.map((row) => row[1])).size;
console.log(`coverage rows: ${coverage.length}`);
console.log(`mapped sources: ${sourceCount}/${sources.length}`);
console.log(`covered chapters: ${chapterCount}/90`);
