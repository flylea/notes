import { arrow, box, note, svg, text } from "./lib.mjs";

const W = 1200;
const H = 675;

const contextFigure = svg(
  "三种入口，收敛成一张现场单",
  "切面只认 ExecutionContext；传输层差异被 switchTo 视图收窄",
  W,
  H,
  (() => {
    const entries = [
      { y: 140, title: "HTTP 控制器", lines: ["GET /bookings", "req / res / next"], fill: "#e0e7ff" },
      { y: 300, title: "WebSocket 网关", lines: ["bookings:list", "client / data"], fill: "#dcfce7" },
      { y: 460, title: "微服务处理器", lines: ["cmd: bookings.list", "data / context"], fill: "#fef3c7" },
    ];
    const views = [
      { y: 140, title: "switchToHttp()", lines: ["getRequest()", "getResponse()"], fill: "#eef2ff" },
      { y: 300, title: "switchToWs()", lines: ["getClient()", "getData()"], fill: "#ecfdf5" },
      { y: 460, title: "switchToRpc()", lines: ["getData()", "getContext()"], fill: "#fffbeb" },
    ];
    const left = entries
      .map((item) => box({ x: 40, y: item.y, width: 230, height: 104, title: item.title, lines: item.lines, fill: item.fill, stroke: "#6366f1" }))
      .join("");
    const middle = box({
      x: 330,
      y: 250,
      width: 230,
      height: 200,
      title: "ExecutionContext",
      lines: ["getType()", "getClass()", "getHandler()", "getArgs()"],
      fill: "#ede9fe",
      stroke: "#7c3aed",
    });
    const right = views
      .map((item) => box({ x: 640, y: item.y, width: 230, height: 104, title: item.title, lines: item.lines, fill: item.fill, stroke: "#0f766e" }))
      .join("");
    const target = box({
      x: 940,
      y: 250,
      width: 220,
      height: 200,
      title: "ResolvedContext",
      lines: ["transport", "controller.handler", "requestId"],
      fill: "#f1f5f9",
      stroke: "#475569",
    });
    const arrows = [
      arrow(274, 192, 326, 270, { label: "统一" }),
      arrow(274, 352, 326, 350),
      arrow(274, 512, 326, 430, { label: "统一" }),
      arrow(564, 350, 636, 192, { label: "视图" }),
      arrow(564, 350, 636, 352, { label: "视图" }),
      arrow(564, 350, 636, 512, { label: "视图" }),
      arrow(874, 350, 936, 350, { label: "归一化" }),
    ].join("");
    const footer = [
      note(40, 610, "switchToHttp() 只做类型断言，不检查运行时类型；字段不存在时，要到访问那一刻才报错。", { size: 15 }),
      note(40, 640, "取值集中在一个 resolveContext 文件里，Guard / Interceptor / Filter 只消费结果。", { size: 15 }),
    ].join("");
    return left + middle + right + target + arrows + footer;
  })(),
);

const decoratorFigure = svg(
  "工厂只跑一次，取值函数每请求跑",
  "@CurrentUser() 在模块加载时登记，在请求到达时读取",
  W,
  H,
  (() => {
    const start = [
      ["@CurrentUser()", "#e0e7ff", 40],
      ["createParamDecorator", "#ede9fe", 270],
      ["返回取值函数", "#dbeafe", 500],
      ["写入参数元数据", "#dcfce7", 730],
    ];
    const top = start
      .map(([label, fill, x], index) => {
        const next = index < start.length - 1 ? start[index + 1][2] : null;
        return [
          box({ x, y: 160, width: 180, height: 96, title: label === "createParamDecorator" ? "createParam" : label, lines: label === "createParamDecorator" ? ["Decorator(factory)"] : index === 0 ? ["类定义阶段"] : [], fill, stroke: "#6366f1" }),
          next === null ? "" : arrow(x + 184, 208, next - 6, 208),
        ].join("");
      })
      .join("");
    const steps = [
      ["路由匹配", "#f1f5f9", 90],
      ["调用取值函数", "#dbeafe", 320],
      ["Pipe 校验", "#dcfce7", 550],
      ["handler 拿到参数", "#fef3c7", 780],
    ];
    const bottom = steps
      .map(([label, fill, x], index) => {
        const next = index < steps.length - 1 ? steps[index + 1][2] : null;
        return [
          box({ x, y: 400, width: 200, height: 88, title: label, lines: index === 0 ? ["每次请求"] : [], fill, stroke: "#0f766e" }),
          next === null ? "" : arrow(x + 204, 444, next - 6, 444),
        ].join("");
      })
      .join("");
    const link = [
      arrow(590, 262, 420, 394, { dashed: true, label: "请求时调用" }),
      note(40, 118, "模块加载时，只执行一次", { size: 17, color: "#334155" }),
      note(40, 358, "每次请求，重新取一次值", { size: 17, color: "#334155" }),
      note(40, 560, "工厂里 this 不指向实例，容器也还没建好；需要依赖的逻辑放到 Guard 或 Interceptor。", { size: 15 }),
    ].join("");
    return top + bottom + link;
  })(),
);

