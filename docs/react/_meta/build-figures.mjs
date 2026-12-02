import { mkdirSync, writeFileSync } from "node:fs";
import { figures } from "./figures.core.mjs";
import { path } from "./lib.mjs";
import { volumeOf } from "./outline.mjs";

const W = 1200;
const H = 675;
const ink = "#1c1b18";
const soft = "#59544a";
const accent = "#b45309";
const line = "#d6cbb8";
const paper = "#f5f0e6";
const card = "#fffdf8";

const esc = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const wrap = (text, max) => {
  const source = String(text);
  if (source.includes(" ")) {
    const lines = [];
    let current = "";
    for (const word of source.split(/\s+/)) {
      const candidate = current ? `${current} ${word}` : word;
      if (candidate.length <= max) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        if (word.length > max) {
          lines.push(word.slice(0, max));
          current = word.slice(max);
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
    return lines.slice(0, 3);
  }
  const lines = [];
  let current = "";
  for (const char of source) {
    if (current.length >= max) {
      lines.push(current.trim());
      current = "";
    }
    current += char;
  }
  if (current.trim()) lines.push(current.trim());
  return lines.slice(0, 3);
};

const textBlock = (lines, x, y, size, color, weight = 400, anchor = "start") =>
  `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" font-family="PingFang SC, Noto Sans CJK SC, sans-serif">${lines
    .map((value, index) => `<tspan x="${x}" dy="${index === 0 ? 0 : size * 1.45}">${esc(value)}</tspan>`)
    .join("")}</text>`;

const header = (figure) => `
  <text x="64" y="70" fill="${ink}" font-size="34" font-weight="600" font-family="Iowan Old Style, Songti SC, serif">${esc(figure.title)}</text>
  <text x="64" y="104" fill="${soft}" font-size="16" font-family="PingFang SC, Noto Sans CJK SC, sans-serif">${esc(figure.subtitle)}</text>
  <text x="64" y="131" fill="${accent}" font-size="12" font-weight="600" letter-spacing="2" font-family="ui-monospace, SFMono-Regular, monospace">CHAPTER ${figure.chapter}</text>
  <line x1="64" y1="149" x2="1136" y2="149" stroke="${line}" />
`;

const footer = (figure) => `
  <line x1="64" y1="606" x2="1136" y2="606" stroke="${line}" />
  <text x="64" y="634" fill="${soft}" font-size="14" font-family="PingFang SC, Noto Sans CJK SC, sans-serif">${esc(figure.note)}</text>
`;

const defs = `
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="${ink}" />
    </marker>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="140%">
      <feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="${ink}" flood-opacity="0.08" />
    </filter>
  </defs>
`;

const flow = (figure) => {
  const count = figure.nodes.length;
  const rows = count <= 4 ? 1 : 2;
  const perRow = Math.ceil(count / rows);
  const gap = 26;
  const width = (1072 - gap * (perRow - 1)) / perRow;
  const labelMax = Math.max(6, Math.floor((width - 64) / 18));
  const detailMax = Math.max(8, Math.floor((width - 44) / 14));
  const height = rows === 1 ? 230 : 170;
  const top = rows === 1 ? 248 : 208;
  const parts = [];
  figure.nodes.forEach(([label, detail], index) => {
    const row = Math.floor(index / perRow);
    const col = index % perRow;
    const x = 64 + col * (width + gap);
    const y = top + row * (height + 58);
    parts.push(`
      <g filter="url(#shadow)">
        <rect x="${x}" y="${y}" width="${width}" height="${height}" rx="14" fill="${card}" stroke="${line}" />
        <circle cx="${x + 30}" cy="${y + 34}" r="17" fill="${accent}" />
        <text x="${x + 30}" y="${y + 40}" fill="${paper}" font-size="14" font-weight="700" text-anchor="middle" font-family="ui-monospace, monospace">${index + 1}</text>
        ${textBlock(wrap(label, labelMax), x + 56, y + 40, 18, ink, 600)}
        ${textBlock(wrap(detail, detailMax), x + 22, y + 89, 14, soft)}
      </g>
    `);
    if (col < perRow - 1 && index < count - 1) {
      parts.push(`<line x1="${x + width + 3}" y1="${y + height / 2}" x2="${x + width + gap - 5}" y2="${y + height / 2}" stroke="${ink}" stroke-width="1.5" marker-end="url(#arrow)" />`);
    }
  });
  if (rows === 2) {
    const bottom = top + height;
    const lastX = 64 + (perRow - 1) * (width + gap) + width / 2;
    const firstX = 64 + width / 2;
    parts.push(`<path d="M ${lastX} ${bottom} L ${lastX} ${bottom + 18} L ${firstX} ${bottom + 18} L ${firstX} ${bottom + 56}" fill="none" stroke="${ink}" stroke-width="1.5" marker-end="url(#arrow)" stroke-dasharray="4 4" />`);
  }
  return parts.join("");
};

const layers = (figure) => {
  const height = 66;
  const gap = 12;
  const top = 190;
  return figure.layers
    .map(([label, detail], index) => {
      const y = top + index * (height + gap);
      return `
        <g filter="url(#shadow)">
          <rect x="64" y="${y}" width="1072" height="${height}" rx="10" fill="${index === 1 ? "#fdf1e3" : card}" stroke="${index === 1 ? accent : line}" />
          <rect x="64" y="${y}" width="7" height="${height}" rx="3" fill="${index === 1 ? accent : "#b9ae9d"}" />
          ${textBlock([label], 92, y + 28, 18, ink, 600)}
          ${textBlock([detail], 92, y + 50, 13, soft)}
          <text x="1108" y="${y + 40}" fill="${soft}" font-size="12" text-anchor="end" font-family="ui-monospace, monospace">L${figure.layers.length - index}</text>
        </g>
      `;
    })
    .join("");
};

const tree = (figure) => {
  const rootWidth = 380;
  const rootX = (W - rootWidth) / 2;
  const childWidth = 300;
  const gap = 36;
  const childY = 350;
  const childStart = (W - (childWidth * 3 + gap * 2)) / 2;
  const parts = [
    `<g filter="url(#shadow)"><rect x="${rootX}" y="190" width="${rootWidth}" height="92" rx="12" fill="${ink}" /><text x="${W / 2}" y="226" fill="${paper}" font-size="20" font-weight="600" text-anchor="middle" font-family="PingFang SC, sans-serif">${esc(figure.root[0])}</text><text x="${W / 2}" y="253" fill="#e8dfd0" font-size="13" text-anchor="middle" font-family="PingFang SC, sans-serif">${esc(figure.root[1])}</text></g>`,
    `<line x1="${W / 2}" y1="282" x2="${W / 2}" y2="305" stroke="${ink}" stroke-width="1.5" />`,
    `<line x1="${childStart + childWidth / 2}" y1="305" x2="${childStart + childWidth * 2.5 + gap}" y2="305" stroke="${ink}" stroke-width="1.5" />`,
  ];
  figure.children.forEach(([label, detail], index) => {
    const x = childStart + index * (childWidth + gap);
    parts.push(`<line x1="${x + childWidth / 2}" y1="305" x2="${x + childWidth / 2}" y2="${childY}" stroke="${ink}" stroke-width="1.5" marker-end="url(#arrow)" />`);
    parts.push(`<g filter="url(#shadow)"><rect x="${x}" y="${childY}" width="${childWidth}" height="86" rx="10" fill="${card}" stroke="${line}" /><text x="${x + 20}" y="${childY + 32}" fill="${ink}" font-size="17" font-weight="600" font-family="PingFang SC, sans-serif">${esc(label)}</text><text x="${x + 20}" y="${childY + 59}" fill="${soft}" font-size="13" font-family="PingFang SC, sans-serif">${esc(detail)}</text></g>`);
    if (figure.leaves?.[index]) {
      const [leafLabel, leafDetail] = figure.leaves[index];
      parts.push(`<line x1="${x + childWidth / 2}" y1="${childY + 86}" x2="${x + childWidth / 2}" y2="${childY + 110}" stroke="${ink}" stroke-width="1.2" stroke-dasharray="3 3" marker-end="url(#arrow)" />`);
      parts.push(`<g><rect x="${x + 28}" y="${childY + 114}" width="${childWidth - 56}" height="62" rx="8" fill="#fbf6ec" stroke="${line}" /><text x="${x + childWidth / 2}" y="${childY + 139}" fill="${ink}" font-size="14" font-weight="600" text-anchor="middle" font-family="PingFang SC, sans-serif">${esc(leafLabel)}</text><text x="${x + childWidth / 2}" y="${childY + 160}" fill="${soft}" font-size="12" text-anchor="middle" font-family="PingFang SC, sans-serif">${esc(leafDetail)}</text></g>`);
    }
  });
  return parts.join("");
};

const compare = (figure) => {
  const width = 520;
  const gap = 32;
  const parts = [];
  [figure.left, figure.right].forEach((panel, index) => {
    const x = 64 + index * (width + gap);
    parts.push(`<g filter="url(#shadow)"><rect x="${x}" y="180" width="${width}" height="390" rx="14" fill="${card}" stroke="${line}" /><rect x="${x}" y="180" width="${width}" height="62" rx="14" fill="${index === 0 ? "#efe6d7" : "#e3efe9"}" /><text x="${x + 24}" y="218" fill="${ink}" font-size="19" font-weight="600" font-family="PingFang SC, sans-serif">${esc(panel.title)}</text></g>`);
    panel.steps.forEach((step, stepIndex) => {
      const y = 272 + stepIndex * 54;
      parts.push(`<circle cx="${x + 34}" cy="${y - 5}" r="13" fill="${index === 0 ? "#b9ae9d" : accent}" /><text x="${x + 34}" y="${y}" fill="${paper}" font-size="11" font-weight="700" text-anchor="middle" font-family="ui-monospace, monospace">${stepIndex + 1}</text><text x="${x + 58}" y="${y}" fill="${ink}" font-size="14" font-family="PingFang SC, sans-serif">${esc(step)}</text>`);
    });
  });
  parts.push(`<line x1="${64 + width + 8}" y1="370" x2="${64 + width + 24}" y2="370" stroke="${ink}" stroke-width="1.5" marker-end="url(#arrow)" />`);
  return parts.join("");
};

const cycle = (figure) => {
  const positions = [
    [176, 260],
    [430, 190],
    [736, 190],
    [1024, 260],
    [600, 470],
  ];
  const parts = [];
  figure.nodes.forEach(([label, detail], index) => {
    const [x, y] = positions[index];
    parts.push(`<g filter="url(#shadow)"><rect x="${x - 120}" y="${y}" width="240" height="104" rx="12" fill="${card}" stroke="${line}" /><text x="${x}" y="${y + 34}" fill="${ink}" font-size="17" font-weight="600" text-anchor="middle" font-family="PingFang SC, sans-serif">${esc(label)}</text><text x="${x}" y="${y + 62}" fill="${soft}" font-size="12" text-anchor="middle" font-family="PingFang SC, sans-serif">${esc(detail)}</text><circle cx="${x}" cy="${y + 84}" r="4" fill="${accent}" /></g>`);
  });
  const arrows = [
    [296, 300, 330, 232],
    [550, 242, 616, 242],
    [856, 242, 930, 292],
    [956, 370, 760, 470],
    [480, 500, 280, 380],
  ];
  for (const [x1, y1, x2, y2] of arrows) {
    parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${ink}" stroke-width="1.5" marker-end="url(#arrow)" />`);
  }
  return parts.join("");
};

const renderers = { flow, layers, tree, compare, cycle };

for (const figure of figures) {
  const body = renderers[figure.kind](figure);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title desc">
  <title id="title">${esc(figure.title)}</title>
  <desc id="desc">${esc(figure.subtitle)}</desc>
  ${defs}
  <rect width="${W}" height="${H}" fill="${paper}" />
  <g opacity="0.34">${Array.from({ length: 26 }, (_, index) => `<line x1="${24 + index * 46}" y1="0" x2="${24 + index * 46}" y2="${H}" stroke="${line}" stroke-width="0.5" />`).join("")}</g>
  ${header(figure)}
  ${body}
  ${footer(figure)}
</svg>
`;
  const volume = volumeOf(figure.chapter);
  const file = path(`assets/${volume.dir}/ch-${figure.chapter}/${figure.slug}-concept.svg`);
  mkdirSync(path(`assets/${volume.dir}/ch-${figure.chapter}`), { recursive: true });
  writeFileSync(file, svg);
}

console.log(`figures: ${figures.length}`);
