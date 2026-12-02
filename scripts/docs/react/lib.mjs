import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));

export const toolRoot = here;
export const root = join(here, "../../..", "docs/react");
export const repoRoot = join(here, "../../..");

export const path = (...parts) =>
  parts.length === 1 && String(parts[0]).startsWith("/") ? String(parts[0]) : join(root, ...parts);

export const toolPath = (...parts) => join(toolRoot, ...parts);

export const read = (file) => readFileSync(path(file), "utf8");
export const readTool = (file) => readFileSync(toolPath(file), "utf8");
export const readRepo = (file) => readFileSync(join(repoRoot, file), "utf8");

export const write = (file, content) => {
  const target = path(file);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
};

export const writeTool = (file, content) => {
  const target = toolPath(file);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
};

export const exists = (file) => existsSync(path(file));

export const tsRows = (file) =>
  read(file)
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split("\t"));

export const tsToolRows = (file) =>
  readTool(file)
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split("\t"));

const formatTsv = (header, rows) => {
  const clean = (value) => String(value ?? "").replaceAll("\t", " ").replaceAll("\n", " ");
  return [header, ...rows].map((row) => row.map(clean).join("\t")).join("\n") + "\n";
};

export const writeTsv = (file, header, rows) => write(file, formatTsv(header, rows));
export const writeTsvTool = (file, header, rows) => writeTool(file, formatTsv(header, rows));

export const walk = (dir) => {
  const target = path(dir);
  if (!existsSync(target)) return [];
  const files = [];
  for (const name of readdirSync(target)) {
    if (name === "node_modules" || name === ".git" || name === "dist") continue;
    const full = join(target, name);
    const info = statSync(full);
    if (info.isDirectory()) files.push(...walk(relative(root, full)));
    else files.push(relative(root, full));
  }
  return files;
};

export const chapterStatus = (file) => {
  if (!exists(file)) return "planned";
  const text = read(file);
  const match = text.match(/<!--\s*status:\s*(planned|draft|review|verified)\s*-->/);
  return match?.[1] ?? "draft";
};

export const cjkCount = (text) => (text.match(/[\u3400-\u9fff]/g) ?? []).length;

export const stripLinkTargets = (text) =>
  text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(?<!!)\[([^\]]*)\]\([^)]*\)/g, "$1");

export const codeFenceLanguages = (text) => {
  const languages = [];
  let open = false;
  for (const line of text.split("\n")) {
    if (!line.startsWith("```")) continue;
    if (!open) {
      open = true;
      languages.push(line.slice(3).trim());
    } else {
      open = false;
    }
  }
  return languages;
};

export const walkRepo = (dir) => {
  const target = join(repoRoot, dir);
  if (!existsSync(target)) return [];
  const files = [];
  for (const name of readdirSync(target)) {
    if (name === "node_modules" || name === ".git" || name === "dist") continue;
    const full = join(target, name);
    const info = statSync(full);
    if (info.isDirectory()) files.push(...walkRepo(relative(repoRoot, full)));
    else files.push(relative(repoRoot, full));
  }
  return files;
};

export const chapterFile = (volume, chapter) =>
  `${volume.dir}/${chapter.n}-${chapter.fileStem}.md`;

export const chapterFigure = (chapter, name = "concept") =>
  `assets/${chapter.slug}-${name}.svg`;

export const markdownLinks = (text) => {
  const links = [];
  const imagePattern = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  const linkPattern = /(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const match of text.matchAll(imagePattern)) {
    links.push({ kind: "image", label: match[1], target: match[2], index: match.index });
  }
  for (const match of text.matchAll(linkPattern)) {
    links.push({ kind: "link", label: match[1], target: match[2], index: match.index });
  }
  return links;
};

export const isExternal = (target) =>
  /^(https?:|mailto:|tel:|#|data:|\{\{)/.test(target);

export const stripAnchor = (target) => target.split("#")[0];
