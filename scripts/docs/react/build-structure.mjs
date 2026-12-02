import { appendices, chapters, volumes } from "./outline.mjs";
import {
  chapterFile,
  chapterStatus,
  exists,
  write,
  writeTsvTool,
} from "./lib.mjs";

const volumeFor = (chapter) =>
  volumes.find(
    (volume) =>
      Number(chapter.n) >= volume.range[0] && Number(chapter.n) <= volume.range[1],
  );

const rows = chapters.map((item) => {
  const volume = volumeFor(item);
  const file = chapterFile(volume, item);
  return [
    volume.id,
    item.n,
    item.title,
    item.slug,
    file,
    item.artifact,
    item.question,
    item.tests.join(","),
    chapterStatus(file),
  ];
});

writeTsvTool(
  "chapters.tsv",
  ["volume", "chapter", "title", "slug", "file", "artifact", "question", "tests", "status"],
  rows,
);

const statusCount = rows.reduce((count, row) => {
  count[row[8]] = (count[row[8]] ?? 0) + 1;
  return count;
}, {});

for (const volume of volumes) {
  const items = chapters.filter((item) => volumeFor(item)?.id === volume.id);
  const table = items
    .map((item) => {
      const file = chapterFile(volume, item);
      const status = chapterStatus(file);
      const title = exists(file) ? `[${item.title}](${file.split("/").at(-1)})` : item.title;
      return `| ${item.n} | ${title} | ${status} |`;
    })
    .join("\n");

  write(
    `${volume.dir}/README.md`,
    `# ${volume.title}

${volume.summary}

覆盖第 ${volume.range[0]} 到 ${volume.range[1]} 章，定位：${volume.level}。

| 章 | 标题 | 状态 |
| --- | --- | --- |
${table}

状态说明：\`planned\` 表示目录已固定、正文未写；\`draft\` 表示有初稿；\`review\` 表示内容完整、正在验收；\`verified\` 表示内容门禁和构建检查通过。
`,
  );
}

const volumeIndex = volumes
  .map(
    (volume) =>
      `- [${volume.title}](${volume.dir}/README.md)（${volume.range[0]} 到 ${volume.range[1]} 章）`,
  )
  .join("\n");

const appendixIndex = appendices
  .map((item) => {
    const file = `appendices/${item.id}-${item.slug}.md`;
    return exists(file)
      ? `- [${item.title}](${file})`
      : `- ${item.title}（计划）`;
  })
  .join("\n");

write(
  "README.md",
  `# React 19 通关笔记

四个篇章 90 章，覆盖 React 19.3 基础、工程化、Supabase 项目实战、React 源码和 Mini React。起点是“什么是 React”，终点是能读懂渲染链路并实现一个可运行的 Mini 版本。

当前进度：${statusCount.verified ?? 0} 章已验收，${statusCount.review ?? 0} 章待验收，${statusCount.draft ?? 0} 章草稿，${statusCount.planned ?? 0} 章计划中。

## 阅读入口

${volumeIndex}

## 附录

${appendixIndex}

## 技术基线

- React 与 React DOM 19.3.1，Vite 8.4.1，TypeScript 7.0.2。
- 状态管理按职责分层：TanStack Query 管服务端状态，Zustand 管全局客户端状态，React state 管组件局部状态，URL 管筛选和分页，Signals 只用于隔离实验。
- 样式统一使用 Tailwind CSS 4，不写 CSS Modules 或 CSS-in-JS。
- 路由统一从 \`react-router\` 导入，不安装 \`react-router-dom\`。
- 所有命令使用 pnpm。

## 规范

- [写作规则](WRITING-RULES.md)
- [技术规范](STYLE-GUIDE.md)
- [版本矩阵](../../scripts/docs/react/VERSION-MATRIX.md)
- [来源审计](../../scripts/docs/react/sources.tsv)
- [来源审计说明](../../scripts/docs/react/source-audit.md)
- [章节计划](../../scripts/docs/react/chapters.tsv)

## 验证

\`\`\`bash
pnpm install
pnpm docs:react:build
pnpm docs:react:check
pnpm typecheck
pnpm build
\`\`\`
`,
);

write("appendices/README.md", `# 附录

${appendixIndex}
`);

console.log(`chapters: ${rows.length}`);
console.log(`status: ${JSON.stringify(statusCount)}`);