const reflectorFigure = svg(
  "读哪个目标，决定谁能覆盖谁",
  "方法级优先、类级兜底；合并和覆盖是两种语义",
  W,
  H,
  (() => {
    const left = [
      box({ x: 40, y: 140, width: 250, height: 100, title: "@Roles(['ADMIN'])", lines: ["方法 handler"], fill: "#e0e7ff", stroke: "#6366f1" }),
      box({ x: 40, y: 400, width: 250, height: 100, title: "@Roles(['USER'])", lines: ["类 controller"], fill: "#dcfce7", stroke: "#16a34a" }),
    ].join("");
    const mid = box({
      x: 360,
      y: 220,
      width: 250,
      height: 210,
      title: "Reflector",
      lines: ["get()", "getAll()", "getAllAndOverride()", "getAllAndMerge()"],
      fill: "#ede9fe",
      stroke: "#7c3aed",
    });
    const rows = [
      ["get(handler)", "只看一个目标", "#f1f5f9", 140],
      ["Override", "方法有值就盖类", "#dbeafe", 280],
      ["Merge", "数组拼接 / 浅合并", "#fef3c7", 420],
    ];
    const right = rows
      .map(([title, line, fill, y]) => box({ x: 700, y, width: 240, height: 88, title, lines: [line], fill, stroke: "#475569" }))
      .join("");
    const decision = box({
      x: 980,
      y: 255,
      width: 180,
      height: 150,
      title: "Guard 决策",
      lines: ["先读 Public", "再读 Roles", "空数组也算已定义"],
      fill: "#fee2e2",
      stroke: "#dc2626",
      titleColor: "#7f1d1d",
    });
    const arrows = [
      arrow(294, 190, 356, 260, { label: "handler" }),
      arrow(294, 450, 356, 390, { label: "class" }),
      arrow(614, 300, 696, 184, { label: "单值" }),
      arrow(614, 320, 696, 324, { label: "覆盖" }),
      arrow(614, 350, 696, 464, { label: "合并" }),
      arrow(944, 330, 976, 330, { label: "判定" }),
    ].join("");
    const footer = note(40, 590, "顺序写反会静默改变语义：先类后方法，方法上的限制就永远盖不住类。", { size: 15 });
    return left + mid + right + decision + arrows + footer;
  })(),
);

