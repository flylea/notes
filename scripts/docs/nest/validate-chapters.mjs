#!/usr/bin/env node
/**
 * 章节质量门禁。
 *
 * 默认是报告模式：只统计、不失败，便于返工期间看进度。
 * `--strict` 才按成书标准失败；批次收口时必须跑 strict。
 *
 * 用法：
 *   node scripts/docs/nest/validate-chapters.mjs            # 报告模式
 *   node scripts/docs/nest/validate-chapters.mjs --strict   # 严格门禁
 *   node scripts/docs/nest/validate-chapters.mjs 5.01 5.03  # 只检查指定节
 *   node scripts/docs/nest/validate-chapters.mjs --json
 */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../docs/nest');
const tsvPath = path.join(here, 'chapters.tsv');
const EXPECT_SECTIONS = 264;

const MIN_HAN = 2200;
const MAX_HAN = 3200;
const MIN_BLOCKS = 8;
const MAX_BLOCKS = 16;
const MAX_CODE_RATIO = 0.55;
const MIN_H2 = 5;
const MAX_H2 = 8;
const MAX_JARGON = 60;
const MAX_LONG_SENTENCES = 2;
const MAX_DASHES = 2;
const MAX_BOLD = 6;

const FIGURE_DOMAINS = [
  '架构',
  '原理',
  '流程',
  '协议',
  '时序',
  '关系',
  '部署',
  '生命周期',
  '数据流',
  '可靠性',
  '可观测',
];

