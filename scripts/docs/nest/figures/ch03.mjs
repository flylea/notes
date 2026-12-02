import { arrow, box, note, svg, text } from "./lib.mjs";

const W = 1200;
const H = 675;

const adapterLayers = svg(
  "Nest 不解析 HTTP，适配器负责落地",
  "业务代码只依赖 HttpAdapter，换运行时只换最右一层",
  W,
  H,
  (() => {
    const client = box({
      x: 40, y: 268, width: 170, height: 100,
      title: "客户端", lines: ["GET /api/health"], fill: "#e0e7ff", stroke: "#6366f1",
    });
    const server = box({
      x: 250, y: 268, width: 180, height: 100,
      title: "node:http", lines: ["listen / socket"], fill: "#dbeafe", stroke: "#2563eb",
    });
    const adapter = box({
      x: 470, y: 238, width: 230, height: 160,
      title: "HttpAdapter", lines: ["reply()", "setHeader()", "listen()"],
      fill: "#ede9fe", stroke: "#7c3aed",
    });
    const impls = [
      { y: 110, title: "ExpressAdapter", line: "默认适配器", fill: "#dcfce7", stroke: "#16a34a" },
      { y: 285, title: "FastifyAdapter", line: "reply / register", fill: "#fef3c7", stroke: "#d97706" },
      { y: 460, title: "NodeAdapter", line: "node:http 直连", fill: "#fee2e2", stroke: "#dc2626" },
    ];
    const implBoxes = impls
      .map((item) => box({
        x: 760, y: item.y, width: 190, height: 90,
        title: item.title, lines: [item.line], fill: item.fill, stroke: item.stroke,
      }))
      .join("");
    const pipeline = box({
      x: 990, y: 150, width: 175, height: 380,
      title: "Nest 管线",
      lines: ["Middleware", "Guard", "Pipe", "Handler", "Interceptor", "Filter"],
      fill: "#f1f5f9", stroke: "#475569",
    });
    const arrows = [
      arrow(214, 318, 246, 318),
      arrow(434, 318, 466, 318),
      arrow(704, 300, 756, 160, { label: "包一层" }),
      arrow(704, 318, 756, 330),
      arrow(704, 336, 756, 500, { label: "包一层" }),
      arrow(954, 160, 986, 200),
      arrow(954, 330, 986, 330),
      arrow(954, 500, 986, 460),
    ].join("");
    const foot = [
      note(40, 600, "不传第二个参数时，Nest 会去找 @nestjs/platform-express；找不到就启动失败。", { size: 15 }),
      note(40, 630, "封装只覆盖常用能力：直接摸 req/res 的代码，换框架时不会有人提醒你。", { size: 15 }),
    ].join("");
    return client + server + adapter + implBoxes + pipeline + arrows + foot;
  })(),
);

const middlewarePosition = svg(
  "中间件在路由匹配之前",
  "它之后才有 Guard、Pipe、Handler；异常统一进入 Filter",
  W,
  H,
  (() => {
    const top = [
      { x: 30, title: "请求", line: "req", fill: "#e0e7ff" },
      { x: 184, title: "HTTP 适配器", line: "adapter", fill: "#dbeafe" },
      { x: 338, title: "Middleware", line: "next()", fill: "#ede9fe" },
      { x: 492, title: "路由匹配", line: "选 handler", fill: "#f1f5f9" },
      { x: 646, title: "Guard", line: "能不能进", fill: "#dcfce7" },
      { x: 800, title: "Pipe", line: "参数对不对", fill: "#fef3c7" },
      { x: 954, title: "Handler", line: "业务方法", fill: "#fee2e2" },
    ];
    const boxes = top
      .map((item) => box({
        x: item.x, y: 150, width: 140, height: 88,
        title: item.title, lines: [item.line], fill: item.fill, stroke: "#475569",
      }))
      .join("");
    const arrows = top
      .slice(0, -1)
      .map((item, index) => arrow(item.x + 144, 194, top[index + 1].x - 4, 194))
      .join("");
    const response = box({
      x: 954, y: 330, width: 140, height: 74,
      title: "响应", lines: ["status + body"], fill: "#e0e7ff", stroke: "#6366f1",
    });
    const filter = box({
      x: 380, y: 470, width: 380, height: 110,
      title: "ExceptionFilter",
      lines: ["接住未处理异常", "统一错误体"],
      fill: "#fef2f2", stroke: "#dc2626", titleColor: "#7f1d1d",
    });
    const dashed = [
      arrow(408, 242, 420, 466, { dashed: true }),
      arrow(716, 242, 510, 466, { dashed: true }),
      arrow(870, 242, 600, 466, { dashed: true }),
      arrow(1000, 242, 760, 466, { dashed: true }),
    ].join("");
    const links = arrow(1024, 242, 1024, 326);
    const foot = [
      note(40, 610, "next() 是放行按钮：不调用会挂住，调用两次后面的 handler 会跑两遍。", { size: 15 }),
      note(40, 640, "exclude() 的路径不含全局前缀；健康检查实际是 /api/health，这里写 health。", { size: 15 }),
    ].join("");
    return boxes + arrows + response + filter + dashed + links + foot;
  })(),
);

