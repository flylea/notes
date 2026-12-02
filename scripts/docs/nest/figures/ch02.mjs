import { arrow, box, note, svg } from "./lib.mjs";

const width = 1200;
const height = 675;

const rows = [
  {
    token: ["PAYMENT_OPTIONS", "Symbol"],
    recipe: ["useValue", "现成对象，不实例化"],
    instance: ["冻结的配置对象", "全应用共用一份引用"],
    fill: "#e0e7ff",
  },
  {
    token: ["PAYMENT_CLIENT", "Symbol"],
    recipe: ["useFactory", "异步创建，可注入依赖"],
    instance: ["PaymentClient 实例", "启动时创建一次"],
    fill: "#ede9fe",
  },
  {
    token: ["Clock", "抽象类"],
    recipe: ["useExisting", "指向 SystemClock"],
    instance: ["SystemClock 实例", "只创建一次"],
    fill: "#dcfce7",
  },
  {
    token: ["PAYMENT_READER", "Symbol"],
    recipe: ["useExisting", "指向 PaymentsService"],
    instance: ["PaymentsService 实例", "别名不复制对象"],
    fill: "#fef3c7",
  },
];

const body = rows
  .map((row, index) => {
    const y = 158 + index * 96;
    return [
      box({
        x: 56,
        y,
        width: 282,
        height: 72,
        title: row.token[0],
        lines: [row.token[1]],
        fill: row.fill,
        stroke: "#6366f1",
      }),
      box({
        x: 438,
        y,
        width: 252,
        height: 72,
        title: row.recipe[0],
        lines: [row.recipe[1]],
        fill: "#f8fafc",
        stroke: "#475569",
        titleColor: "#0f172a",
      }),
      box({
        x: 790,
        y,
        width: 352,
        height: 72,
        title: row.instance[0],
        lines: [row.instance[1]],
        fill: "#f1f5f9",
        stroke: "#94a3b8",
        titleColor: "#334155",
      }),
      arrow(342, y + 36, 434, y + 36),
      arrow(694, y + 36, 786, y + 36),
    ].join("");
  })
  .join("");

const labels = [
  note(56, 136, "token（取件码）", { size: 16, color: "#334155" }),
  note(438, 136, "provider（配方）", { size: 16, color: "#334155" }),
  note(790, 136, "容器交付的实例", { size: 16, color: "#334155" }),
].join("");

const footer = [
  note(56, 566, "useClass 会在 token 下新建实例；useExisting 只加一个取件码，仍指向同一份实例。", {
    size: 15,
  }),
  note(56, 598, "异步工厂：Nest 等 Promise resolve 后再继续启动；工厂失败，应用直接起不来。", {
    size: 15,
  }),
  note(56, 630, "useValue 不注入依赖，也不复制对象；配置对象建议用 Object.freeze 冻住。", {
    size: 15,
  }),
].join("");

