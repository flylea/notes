#!/usr/bin/env node
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chapter01Figures } from "./figures/ch01.mjs";
import { chapter02Figures } from "./figures/ch02.mjs";
import { chapter02ExtraFigures } from "./figures/ch02-extra.mjs";
import { chapter03Figures } from "./figures/ch03.mjs";
import { chapter04Figures } from "./figures/ch04.mjs";
import { chapter18Figures } from "./figures/ch18.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../docs/nest");
const assets = join(root, "assets");
const manifest = join(here, "figures.tsv");

mkdirSync(assets, { recursive: true });
writeFileSync(manifest, "file\tsection\n");

const groups = [
  [1, chapter01Figures],
  [2, [...chapter02Figures, ...chapter02ExtraFigures]],
  [3, chapter03Figures],
  [4, chapter04Figures],
  [18, chapter18Figures],
];

let total = 0;
for (const [chapter, figures] of groups) {
  for (const [file, content] of figures) {
    writeFileSync(join(assets, file), content);
    appendFileSync(manifest, `${file}\t${chapter}\n`);
    total += 1;
  }
}

console.log(`figures: ${total} -> docs/nest/assets`);
