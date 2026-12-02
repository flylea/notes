import { chapters, volumes } from "./outline.mjs";
import {
  chapterFile,
  chapterStatus,
  cjkCount,
  codeFenceLanguages,
  read,
  stripLinkTargets,
} from "./lib.mjs";

const errors = [];
const fail = (message) => errors.push(message);

const banned = [
  "本章目标",
  "前置知识",
  "延伸阅读",
  "小结",
  "学完你将",
  "在本章中我们将",
  "值得注意的是",
  "综上所述",
  "从本质上讲",
];
const markers = new Set(["【预期输出】", "【示例，未验证】"]);
const deferredTestTerms = ["vitest", "Testing Library", "jsdom", "Test Files", "chapters.test"];

for (const volume of volumes) {
  for (const item of chapters.filter((chapter) => {
    const number = Number(chapter.n);
    return number >= volume.range[0] && number <= volume.range[1];
  })) {
    const file = chapterFile(volume, item);
    const status = chapterStatus(file);
    if (status === "planned") continue;
    const text = read(file);
    const body = text.replace(/```[\s\S]*?```/g, "");

    for (const phrase of banned) {
      if (body.includes(phrase)) fail(`${file} 出现禁用写法：${phrase}`);
    }
    if (/^#{2,6}\s*练习\s*$/m.test(body)) fail(`${file} 出现“练习”标题`);

    const fences = codeFenceLanguages(text);
    if (fences.some((language) => language === "")) fail(`${file} 存在未标注语言的代码块`);

    const labels = [...text.matchAll(/【([^】]+)】/g)].map((match) => `【${match[1]}】`);
    for (const label of labels) {
      if (!markers.has(label)) fail(`${file} 出现非法输出标记：${label}`);
    }
    for (const term of deferredTestTerms) {
      if (text.toLowerCase().includes(term.toLowerCase())) {
        fail(`${file} 当前阶段不应出现测试工具或测试文件：${term}`);
      }
    }

    const count = cjkCount(stripLinkTargets(body));
    // 正文字数不含代码块和链接目标。实战、源码篇 SQL/TS 代码占比高，
    // 留 4% 余量，避免代码密度高的章节仅仅因为英文标识符多而被判过短。
    const minimum = Number(item.n) >= 46 ? 2400 : 1200;
    if (count < minimum) fail(`${file} 汉字数 ${count}，低于 ${minimum}`);
    const maximum = Number(item.n) >= 46 ? 5000 : 3500;
    if (status === "verified" && count > maximum * 1.6) {
      fail(`${file} 汉字数 ${count}，明显超出单章 ${maximum} 的上限，需要拆章`);
    }
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log("writing ok: banned phrases, fences, markers, length, no tests");
