import { arrow, box, note, pill, svg, text } from "./lib.mjs";

const width = 1200;
const height = 675;

const otelPipeline = svg(
  "OpenTelemetry：应用只负责产生信号",
  "SDK 统一埋点，OTLP 统一传输，Collector 决定数据落到哪个后端",
  width,
  height,
  [
    box({ x: 60, y: 150, width: 250, height: 150, title: "Nest 应用", lines: ["HTTP / Prisma / Redis", "业务 span 与指标"], fill: "#e0e7ff" }),
    box({ x: 380, y: 150, width: 250, height: 150, title: "OTel SDK", lines: ["自动埋点 + 手动 span", "采样 / 资源属性"], fill: "#ede9fe", stroke: "#7c3aed" }),
    box({ x: 700, y: 150, width: 210, height: 150, title: "Collector", lines: ["接收 / 批处理", "过滤 / 扇出"], fill: "#dcfce7", stroke: "#16a34a" }),
    box({ x: 970, y: 96, width: 180, height: 78, title: "Traces", lines: ["Jaeger / Tempo"], fill: "#fee2e2", stroke: "#dc2626" }),
    box({ x: 970, y: 200, width: 180, height: 78, title: "Metrics", lines: ["Prometheus"], fill: "#dbeafe", stroke: "#2563eb" }),
    box({ x: 970, y: 304, width: 180, height: 78, title: "Logs", lines: ["Loki / ES"], fill: "#fef3c7", stroke: "#d97706" }),
    arrow(310, 225, 376, 225, { label: "OTLP" }),
    arrow(630, 225, 696, 225, { label: "OTLP" }),
    arrow(910, 200, 966, 140),
    arrow(910, 225, 966, 238),
    arrow(910, 258, 966, 338),
    pill(60, 360, 250, "service.name / version"),
    pill(330, 360, 250, "parentbased 采样"),
    pill(600, 360, 250, "换后端不改代码"),
    note(60, 460, "后端替换只发生在 Collector 配置里；应用代码不感知 Jaeger、Tempo 或商业 APM 的差异。", { size: 16 }),
    note(60, 492, "属性只放可筛选的小字段：路由模板、状态码、service.version；请求体与 SQL 参数不进 span。", { size: 16 }),
    note(60, 524, "健康检查与 /metrics 要在 HTTP instrumentation 里排除，否则采集量被探针刷满。", { size: 16 }),
    box({ x: 60, y: 560, width: 1080, height: 62, title: "一条请求的三段证据", lines: ["metrics 发现错误率上涨 → traces 找到慢 span → logs 查看该 traceId 的上下文"], fill: "#f1f5f9", stroke: "#94a3b8", titleColor: "#334155" }),
  ].join(""),
);

const spanTree = svg(
  "一次请求的 span 树",
  "同一个 traceId 下，HTTP 是根，数据库与 Redis 是子 span，耗时逐层累加",
  width,
  height,
  [
    box({ x: 90, y: 130, width: 300, height: 82, title: "GET /api/rooms", lines: ["18 ms · 根 span"], fill: "#e0e7ff" }),
    box({ x: 470, y: 130, width: 300, height: 82, title: "prisma.query", lines: ["11 ms · SELECT rooms"], fill: "#dcfce7", stroke: "#16a34a" }),
    box({ x: 850, y: 130, width: 280, height: 82, title: "redis.get", lines: ["1 ms · cache miss"], fill: "#fef3c7", stroke: "#d97706" }),
    arrow(390, 171, 466, 171),
    arrow(770, 171, 846, 171),
    text(600, 260, "traceId = 4bf92f3577b34da6a3ce929d0e0e4736", { size: 18, weight: 600, color: "#334155" }),
    box({ x: 90, y: 300, width: 1040, height: 120, title: "时间轴", lines: ["0 ms：收到请求，创建根 span", "2 ms：进入控制器，开始查数据库", "13 ms：数据库返回，读 Redis（未命中）", "18 ms：响应发出，根 span 结束"], fill: "#f8fafc", stroke: "#cbd5e1", titleColor: "#334155" }),
    note(90, 466, "排障顺序：先看根 span 的总耗时，再找占比最大的子 span；不要从日志第一行开始猜。", { size: 16 }),
    note(90, 498, "跨服务时由 traceparent 传递上下文；接收方复用同一个 traceId，新 span 挂到上游 parentId 下。", { size: 16 }),
    note(90, 530, "span 名用路由模板（/rooms/:id），真实 id 放属性；否则追踪后端的时间序列会被 id 撑爆。", { size: 16 }),
    pill(90, 570, 280, "HTTP 入口"),
    pill(390, 570, 280, "数据库查询"),
    pill(690, 570, 280, "缓存访问"),
  ].join(""),
);

