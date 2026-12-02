# 章节写作执行简报（重写批专用）

## 你的任务

把指定范围的**节**按可读性标准写作/重写（原地覆盖同一个 `.md` 文件），不改节号与文件名。

新标准一句话：**写成掘金小册那种「讲人话、一步一步、真跑一遍」的教程**，而不是参考文档或课程讲义。用户已明确否决之前「开头堆术语 + 密集深度」的写法。

> 叙事规则以根目录 `WRITING-RULES.md` 为唯一真源；本简报只保留执行步骤。两者冲突时，以 `WRITING-RULES.md` 为准。

## 开工前必读

1. `WRITING-RULES.md`（**叙事唯一真源，最高优先级**）与 `STYLE-GUIDE.md`（结构、代码、技术栈规范）。
2. `book/ch-01-导学与CLI/01.04-5种HTTP数据传输方式.md`（**只作术语解释和步骤节奏参考，不再作为开头范例**；开头按 `WRITING-RULES.md` 的真实入口写）。
3. `_meta/GLOSSARY.md`（术语口径速查，只用来自查口径，**不要**把术语表搬成章节开头的清单）。
4. `_meta/chapters.tsv`（10 列，`file` 列就是目标路径）与 `_meta/BOOK-OUTLINE.tsv`（每章目标与验收）。
5. 三个已安装 skill（写前读，按方法执行，但不要把它们的章节结构照搬成小标题）：
   - `~/.agents/skills/developer-tutorial/SKILL.md`：概念阶梯、checkpoint、引导渐隐。
   - `~/.agents/skills/doc-coauthoring/SKILL.md`：交稿前用"没上下文的读者"视角自查歧义。
   - `~/.agents/skills/nestjs-best-practices/SKILL.md`：Nest 规则清单；`test-*` 分类本期跳过。

## 写作步骤

1. 读 `chapters.tsv`，按节号找到 `book/ch-NN-*/NN.MM-*.md` 目标文件。
2. **先读现有章节**，保住里面的技术事实、代码片段、版本号、坑；重写的是叙述方式和顺序，不是把内容删光。
3. 读掘金小册对应章节（**只参考节奏、问题顺序和举例方式，禁止逐字复制**）：
   ```bash
   ls "/Users/dailei/Documents/nest-nuggets-booklet/合并版/205版-较新目录/" | grep 'HTTP\|上传\|日志'
   ```
   路径模板：`"/Users/dailei/Documents/nest-nuggets-booklet/Nest 通关秘籍  最新200章/NN. 标题.md"`（"秘籍" 和 "最新" 之间是**两个空格**）。
4. 查官方 v12 文档确认 API（技术准确性的唯一依据）：
   ```bash
   grep -ril "关键词" .cache/nest-refs/docs-site/content/ | head
   ```
5. 按 STYLE-GUIDE §2 重写整章，原地写入。

## 写作红线

- **真实入口优先（红线）**：每节开头先给一条能执行的命令、真实输出、可复现故障，或一个可核对的技术事实；紧接着一句白话结论。纯概念节用最小代码/输出让概念可见；没有可执行入口时，用有来源的技术事实。不得用虚构人物、对话、时间线或“假设你……”的故事包装。
- **真实入口与概念不冲突**：读者没学过的概念/术语，放在真实入口之后、用到它的那一句就地解释；每节最多 3 个新术语。不要先把定义堆在开头，也不要把术语表搬进正文。
- **链接不是解释**：官方文档等外链只能作为延伸阅读，不许用「详见官方文档」+裸链接代替正文解释。必须先把概念在正文用中文讲透，再给链接；每条链接前用一句话说明它补充什么、对应哪一节或哪个 API。
- **开头只留最小片段**：不要“背景与术语 2–4 段”的综述；不要甩整页报错/日志。只贴能说明问题的那几行，完整输出放到验证步骤。
- 新概念**第一次出现时就地解释**（一两句话：是什么、为什么、和相近概念的区别），随后立刻给最小例子或请求；不要集中罗列术语。
- 每一步是「是什么 → 怎么用 → 真跑一遍看结果」；命令、请求、返回结果贴真实内容，没跑过的标注「【示例，未验证】」。
- 禁止教材式小节与句式：`本章目标`、`前置知识`、`练习`、`延伸阅读`、`小结`、`学完你将`、`本章将` 等；禁止小册学案式抬头。
- 不要写「这张图在说什么」这类图解段；图后直接正文。
- 不逐字复制小册；小册过时写法（Nest 9/10/11、CommonJS、MySQL/TypeORM 主线）要指出并给 Nest 12 写法。
- 代码必须语法正确、可运行、imports 完整（ESM 相对导入带 `.js`）；不写伪代码。

## 参数校验口径（2026-11-22 决定）

统一用 **zod 4 schema + Standard Schema**，不要写 `class-validator` / `class-transformer` 的 DTO：