const interceptorOnion = svg(
  "两个拦截器套在 handler 外面",
  "先注册的在外层，map 最后执行；超时预算只覆盖 handler",
  W,
  H,
  (() => {
    const layers = [
      `<rect x="300" y="120" width="860" height="400" rx="18" fill="#eef2ff" stroke="#6366f1" stroke-width="2.5"/>`,
      text(320, 154, "ResponseInterceptor（外层）", { size: 19, weight: 600, anchor: "start", color: "#312e81" }),
      `<rect x="380" y="190" width="700" height="260" rx="16" fill="#ecfdf5" stroke="#0f766e" stroke-width="2.5"/>`,
      text(400, 224, "TimeoutInterceptor（内层）", { size: 19, weight: 600, anchor: "start", color: "#134e4a" }),
    ].join("");
    const center = box({
      x: 480, y: 260, width: 500, height: 120,
      title: "Handler", lines: ["业务方法执行", "返回值进入流"], fill: "#fef3c7", stroke: "#d97706",
    });
    const steps = [
      ["① 外层进入", 158],
      ["② 内层启动 3s 计时", 228],
      ["③ 执行 handler", 298],
      ["④ 内层取消计时", 368],
      ["⑤ 外层 map 成 { data }", 438],
    ];
    const stepText = steps
      .map(([label, y]) => note(40, y, label, { size: 16, color: "#334155" }))
      .join("");
    const err = box({
      x: 760, y: 545, width: 400, height: 56,
      title: "TimeoutError → 408", lines: [],
      fill: "#fee2e2", stroke: "#dc2626", titleColor: "#7f1d1d",
    });
    const errArrow = arrow(730, 384, 730, 541, { dashed: true });
    const errNote = note(750, 468, "超时 → 408", { size: 15, color: "#b91c1c" });
    const foot = note(40, 636, "拦截器里手动 subscribe，会让 handler 执行两次；只组装管道，订阅交给 Nest。", { size: 15 });
    return layers + center + stepText + err + errArrow + errNote + foot;
  })(),
);

const pipeTransform = svg(
  "查询参数从字符串变成 handler 参数",
  "补默认值、转数字、检查上限，任何一步失败都停在 400",
  W,
  H,
  (() => {
    const raw = box({
      x: 40, y: 270, width: 230, height: 120,
      title: "HTTP 原始值", lines: ["id = '2'", "pageSize = '500'"], fill: "#e0e7ff", stroke: "#6366f1",
    });
    const erased = box({
      x: 40, y: 440, width: 230, height: 88,
      title: "TS 类型已擦除", lines: ["number 只是标注"], fill: "#f1f5f9", stroke: "#475569",
    });
    const pipe = box({
      x: 330, y: 240, width: 270, height: 180,
      title: "PipeTransform",
      lines: ["transform(value, meta)", "补默认值", "转数字", "范围检查"],
      fill: "#ede9fe", stroke: "#7c3aed",
    });
    const decide = box({
      x: 660, y: 285, width: 160, height: 90,
      title: "校验通过？", lines: ["issues 为空"], fill: "#dbeafe", stroke: "#2563eb",
    });
    const ok = box({
      x: 900, y: 180, width: 260, height: 110,
      title: "handler", lines: ["id: number", "pagination: Pagination"], fill: "#dcfce7", stroke: "#16a34a",
    });
    const bad = box({
      x: 900, y: 400, width: 260, height: 110,
      title: "400 BadRequest", lines: ["message 指向字段"], fill: "#fee2e2", stroke: "#dc2626", titleColor: "#7f1d1d",
    });
    const arrows = [
      arrow(274, 330, 326, 330, { label: "原始值" }),
      arrow(604, 330, 656, 330),
      arrow(824, 310, 896, 235, { label: "通过" }),
      arrow(824, 350, 896, 455, { label: "失败" }),
    ].join("");
    const foot = [
      note(40, 600, "DefaultValuePipe 必须放在 Parse 管道前面，反了默认值根本没机会生效。", { size: 15 }),
      note(40, 630, "pageSize 上限是安全边界，不是体验优化：没有上限，一次查询就能拖回整张表。", { size: 15 }),
    ].join("");
    return raw + erased + pipe + decide + ok + bad + arrows + foot;
  })(),
);

