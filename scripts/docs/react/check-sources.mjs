import { chapters } from "./outline.mjs";
import { readTool, tsToolRows } from "./lib.mjs";

const errors = [];
const fail = (message) => errors.push(message);

const sources = tsToolRows("sources.tsv");
const header = sources.shift();
const expectedHeader = ["id", "kind", "locator", "sha", "title", "topics", "status", "license"];
if (header.join("\t") !== expectedHeader.join("\t")) fail("sources.tsv 表头不正确");

const byKind = (kind) => sources.filter((row) => row[1] === kind);
const juejin = byKind("juejin");
const official = byKind("official");
const github = byKind("github");
const reactSource = byKind("react-source");

if (juejin.length !== 141) fail(`掘金来源应为 141 行，实际 ${juejin.length}`);
if (new Set(juejin.map((row) => row[3])).size !== 138) fail("掘金去重后应为 138 篇");
const duplicates = juejin.filter((row) => row[6].startsWith("duplicate"));
if (duplicates.length !== 3) fail(`重复来源应为 3 行，实际 ${duplicates.length}`);
if (official.length !== 181) fail(`官方文档应为 181 页，实际 ${official.length}`);
if (github.length !== 20) fail(`GitHub 仓库应为 20 个，实际 ${github.length}`);
if (reactSource.length !== 1) fail("缺少 React 固定标签来源");
if (reactSource[0]?.[3] !== "61aa00df822d0eb76d0362eb8b6fdd3527693efe") {
  fail("React 标签提交号不正确");
}

const ids = new Set();
for (const row of sources) {
  const [id, , locator, sha, title] = row;
  if (!id || !locator || !sha || !title) fail(`来源字段缺失：${row.join("\t")}`);
  if (ids.has(id)) fail(`来源 ID 重复：${id}`);
  ids.add(id);
}

const images = tsToolRows("images.tsv");
images.shift();
if (images.length !== 3397) fail(`图片引用应为 3,397 条，实际 ${images.length}`);
const uniqueTargets = new Set(images.map((row) => row[3]));
if (uniqueTargets.size !== 3229) fail(`唯一图片目标应为 3,229 个，实际 ${uniqueTargets.size}`);
const knownSources = new Set(sources.map((row) => row[0]));
for (const row of images) {
  if (!knownSources.has(row[1])) fail(`图片来源不存在：${row[1]}`);
  if (!row[3]) fail(`图片缺少 URL：${row[0]}`);
}
const blocked = images.filter((row) => /^[45]\d\d$/.test(row[4]));
if (blocked.length !== 1) fail(`不可访问图片应为 1 条，实际 ${blocked.length}`);

const coverage = tsToolRows("coverage.tsv");
coverage.shift();
const coveredSources = new Set(coverage.map((row) => row[0]));
const coveredChapters = new Set(coverage.map((row) => row[1]));
for (const source of sources) {
  if (!coveredSources.has(source[0])) fail(`来源未映射到章节：${source[0]}`);
}
for (const chapter of chapters) {
  if (!coveredChapters.has(chapter.n)) fail(`章节没有来源：${chapter.n}`);
}

const trace = readTool("source-audit.md");
for (const fact of ["141", "181", "20", "7,222", "3,397", "3,229"]) {
  if (!trace.includes(fact)) fail(`source-audit.md 缺少关键事实：${fact}`);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log(
  `sources ok: ${sources.length} rows, ${juejin.length - duplicates.length} unique juejin, ${official.length} docs, ${github.length} repos, ${images.length} image refs`,
);