const metricsPipeline = svg(
  "指标链路与告警边界",
  "应用暴露 /metrics，Prometheus 负责抓取与判定，Alertmanager 负责分组与通知",
  width,
  height,
  [
    box({ x: 70, y: 150, width: 260, height: 130, title: "Nest + Meter", lines: ["Counter / Gauge", "Histogram 记录耗时"], fill: "#e0e7ff" }),
    box({ x: 420, y: 150, width: 240, height: 130, title: "Prometheus", lines: ["每 15s 抓取", "保存时间序列"], fill: "#fee2e2", stroke: "#dc2626" }),
    box({ x: 750, y: 150, width: 220, height: 130, title: "规则计算", lines: ["错误率 / P95", "for: 10m 防抖"], fill: "#fef3c7", stroke: "#d97706" }),
    box({ x: 1000, y: 96, width: 150, height: 70, title: "Page", lines: ["电话 / 值班"], fill: "#fecaca", stroke: "#dc2626" }),
    box({ x: 1000, y: 196, width: 150, height: 70, title: "Ticket", lines: ["工单 / 群"], fill: "#dbeafe", stroke: "#2563eb" }),
    arrow(330, 215, 416, 215, { label: "pull" }),
    arrow(660, 215, 746, 215, { label: "PromQL" }),
    arrow(970, 200, 996, 140),
    arrow(970, 230, 996, 226),
    box({ x: 70, y: 340, width: 330, height: 120, title: "RED 三类信号", lines: ["Rate：每秒请求数", "Errors：5xx 占比", "Duration：P95 / P99"], fill: "#f8fafc", stroke: "#94a3b8", titleColor: "#334155" }),
    box({ x: 440, y: 340, width: 330, height: 120, title: "只对结果告警", lines: ["用户已受影响 → page", "几分钟内会受影响 → ticket", "资源高但延迟正常 → 不叫人"], fill: "#f8fafc", stroke: "#94a3b8", titleColor: "#334155" }),
    box({ x: 810, y: 340, width: 340, height: 120, title: "标签基数红线", lines: ["允许：method / route / status_class", "禁止：user_id / order_id / 原始 URL", "要定位单次请求，用 traceId"], fill: "#fef2f2", stroke: "#f87171", titleColor: "#991b1b" }),
    note(70, 520, "指标名一旦上线就不要改：面板、告警和历史数据都绑在名字上。", { size: 16 }),
    note(70, 552, "P95 不能跨副本求平均；先按 le 聚合，再 histogram_quantile。", { size: 16 }),
    note(70, 584, "桶边界围着 SLO 放；SLO 是 500ms，桶里就必须有 500ms 附近的边界。", { size: 16 }),
  ].join(""),
);