const circularFigure = svg(
  "同一个环，三层报错",
  "先看错误发生在哪一层，再选修法；forwardRef 只解决 Nest 解析",
  W,
  H,
  (() => {
    const layers = [
      {
        y: 130,
        title: "第一层：看不见",
        error: "can't resolve dependencies",
        fix: "补 imports / exports",
        fill: "#e0e7ff",
        stroke: "#6366f1",
      },
      {
        y: 280,
        title: "第二层：模块图有环",
        error: "cannot create the module instance",
        fix: "两侧 imports 包 forwardRef",
        fill: "#ede9fe",
        stroke: "#7c3aed",
      },
      {
        y: 430,
        sub: "Nest 启动之前",
        title: "第三层：ESM 先求值",
        error: "Cannot access before initialization",
        fix: "import type + 注入令牌",
        fill: "#fee2e2",
        stroke: "#dc2626",
      },
    ];
    const body = layers
      .map((layer, index) => {
        const next = index < layers.length - 1 ? layers[index + 1].y : null;
        return [
          box({ x: 60, y: layer.y, width: 280, height: 108, title: layer.title, lines: [layer.sub ?? "Nest 启动期"], fill: layer.fill, stroke: layer.stroke }),
          box({ x: 430, y: layer.y, width: 360, height: 108, title: "报错", lines: [layer.error], fill: "#f8fafc", stroke: "#94a3b8", titleColor: "#334155" }),
          box({ x: 880, y: layer.y, width: 270, height: 108, title: "修法", lines: [layer.fix], fill: "#dcfce7", stroke: "#16a34a" }),
          arrow(344, layer.y + 54, 426, layer.y + 54),
          arrow(794, layer.y + 54, 876, layer.y + 54, { label: "处理" }),
          next === null ? "" : arrow(200, layer.y + 108, 200, next - 8, { label: "继续" }),
        ].join("");
      })
      .join("");
    const footer = [
      note(60, 590, "错误越靠下，发生得越早：ESM 求值在 Nest 容器启动之前。", { size: 15 }),
      note(60, 620, "先按错误文本分层，再决定是补可见性、延迟解析，还是拆设计。", { size: 15 }),
    ].join("");
    return body + footer;
  })(),
);

const dynamicFigure = svg(
  "静态模块固定，动态模块按注册参数生成",
  "register 生成模块定义；forRootAsync 等工厂返回后再建模块",
  W,
  H,
  (() => {
    const top = [
      box({ x: 60, y: 130, width: 300, height: 110, title: "imports: [Module]", lines: ["固定模块节点", "配置写在类里"], fill: "#f1f5f9", stroke: "#64748b" }),
      box({ x: 60, y: 280, width: 300, height: 130, title: "imports: [register]", lines: ["每次调用生成定义", "module 指回类本身"], fill: "#e0e7ff", stroke: "#6366f1" }),
      box({ x: 470, y: 130, width: 280, height: 110, title: "一个模块实例", lines: ["状态共享", "无法按消费方配置"], fill: "#f8fafc", stroke: "#94a3b8" }),
      box({ x: 470, y: 270, width: 280, height: 150, title: "独立模块节点", lines: ["MODULE_OPTIONS_TOKEN", "每个消费方一份配置"], fill: "#dcfce7", stroke: "#16a34a" }),
    ].join("");
    const arrows = [
      arrow(364, 185, 466, 185, { label: "类名" }),
      arrow(364, 345, 466, 345, { label: "注册" }),
      note(60, 100, "静态注册", { size: 16, color: "#334155" }),
      note(60, 264, "动态注册", { size: 16, color: "#334155" }),
    ].join("");
    const steps = [
      ["ConfigModule", "#e0e7ff", 60],
      ["useFactory(config)", "#ede9fe", 300],
      ["MODULE_OPTIONS_TOKEN", "#dbeafe", 560],
      ["IdempotencyService", "#dcfce7", 850],
    ];
    const bottom = steps
      .map(([label, fill, x], index) => {
        const next = index < steps.length - 1 ? steps[index + 1][2] : null;
        return [
          box({ x, y: 500, width: 220, height: 86, title: label === "MODULE_OPTIONS_TOKEN" ? "Options Token" : label, lines: label === "MODULE_OPTIONS_TOKEN" ? ["MODULE_OPTIONS_TOKEN"] : index === 0 ? ["启动阶段"] : [], fill, stroke: "#0f766e" }),
          next === null ? "" : arrow(x + 224, 543, next - 6, 543),
        ].join("");
      })
      .join("");
    const footer = note(60, 640, "工厂只在启动时执行一次；配置项改了要重启，运行中不会重新求值。", { size: 15 });
    return top + arrows + bottom + footer;
  })(),
);