- 规则文件放 `*.schema.ts`，导出 `xxxSchema` 与 `z.infer` 出来的 `XxxInput` 类型；
- 控制器写 `@Body({ schema })` / `@Query({ schema })` / `@Param('id', { schema: z.uuid() })`；
- 全局注册 `StandardSchemaValidationPipe`（不再用 `ValidationPipe`）；
- Swagger 请求体靠 `@Body({ schema })` 自动生成；响应用 `@ApiOkResponse({ standardSchema })`；
- 分页参数用 `z.coerce.number().int()...default(...)`，handler 收到的是数字；
- 详细对照表见 `_meta/audit/STANDARD-SCHEMA-MIGRATION.md`。

## 技术栈（硬约束）

- NestJS **12.6.x** + Node 22/24/26 LTS + TypeScript 6.0.x strict + **ESM**（相对导入带 `.js`）+ pnpm 12。
- 数据库：**PostgreSQL 17**（不使用 MySQL）；ORM：**Prisma 8（RC）**，`prisma@8.0.0-rc.34` + `@prisma/orm-postgres@8.0.0-rc.24`（必须配对；8.0 仍未 GA）。
  - 版本矩阵已冻结并验证：`apps/nest_example/package.json` 使用 Nest `^12.6.0` + Prisma `rc.34` / `rc.24`，`db:emit`、`typecheck`、`build`、启动与 `/api/health` 均通过。
  - 契约 `prisma/contract.prisma` 首行 `// use prisma-8`；`pnpm prisma contract emit` 生成 `contract.json`/`contract.d.ts`。
  - 运行时 `postgres({ contract, url })`，`db.orm.public.User`，链式 `.where/.select/.orderBy/.limit/.all/.create/.createAll/.updateAll/.deleteAll`；事务 `db.transaction`。
  - 配置根 `prisma.config.ts`（`definePrismaConfig` + `@prisma/orm-postgres/config`）。
- Redis 8 + ioredis；RabbitMQ 4 / Kafka 4 / RocketMQ。
- **本期不写测试内容**：不展开 Vitest/Jest/单测/e2e/压测；验证用命令、curl、构建结果、SQL。
- `main.ts` 用 top-level await bootstrap；命令与依赖版本写明确。
- 参考实现：`apps/nest_example/`（会议室预订系统，PG17 + Prisma 8），代码命名与之保持一致。

## 内容约束

- 只改分配给你的节文件；**不要**修改 `WRITING-RULES.md`、`STYLE-GUIDE.md`、`WRITER-BRIEF.md`、`GLOSSARY.md`、`BOOK-OUTLINE.tsv`、`chapters.tsv`、`MAPPING.tsv`、`README.md`、`_chapter.md`、`example/` 或其他章节；不 commit、不 git 操作；不在仓库根跑安装/构建。
- `book/ch-01-导学与CLI/01.04-5种HTTP数据传输方式.md` 已完成，不要再改它；它只作术语解释和步骤节奏参考，不是开头范例。
- 篇幅由内容决定，不凑字数；概念章约 1500–2500 汉字，实操章约 2000–3500 汉字。
- 需要配图的主题（架构/流程/原理/协议/时序/关系/部署/生命周期/数据流/可靠性/可观测）必须交实际图片文件：`assets/ch-NN/NNMM-K-slug.svg` 或 `.png`，正文用 `![...]` 嵌入。Mermaid 只作草图/源文件，正文不能只放 Mermaid 代码块；每章至少有一张不是流程图的视觉材料。
- 环境里没有运行 PostgreSQL/Redis/Prisma CLI/Docker 时，命令输出可引用文档/标准行为，但必须标注「【示例，未验证】」，不能把没跑的结果写成「【实测】」。

## 自检门禁（交稿前必须跑，全部 exit 0）

```bash
node _meta/validate-chapters.mjs <start> <end>   # 教材腔 0；信息量不足/按需缺图为 0
node _meta/qa-report.mjs <start> <end>            # 教材腔列全 0
node _meta/check-originality.mjs <start> <end>    # 高风险 0、警告 0
node _meta/check-structure.mjs                    # 只读，确认没有破坏结构
```

## 交付

最终消息报告：写入文件清单、每章汉字/代码块/配图、参考的小册章与官方文档页、标了「【示例，未验证】」或仍存疑的内容。

## 覆盖度与措辞纪律（2026-11-21 增补）

- **覆盖度双基线**：①官方 docs 183 页对位；②生态工具反查（清单见 `_meta/audit/ECOSYSTEM-SWEEP.md`，19 类 ≈150 关键词）。只做 ① 会把「框架 API 讲全」误判成「生产工具链讲全」。
- **「全面」措辞纪律**：两条基线都跑完、且清单当季更新过，才能说「覆盖度已核对」；否则只能说「官方文档覆盖已核对」。
- **工具清单维护**：新增/替换工具时先改 ECOSYSTEM-SWEEP 关键词表，再改 `chapters.tsv`，避免规划与扫描口径分叉。

## 测试口径（2026-11-21 决定）

- **不写测试/压测章节**（用户决定）。正文不展示 Vitest/Jest/Supertest/k6 代码，也不把「测试」列为验收项。
- 但**必须交代存在**：脚手架默认带 `*.spec.ts` 与 `vitest` 脚本；001/003 说明 `--skip-tests` 的作用与「去掉即有骨架」即可，不展开。
- 读者若被团队要求覆盖率，指向官方 `fundamentals/testing` 页，不自行发明写法。
