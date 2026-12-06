# NestJS 12 学习记录写作规范

本文件是这套学习记录的写作与代码规范。目标：**覆盖从核心原理到企业级全栈交付的完整路径；每一节都能独立读懂、代码能跑、结论有官方文档依据。** 当前盘点为 5 部 / 24 章 / 274 节；章节数由学习台阶决定，可增可删，274 不是必须填满的指标。

> 叙事顺序、开头规则、术语数量、输出标记以根目录 `WRITING-RULES.md` 为唯一真源。本文件负责结构、代码与技术栈规范；两者冲突时，以 `WRITING-RULES.md` 为准。

结构由 `scripts/docs/nest/BOOK-OUTLINE.tsv`（11 列：部/标题/章/章名/节数/已写/来源/目标/验收/学时/导读）与 `scripts/docs/nest/chapters.tsv`（10 列：section / chapter / chapter_title / part / file / title / slug / domains / project / status）描述。根 `README.md`、每章 `README.md` 导读和每节页脚由 `scripts/docs/nest/build-structure.mjs` 生成，**不要手改这些生成物**。改结构时先改 tsv，再跑 `build-structure.mjs`，最后跑 `check-structure.mjs`。

目录形态：`01-入门篇/01-导学与CLI/01-什么是NestJS.md`，每章一个文件夹，文件夹里有 `README.md` 和按顺序编号的节。节号（如 `05.03`）定下后不再变化；旧参考目录节号与新节号的对应关系在 `scripts/docs/nest/MAPPING.tsv`。

## 1. 版本与技术栈（2026-12 基线）

| 组件 | 版本/选型 | 备注 |
| --- | --- | --- |
| NestJS | 12.6.x | 官方文档 v12；CLI 默认 ESM |
| Node.js | 22.18+ / 24.11+ / 26+ | 整套教程按 Prisma 8 与 Vite+ 的下限起步；Nest 核心本身可更低，`nest new` 需 v22.22.3+/v24.15+/v26+ |
| TypeScript | 6.0.x | 脚手架默认 `strict: true`；**暂不升 7.0**（`@nestjs/graphql` peer 仅 `^5.5 \|\| ^6`） |
| HTTP 适配器 | **NodeAdapter（`@nestjs/platform-node` 12.6.x）** | `NestFactory.create(AppModule, new NodeAdapter())`；支持 `(req, res, next)` 中间件，但不能用 `app.use()` 挂载整个第三方应用 |
| 包管理 | pnpm 11（示例项目） | 命令同时给 npm 等价写法 |
| Lint/Format | oxlint + Prettier | Nest 12 脚手架默认 |
| **数据库** | **PostgreSQL 17** | 主库统一 PostgreSQL，不再使用 MySQL |
| **ORM** | **Prisma 8（RC）+ Drizzle** | `prisma@8.0.0-rc.40` + `@prisma/orm-postgres@8.0.0-rc.28`（版本必须配套；8.0 仍未 GA）；Drizzle 用稳定版；不再引入 TypeORM、Sequelize、MikroORM、Mongoose |
| 缓存/队列 | Redis 8 + ioredis；RabbitMQ 4、Kafka 4、RocketMQ 5 | 章节内注明镜像 tag |
| 实时通信 | ws 8、socket.io 4 | |
| GraphQL | @nestjs/graphql 14.2.x + Apollo Server 5 | |
| 文档 | @nestjs/swagger 12.1.x（OpenAPI 3.1） | |
| 前端 | React 19 + Vite+ + shadcn/ui | `vite-plus` 1.9.x（`vp` CLI）；Vite 仍是底层构建工具；样式用 Tailwind CSS |
| 部署 | Docker 29 / Compose v2、Nginx、Kubernetes（tag 在章节内注明） | |
| **测试** | **本期不引入** | Nest 12 脚手架默认带 Vitest 4 + oxlint；本教程用 `--skip-tests` 显式跳过，并在 01.05 说明取舍。不写单测/e2e/压测专题 |

