import { appendices, chapters, volumes } from "./outline.mjs";
import { chapterFile, chapterStatus, exists, read } from "./lib.mjs";

const errors = [];
const fail = (message) => errors.push(message);

if (chapters.length !== 90) fail(`章节数应为 90，实际 ${chapters.length}`);
if (volumes.length !== 4) fail(`篇章数应为 4，实际 ${volumes.length}`);
if (appendices.length !== 4) fail(`附录数应为 4，实际 ${appendices.length}`);

const numbers = chapters.map((item) => Number(item.n));
if (numbers.some((number, index) => number !== index + 1)) fail("章节编号不是从 01 到 90 的连续序列");

const slugs = new Set();
const titles = new Set();
for (const item of chapters) {
  if (slugs.has(item.slug)) fail(`slug 重复：${item.slug}`);
  if (titles.has(item.title)) fail(`标题重复：${item.title}`);
  slugs.add(item.slug);
  titles.add(item.title);
  if (!item.question.trim()) fail(`章节 ${item.n} 缺少核心问题`);
}

for (const volume of volumes) {
  const file = `${volume.dir}/README.md`;
  if (!exists(file)) {
    fail(`缺少篇章 README：${file}`);
    continue;
  }
  const text = read(file);
  if (!text.startsWith(`# ${volume.title}`)) fail(`${file} 标题不正确`);
  for (const item of chapters.filter((chapter) => {
    const number = Number(chapter.n);
    return number >= volume.range[0] && number <= volume.range[1];
  })) {
    const chapterPath = chapterFile(volume, item);
    const status = chapterStatus(chapterPath);
    if (!["planned", "draft", "review", "verified"].includes(status)) {
      fail(`${chapterPath} 状态非法：${status}`);
    }
    if (status === "planned" && exists(chapterPath)) fail(`${chapterPath} 已存在但未标记状态`);
    if (status !== "planned") {
      const text = read(chapterPath);
      const h1 = text.match(/^# (.+)$/m)?.[1];
      if (h1 !== item.title) fail(`${chapterPath} 的 H1 与目录不一致`);
      if (!text.includes(`<!-- status: ${status} -->`)) fail(`${chapterPath} 缺少状态注释`);
    }
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log(`chapters ok: ${chapters.length} chapters, ${volumes.length} parts, ${appendices.length} appendices`);