const logPipeline = svg(
  "结构化日志的落点",
  "应用只写 stdout JSON，采集器负责收集与打标签，查询在日志平台完成",
  width,
  height,
  [
    box({ x: 60, y: 150, width: 260, height: 140, title: "Nest + pino", lines: ["每请求一行 JSON", "trace_id / request_id"], fill: "#e0e7ff" }),
    box({ x: 400, y: 150, width: 230, height: 140, title: "stdout", lines: ["容器最稳定的出口", "应用不直连日志库"], fill: "#f1f5f9", stroke: "#94a3b8", titleColor: "#334155" }),
    box({ x: 710, y: 120, width: 230, height: 100, title: "Promtail", lines: ["按 service / env 打标签"], fill: "#dcfce7", stroke: "#16a34a" }),
    box({ x: 710, y: 240, width: 230, height: 100, title: "Fluent Bit", lines: ["多行合并 / 重试"], fill: "#dcfce7", stroke: "#16a34a" }),
    box({ x: 1000, y: 120, width: 150, height: 100, title: "Loki", lines: ["按标签索引"], fill: "#fef3c7", stroke: "#d97706" }),
    box({ x: 1000, y: 240, width: 150, height: 100, title: "Elastic", lines: ["全文检索"], fill: "#fef3c7", stroke: "#d97706" }),
    arrow(320, 220, 396, 220, { label: "docker logs" }),
    arrow(630, 200, 706, 170, { label: "采集" }),
    arrow(630, 240, 706, 290, { label: "采集" }),
    arrow(940, 170, 996, 170),
    arrow(940, 290, 996, 290),
    box({ x: 60, y: 350, width: 500, height: 150, title: "必带字段", lines: ["level / time / service / env", "request_id / trace_id / span_id", "method / route / status / duration_ms"], fill: "#f8fafc", stroke: "#94a3b8", titleColor: "#334155" }),
    box({ x: 590, y: 350, width: 560, height: 150, title: "必须脱敏", lines: ["authorization / cookie / set-cookie", "password / token / 验证码 / 支付签名", "用户输入不要拼字符串，交给 JSON 序列化"], fill: "#fef2f2", stroke: "#f87171", titleColor: "#991b1b" }),
    note(60, 545, "生产保持单行 JSON；pretty 只用于本地，否则采集器按行读会把堆栈拆散。", { size: 16 }),
    note(60, 577, "debug 不要常开；需要时按模块临时调级别，查完改回 info。", { size: 16 }),
    note(60, 609, "retention：应用日志 7–30 天，审计日志单独存，错误日志不采样。", { size: 16 }),
  ].join(""),
);

const errorFlow = svg(
  "错误从请求走进 issue",
  "全局过滤器只上报 5xx，Reporter 把异常挂到 trace，错误平台按指纹分组",
  width,
  height,
  [
    box({ x: 60, y: 150, width: 220, height: 120, title: "请求进入", lines: ["控制器 / 服务抛异常"], fill: "#e0e7ff" }),
    box({ x: 350, y: 150, width: 260, height: 120, title: "AllExceptionsFilter", lines: ["判定状态码", "4xx 不上报"], fill: "#ede9fe", stroke: "#7c3aed" }),
    box({ x: 680, y: 150, width: 220, height: 120, title: "ErrorReporter", lines: ["业务只依赖端口", "厂商实现可替换"], fill: "#dcfce7", stroke: "#16a34a" }),
    box({ x: 960, y: 96, width: 180, height: 76, title: "Trace", lines: ["recordException"], fill: "#fee2e2", stroke: "#dc2626" }),
    box({ x: 960, y: 196, width: 180, height: 76, title: "Issue", lines: ["指纹分组"], fill: "#fef3c7", stroke: "#d97706" }),
    arrow(280, 210, 346, 210),
    arrow(610, 210, 676, 210),
    arrow(900, 190, 956, 142),
    arrow(900, 230, 956, 230),
    box({ x: 60, y: 330, width: 520, height: 140, title: "只有这些值得进错误平台", lines: ["未捕获异常 → 500", "HttpException 且 status ≥ 500", "4xx / 参数校验 / 限流 → 正常业务结果"], fill: "#f8fafc", stroke: "#94a3b8", titleColor: "#334155" }),
    box({ x: 610, y: 330, width: 540, height: 140, title: "指纹三个维度", lines: ["release：service.version 或 git sha", "environment：production / staging 分开", "route：同一异常在不同接口不是同一问题"], fill: "#f8fafc", stroke: "#94a3b8", titleColor: "#334155" }),
    note(60, 520, "5xx 响应只返回 requestId，不回堆栈、SQL、内部主机名。", { size: 16 }),
    note(60, 552, "source map 必须上传，否则堆栈指向 dist 的压缩行号，定位不到源码。", { size: 16 }),
    note(60, 584, "一个错误只 capture 一次：过滤器与拦截器不要重复上报。", { size: 16 }),
  ].join(""),
);