> 原则：**以官方最新文档为准**。本地已备好 v12 文档源文档（见 §5），写作前先查，不确定的 API 宁可标注版本差异也不要臆造。
>
> 版本口径只从本表取。`apps/nest_example/package.json` 统一到 Nest 12.6.x、Prisma `rc.40 + rc.28`。改动示例工程后要重新跑 `db:emit`、`typecheck`、`build`、启动与 `/api/health`，不能沿用上一次的结论。
>
> Prisma 8 用法速记：`contract.prisma` 首行 `// use prisma-8`；`prisma contract emit` 生成 `contract.json` 和 `contract.d.ts`；运行时 `postgres({ contract, url })`，模型访问 `db.orm.public.User`，链式 `.where/.select/.orderBy/.limit/.all/.create/.createAll/.updateAll/.deleteAll`；配置在根 `prisma.config.ts`（`definePrismaConfig` + `@prisma/orm-postgres/config`）。约定写法见 `apps/nest_example/`。

## 2. 叙事结构（按问题驱动讲，必读）

每章是一篇能一口气读下去的讲解，不是参考文档，也不是课程讲义。

读者可能几乎没写过后端，也可能编程基础很弱。判定标准只有一条：一个没接触过后端的人，顺着读完这一章，不需要停下来查资料。

- 几乎没写过代码的人，先看 01.01、01.05 补最短入口：程序怎么跑、一条命令在干什么、进程和端口。
- 从 02.01 起可以出现简单 TypeScript，但每一行新语法用一句话说明它在干什么。
- 不把整套教程改成 JavaScript 教程。

推荐节奏（可自然变化，不要求小标题整齐对齐）：

1. **真实入口**：先给一条能执行的命令、真实输出、可复现故障，或一个可核对的技术事实；只贴能说明问题的最小片段，不甩整页日志。没有可执行入口的纯概念节，用一个最小代码片段加输出让概念可见；不得用虚构人物、对话、时间线包装。
2. **一句白话结论**：先用一句话说清“这件事在干什么、没有它会卡在哪”。
3. **术语就地解释**：新术语第一次出现时用一两句话说明是什么、为什么需要、和相近概念的区别；每个 H2 最多引入 3 个新术语，不集中罗列词典。
4. **图或最小命令**：需要结构、流程、时序、关系时给一张图；否则给一个最小可运行命令，让你马上看到结果。
5. **边界与故障**：讲清最容易误解的地方、失败时先看什么、怎么回滚或恢复。
6. **能力收束**：用一两句话说明你现在能做什么，再自然过渡到下一节；不写“这一节要记住什么”“收束”“小结”这类固定标题，也不复述前文。

禁止出现这些教材式标题和句式：

- `本章目标`、`前置知识`、`练习`、`延伸阅读`、`小结`
- `学完你将`、`本章将`、`我们将会`
- `对应参考目录：第 N 章` 这类学案式抬头

文档出处放文末一行小字即可。

**术语要求**

- 关键术语第一次出现时，用一两句人话解释是什么、为什么需要、和相近概念的区别。
- 不提前集中罗列成词典；后续章节再出现时，一句话复述并指向首次解释的章节。
- 你会 JavaScript/TypeScript 与基础 HTTP，但不熟 Nest、ORM、后端分层架构和运维术语。任何专有名词都不能默认你已经会。
- 术语首现要有三件套：一句话定义、一个最小例子或请求链路位置、一个深入章节链接。
- 不允许用后出现的术语解释先出现的术语。
- `01.03` 的零件表只能作为附录或参考页，不承担第一次讲解；正文每个 H2 仍然最多 3 个新术语。
- `scripts/docs/nest/GLOSSARY.md` 是术语速查表，写作时可对口径，但**不要**把里面的条目搬成章节开头的术语清单。

**链接要求（链接不是解释）**

- 官方文档、博客等外链只能作为延伸阅读，**不许**用「详见官方文档」加裸链接代替正文解释。
- 必须先在正文用中文讲透概念：是什么、为什么、没有它行不行，再给链接。
- 每条链接前用一句话说明它补充什么、对应哪一节或哪个 API。
- 不要在文末堆一节链接清单；确需引用的原文，链接内联在讲它的句子后面。
- 正文没有讲清的内容不许只靠链接交付。

