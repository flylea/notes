import { appendices, chapters, volumes } from "./outline.mjs";
import { readRepo, readTool, walkRepo } from "./lib.mjs";

const errors = [];
const fail = (message) => errors.push(message);

const policy = JSON.parse(readTool("policy.json"));
const codeFiles = [
  ...walkRepo("apps"),
  ...walkRepo("packages"),
].filter((file) => /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(file));

const importPattern = /from\s+["']([^"']+)["']|import\s+["']([^"']+)["']/g;
for (const file of codeFiles) {
  const text = readRepo(file);
  for (const match of text.matchAll(importPattern)) {
    const specifier = match[1] ?? match[2] ?? "";
    if (policy.bannedImports.some((name) => specifier === name || specifier.startsWith(`${name}/`))) {
      fail(`${file} 导入了禁用依赖：${specifier}`);
    }
  }
  for (const syntax of policy.bannedSyntax) {
    if (text.includes(syntax)) fail(`${file} 使用了禁用写法：${syntax}`);
  }
  if (text.includes("@preact/signals-react") && !file.startsWith(policy.signalsScope)) {
    fail(`${file} 在允许目录之外使用 Signals`);
  }
}

for (const file of [...walkRepo("apps"), ...walkRepo("packages")]) {
  if (/\.module\.css$/.test(file)) fail(`存在 CSS Modules 文件：${file}`);
}

for (const file of [...walkRepo("apps"), ...walkRepo("packages")].filter((item) => item.endsWith("package.json"))) {
  const manifest = JSON.parse(readRepo(file));
  const all = { ...manifest.dependencies, ...manifest.devDependencies, ...manifest.peerDependencies };
  for (const name of policy.bannedImports) {
    if (all[name]) fail(`${file} 声明了禁用依赖：${name}`);
  }
  if (all["react-compiler"]) fail(`${file} 安装了错误的 react-compiler 包`);
}

for (const file of [...walkRepo("apps"), ...walkRepo("packages")].filter((item) => /vite\.config\.(ts|mts|js|mjs)$/.test(item))) {
  const text = readRepo(file);
  if (text.includes("@preact/signals-react-transform") && text.includes("reactCompilerPreset")) {
    fail(`${file} 同时启用了 Signals 转换和 React Compiler`);
  }
}

if (chapters.length !== 90) fail(`章节数不是 90：${chapters.length}`);
if (volumes.length !== 4) fail(`篇章数不是 4：${volumes.length}`);
if (appendices.length !== 4) fail(`附录数不是 4：${appendices.length}`);

const rootManifest = JSON.parse(readRepo("package.json"));
if (rootManifest.packageManager !== "pnpm@12.23.0") fail("根 package.json 未锁定 pnpm 12.23.0");

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log(`policy ok: ${codeFiles.length} code files`);
