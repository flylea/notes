import { dirname, join } from "node:path";
import { chapters, volumes } from "./outline.mjs";
import {
  chapterFile,
  chapterStatus,
  exists,
  markdownLinks,
  read,
  root,
  stripAnchor,
} from "./lib.mjs";

const errors = [];
const fail = (message) => errors.push(message);

for (const volume of volumes) {
  for (const item of chapters.filter((chapter) => {
    const number = Number(chapter.n);
    return number >= volume.range[0] && number <= volume.range[1];
  })) {
    const file = chapterFile(volume, item);
    const status = chapterStatus(file);
    if (status === "planned") continue;
    const text = read(file);
    const images = markdownLinks(text).filter((link) => link.kind === "image");
    if (images.length === 0) {
      fail(`${file} 没有本地图片`);
      continue;
    }
    for (const image of images) {
      if (/^https?:/.test(image.target)) fail(`${file} 热链远程图片：${image.target}`);
      if (!image.label.trim()) fail(`${file} 图片缺少替代文字：${image.target}`);
      const target = join(root, dirname(file), decodeURI(stripAnchor(image.target)));
      if (!exists(target)) fail(`${file} 图片不存在：${image.target}`);
      const after = text.slice(image.index + image.target.length, image.index + image.target.length + 260);
      if (!/\n\*图\s+\d+[-–]\d+[：:]/.test(after)) {
        fail(`${file} 图片后缺少“*图 N-N：说明*”题注：${image.target}`);
      }
    }
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log("figures ok: local paths, alt text, captions");