**语气**：第二人称“你”，像资深同事当面讲：直接、具体、有判断，短句为主；不写空洞过渡（“在本章中我们将……”），不堆网络梗，不端着、不卖萌。

**说人话（红线，压过任何 skill 的英文文档腔）**

- 先讲这件事在干什么，再给术语。
- 每个新概念讲三件事：它是什么、为什么需要、和最容易混的那个差在哪。
- 不要用一个英文名词解释另一个英文名词，也不要把文档原文搬过来当解释。
- 后面再遇到，用一句话复述，并写明第几章第一次讲过；不能只丢一个链接就把解释删掉。
- 写完自问：删掉这段，读者会不会不知道下一步怎么做，或为什么要这样做。会，就补；不会，就删。
- 要查资料才读得懂，就改到不用查。
- 禁止句式：`在本章中我们将`、`学完你将能够`、预告式过渡、空泛总结、`从本质上讲`。

**开头（红线）**

- 每节开头先给真实入口：一条可执行命令、真实输出、可复现故障，或可核对的技术事实。
- 紧接着给一句白话结论。
- 只贴能说明问题的最小片段，不甩整页日志。
- 纯概念节也要用最小代码或输出让概念可见；确实没有可执行入口时，用可核对的技术事实，并注明来源。
- 不写带人物、时间、对话的职场小剧场：不出现「周一早上」「上周」「联调那天下午」「在群里」「前台贴截图」「新同事说」「假设你接手」这类编出来的场景和人物。
- 不虚构同事姓名，不写群聊对白。
- 可以用「你」，但「你」后面跟的是一个具体技术动作（你写了、你调了、你看到），不是一段表演。

**结尾（红线）**

- 不写「想更深入的话，官方文档里有这几页可以接着看」，也不要在文末罗列官方文档清单。
- 换成「原文核对」「参考资料」这类名字同样不行。
- 本章该讲的必须在正文讲完，讲完就收尾，直接过渡到下一章。
- 确需引用官方原文时，把链接内联在讲那个概念的那句话里，说明它对应哪一句。
- 不写「详见」「想深入可看」这类把读者往外推的话。

**篇幅**

- 以 10–15 分钟能读完并动手为目标，通常 2–4 个 H2。
- 超过 5 个 H2 或 1500 字，先按 `zh-tutorial-writing` 的长篇闸门拆节或交计划，不靠加长解决。
- 字数不是验收指标，不设 2200–3200 字的硬指标。
- 每节必须有新信息，不重复解释同一个概念。
- 代码块数量由内容决定，代码行占比不超过 55%。
- 文风按 `zh-tech-writing` 的句子、语气、段落和 AI 腔清单执行。

**配图**

- 架构、流程、原理、协议、时序、关系、部署、生命周期、数据流、可靠性、可观测这类主题，必须有实际图片文件，不能只放 Mermaid 代码块。
- 找图按“官方文档 > 公开技术文章 > 真实截图 > 自绘 SVG > Mermaid 草图”的顺序，能直接拿来用就不要自己画。
- 外部图下载到 `assets/`，正文只引用本地文件，并在题注后保留来源链接。
- 图片平铺在 `assets/`，文件名是 `NNMM-K-slug.svg`，截图或外部图可用 `.png` / `.webp`。
- 节文件在章目录下，正文引用写 `![图 NN.MM-K 一句说明](../../assets/NNMM-K-slug.svg)`。
- Mermaid 只作草图或源文件，不能代替图片。
- 其他章节有图更好，不强制。
- **不要写「这张图在说什么」这类解读段**，图后直接进入正文。图不能替代文字解释。
- 题注格式统一为 `> **图 NN.MM-K** 一句说明`（NN.MM 是本节编号，K 从 1 连续，如 `图 03.01-1`）。
- 正文引用同一节插图时写「图 03.01-1」，跨节引用写「图 05.02-3」。
- `scripts/docs/nest/check-figures.mjs` 校验图片文件是否存在。

