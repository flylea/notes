import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { basename } from "node:path";
import { write, writeTsv } from "./lib.mjs";

const audit = "/tmp/react-source-audit";
const required = [
  "reference-sha.tsv",
  "per-file.tsv",
  "image-head.tsv",
  "image-get-405.tsv",
  "official-doc-titles.tsv",
  "github3/repos.tsv",
  "github-api.tsv",
];

for (const file of required) {
  if (!existsSync(`${audit}/${file}`)) {
    throw new Error(`缺少审计文件 ${audit}/${file}，先恢复来源审计缓存`);
  }
}

const lines = (file) => readFileSync(`${audit}/${file}`, "utf8").split("\n").filter(Boolean);

const hash = (text) => createHash("sha256").update(text).digest("hex");

const topicRules = [
  ["jsx", ["jsx", "元素", "createElement"]],
  ["components", ["组件", "props", "children", "组合"]],
  ["state", ["state", "状态", "useState", "setState", "不可变"]],
  ["forms", ["表单", "input", "受控", "校验", "zod", "react-hook-form"]],
  ["effects", ["effect", "副作用", "生命周期", "清理"]],
  ["context", ["context", "上下文"]],
  ["ref", ["ref", "dom", "命令式"]],
  ["hooks", ["hook", "自定义 hooks", "闭包"]],
  ["suspense", ["suspense", "lazy", "error boundary", "错误边界"]],
  ["concurrent", ["transition", "deferred", "并发", "调度", "时间片", "lane", "优先级"]],
  ["actions", ["action", "useactionstate", "useformstatus", "optimistic"]],
  ["router", ["router", "路由", "loader"]],
  ["query", ["tanstack", "react-query", "缓存", "mutation"]],
  ["zustand", ["zustand"]],
  ["signals", ["signals"]],
  ["styling", ["tailwind", "css", "样式", "动画", "motion"]],
  ["testing", ["测试", "vitest", "jest", "playwright", "storybook", "msw"]],
  ["performance", ["性能", "profiler", "compiler", "优化", "虚拟列表"]],
  ["ssr", ["ssr", "hydration", "服务端渲染", "rsc", "server component", "next"]],
  ["supabase", ["supabase", "postgres", "rls", "storage", "realtime"]],
  ["source", ["fiber", "源码", "原理", "reconcile", "commit", "render 流程"]],
  ["projects", ["项目", "实战", "低代码", "playground", "编辑器"]],
  ["three", ["three", "3d", "webgl"]],
];

const topicsFor = (text) => {
  const lower = text.toLowerCase();
  return topicRules
    .filter(([, words]) => words.some((word) => lower.includes(word)))
    .map(([topic]) => topic)
    .join(",");
};

const cleanTitle = (file) =>
  basename(file, ".md")
    .replace(/^\d+[.、]\s*/, "")
    .replace(/^\d+\s*/, "")
    .trim();

const referenceRows = lines("reference-sha.tsv").map((line) => {
  const match = line.match(/^([a-f0-9]{64})\s{2}(.+)$/);
  if (!match) throw new Error(`无法解析来源行：${line}`);
  return { sha: match[1], file: match[2] };
});

const shaGroups = new Map();
for (const row of referenceRows) {
  const group = shaGroups.get(row.sha) ?? [];
  group.push(row);
  shaGroups.set(row.sha, group);
}

const firstBySha = new Map();
const juejinRows = referenceRows.map((row, index) => {
  const id = `jj-${String(index + 1).padStart(3, "0")}`;
  if (!firstBySha.has(row.sha)) firstBySha.set(row.sha, id);
  const duplicateOf = firstBySha.get(row.sha) === id ? "" : firstBySha.get(row.sha);
  const title = cleanTitle(row.file);
  return [
    id,
    "juejin",
    row.file,
    row.sha,
    title,
    topicsFor(title),
    duplicateOf ? `duplicate:${duplicateOf}` : "reference-only",
    "私人笔记本地副本",
  ];
});

const docRows = lines("official-doc-titles.tsv").map((line, index) => {
  const [docPath, ...rest] = line.split("\t");
  const titleText = rest.join("\t").trim();
  const urlPath = docPath.replace(/\.md$/, "").replace(/\/index$/, "");
  const title = titleText || `React API: ${urlPath}`;
  return [
    `doc-${String(index + 1).padStart(3, "0")}`,
    "official",
    `https://react.dev/${urlPath}`,
    hash(docPath),
    title,
    topicsFor(`${docPath} ${title}`) || "reference",
    "current",
    "CC-BY-4.0",
  ];
});