export const chapter02Figures = [
  [
    "0201-1-provider-map.svg",
    svg(
      "模块登记，容器创建，控制器消费",
      "模块只写登记表；对象由容器创建和缓存；控制器通过构造器拿到提供者",
      width,
      height,
      (() => {
        const moduleBox = box({
          x: 50,
          y: 160,
          width: 300,
          height: 270,
          title: "Module（登记表）",
          lines: ["controllers", "providers", "exports", "只登记，不创建"],
          fill: "#e0e7ff",
          stroke: "#6366f1",
        });
        const containerBox = box({
          x: 430,
          y: 190,
          width: 280,
          height: 210,
          title: "Container（容器）",
          lines: ["读模块元数据", "创建并缓存实例", "按构造器注入"],
          fill: "#ede9fe",
          stroke: "#7c3aed",
        });
        const controllerBox = box({
          x: 800,
          y: 118,
          width: 330,
          height: 108,
          title: "Controller（消费者）",
          lines: ["HTTP 入口", "构造器要 PaymentsService"],
          fill: "#dcfce7",
          stroke: "#16a34a",
        });
        const serviceBox = box({
          x: 800,
          y: 268,
          width: 330,
          height: 108,
          title: "PaymentsService（Provider）",
          lines: ["业务逻辑", "构造器要 PaymentClient"],
          fill: "#fef3c7",
          stroke: "#d97706",
        });
        const clientBox = box({
          x: 800,
          y: 418,
          width: 330,
          height: 108,
          title: "PaymentClient（Provider）",
          lines: ["支付客户端", "由 useFactory 创建"],
          fill: "#fef3c7",
          stroke: "#d97706",
        });
        const arrows = [
          arrow(350, 295, 426, 295, { label: "扫描" }),
          arrow(710, 255, 796, 175, { label: "注入" }),
          arrow(710, 310, 796, 320, { label: "创建" }),
          arrow(965, 226, 965, 264, { label: "调用" }),
          arrow(965, 376, 965, 414, { label: "依赖" }),
        ].join("");
        const notes = [
          note(50, 500, "Controller 默认在 controllers 里登记，不作为 Provider 注入给别人。", { size: 15 }),
          note(50, 532, "模块负责边界和登记；对象数量、作用域、创建时机由容器管。", { size: 15 }),
        ].join("");
        return moduleBox + containerBox + controllerBox + serviceBox + clientBox + arrows + notes;
      })(),
    ),
  ],
  [
    "0201-2-provider-recipes.svg",
    svg(
      "token 决定去哪里取，配方决定怎么造",
      "同一个 token 只认一种配方；消费者拿到的永远是右侧已经创建好的实例",
      width,
      height,
      labels + body + footer,
    ),
  ],
  [
    "0202-1-lifecycle-timeline.svg",
    svg(
      "启动从上往下，关闭从下往上",
      "初始化按模块距离根模块的深度，最深的先；关闭完全反过来，根模块先收到",
      width,
      height,
      (() => {
        const steps = [
          ["应用启动", "#e0e7ff"],
          ["onModuleInit()：被依赖者先", "#e0e7ff"],
          ["onApplicationBootstrap()：listen 前", "#e0e7ff"],
          ["开始监听，接收请求", "#dcfce7"],
          ["SIGTERM / SIGINT / app.close()", "#fef3c7"],
          ["onModuleDestroy()：根模块先", "#fef3c7"],
          ["beforeApplicationShutdown(signal)", "#fef3c7"],
          ["关闭 HTTP 连接", "#fef3c7"],
          ["onApplicationShutdown(signal)", "#fef3c7"],
        ];
        const startY = 126;
        const stepGap = 60;
        const nodes = steps
          .map(([label, fill], index) => {
            const y = startY + index * stepGap;
            const next = index < steps.length - 1 ? startY + (index + 1) * stepGap : null;
            return [
              box({
                x: 330,
                y,
                width: 540,
                height: 42,
                title: label,
                fill,
                stroke: fill === "#fef3c7" ? "#d97706" : "#6366f1",
                titleColor: "#1f2937",
              }),
              next === null ? "" : arrow(600, y + 42, 600, next - 2),
            ].join("");
          })
          .join("");
        const side = [
          note(150, 150, "启动阶段", { size: 16, color: "#334155" }),
          note(150, 390, "关闭阶段", { size: 16, color: "#334155" }),
          note(906, 196, "每个钩子都会被 await", { size: 14 }),
          note(906, 256, "同级模块之间不保证先后", { size: 14 }),
          note(906, 436, "必须调用 enableShutdownHooks()", { size: 14 }),
          note(906, 496, "先在途请求，再关连接", { size: 14 }),
        ].join("");
        return side + nodes;
      })(),
    ),
  ],
  [
    "0203-1-aop-pipeline.svg",
    svg(
      "一个请求穿过五类切面",
      "正常请求从上往下走；任何一层抛错，都会转到右侧的异常过滤器",
      width,
      height,
      (() => {
        const steps = [
          ["HTTP 请求", "#e0e7ff"],
          ["Middleware：请求 ID、CORS、压缩", "#e0e7ff"],
          ["Guard：登录、角色、租户", "#dbeafe"],
          ["Interceptor 前段：计时、缓存、审计", "#ede9fe"],
          ["Pipe：转换与校验参数", "#dcfce7"],
          ["Controller / Service：业务逻辑", "#dcfce7"],
          ["Interceptor 后段：改返回值、加响应头", "#ede9fe"],
          ["HTTP 响应", "#e0e7ff"],
        ];
        const nodes = steps
          .map(([label, fill], index) => {
            const y = 120 + index * 58;
            const next = index < steps.length - 1 ? 120 + (index + 1) * 58 : null;
            return [
              box({
                x: 240,
                y,
                width: 520,
                height: 44,
                title: label,
                fill,
                stroke: "#6366f1",
                titleColor: "#1f2937",
              }),
              next === null ? "" : arrow(500, y + 44, 500, next - 2),
            ].join("");
          })
          .join("");
        const filter = [
          box({
            x: 840,
            y: 320,
            width: 320,
            height: 118,
            title: "Exception Filter",
            lines: ["接住 Guard / Pipe / Handler 抛出的异常", "统一错误体、记录日志、上报"],
            fill: "#fee2e2",
            stroke: "#dc2626",
            titleColor: "#7f1d1d",
          }),
          arrow(764, 452, 836, 400, { dashed: true, label: "抛错" }),
          note(840, 286, "顺序固定，位置不能互换", { size: 14 }),
        ].join("");
        const footer = [
          note(240, 600, "正常：Middleware → Guard → Interceptor 前 → Pipe → Handler → Interceptor 后", {
            size: 14,
          }),
          note(240, 630, "路由没匹配：Interceptor 不跑，Exception Filter 仍会接住 404。", {
            size: 14,
          }),
        ].join("");
        return nodes + filter + footer;
      })(),
    ),
  ],
  [
    "0204-1-decorator-readers.svg",
    svg(
      "装饰器写便签，读取者才让它生效",
      "同一个 @Get 或 @Inject，被不同的读取者读走，变成路由、对象图或请求行为",
      width,
      height,
      (() => {
        const columns = [
          {
            x: 56,
            title: "源码里的装饰器",
            lines: ["@Controller", "@Injectable", "@Get / @Inject"],
            fill: "#e0e7ff",
          },
          {
            x: 356,
            title: "Reflect 元数据",
            lines: ["PATH_METADATA", "METHOD_METADATA", "design:paramtypes"],
            fill: "#ede9fe",
          },
          {
            x: 656,
            title: "启动时的读取者",
            lines: ["RouterExplorer", "DI 容器", "增强器扫描"],
            fill: "#dbeafe",
          },
          {
            x: 956,
            title: "运行结果",
            lines: ["路由表", "对象图", "Guard / Pipe / Filter"],
            fill: "#dcfce7",
          },
        ];
        const boxes = columns
          .map((column, index) => {
            const next = index < columns.length - 1 ? columns[index + 1].x : null;
            return [
              box({
                x: column.x,
                y: 220,
                width: 196,
                height: 168,
                title: column.title,
                lines: column.lines,
                fill: column.fill,
                stroke: "#6366f1",
              }),
              next === null ? "" : arrow(column.x + 196, 304, next - 4, 304, { label: "读取" }),
            ].join("");
          })
          .join("");
        const footer = [
          note(56, 470, "类定义阶段执行一次：装饰器只负责把信息写进去，不参与每次请求。", { size: 15 }),
          note(56, 502, "少一个读取者，装饰器不会报错，只会安静地不生效。", { size: 15 }),
          note(56, 534, "同一个装饰器可以被多个读取者使用；@Get 被路由读，@Inject 被容器读。", {
            size: 15,
          }),
        ].join("");
        return boxes + footer;
      })(),
    ),
  ],
];