## 2.1 内容取舍与配图（必读）

参考目录用来确定讲什么、按什么顺序讲，不必刻意避开原文措辞：
- 先给真实入口，再给一句白话结论；需要类比时放在结论之后，最后落到代码与验证。
- 能直接用的段落、代码和图片可以直接参考或摘录，按本教程的讲解顺序重新组织即可。
- 明确指出参考目录里的过时写法（Nest 9/10/11、旧 ORM/class-validator/配置 API、无 ESM、旧的测试方式等），给出 Nest 12 的替代方案，这就是「去其糟粕」。
- 每节从一个可复现的具体问题切入，新概念在解决它的过程中就地解释；不要把定义堆在开头，也不要为了解释概念编故事。
- 代码示例放在真正需要的地方：讲清一个概念/一次操作/一个坑即可；不要为凑数贴代码，也不要整页堆砌。

**配图（按需）**

- 架构、流程、原理、协议、时序、关系、部署、生命周期、数据流、可靠性、可观测这类主题必须有实际图片文件；其他章节有图更好，不强制。
- 找图优先用官方文档、官方仓库和公开技术文章里的现成图，实在没有再自绘。
- Mermaid 只作草图/源文件，最终必须渲染成实际图片并嵌入正文。正文不能只放一个 Mermaid 代码块。
- 外部图下载到 `assets/`，正文只引用本地文件；题注后保留来源链接。
- 实际图片优先用 `.png` / `.webp` / `.svg`。每章至少有一张不是流程图的视觉材料。
- 文件名统一为 `assets/NNMM-K-slug.svg`，真实截图或外部图可用 `.png` / `.webp`；Mermaid 源文件放 `scripts/docs/nest/figures/source/NNMM-K-slug.mmd`，生成脚本放同目录。
- 正文嵌入格式：`![图 NN.MM-K 一句说明](../../assets/NNMM-K-slug.svg)`，图片下方保留 `> **图 NN.MM-K** 一句说明` 题注。
- 空间/形象类概念可用生成插图：存放 `assets/NNMM-K-slug.png`，命名如 `assets/0302-1-aop-order.png`；正文用 `![题注](../../assets/0302-1-aop-order.png)` 引用相对路径。
- 生成插图前先读 `agnes-image` skill（DSH 图像生成）；一次只生成必要的一张，控制成本。
- 每张图给一句题注即可（只是说明图是什么）；**不要写「这张图在说什么」这类解读段**，图后直接进入正文；图不能替代文字解释。
- 一张合格的图必须回答一个具体问题：结构、流向、层级、对比或排错路径；不能只是把几个名词装进方框。
- 连线不能穿过文字或元件；文字与边框至少留出空白；截图必须真实并打码；外部图保留来源链接。
- 如果为了教学必须把 Mermaid 留在正文，必须同时嵌入实际图片，且 Mermaid 代码块不算完成配图。

## 3. 代码规范

- **ESM**：相对导入必须带 `.js` 后缀（`import { AppService } from './app.service.js'`），tsconfig 为 `module: nodenext`。
- **入口**：Nest 12 脚手架使用 top-level await：
  ```ts
  import { NestFactory } from '@nestjs/core';
  import { NodeAdapter } from '@nestjs/platform-node';
  import { AppModule } from './app.module.js';

  const app = await NestFactory.create(AppModule, new NodeAdapter());
  await app.listen(process.env.PORT ?? 3000);
  ```
