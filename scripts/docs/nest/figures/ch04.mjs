import { arrow, box, note, pill, svg, text } from "./lib.mjs";

const W = 1200;
const H = 675;

const uploadPipeline = svg(
  "一次上传请求经过的五道关",
  "解析、限额、类型、落盘、内容检查，任何一道失败都有自己的状态码",
  W,
  H,
  (() => {
    const stages = [
      { x: 35, title: "multipart", line: "boundary 分段", fill: "#e0e7ff", stroke: "#6366f1" },
      { x: 225, title: "body parser", line: "不接这个类型", fill: "#dbeafe", stroke: "#2563eb" },
      { x: 415, title: "multer", line: "边读边解析", fill: "#ede9fe", stroke: "#7c3aed" },
      { x: 605, title: "限额与白名单", line: "limits / filter", fill: "#fef3c7", stroke: "#d97706" },
      { x: 795, title: "落盘 + 魔数", line: "diskStorage", fill: "#dcfce7", stroke: "#16a34a" },
      { x: 985, title: "201", line: "返回元数据", fill: "#dcfce7", stroke: "#16a34a" },
    ];
    const boxes = stages
      .map((s) => box({ x: s.x, y: 150, width: 175, height: 92, title: s.title, lines: [s.line], fill: s.fill, stroke: s.stroke }))
      .join("");
    const arrows = stages
      .slice(0, -1)
      .map((s, i) => arrow(s.x + 179, 196, stages[i + 1].x - 4, 196))
      .join("");
    const errors = [
      { x: 505, title: "413 / 400", line: "超过 limits", from: 502 },
      { x: 695, title: "415", line: "声明类型不在白名单", from: 692 },
      { x: 885, title: "415", line: "魔数与声明不符", from: 882 },
    ];
    const errBoxes = errors
      .map((e) => box({ x: e.x, y: 340, width: 190, height: 82, title: e.title, lines: [e.line], fill: "#fee2e2", stroke: "#dc2626", titleColor: "#7f1d1d" }))
      .join("");
    const errArrows = errors
      .map((e) => arrow(e.from, 246, e.x + 95, 336, { dashed: true }))
      .join("");
    const foot = [
      note(35, 500, "网关按整个请求体限一次，应用按单文件和 part 再限一次，两层都要有。", { size: 15 }),
      note(35, 532, "磁盘模式落盘后要自己读文件头；不读内容，声明的 MIME 只是客户端的一句话。", { size: 15 }),
      note(35, 564, "校验失败先删临时文件再抛错，否则 tmp 目录会攒下一堆半成品。", { size: 15 }),
    ].join("");
    return boxes + arrows + errBoxes + errArrows + foot;
  })(),
);

const interceptorPipe = svg(
  "文件先收下，管道才校验",
  "顺序固定：拦截器在前半段，管道在后；换存储只改变管道能拿到什么",
  W,
  H,
  (() => {
    const lane = (y, label, fill, storageLine, pipeLine, status, statusColor) => {
      const tag = pill(40, y + 26, 150, label, { fill, color: "#1e293b" });
      const items = [
        { x: 220, title: "请求", line: "multipart" },
        { x: 390, title: "FileInterceptor", line: "multer 收文件" },
        { x: 560, title: "存储结果", line: storageLine },
        { x: 730, title: "ParseFilePipe", line: pipeLine },
        { x: 900, title: "响应", line: status },
      ];
      const boxes = items
        .map((i) => box({ x: i.x, y, width: 160, height: 90, title: i.title, lines: [i.line], fill: "#f8fafc", stroke: "#475569" }))
        .join("");
      const arrows = items
        .slice(0, -1)
        .map((i, idx) => arrow(i.x + 164, y + 45, items[idx + 1].x - 4, y + 45))
        .join("");
      return tag + boxes + arrows;
    };
    const memory = lane(120, "memoryStorage", "#dcfce7", "file.buffer 存在", "能读魔数", "201", "#166534");
    const disk = lane(320, "diskStorage", "#fef3c7", "只有 file.path", "读不到 buffer", "422", "#991b1b");
    const foot = [
      note(40, 500, "memoryStorage 把字节留在内存，校验最严，但并发上传时内存按文件大小翻倍。", { size: 15 }),
      note(40, 532, "diskStorage 适合大文件，类型校验要自己读 path 的前 12 个字节，不能依赖 FileTypeValidator。", { size: 15 }),
      note(40, 564, "想两者兼得，就自定义 FileValidator，在 isValid 里按 path 读文件头。", { size: 15 }),
    ].join("");
    const divider = `<line x1="40" y1="290" x2="1160" y2="290" stroke="#cbd5e1" stroke-width="1.5" stroke-dasharray="6 6"/>`;
    return memory + disk + divider + foot;
  })(),
);

