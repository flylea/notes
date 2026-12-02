#!/usr/bin/env node
/**
 * 术语首现检查。
 *
 * 只检查“第一次出现的位置是否早于约定章节”，不判断解释写得好不好。
 * 默认报告模式；`--strict` 才在提前出现或缺少术语时失败。
 *
 * 用法：
 *   node scripts/docs/nest/check-terms.mjs
 *   node scripts/docs/nest/check-terms.mjs --strict
 */
import { existsSync, readFileSync } from 'node:fs';
import path, { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../docs/nest');
const chaptersPath = path.join(here, 'chapters.tsv');
const termsPath = path.join(here, 'terms.tsv');

const strict = process.argv.includes('--strict');

const sectionKey = (section) => {
  const [chapter, index] = section.split('.').map(Number);
  return chapter * 100 + index;
};

const stripFences = (markdown) => markdown.replace(/```[\s\S]*?```/g, '');

const rows = readFileSync(chaptersPath, 'utf8')
  .split('\n')
  .filter((line) => line.trim())
  .slice(1)
  .map((line) => {
    const [section, , , , file, , , , , status] = line.split('\t');
    return { section, file, status };
  })
  .filter((row) => row.status === '已写' && existsSync(path.join(root, row.file)))
  .sort((a, b) => sectionKey(a.section) - sectionKey(b.section));

const terms = readFileSync(termsPath, 'utf8')
  .split('\n')
  .filter((line) => line.trim())
  .slice(1)
  .map((line) => {
    const [term, firstSection, deepDive] = line.split('\t');
    return { term, firstSection, deepDive };
  });

const errors = [];
const results = [];

for (const { term, firstSection, deepDive } of terms) {
  const needle = term.toLowerCase();
  let found = null;

  for (const row of rows) {
    const text = stripFences(readFileSync(path.join(root, row.file), 'utf8')).toLowerCase();
    if (text.includes(needle)) {
      found = row.section;
      break;
    }
  }

  const expectedFile = rows.find((row) => row.section === firstSection);
  if (!expectedFile) {
    errors.push(`${term} 的 firstSection ${firstSection} 不是已写章节`);
    continue;
  }

  const expectedText = stripFences(readFileSync(path.join(root, expectedFile.file), 'utf8')).toLowerCase();
  if (!expectedText.includes(needle)) {
    errors.push(`${term} 在约定首现章节 ${firstSection} 中没有出现`);
    continue;
  }

  if (found === null) {
    errors.push(`${term} 在已写章节中没有出现`);
    continue;
  }

  const ok = sectionKey(found) >= sectionKey(firstSection);
  if (!ok) {
    errors.push(`${term} 首次出现在 ${found}，早于约定 ${firstSection}`);
  }

  results.push({ term, found, firstSection, deepDive, ok });
}

for (const row of results) {
  const mark = row.ok ? "OK" : "FAIL";
  console.log(`${mark}\t${row.term}\tfirst=${row.found}\texpected=${row.firstSection}\tdeep=${row.deepDive}`);
}

if (errors.length) {
  console.error(`\n${strict ? "❌" : "提示"} check-terms: ${errors.length} 个问题`);
  for (const error of errors) console.error(`  - ${error}`);
  if (strict) process.exit(1);
} else {
  console.log(`\ncheck-terms: ${results.length} 个术语的首现位置正确`);
}