- **类型**：`strict` 下不写 `any`；接口返回值显式声明；禁止 `as` 掩盖类型错误（确需时注释原因）。
- **参数校验**：统一用 **zod 4 schema + Standard Schema**——规则写 `*.schema.ts`，控制器写 `@Body({ schema })` / `@Query({ schema })` / `@Param('id', { schema })`，全局注册 `StandardSchemaValidationPipe`，类型用 `z.infer`；Swagger 请求体靠 `@Body({ schema })` 自动生成，响应用 `@ApiOkResponse({ standardSchema })`。**不要再把 `class-validator` / `class-transformer` 当主写法**（`class-transformer` 2021-11 后未再发版），只在 03.09 保留一段历史说明。
- **Nest 惯用法**：构造器注入；`@Injectable()`；模块按业务拆分；全局 `StandardSchemaValidationPipe`（schema 默认剥掉未声明键，等价 `whitelist`）；异常统一走 `HttpException` 家族 + 全局过滤器。
- **数据库（Prisma 8）**：`prisma/contract.prisma` 是唯一 schema 真相；每改一次 contract 必须 `pnpm prisma contract emit` 并提交 `contract.json` 和 `contract.d.ts`；迁移用 `prisma migration plan` + `prisma db migrate`；禁止手写 SQL 迁移（教学演示除外）。查询统一经 `src/database/prisma.ts` 的客户端（`db.orm.public.X`），不要在各模块里散落连接。
- **数据库（Drizzle）**：`src/database/schema.ts` 是唯一 schema 真相；查询写 `db.select().from(...)`；迁移用 `drizzle-kit generate` + `drizzle-kit migrate`。Drizzle 章节单独讲，不把两套 ORM 混在同一个模块里。
- **配置**：`@nestjs/config` + `ConfigModule.forRoot({ isGlobal: true, validationSchema })`；不散落 `process.env`。
- **日志**：`Logger`/`nestjs-pino`；禁止 `console.log` 输出敏感信息。
- **安全**：示例必须展示 `helmet`、CORS 白名单、限流、输入校验；JWT secret 从配置注入，禁止硬编码。
- **验证方式（无测试）**：命令（`pnpm build`、`prisma contract emit`、`curl`、`docker compose`）、预期返回 JSON/日志、PostgreSQL 查询结果。章节中不要求、不展示 Vitest/Jest 单测。
- **版本固定**：命令与 `package.json` 片段写明确版本（如 `@nestjs/common@12.6.0` 或 `^12.6.0`）。

## 4. 内容质量红线

1. **内容以正确和讲清楚为准**：参考目录、官方文档和技术文章里的段落、代码、图片都可以参考或摘录；引用成段外部内容时注明来源。
2. **不得写"玩具 Demo"**：所有示例按生产可用标准（校验、错误处理、安全、日志、部署）展开。
3. **以官方文档为准**：涉及 API 签名、配置项、默认值时，先查 §5 本地文档；冲突时以最新 v12 文档为准，并说明旧版差异。
4. **可验证**：每章必须给出可执行的验证方式（命令 + 预期输出/返回码），不要求固定小节名；不能只贴代码。
5. **企业级视角**：每个技术点都要回答"生产环境怎么用/有什么坑"，避免只讲语法。
6. **本期不含测试内容**：不要写单元测试、e2e、压测章节或测试代码示例；"整体测试"相关章节按"部署与整体验收"写。
7. **禁止教材腔**：不得出现 `本章目标`、`前置知识`、`练习`、`延伸阅读`、`小结` 等小节标题，也不得使用“学完你将能够”“本章将带你”这类讲义句式；不要写学案式抬头。
8. **概念不能裸奔**：你没学过的概念/术语必须先解释再使用（TypeScript 装饰器/元数据/反射等概念给 TypeScript 官网链接；Nest 概念给官方 docs.nestjs.com 链接）；但解释放在真实入口之后、用到它的那一句就地展开，不要求先讲完概念才给场景。不得用未解释的名词（Reflector、元数据、装饰器、IoC、DTO、ORM、迁移……）直接开场；每个 H2 最多引入 3 个新术语，已经在前文章节解释过的概念，一句话复述并指向对应章节即可。

## 5. 本地资料与检索