const chart = (() => {
  const originX = 140;
  const originY = 500;
  const chartWidth = 920;
  const chartHeight = 290;
  const points = [];
  const incident = [];
  for (let hour = 0; hour <= 72; hour += 1) {
    const normal = 100 - (hour / 72) * 100;
    points.push(`${originX + (hour / 72) * chartWidth},${originY - (normal / 100) * chartHeight}`);
    const after = hour < 20 ? 100 - (hour / 72) * 100 : Math.max(100 - (20 / 72) * 100 - (hour - 20) * 8.2, 0);
    incident.push(`${originX + (hour / 72) * chartWidth},${originY - (after / 100) * chartHeight}`);
  }
  const grid = [0, 25, 50, 75, 100]
    .map((value) => {
      const y = originY - (value / 100) * chartHeight;
      return `<line x1="${originX}" y1="${y}" x2="${originX + chartWidth}" y2="${y}" stroke="#e2e8f0" stroke-width="1"/>` +
        text(originX - 16, y + 5, `${value}%`, { size: 14, color: "#64748b", anchor: "end" });
    })
    .join("");
  const ticks = [0, 24, 48, 72]
    .map((hour) => {
      const x = originX + (hour / 72) * chartWidth;
      return text(x, originY + 28, `${hour}h`, { size: 14, color: "#64748b" });
    })
    .join("");
  return [
    grid,
    `<line x1="${originX}" y1="${originY}" x2="${originX + chartWidth}" y2="${originY}" stroke="#94a3b8" stroke-width="2"/>`,
    `<line x1="${originX}" y1="${originY}" x2="${originX}" y2="${originY - chartHeight}" stroke="#94a3b8" stroke-width="2"/>`,
    ticks,
    `<polyline fill="none" stroke="#2563eb" stroke-width="3" points="${points.join(" ")}"/>`,
    `<polyline fill="none" stroke="#dc2626" stroke-width="3" points="${incident.join(" ")}"/>`,
    `<line x1="${originX + 380}" y1="${originY}" x2="${originX + 380}" y2="${originY - chartHeight - 10}" stroke="#f59e0b" stroke-width="2" stroke-dasharray="6 6"/>`,
    text(originX + 392, originY - chartHeight + 2, "20h 发生事故", { size: 15, color: "#b45309", anchor: "start" }),
    `<rect x="${originX + 30}" y="${originY - chartHeight + 18}" width="330" height="66" rx="10" fill="#ffffff" opacity="0.92" stroke="#e2e8f0"/>`,
    `<line x1="${originX + 50}" y1="${originY - chartHeight + 42}" x2="${originX + 90}" y2="${originY - chartHeight + 42}" stroke="#2563eb" stroke-width="3"/>`,
    text(originX + 100, originY - chartHeight + 47, "正常消耗：72h 用完", { size: 15, color: "#1e3a8a", anchor: "start" }),
    `<line x1="${originX + 50}" y1="${originY - chartHeight + 68}" x2="${originX + 90}" y2="${originY - chartHeight + 68}" stroke="#dc2626" stroke-width="3"/>`,
    text(originX + 100, originY - chartHeight + 73, "事故燃烧：约 9h 烧完", { size: 15, color: "#991b1b", anchor: "start" }),
    text(originX + 430, originY - 18, "预算耗尽", { size: 15, color: "#991b1b", anchor: "start" }),
  ].join("");
})();