const FORBIDDEN = [
  { label: '本章目标', pattern: /^##\s*本章目标/m },
  { label: '前置知识', pattern: /^##\s*前置知识/m },
  { label: '练习小节', pattern: /^##\s*练习/m },
  { label: '延伸阅读', pattern: /^##\s*延伸阅读/m },
  { label: '小结小节', pattern: /^##\s*小结/m },
  { label: '本章小结', pattern: /^##\s*本章小结/m },
  { label: '教材句式', pattern: /学完你将|你将会学到|在本章中|本章将(带|会)|读者将|本教程(会|将)带/ },
  { label: '配图解读段', pattern: /这张图在(?:说什么|讲什么|说明什么)/ },
  { label: '无法判断真假', pattern: /实际运行|示例输出|输出如下|以下输出/ },
];

const FAKE_OPENING =
  /^(凌晨|周一早上|上周|联调那天|发布后十分钟|新同事|负责人说|假设你|想象你|前台贴)/;

const ANALOGY = /像|好比|可以想成|相当于|打个比方|类比|类似/;

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const strictMode = args.includes('--strict');
const allMode = args.includes('--all');
const rangeArgs = args.filter((arg) => /^\d+\.\d+$/.test(arg));

const stripCode = (md) => md.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
const countHan = (md) => (stripCode(md).match(/[\u4e00-\u9fff]/g) ?? []).length;

const rows = readFileSync(tsvPath, 'utf8')
  .split('\n')
  .filter((line) => line.trim().length > 0)
  .slice(1)
  .map((line) => {
    const [section, chapter, chapterTitle, part, file, title, slug, domains, project, status] =
      line.split('\t');
    return { section, chapter, chapterTitle, part, file, title, slug, domains, project, status };
  });

if (rows.length !== EXPECT_SECTIONS) {
  console.error(`❌ chapters.tsv 应为 ${EXPECT_SECTIONS} 节，实际 ${rows.length}`);
  process.exit(1);
}

const selected = rangeArgs.length
  ? rows.filter((row) => {
      const n = Number(row.section);
      return n >= Math.min(...rangeArgs.map(Number)) && n <= Math.max(...rangeArgs.map(Number));
    })
  : rows;

const report = {
  total: selected.length,
  written: 0,
  pending: [],
  missing: [],
  failures: [],
  chapters: [],
};

for (const row of selected) {
  const filePath = path.join(root, row.file);
  const exists = existsSync(filePath);
  if (row.status !== '已写' || !exists) {
    if (row.status === '已写' && !exists) report.missing.push({ section: row.section, file: row.file });
    else report.pending.push({ section: row.section });
    if (allMode) report.missing.push({ section: row.section, file: row.file });
    continue;
  }

  report.written += 1;
  const md = readFileSync(filePath, 'utf8');
  const withoutCode = stripCode(md);
  const han = countHan(md);
  const blocks = (md.match(/^```/gm) ?? []).length / 2;

  let codeLines = 0;
  let proseLines = 0;
  let inCode = false;
  for (const line of md.split('\n')) {
    if (line.startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) codeLines += 1;
    else if (line.trim()) proseLines += 1;
  }
  const codeRatio = codeLines / Math.max(codeLines + proseLines, 1);
  const h2 = (md.match(/^## /gm) ?? []).length;
  const images = (md.match(/!\[[^\]]*\]\((?:\.\.\/)*assets\/[^)]+\)/g) ?? []).length;
  const remoteImages = (md.match(/!\[[^\]]*\]\(https?:\/\//g) ?? []).length;
  const mermaid = (md.match(/^```mermaid/gm) ?? []).length;
  const analogy = ANALOGY.test(withoutCode);
  const ticks = (md.match(/`[^`]+`/g) ?? []).length;
  const jargon = (ticks / Math.max(han, 1)) * 1000;
  const forbidden = FORBIDDEN.filter((item) => item.pattern.test(md)).map((item) => item.label);
  const firstProse =
    withoutCode
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith('#') && !line.startsWith('>') && !line.startsWith('|')) ?? '';
  const fakeOpening = FAKE_OPENING.test(firstProse);
  const longSentences = withoutCode
    .split(/[。！？\n]/)
    .filter((sentence) => (sentence.match(/[\u4e00-\u9fff]/g) ?? []).length > 80).length;
  const needAnalogy = FIGURE_DOMAINS.some((domain) => row.domains.includes(domain));
  const dashes = (withoutCode.match(/——/g) ?? []).length;
  const bold = (withoutCode.match(/\*\*[^*\n]+\*\*/g) ?? []).length;
  const notAB = (withoutCode.match(/不是[^。！？\n]{0,40}而是/g) ?? []).length;

  const issues = [];
  if (han < MIN_HAN) issues.push(`汉字 ${han} < ${MIN_HAN}`);
  if (han > MAX_HAN) issues.push(`汉字 ${han} > ${MAX_HAN}`);
  if (blocks < MIN_BLOCKS) issues.push(`代码块 ${blocks} < ${MIN_BLOCKS}`);
  if (blocks > MAX_BLOCKS) issues.push(`代码块 ${blocks} > ${MAX_BLOCKS}`);
  if (codeRatio > MAX_CODE_RATIO) issues.push(`代码行占比 ${(codeRatio * 100).toFixed(0)}% > ${MAX_CODE_RATIO * 100}%`);
  if (h2 < MIN_H2) issues.push(`H2 ${h2} < ${MIN_H2}`);
  if (h2 > MAX_H2) issues.push(`H2 ${h2} > ${MAX_H2}`);
  if (images < 1) issues.push('没有真实 SVG 配图');
  if (remoteImages > 0) issues.push(`远程图片 ${remoteImages} 张`);
  if (forbidden.length) issues.push(`教材腔/未验证输出：${forbidden.join('/')}`);
  if (fakeOpening) issues.push('开头是虚构时间线/人物');
  if (jargon > MAX_JARGON) issues.push(`术语密度 ${jargon.toFixed(0)}/千字 > ${MAX_JARGON}`);
  if (longSentences > MAX_LONG_SENTENCES) issues.push(`超长句 ${longSentences} 句`);
  if (needAnalogy && !analogy) issues.push('概念/架构节缺类比');
  if (dashes > MAX_DASHES) issues.push(`破折号 ${dashes} 处 > ${MAX_DASHES}`);
  if (bold > MAX_BOLD) issues.push(`加粗 ${bold} 处 > ${MAX_BOLD}`);
  if (notAB > 0) issues.push(`AI 腔“不是 A，而是 B” ${notAB} 处`);

  const entry = {
    section: row.section,
    han,
    blocks,
    codeRatio: Number(codeRatio.toFixed(2)),
    h2,
    images,
    mermaid,
    analogy,
    jargon: Number(jargon.toFixed(1)),
    longSentences,
    dashes,
    bold,
    notAB,
    issues,
    ok: issues.length === 0,
  };
  report.chapters.push(entry);
  if (issues.length) report.failures.push({ section: row.section, issues });
}

if (jsonMode) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`校验节: ${report.total}（已写 ${report.written}，待写 ${report.pending.length}）`);
  console.log(`严格达标: ${report.chapters.filter((c) => c.ok).length} / ${report.written}`);
  if (report.missing.length) {
    console.log(`状态为已写但文件缺失: ${report.missing.map((m) => m.section).join(', ')}`);
  }
  if (report.failures.length) {
    console.log(`未达标 ${report.failures.length} 节：`);
    for (const failure of report.failures) {
      console.log(`  ${failure.section}: ${failure.issues.join('；')}`);
    }
  }
  const done = report.chapters.filter((c) => c.ok);
  if (done.length) {
    const avgHan = Math.round(done.reduce((sum, c) => sum + c.han, 0) / done.length);
    const avgBlocks = (done.reduce((sum, c) => sum + c.blocks, 0) / done.length).toFixed(1);
    const avgRatio = (done.reduce((sum, c) => sum + c.codeRatio, 0) / done.length).toFixed(2);
    console.log(`达标节平均汉字 ${avgHan}，代码块 ${avgBlocks}，代码行占比 ${avgRatio}`);
  }
  if (!strictMode) console.log('（报告模式：不因未达标退出；收口请加 --strict）');
}

const failed = report.missing.length > 0 || (strictMode && report.failures.length > 0);
process.exitCode = failed ? 1 : 0;
