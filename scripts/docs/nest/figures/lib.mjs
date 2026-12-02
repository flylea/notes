const FONT = "'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif";

export const escapeXml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export const text = (
  x,
  y,
  value,
  { size = 18, anchor = "middle", weight = 400, color = "#1f2937" } = {},
) =>
  `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${escapeXml(value)}</text>`;

export const box = ({
  x,
  y,
  width = 220,
  height = 96,
  title,
  lines = [],
  fill = "#eef2ff",
  stroke = "#4f46e5",
  titleColor = "#312e81",
}) => {
  const body = lines
    .map((line, index) =>
      text(x + width / 2, y + 56 + index * 22, line, { size: 15, color: "#374151" }),
    )
    .join("");
  return [
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="12" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`,
    text(x + width / 2, y + 30, title, { size: 18, weight: 600, color: titleColor }),
    body,
  ].join("");
};

export const arrow = (
  x1,
  y1,
  x2,
  y2,
  { label, dashed = false, color = "#475569", labelOffset = -10 } = {},
) => {
  const dash = dashed ? ' stroke-dasharray="7 6"' : "";
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2 + labelOffset;
  const labelText = label
    ? `<text x="${midX}" y="${midY}" font-family="${FONT}" font-size="14" font-weight="500" fill="#334155" text-anchor="middle" paint-order="stroke" stroke="#ffffff" stroke-width="5" stroke-linejoin="round">${escapeXml(label)}</text>`
    : "";
  return [
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="2.4" marker-end="url(#arrowhead)"${dash}/>`,
    labelText,
  ].join("");
};

export const pill = (x, y, width, label, { fill = "#dbeafe", color = "#1e3a8a" } = {}) =>
  `<rect x="${x}" y="${y}" width="${width}" height="32" rx="16" fill="${fill}"/>` +
  text(x + width / 2, y + 22, label, { size: 15, weight: 600, color });

export const note = (x, y, value, { size = 14, color = "#64748b", anchor = "start" } = {}) =>
  text(x, y, value, { size, color, anchor });

export const svg = (title, subtitle, width, height, body) => `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <marker id="arrowhead" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
      <path d="M0,0 L9,4.5 L0,9 z" fill="#475569"/>
    </marker>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f8fafc"/>
      <stop offset="100%" stop-color="#eef2f7"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg)"/>
  ${text(width / 2, 52, title, { size: 28, weight: 700, color: "#0f172a" })}
  ${text(width / 2, 84, subtitle, { size: 17, color: "#475569" })}
  ${body}
  ${text(width - 26, height - 18, "NestJS 12 通关教程", { size: 13, color: "#94a3b8", anchor: "end" })}
</svg>
`;
