import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const docs = new URL("../docs", import.meta.url).pathname;
const errors = [];
let links = 0;

const walk = (dir) => {
  const files = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const info = statSync(full);
    if (info.isDirectory()) files.push(...walk(full));
    else if (name.endsWith(".md")) files.push(full);
  }
  return files;
};

for (const file of walk(docs)) {
  const text = readFileSync(file, "utf8")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`[^`]*`/g, "");
  for (const match of text.matchAll(/!?\[[^\]]*\]\((<[^>]+>|[^)\s]+)(?:\s+["'][^"']*["'])?\)/g)) {
    let target = match[1];
    if (target.startsWith("<") && target.endsWith(">")) target = target.slice(1, -1);
    if (/^(https?:|mailto:|data:|#)/.test(target)) continue;
    if (/NN|slug|example\.(com|org)/.test(target)) continue;
    if (!target.includes("/") && !target.includes(".")) continue;
    links++;
    const clean = decodeURI(target.split("#")[0]);
    const targetPath = resolve(dirname(file), clean);
    if (!existsSync(targetPath)) {
      errors.push(`${file.replace(docs + "/", "")} -> ${target}`);
    }
  }
}

if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`docs links ok: ${links} relative links`);