const pipelineFigure = svg(
  "启动时装配一次，请求时逐层短路",
  "任何一层抛错都转向异常过滤器；未被守卫放行的请求不会进入拦截器和管道",
  W,
  H,
  (() => {
    const startup = [
      ["扫描模块", 80],
      ["实例化 Provider", 304],
      ["登记路由", 528],
      ["绑定增强器", 752],
    ];
    const top = startup
      .map(([label, x], index) => {
        const next = index < startup.length - 1 ? startup[index + 1][1] : null;
        return [
          box({ x, y: 120, width: 200, height: 76, title: label, fill: "#e0e7ff", stroke: "#6366f1" }),
          next === null ? "" : arrow(x + 204, 158, next - 6, 158),
        ].join("");
      })
      .join("");
    const request = [
      ["中间件", "#e0e7ff"],
      ["守卫", "#dbeafe"],
      ["拦截器前", "#ede9fe"],
      ["管道", "#dcfce7"],
      ["处理器", "#dcfce7"],
      ["拦截器后", "#ede9fe"],
      ["响应", "#e0e7ff"],
    ];
    const bottom = request
      .map(([label, fill], index) => {
        const x = 56 + index * 158;
        const next = index < request.length - 1 ? x + 158 : null;
        return [
          box({ x, y: 330, width: 140, height: 64, title: label, fill, stroke: "#0f766e", titleColor: "#134e4a" }),
          next === null ? "" : arrow(x + 144, 362, next - 6, 362),
        ].join("");
      })
      .join("");
    const filter = [
      box({ x: 760, y: 470, width: 340, height: 106, title: "ExceptionFilter", lines: ["接住 400 / 403 / 500", "统一错误体"], fill: "#fee2e2", stroke: "#dc2626", titleColor: "#7f1d1d" }),
      arrow(600, 398, 756, 496, { dashed: true, label: "抛错" }),
      note(56, 110, "启动时，只做一次", { size: 16, color: "#334155" }),
      note(56, 310, "请求时，逐层经过", { size: 16, color: "#334155" }),
      note(56, 650, "守卫拒绝时，拦截器前 / 管道 / 处理器都不执行；404 只经过全局过滤器。", { size: 15 }),
    ].join("");
    return top + bottom + filter;
  })(),
);

const dataFigure = svg(
  "一次请求，数据换几次形状",
  "每一层只暴露下一层需要的样子",
  W,
  H,
  (() => {
    const nodes = [
      ["JSON", "客户端", "#e0e7ff"],
      ["DTO", "校验后", "#dbeafe"],
      ["Service", "业务参数", "#ede9fe"],
      ["Repository", "查询条件", "#fef3c7"],
      ["Row", "表记录", "#fce7f3"],
      ["VO", "裁剪结果", "#dcfce7"],
      ["JSON", "响应", "#e0e7ff"],
    ];
    const y = 270;
    const width = 140;
    const gap = 15;
    const body = nodes
      .map(([title, line, fill], index) => {
        const x = 45 + index * (width + gap);
        return [
          box({ x, y, width, height: 110, title, lines: [line], fill, stroke: "#6366f1" }),
          index === nodes.length - 1 ? "" : arrow(x + width + 1, y + 55, x + width + gap - 3, y + 55),
        ].join("");
      })
      .join("");
    const notes = [
      note(45, 160, "进：网络字节 → 请求体 → DTO", { size: 17, color: "#334155" }),
      note(45, 430, "出：数据库行 → 裁剪 → 响应 JSON", { size: 17, color: "#334155" }),
      note(45, 500, "Controller 只做取参和编排；Service 不认识 HTTP；Repository 只管怎么取。", { size: 15 }),
      note(45, 532, "DTO 用 class，运行时类型还在，校验管道才找得到规则；interface 会被擦除。", { size: 15 }),
    ].join("");
    return body + notes;
  })(),
);

export const chapter02ExtraFigures = [
  ["0205-1-context-normalize.svg", contextFigure],
  ["0206-1-decorator-timeline.svg", decoratorFigure],
  ["0207-1-reflector-priority.svg", reflectorFigure],
  ["0208-1-circular-layers.svg", circularFigure],
  ["0209-1-dynamic-module.svg", dynamicFigure],
  ["0210-1-request-pipeline.svg", pipelineFigure],
  ["0210-2-data-shapes.svg", dataFigure],
];