const burnRate = svg(
  "错误预算：剩余多少，还能不能发布",
  "30 天 SLO 99.9% 只有 43.2 分钟预算；事故把斜率拉陡，burn rate 决定告警级别",
  width,
  height,
  [
    chart,
    note(140, 576, "蓝线：没有事故时，预算按月匀速消耗。红线：第 20 小时开始持续 5xx，几个小时就会烧完一个月。", { size: 16 }),
    note(140, 608, "多窗口 burn rate：1h > 14.4 且 5m > 14.4 → page；6h > 6 且 30m > 6 → ticket。", { size: 16 }),
  ].join(""),
);

const cicdPipeline = svg(
  "从提交到发布：每一步都能回退",
  "CI 只产出可验证的制品，CD 只发布通过验证的制品；迁移与回滚都要有明确边界",
  width,
  height,
  [
    box({ x: 40, y: 150, width: 160, height: 100, title: "PR", lines: ["lint / typecheck"], fill: "#e0e7ff" }),
    box({ x: 240, y: 150, width: 180, height: 100, title: "CI", lines: ["build + 契约校验"], fill: "#ede9fe", stroke: "#7c3aed" }),
    box({ x: 460, y: 150, width: 180, height: 100, title: "制品", lines: ["镜像 / commit sha"], fill: "#dcfce7", stroke: "#16a34a" }),
    box({ x: 680, y: 150, width: 180, height: 100, title: "迁移", lines: ["plan → migrate"], fill: "#fef3c7", stroke: "#d97706" }),
    box({ x: 900, y: 150, width: 180, height: 100, title: "发布", lines: ["滚动 / 蓝绿"], fill: "#fee2e2", stroke: "#dc2626" }),
    arrow(200, 200, 236, 200),
    arrow(420, 200, 456, 200),
    arrow(640, 200, 676, 200),
    arrow(860, 200, 896, 200),
    box({ x: 900, y: 300, width: 180, height: 80, title: "验证", lines: ["/api/health"], fill: "#f8fafc", stroke: "#94a3b8", titleColor: "#334155" }),
    arrow(990, 250, 990, 296),
    box({ x: 620, y: 300, width: 220, height: 80, title: "回滚", lines: ["上一版镜像"], fill: "#fef2f2", stroke: "#f87171", titleColor: "#991b1b" }),
    arrow(896, 340, 844, 340, { dashed: true }),
    note(40, 400, "顺序不能反：先迁移再发布，还是先发布再迁移，取决于变更是否向后兼容。", { size: 16 }),
    note(40, 432, "破坏性迁移分两次发布：第一次加新列并双写，第二次删旧列。不要在一次发布里同时改结构和代码。", { size: 16 }),
    note(40, 464, "回滚只回代码，不回数据；迁移必须提供向前兼容，或者在回滚脚本里显式处理。", { size: 16 }),
    pill(40, 500, 300, "制品带 commit sha"),
    pill(370, 500, 300, "迁移先 plan"),
    pill(700, 500, 300, "发布后跑 smoke"),
  ].join(""),
);

export const chapter18Figures = [
  ["1801-1-otel-pipeline.svg", otelPipeline],
  ["1802-1-span-tree.svg", spanTree],
  ["1803-1-metrics-pipeline.svg", metricsPipeline],
  ["1804-1-log-pipeline.svg", logPipeline],
  ["1805-1-error-flow.svg", errorFlow],
  ["1806-1-burn-rate.svg", burnRate],
  ["1807-1-cicd-pipeline.svg", cicdPipeline],
];