const validationPipeline = svg(
  "body 进入 handler 之前的校验",
  "解析失败停在 400；解析成功才进入 handler，未声明键被剥掉",
  W,
  H,
  (() => {
    const json = box({
      x: 40, y: 250, width: 220, height: 120,
      title: "JSON body", lines: ["title: 'x'", "isAdmin: true"], fill: "#e0e7ff", stroke: "#6366f1",
    });
    const parser = box({
      x: 300, y: 265, width: 180, height: 90,
      title: "body-parser", lines: ["JSON.parse"], fill: "#dbeafe", stroke: "#2563eb",
    });
    const pipe = box({
      x: 520, y: 230, width: 260, height: 160,
      title: "ValidationPipe", lines: ["schema.validate", "校验 + 转换"], fill: "#ede9fe", stroke: "#7c3aed",
    });
    const decide = box({
      x: 820, y: 265, width: 130, height: 90,
      title: "通过？", lines: ["issues"], fill: "#f1f5f9", stroke: "#475569",
    });
    const ok = box({
      x: 990, y: 160, width: 175, height: 100,
      title: "handler", lines: ["解析后的值"], fill: "#dcfce7", stroke: "#16a34a",
    });
    const bad = box({
      x: 990, y: 370, width: 175, height: 100,
      title: "400", lines: ["issue 列表"], fill: "#fee2e2", stroke: "#dc2626", titleColor: "#7f1d1d",
    });
    const stripped = box({
      x: 500, y: 440, width: 300, height: 90,
      title: "isAdmin 被剥掉", lines: ["z.object 默认行为"], fill: "#fef3c7", stroke: "#d97706",
    });
    const arrows = [
      arrow(264, 310, 296, 310),
      arrow(484, 310, 516, 310),
      arrow(784, 310, 816, 310),
      arrow(954, 290, 986, 220, { label: "是" }),
      arrow(954, 330, 986, 410, { label: "否" }),
      arrow(650, 436, 650, 394, { dashed: true }),
    ].join("");
    const foot = note(40, 600, "schema 是运行时对象；interface 编译后只剩空壳，拦不住任何字段。", { size: 15 });
    return json + parser + pipe + decide + ok + bad + stripped + arrows + foot;
  })(),
);

const exceptionFilter = svg(
  "异常从抛出到响应的路径",
  "各层异常汇入过滤器，发送前先检查响应头是否已经发出",
  W,
  H,
  (() => {
    const sources = [
      { y: 110, title: "Middleware", line: "只有全局过滤器接得住", fill: "#ede9fe", stroke: "#7c3aed" },
      { y: 270, title: "Guard / Pipe", line: "401 / 400", fill: "#dbeafe", stroke: "#2563eb" },
      { y: 430, title: "Handler", line: "TypeError / 500", fill: "#fef3c7", stroke: "#d97706" },
    ];
    const boxes = sources
      .map((item) => box({
        x: 40, y: item.y, width: 250, height: 100,
        title: item.title, lines: [item.line], fill: item.fill, stroke: item.stroke,
      }))
      .join("");
    const filter = box({
      x: 380, y: 240, width: 270, height: 180,
      title: "ExceptionFilter",
      lines: ["@Catch()", "status / code", "requestId"],
      fill: "#fef2f2", stroke: "#dc2626", titleColor: "#7f1d1d",
    });
    const body = box({
      x: 740, y: 150, width: 320, height: 200,
      title: "统一错误体",
      lines: ["statusCode / code", "message", "requestId", "timestamp / path"],
      fill: "#dcfce7", stroke: "#16a34a",
    });
    const sent = box({
      x: 740, y: 430, width: 320, height: 90,
      title: "isHeadersSent？", lines: ["已发出就 return"], fill: "#f1f5f9", stroke: "#475569",
    });
    const arrows = [
      arrow(294, 160, 376, 280, { dashed: true, label: "抛错" }),
      arrow(294, 320, 376, 320, { dashed: true, label: "抛错" }),
      arrow(294, 480, 376, 380, { dashed: true, label: "抛错" }),
      arrow(654, 300, 736, 250, { label: "组装" }),
      arrow(654, 360, 736, 470, { label: "先检查" }),
    ].join("");
    const foot = [
      note(40, 590, "4xx 记 warn，5xx 记 error 并带堆栈；堆栈和 SQL 只进日志，不进响应体。", { size: 15 }),
      note(40, 620, "5xx 的 message 覆盖成固定文案，客户端只拿到 requestId 去客服定位。", { size: 15 }),
    ].join("");
    return boxes + filter + body + sent + arrows + foot;
  })(),
);

export const chapter03Figures = [
  ["0301-1-adapter-layers.svg", adapterLayers],
  ["0302-1-middleware-position.svg", middlewarePosition],
  ["0303-1-interceptor-onion.svg", interceptorOnion],
  ["0304-1-pipe-transform.svg", pipeTransform],
  ["0305-1-validation-pipeline.svg", validationPipeline],
  ["0306-1-exception-filter.svg", exceptionFilter],
];