- **官方文档（在线）**：<https://docs.nestjs.com/>。本地 `.cache/nest-refs/` 是可选缓存，不存在时不要假装查过，直接看官网。
- **参考目录**：只参考问题清单和章节顺序，不复制正文。手头没有合并版时，不引用原文。
- **awesome-nestjs**：<https://github.com/nestjs/awesome-nestjs>。
- **章节清单**：`scripts/docs/nest/BOOK-OUTLINE.tsv`（当前 24 章）与 `chapters.tsv`（当前 274 节，10 列，含 file 路径与状态）；映射关系见 `MAPPING.tsv`。增删章节后以 tsv 重新生成的结果为准，不要求保持 274。
- 检索示例：
  ```bash
  grep -ril "StandardSchemaValidationPipe" .cache/nest-refs/docs-site/content/ | head
  grep -rln "守卫\|Guard" .cache/nest-refs/docs-site/content/ | head
  ```
- 官方文档在线路径前缀：`https://docs.nestjs.com/`（页面路径即 docs-site 的 content 相对路径去掉 `.md`，如 `content/guards.md` → `https://docs.nestjs.com/guards`）。

## 6. 项目章节约定（与 example 保持一致）

- 参考项目：`apps/nest_example/`，主线为 **会议室预订系统**（ch12 后端 + ch19 前端）。后端用 Nest 12 + ESM + **PostgreSQL 17 + Prisma 8** + Redis 8 + JWT + Swagger + Docker Compose，入口适配器用 `NodeAdapter`。前端在 `apps/nest_example/meeting-booking-web/`，用 React 19 + Vite+ + shadcn/ui + TanStack Query。
- 统一命名：
  - 模块：`AuthModule`、`UsersModule`、`RoomsModule`、`BookingsModule`、`StatsModule`、`UploadsModule`、`CommonModule`。
  - 数据模型：`User`、`Room`、`Booking`（表名 `users`/`rooms`/`bookings`），Prisma contract 中使用 PascalCase 模型名 + `@@map`。
  - 角色：`Role.ADMIN` / `Role.USER`；预订状态：`PENDING/APPROVED/REJECTED/CANCELLED`。
  - API 前缀 `/api`，响应包装 `{ data, meta? }`，错误 `{ statusCode, message, error, requestId }`。
- 项目章节的每个代码片段都要能在 `apps/nest_example/` 找到对应文件；文件名与路径在正文中标注。
- `apps/nest_example/` 本期不包含测试代码与测试依赖。

## 7. Skill 方法论（写章节前先读并执行）

本教程的写作与代码审校以 `zh-tech-writing` 和 `zh-tutorial-writing` 为硬约束，下表是补充。类型只决定步骤怎么排，不决定能不能讲基础。说人话（§2）压过 skill 里的英文文档腔和「本章目标」句式。用户已批准按本规范重写，不要每章再停下来等大纲批准。

| Skill | 位置 | 在本教程中的用法 |
| --- | --- | --- |
| `zh-tech-writing` | `/Users/dailei/.codex/skills/magpie-skills/.skills/zh-tech-writing/SKILL.md` | 中文技术文档规范：句子、语气、段落、排版和 AI 腔清单；每篇交付前逐条对照。 |
| `zh-tutorial-writing` | `/Users/dailei/.codex/skills/zh-tutorial-writing/SKILL.md` | 教程结构、硬门槛、评分、失败路径和输出标记；每篇按 8 维标准打分，低于 32 分先改结构。 |
| `documentation-writer` | `~/.agents/skills/documentation-writer/SKILL.md` | 每章先定一种类型：Tutorial 跟着做成一件事；How-to 解决一个具体问题；Reference 是表，表里每个新词一句人话，再给最小例子；Explanation 讲为什么，文中仍要有最小例子。不论哪种，都先用真实入口，再就地解释新概念；不要先堆 2–5 段定义。 |
| `developer-tutorial` | `~/.agents/skills/developer-tutorial/SKILL.md` | 跟着做的章：概念阶梯（每步只引入一个新概念）→ 关键步骤给命令和预期结果，没跑过标「【预期输出】」→ 早期给完整文件，后面只给改动。能力写进正文，不要写成「本章目标」或「你现在能……」小节。 |
| `doc-coauthoring` | `~/.agents/skills/doc-coauthoring/SKILL.md` | 采用其「Reader Testing」思想：每批章节完成后，由没有上下文的审稿人模拟阅读并提问，找出盲点、歧义与假设；作者按反馈修补 |
| `nestjs-best-practices` | `~/.agents/skills/nestjs-best-practices/SKILL.md` | 代码审校 checklist：`arch-` / `di-` / `error-` / `security-` / `perf-` / `db-` / `api-` / `micro-` / `devops-` 前缀规则逐条对照（`test-` 分类本期暂缓）；"企业级落地要点"必须能对应到具体规则 |