const chunkedUpload = svg(
  "四个接口，一条上传会话",
  "init 建会话，PUT 按索引幂等写片，status 查缺口，complete 合并",
  W,
  H,
  (() => {
    const client = box({ x: 120, y: 110, width: 220, height: 70, title: "客户端", lines: [], fill: "#e0e7ff", stroke: "#6366f1" });
    const server = box({ x: 820, y: 110, width: 220, height: 70, title: "服务端", lines: [], fill: "#dcfce7", stroke: "#16a34a" });
    const l1 = `<line x1="230" y1="185" x2="230" y2="600" stroke="#94a3b8" stroke-width="2" stroke-dasharray="6 6"/>`;
    const l2 = `<line x1="930" y1="185" x2="930" y2="600" stroke="#94a3b8" stroke-width="2" stroke-dasharray="6 6"/>`;
    const msgs = [
      { y: 220, label: "POST /init {name,size,chunkSize}", back: "{uploadId,totalChunks}" },
      { y: 310, label: "PUT /:id/parts/:index（裸字节）", back: "{received,total}" },
      { y: 400, label: "GET /:id", back: "{received:[], missing:[]}" },
      { y: 490, label: "POST /:id/complete", back: "{key,size,sha256}" },
    ];
    const body = msgs
      .map((m) => [
        arrow(234, m.y, 826, m.y, { label: m.label }),
        arrow(926, m.y + 34, 334, m.y + 34, { dashed: true, label: m.back }),
      ].join(""))
      .join("");
    const side = [
      box({ x: 250, y: 548, width: 320, height: 46, title: "索引就是幂等键", lines: [], fill: "#fef3c7", stroke: "#d97706" }),
      box({ x: 600, y: 548, width: 320, height: 46, title: "最后一片更短，用减法算", lines: [], fill: "#fee2e2", stroke: "#dc2626", titleColor: "#7f1d1d" }),
    ].join("");
    const foot = note(40, 640, "合并前确认没有缺片；合并后先算哈希再改名，临时名保证中断不会留下半个成品。", { size: 15 });
    return client + server + l1 + l2 + body + side + foot;
  })(),
);

const loggerPipeline = svg(
  "Nest Logger 的输出路径",
  "门面只收消息和字段，实现决定格式与流向，级别过滤在中间",
  W,
  H,
  (() => {
    const sources = [
      box({ x: 40, y: 140, width: 220, height: 86, title: "业务代码", lines: ["new Logger(ctx)"], fill: "#e0e7ff", stroke: "#6366f1" }),
      box({ x: 40, y: 260, width: 220, height: 86, title: "框架组件", lines: ["NestFactory / Filter"], fill: "#dbeafe", stroke: "#2563eb" }),
    ].join("");
    const facade = box({ x: 330, y: 180, width: 220, height: 130, title: "Logger 门面", lines: ["log / warn / error", "message + params"], fill: "#ede9fe", stroke: "#7c3aed" });
    const impl = box({ x: 610, y: 180, width: 220, height: 130, title: "LoggerService", lines: ["默认 ConsoleLogger", "可替换"], fill: "#f1f5f9", stroke: "#475569" });
    const filter = box({ x: 890, y: 180, width: 250, height: 130, title: "级别过滤 + 格式化", lines: ["fatal > error > warn", "> log > debug > verbose"], fill: "#fef3c7", stroke: "#d97706" });
    const out = [
      box({ x: 890, y: 372, width: 250, height: 76, title: "stdout", lines: ["log / warn / debug"], fill: "#dcfce7", stroke: "#16a34a" }),
      box({ x: 890, y: 512, width: 250, height: 76, title: "stderr", lines: ["error / fatal"], fill: "#fee2e2", stroke: "#dc2626", titleColor: "#7f1d1d" }),
    ].join("");
    const arrows = [
      arrow(264, 183, 326, 220, { label: "调用" }),
      arrow(264, 303, 326, 270, { label: "调用" }),
      arrow(554, 245, 606, 245),
      arrow(834, 245, 886, 245),
      arrow(1015, 314, 1015, 368, { label: "按级别" }),
      arrow(1015, 452, 1015, 508, { label: "错误" }),
    ].join("");
    const foot = [
      note(40, 500, "传级别数组时按最严重级别级联：传 ['log'] 会连 warn、error、fatal 一起打开。", { size: 15 }),
      note(40, 532, "JSON 模式下 colors 无效；给机器读的日志不要带颜色转义。", { size: 15 }),
    ].join("");
    return sources + facade + impl + filter + out + arrows + foot;
  })(),
);