const apiRows = new Map(
  lines("github-api.tsv").map((line) => {
    const [repo, , , , license] = line.split("\t");
    return [repo, license || "未声明"];
  }),
);

const repoRows = lines("github3/repos.tsv").map((line, index) => {
  const [repo, commit, docs, mdFiles] = line.split("\t");
  return [
    `gh-${String(index + 1).padStart(2, "0")}`,
    "github",
    `https://github.com/${repo}/tree/${commit}`,
    commit,
    repo,
    topicsFor(`${repo} ${docs} ${mdFiles}`),
    "reference-only",
    apiRows.get(repo) ?? "未声明",
  ];
});

const sourceRows = [
  ...juejinRows,
  ...docRows,
  ...repoRows,
  [
    "react-source-v19.3.1",
    "react-source",
    "https://github.com/facebook/react/tree/v19.3.1",
    "61aa00df822d0eb76d0362eb8b6fdd3527693efe",
    "React v19.3.1 source",
    "source,concurrent,hooks,ssr",
    "current",
    "MIT",
  ],
];

writeTsv(
  "_meta/sources.tsv",
  ["id", "kind", "locator", "sha", "title", "topics", "status", "license"],
  sourceRows,
);

const sourceByFile = new Map(juejinRows.map((row) => [row[2], row[0]]));
const headRows = lines("image-head.tsv").map((line) => {
  const [status, mime, , url] = line.split("\t");
  return [url, { status, mime }];
});
const headByUrl = new Map();
for (const [url, meta] of headRows) {
  headByUrl.set(url, meta);
  headByUrl.set(url.replace(/\?$/, ""), meta);
}
for (const line of lines("image-get-405.tsv")) {
  const [status, mime, , url] = line.split("\t");
  if (url) {
    headByUrl.set(url, { status, mime });
    headByUrl.set(url.replace(/\?$/, ""), { status, mime });
  }
}

const imageRows = [];
let imageIndex = 0;
for (const row of referenceRows) {
  const text = readFileSync(row.file, "utf8");
  const sourceId = sourceByFile.get(row.file);
  const references = [];
  for (const match of text.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    references.push({ url: match[1], offset: match.index });
  }
  for (const reference of references) {
    imageIndex += 1;
    const lineNumber = text.slice(0, reference.offset).split("\n").length;
    const meta = headByUrl.get(reference.url) ?? headByUrl.get(reference.url.replace(/\?$/, ""));
    const sizeMatch = reference.url.match(/[?&#]s=(\d+)/);
    imageRows.push([
      `img-${String(imageIndex).padStart(4, "0")}`,
      sourceId,
      `${row.file}:${lineNumber}`,
      reference.url,
      meta?.status ?? "unknown",
      meta?.mime ?? "",
      sizeMatch?.[1] ?? "",
      "",
    ]);
  }
}

writeTsv(
  "_meta/images.tsv",
  ["id", "source_id", "locator", "target", "http_status", "mime", "bytes", "local_path"],
  imageRows,
);

writeTsv(
  "_meta/evidence.tsv",
  ["chapter", "command", "marker", "result", "environment", "date"],
  [],
);

for (const file of [
  "reference-sha.tsv",
  "per-file.tsv",
  "official-doc-titles.tsv",
  "github3/repos.tsv",
  "repo-doc-stats.tsv",
  "github-api.tsv",
]) {
  write(`_meta/audit/${file.replace("github3/", "github-")}`, readFileSync(`${audit}/${file}`, "utf8"));
}

const duplicates = juejinRows.filter((row) => row[6].startsWith("duplicate")).length;
console.log(`sources: ${sourceRows.length}`);
console.log(`juejin: ${juejinRows.length}, unique: ${juejinRows.length - duplicates}, duplicates: ${duplicates}`);
console.log(`official: ${docRows.length}, github: ${repoRows.length}`);
console.log(`images: ${imageRows.length}`);
console.log(`image targets: ${new Set(imageRows.map((row) => row[3])).size}`);
