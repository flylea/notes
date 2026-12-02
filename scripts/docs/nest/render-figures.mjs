#!/usr/bin/env node
// 把 docs/nest/assets 下的 SVG 等比渲染成 PNG，供人工检查排版。
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const here = dirname(fileURLToPath(import.meta.url));
const assets = resolve(here, "../../../docs/nest/assets");
const output = resolve("/tmp/nest-figs");
const width = Number(process.argv[2] ?? 1400);

mkdirSync(output, { recursive: true });

const files = readdirSync(assets).filter((file) => file.endsWith(".svg"));
for (const file of files) {
  const svg = readFileSync(join(assets, file), "utf8");
  const image = new Resvg(svg, { fitTo: { mode: "width", value: width } }).render();
  writeFileSync(join(output, `${file}.png`), image.asPng());
}

console.log(`rendered ${files.length} figures at width ${width} -> ${output}`);
