import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const docs = new URL("../docs", import.meta.url).pathname;
const imageExt = /\.(png|svg|jpe?g|webp|gif)$/i;
const tutorialName = /^[a-z0-9-]+$/;
const assetName = /^[a-z0-9][a-z0-9._-]*\.(png|svg|jpe?g|webp|gif)$/i;
const errors = [];
let markdown = 0;
let images = 0;

const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const info = statSync(full);
    const rel = relative(docs, full);
    if (info.isDirectory()) {
      if (name === "node_modules" || name === "dist" || name.startsWith(".")) {
        errors.push(`禁止目录：${rel}`);
        continue;
      }
      const parts = rel.split("/");
      if (parts.length === 1 && !tutorialName.test(name)) {
        errors.push(`教程目录名必须小写：${rel}`);
      }
      if (parts.length === 2 && parts[1] === "assets" && !tutorialName.test(parts[0])) {
        errors.push(`assets 所属教程名不规范：${rel}`);
      }
      if (parts.length >= 3 && parts[1] === "assets") {
        errors.push(`assets 必须平铺：${rel}`);
      }
      if (readdirSync(full).length === 0) errors.push(`空目录：${rel}`);
      walk(full);
      continue;
    }
    if (name === ".DS_Store") {
      errors.push(`禁止文件：${rel}`);
      continue;
    }
    if (name.endsWith(".md")) {
      markdown++;
      continue;
    }
    const parts = rel.split("/");
    if (parts.length === 3 && parts[1] === "assets" && imageExt.test(name) && assetName.test(name)) {
      images++;
      continue;
    }
    errors.push(`docs 下只允许 Markdown 与 assets 图片：${rel}`);
  }
};

walk(docs);

if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`docs layout ok: ${markdown} markdown, ${images} images, flat assets`);