### 7.1 每节必须包含的 tutorial 元素
- **能力入口**：先给真实入口（命令、输出、可复现故障或可核对事实），再用一句白话结论说清本节解决什么；术语在入口之后就地解释，每个 H2 最多 3 个。**不要**写成"本章目标"小节，也不要甩整页日志；只保留能说明问题的最小片段。
- **步骤化动手实现**：小标题用祈使句（"创建 Prisma contract 文件"），一个步骤只做一件事。
- **checkpoint**：每个关键阶段给出「命令 → 预期输出 → 不符时怎么办」；预期输出必须是真实跑过的结果，不写 "something like this"。
- **概念阶梯**：一次只引入一个新概念；后续步骤复用已学内容。
- **引导渐隐**：后续章节比前面章节给更少完整代码（完整文件 → 改动行 → 需求 + 预期输出）。
- **结尾**：确认能力 + 过渡到下一节。
- **解释闭环**：代码后写清"做了什么、为什么输出是这样、边界在哪"；全篇代码解释覆盖率不低于 75%。
- **段落限制**：段落中位数不超过 80 字，单段不超过 200 字（引用、表格、代码除外）。

### 7.2 NestJS 代码审校最小清单（写代码时逐条对照）
- `arch-feature-modules`：按业务模块组织（auth/users/rooms/bookings），不按技术层平铺。
- `di-prefer-constructor-injection`：构造器注入，不用属性注入/服务定位器。
- `error-use-exception-filters` + `error-throw-http-exceptions`：统一异常过滤器 + 语义化 HTTP 异常。
- `security-validate-all-input` + `security-use-guards`：zod schema 校验 + Guard 授权，JWT secret 走配置。
- `db-use-migrations` + `db-use-transactions`（Prisma 8：`migration plan` + `db migrate`，事务用 `db.transaction`）。
- `api-use-dto-serialization` + `api-use-interceptors`：响应包装与序列化，不直接泄漏实体。
- `perf-use-caching`：Redis 缓存要写失效与降级策略。
- `devops-use-config-module` + `devops-use-logging` + `devops-graceful-shutdown`：配置、结构化日志、优雅停机。

## 8. 交付与状态

- 只改自己负责的节文件；不要手改 `scripts/docs/nest/BOOK-OUTLINE.tsv`、`chapters.tsv`、`MAPPING.tsv`、根 `README.md`、章 `README.md` 等生成物。结构变化统一改 tsv，再跑脚本。
- 写完一批后在 `scripts/docs/nest/status.tsv` 追加一行：`part<TAB>章节范围<TAB>状态<TAB>作者<TAB>日期`。
- 若发现规范冲突或缺失依赖版本，先在章节"说明"里记录，不要臆造。

## 9. 结构变更流程（v7）

- 增删/重排章节：改 `_meta/BOOK-OUTLINE.tsv` 与 `_meta/chapters.tsv`（必要时写 `_meta/restructure.mjs` 的 SPEC 并 `--dry-run`），然后：
  1. `node _meta/build-structure.mjs`（重生成 README / 章导读 / 节页脚）
  2. `node _meta/check-structure.mjs`（0 错误才算过）
- 字数不是验收指标：validate 只兜底"信息量下限 800 汉字"与"按需必须有图"，不设上限、不设目标。
- 新增节命名：`NN.MM-节标题（无空格/斜杠）.md`，放在对应 `book/ch-NN-<章名>/` 下；节号两位数、发布后不变。
