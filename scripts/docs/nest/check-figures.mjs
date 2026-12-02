#!/usr/bin/env node
// 配图门禁：每节至少一张真实图片；图片必须存在、平铺在 assets/、禁止远程、编号连续。
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path, { dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../docs/nest');
const assetsDir = path.join(root, 'assets');
const tsvPath = path.join(here, 'chapters.tsv');

const rows = readFileSync(tsvPath, 'utf8')
  .split('\n')
  .filter((line) => line.trim().length > 0)
  .slice(1)
  .map((line) => {
    const [section, chapter, , , file, title, , , , status] = line.split('\t');
    return { section, chapter, file, title, status };
  });

const errors = [];
const warnings = [];
const referenced = new Set();
let written = 0;
let figures = 0;

for (const row of rows) {
  if (row.status !== '已写') continue;
  const filePath = path.join(root, row.file);
  if (!existsSync(filePath)) {
    errors.push(`${row.section} 状态已写但文件不存在：${row.file}`);
    continue;
  }
  written += 1;
  const md = readFileSync(filePath, 'utf8');
  const withoutCode = md.replace(/```[\s\S]*?```/g, '');

  const images = [...withoutCode.matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)].map((m) => ({
    alt: m[1].trim(),
    target: m[2],
  }));
  const local = images.filter((image) => !/^https?:\/\//i.test(image.target));
  const remote = images.filter((image) => /^https?:\/\//i.test(image.target));

  if (remote.length) errors.push(`${row.section} 含远程图片：${remote.map((i) => i.target).join(', ')}`);
  if (local.length === 0) errors.push(`${row.section} 没有真实图片（Mermaid 不算）`);

  const captions = [...withoutCode.matchAll(/^> \*\*图 (\d{2})\.(\d{2})-(\d+)\*\*/gm)].map((m) => ({
    chapter: m[1],
    section: m[2],
    index: Number(m[3]),
  }));
  if (local.length !== captions.length) {
    errors.push(`${row.section} 图片 ${local.length} 张，题注 ${captions.length} 个，数量不一致`);
  }
  captions.forEach((caption, index) => {
    if (caption.chapter !== row.chapter || caption.section !== row.section.split('.')[1]) {
      errors.push(`${row.section} 第 ${index + 1} 个题注编号 ${caption.chapter}.${caption.section} 与节号不符`);
    }
    if (caption.index !== index + 1) {
      errors.push(`${row.section} 第 ${index + 1} 个题注编号应为 ${index + 1}，实际 ${caption.index}`);
    }
  });

  for (const image of local) {
    const assetPath = path.resolve(dirname(filePath), image.target);
    const assetRel = relative(root, assetPath).split(path.sep).join('/');
    if (!assetRel.startsWith('assets/')) {
      errors.push(`${row.section} 图片路径未平铺到 assets/：${image.target}`);
      continue;
    }
    if (!existsSync(assetPath)) {
      errors.push(`${row.section} 图片不存在：${image.target}`);
      continue;
    }
    if (!image.alt) errors.push(`${row.section} 图片缺 alt：${image.target}`);
    referenced.add(assetRel);
    figures += 1;
  }

  if (/```mermaid/.test(md) && local.length === 0) {
    errors.push(`${row.section} 只有 Mermaid 草图，没有真实图片`);
  }
}

if (existsSync(assetsDir)) {
  for (const name of readdirSync(assetsDir)) {
    if (!name.endsWith('.svg')) continue;
    const rel = `assets/${name}`;
    if (!referenced.has(rel)) warnings.push(`未被正文引用：${rel}`);
  }
}

if (warnings.length) {
  console.log(`提示 ${warnings.length} 条：`);
  for (const warning of warnings) console.log(`  ${warning}`);
}

if (errors.length) {
  console.error(`❌ check-figures: ${errors.length} 个问题`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(`配图门禁通过：${written} 节，${figures} 张真实图片`);
