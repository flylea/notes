import { existsSync } from "node:fs";
import { dirname, join, normalize, sep } from "node:path";
import {
  isExternal,
  markdownLinks,
  read,
  repoRoot,
  root,
  stripAnchor,
  walk,
} from "./lib.mjs";
import { volumes } from "./outline.mjs";

const errors = [];
const files = [
  "README.md",
  "WRITING-RULES.md",
  "STYLE-GUIDE.md",
  ...volumes.flatMap((volume) => walk(volume.dir)),
  ...walk("appendices"),
].filter((file) => file.endsWith(".md"));

for (const file of files) {
  if (!existsSync(join(root, file))) continue;
  const text = read(file);
  for (const link of markdownLinks(text)) {
    if (isExternal(link.target)) continue;
    const target = decodeURI(stripAnchor(link.target));
    const resolved = normalize(join(root, dirname(file), target));
    if (resolved !== repoRoot && !resolved.startsWith(repoRoot + sep)) {
      errors.push(`${file} 链接越出仓库：${link.target}`);
      continue;
    }
    if (!existsSync(resolved)) {
      errors.push(`${file} 链接不存在：${link.target}`);
    }
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log(`links ok: ${files.length} markdown files`);