const winstonPipeline = svg(
  "Winston 把日志拆成四段",
  "产生、过滤、格式化、投递；format 的顺序决定字段还在不在",
  W,
  H,
  (() => {
    const stages = [
      { x: 40, title: "产生", line: "info(msg, meta)" },
      { x: 300, title: "过滤", line: "level 阈值" },
      { x: 560, title: "格式化", line: "format.combine" },
      { x: 820, title: "投递", line: "transport" },
    ];
    const boxes = stages
      .map((s) => box({ x: s.x, y: 170, width: 200, height: 100, title: s.title, lines: [s.line], fill: "#e0e7ff", stroke: "#6366f1" }))
      .join("");
    const arrows = stages
      .slice(0, -1)
      .map((s, i) => arrow(s.x + 204, 220, stages[i + 1].x - 4, 220))
      .join("");
    const formats = [
      pill(560, 300, 110, "timestamp", { fill: "#ede9fe", color: "#4c1d95" }),
      pill(680, 300, 90, "errors", { fill: "#fef3c7", color: "#7c2d12" }),
      pill(780, 300, 70, "json", { fill: "#dcfce7", color: "#14532d" }),
    ].join("");
    const transports = [
      box({ x: 820, y: 380, width: 310, height: 60, title: "Console", lines: [], fill: "#f1f5f9", stroke: "#475569" }),
      box({ x: 820, y: 455, width: 310, height: 60, title: "File / DailyRotateFile", lines: [], fill: "#f1f5f9", stroke: "#475569" }),
      box({ x: 820, y: 530, width: 310, height: 60, title: "HTTP → Loki / OTLP", lines: [], fill: "#f1f5f9", stroke: "#475569" }),
    ].join("");
    const childBox = box({ x: 40, y: 380, width: 280, height: 100, title: "child({ requestId })", lines: ["派生带默认字段的 logger"], fill: "#dcfce7", stroke: "#16a34a" });
    const errBox = box({ x: 40, y: 510, width: 280, height: 90, title: "exceptionHandlers", lines: ["崩溃前尽力写一条"], fill: "#fee2e2", stroke: "#dc2626", titleColor: "#7f1d1d" });
    const foot = note(40, 640, "errors({stack:true}) 必须在 json() 之前，否则 Error 先被序列化成空对象，堆栈直接消失。", { size: 15 });
    return boxes + arrows + formats + transports + childBox + errBox + foot;
  })(),
);

const adapterSeam = svg(
  "适配器翻译的是参数形状",
  "Nest 的末尾字符串是 context，前面的对象才是结构化字段",
  W,
  H,
  (() => {
    const nest = box({
      x: 40, y: 190, width: 280, height: 150,
      title: "Nest Logger",
      lines: ["log(msg, ...params)", "末尾字符串 = context", "前面对象 = 字段"],
      fill: "#e0e7ff", stroke: "#6366f1",
    });
    const adapter = box({
      x: 410, y: 170, width: 300, height: 190,
      title: "WinstonLogger 适配器",
      lines: ["拆出 context", "展开 Error", "stack 转字符串", "合并 meta"],
      fill: "#ede9fe", stroke: "#7c3aed",
    });
    const winston = box({
      x: 800, y: 190, width: 340, height: 150,
      title: "Winston",
      lines: ["info(msg, meta)", "meta 摊平到根", "transport 决定去处"],
      fill: "#dcfce7", stroke: "#16a34a",
    });
    const out = box({
      x: 410, y: 420, width: 730, height: 100,
      title: "一条可检索的日志",
      lines: ["level / message / context / requestId / stack"],
      fill: "#f1f5f9", stroke: "#475569",
    });
    const arrows = [
      arrow(324, 265, 406, 265, { label: "原始参数" }),
      arrow(714, 265, 796, 265, { label: "翻译后" }),
      arrow(600, 364, 600, 416, { label: "写出" }),
    ].join("");
    const foot = [
      note(40, 570, "框架日志和业务日志共用同一个静态门面；useLogger 换的是门面背后的实现。", { size: 15 }),
      note(40, 602, "bufferLogs 让启动日志先排队，适配器装好后再一起 flush。", { size: 15 }),
    ].join("");
    return nest + adapter + winston + out + arrows + foot;
  })(),
);

export const chapter04Figures = [
  ["0401-1-upload-pipeline.svg", uploadPipeline],
  ["0402-1-interceptor-pipe-order.svg", interceptorPipe],
  ["0403-1-chunked-upload.svg", chunkedUpload],
  ["0404-1-logger-pipeline.svg", loggerPipeline],
  ["0405-1-winston-pipeline.svg", winstonPipeline],
  ["0406-1-adapter-seam.svg", adapterSeam],
];
