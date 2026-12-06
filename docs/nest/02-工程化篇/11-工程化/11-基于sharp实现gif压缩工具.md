# 11.11 基于 sharp 实现 GIF 压缩工具

GIF 是聊天、论坛和文档里最常见的动图格式。它兼容性好，体积也大：同样一段十秒录屏，GIF 几十 MB，MP4 可能只有几百 KB。

换成 MP4 在很多场景不现实。微信、论坛、文档站更认 GIF，用户也习惯“右键保存一张图”。所以压缩工具仍然有用。

这一节用 sharp 写一个上传、压缩、下载的服务，再讲清楚它的能力边界：哪些参数真正影响体积，哪些事 sharp 做不到。

## GIF 为什么大

GIF 的体积来自三个约束：

- 每帧都要单独编码，没有现代视频编码的帧间预测；
- 调色板最多 256 色，颜色不够时只能靠抖动模拟，噪点也会增加体积；
- 尺寸越大，每帧的像素越多。

![GIF 的 256 色调色板](../../assets/1111-1-gif-palette.png)

> **图 11.11-1** GIF 的调色板最多 256 个颜色槽，减色就是在这张表里做取舍。来源：[Wikimedia Commons](https://commons.wikimedia.org/wiki/File:GIFPAL.png)

对应的压缩手段也是三个：

| 手段 | 作用 | sharp 能否直接做 |
| --- | --- | --- |
| 缩小宽高 | 每帧像素变少，体积下降最快 | 能 |
| 减少颜色 | 调色板变小，编码数据变短 | 能 |
| 降低帧率 | 帧数变少，体积成比例下降 | 不能，要借助 ffmpeg 或 gifsicle |

顺序很重要。先把尺寸降下来，再调颜色，最后才考虑抽帧。反过来先死磕调色板参数，往往压不动多少。

## sharp 怎么看一张动图

sharp 把动图当成“多页图片”。读元数据时能看到页数、单页高度和每帧延迟。

```ts
import sharp from 'sharp';

const meta = await sharp(buffer).metadata();

console.log({
  format: meta.format,
  pages: meta.pages,
  pageHeight: meta.pageHeight,
  width: meta.width,
  height: meta.height,
  delay: meta.delay?.slice(0, 5),
});
```

`height` 是所有帧叠起来的总高度，不是单帧高度。单帧高度看 `pageHeight`。判断一张图会不会吃光内存，要用 `width × pageHeight × pages` 算总像素，不要用 `width × height` 再乘一次页数。

处理全部帧必须在构造函数里传 `{ animated: true }`：

```ts
const output = await sharp(input, { animated: true })
  .resize({ width: 480, withoutEnlargement: true })
  .gif({ colours: 64, effort: 7, dither: 0, interFrameMaxError: 8 })
  .toBuffer();
```

不传 `animated: true` 时只读第一帧，输出会变成静态图。这是最常见的 bug，而且不会报错。

`resize` 会自动作用到每一帧，不用自己循环。`withoutEnlargement: true` 保证小图不会被放大。

## 参数与预设

`gif()` 的参数不多，默认值偏向无损，所以直接 `.gif()` 通常压不下来。

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `colours` | 256 | 调色板颜色数，2 到 256 |
| `effort` | 7 | 编码努力，1 到 10，越高越慢 |
| `dither` | 1.0 | 抖动强度，0 到 1，设 0 去噪点 |
| `interFrameMaxError` | 0 | 帧间容差，0 到 32，设大于 0 是有损 |
| `interPaletteMaxError` | 3 | 调色板复用容差，0 到 256 |
| `keepDuplicateFrames` | false | 默认合并重复帧 |
| `loop` | 0 | 0 表示无限循环 |
| `delay` | 沿用输入 | 每帧延迟，单位毫秒 |

最影响体积的是 `colours`、`dither` 和 `interFrameMaxError`。`dither: 0` 去掉抖动噪点，画面会平一些，体积也会小。`interFrameMaxError` 设 4 到 12，允许帧间有一点误差，换更大的压缩率。

不要一次把所有参数拉满。先固定尺寸，再试 128、64、32 色，最后再动帧间容差。每改一项，都拿同一张素材对比体积和观感。

```ts
// src/media/gif.service.ts
import { BadRequestException, Injectable } from '@nestjs/common';
import sharp from 'sharp';

interface GifPreset {
  width: number;
  colours: number;
  effort: number;
  interFrameMaxError: number;
}

const PRESETS: Record<'chat' | 'web' | 'hd', GifPreset> = {
  chat: { width: 320, colours: 32, effort: 5, interFrameMaxError: 12 },
  web: { width: 480, colours: 64, effort: 7, interFrameMaxError: 8 },
  hd: { width: 720, colours: 128, effort: 8, interFrameMaxError: 4 },
};

@Injectable()
export class GifService {
  async compress(input: Buffer, presetName: keyof typeof PRESETS) {
    const preset = PRESETS[presetName];
    if (!preset) throw new BadRequestException('未知的预设');

    const meta = await sharp(input).metadata();
    if (meta.format !== 'gif') throw new BadRequestException('只支持 GIF');
    if (!meta.pages || meta.pages < 2) throw new BadRequestException('这不是动图');

    const output = await sharp(input, {
      animated: true,
      limitInputPixels: 40_000_000,
    })
      .resize({ width: preset.width, withoutEnlargement: true })
      .gif({
        colours: preset.colours,
        effort: preset.effort,
        dither: 0,
        interFrameMaxError: preset.interFrameMaxError,
      })
      .toBuffer();

    return {
      before: input.length,
      after: output.length,
      frames: meta.pages,
      buffer: output,
    };
  }
}
```

`limitInputPixels` 卡住总像素，防止一个小文件解成几 GB 的位图。默认上限是 268402689 像素，这里收紧到 4000 万。

压缩结果可能比原图大。已经在别处优化过的 GIF，经 sharp 重编码可能反而变大。上线时加一条兜底：`output.length >= input.length` 就返回原图。

controller 接收上传文件。Node 适配器下，`FileInterceptor` 从 `@nestjs/platform-node` 导入。

```ts
import {
  Controller,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-node';
import { GifService } from './gif.service.js';

@Controller('media')
export class MediaController {
  constructor(private readonly gifs: GifService) {}

  @Post('gif/compress')
  @UseInterceptors(FileInterceptor('file'))
  async compress(
    @UploadedFile() file: { buffer: Buffer },
    @Query('preset') preset: 'chat' | 'web' | 'hd' = 'web',
  ) {
    const result = await this.gifs.compress(file.buffer, preset);
    return {
      before: result.before,
      after: result.after,
      ratio: Number((1 - result.after / result.before).toFixed(3)),
      frames: result.frames,
      data: result.buffer.toString('base64'),
    };
  }
}
```

示例用 base64 直接返回，方便本地验收。生产环境不要这样传大文件，base64 会让响应体积多出约三分之一。把结果写到对象存储，返回 URL 更合适。

预设的数字不是标准答案。卡通线稿减色几乎无损，实拍视频一减就出色带。定预设要拿自己的素材量一遍：

```bash
node - <<'EOF'
const fs = require('node:fs/promises');
const sharp = require('sharp');

const presets = {
  chat: { width: 320, colours: 32, effort: 5, interFrameMaxError: 12 },
  web: { width: 480, colours: 64, effort: 7, interFrameMaxError: 8 },
  hd: { width: 720, colours: 128, effort: 8, interFrameMaxError: 4 },
};

for (const name of await fs.readdir('./samples')) {
  if (!name.endsWith('.gif')) continue;
  const input = await fs.readFile(`./samples/${name}`);
  const row = { file: name, kb: Math.round(input.length / 1024) };

  for (const [key, preset] of Object.entries(presets)) {
    const output = await sharp(input, { animated: true })
      .resize({ width: preset.width, withoutEnlargement: true })
      .gif({ ...preset, dither: 0 })
      .toBuffer();
    row[key] = `${Math.round(output.length / 1024)}KB`;
  }

  console.log(row);
}
EOF
```

把这张表给产品看，让他们选档位。观感能不能接受，最终由使用的人判断，不是由参数表判断。

## sharp 做不到的事

sharp 不能改帧率。`gif()` 没有 `fps` 参数，`resize` 也不管时间轴。

要降帧率，得先把帧抽出来再合成。ffmpeg 一条命令能完成：

```bash
ffmpeg -i input.gif -vf "fps=12,scale=480:-1:flags=lanczos,palettegen" -y palette.png
ffmpeg -i input.gif -i palette.png \
  -lavfi "fps=12,scale=480:-1:flags=lanczos [x]; [x][1:v] paletteuse" -y out.gif
```

第一条先生成调色板，第二条按 12fps 重新合成。`palettegen` 和 `paletteuse` 能避免直接转 GIF 产生的色带。

代价是镜像里要多装 ffmpeg。只偶尔压一压，可以用 `ffmpeg-static` 这类预编译包；生产环境建议单独做成 worker，不要塞进主 API。

`gifsicle` 更适合做最后瘦身：

```bash
npx gifsicle -O3 --lossy=80 --colors 64 --resize-width 480 input.gif -o output.gif
```

`-O3` 做帧间优化，`--lossy` 开有损压缩，`--colors` 减色，`--resize-width` 缩尺寸。三者叠加通常比 sharp 单独压得更小。

所以真实工具链是：ffmpeg 控帧率，sharp 控尺寸和输出，gifsicle 做最后一遍优化。sharp 只是其中一环。

另一个出路是换格式。动画 WebP 和 AVIF 通常比 GIF 小很多，现代浏览器都支持。用 `<picture>` 做回退，GIF 留给不支持的客户端。

```ts
const webp = await sharp(input, { animated: true })
  .resize({ width: 480, withoutEnlargement: true })
  .webp({ quality: 70, effort: 4, loop: 0 })
  .toBuffer();
```

WebP 的 `quality` 对体积影响很大，70 左右通常肉眼看不出差别。`effort` 范围是 0 到 6，越高越慢。

## 安全、验收与坑

GIF 的压缩比可以很高，小文件解成巨大位图是常见攻击。三道防线：

1. 上传大小上限，比如 10MB；
2. `limitInputPixels` 限制总像素；
3. 限制并发和超时，单次处理超过 20 秒就放弃。

sharp 默认会按 CPU 核数开线程。容器只有 2 核时，压图会把 CPU 抢光，接口跟着变慢：

```ts
import sharp from 'sharp';

sharp.concurrency(2);
sharp.cache(false);
```

`concurrency` 限制 libvips 的线程数。`cache(false)` 关掉内部缓存，重复处理同一张图会慢一点，但内存峰值更可控，批量转码服务里值得开。

下面这组命令假设本地已经跑着示例项目。

```bash
curl -s -F "file=@demo.gif" \
  "localhost:3000/api/media/gif/compress?preset=web" | head -c 120

node -e "const s=require('sharp');s('out.gif').metadata().then(m=>console.log({pages:m.pages,pageHeight:m.pageHeight,width:m.width}))"

npx gifsicle --info out.gif | head -12

curl -s -F "file=@package.json" localhost:3000/api/media/gif/compress
```

【预期输出】

```text
{"before":5242880,"after":734003,"ratio":0.86,"frames":120,"data":"R0lGOD..."}
{ pages: 120, pageHeight: 270, width: 480 }
* out.gif 120 images
  logical screen 480x270
  global color table [64]
  loop forever
{"statusCode":400,"message":"只支持 GIF"}
```

判断压缩是否成功，不只看体积。帧数不能少，总时长不能变，第一帧不能花。这三条写进自动化测试，比人眼看可靠。

常见失败与恢复：

- 输出变成静态图：检查有没有传 `animated: true`；
- 压完反而更大：加“结果不小于原图就返回原图”的兜底；
- 透明边缘出现黑边：把 `colours` 从 32 调到 64 或 128；
- 动画速度变了：不要改 `delay`，除非产品明确要求变速；
- 进程内存飙高：调低 `limitInputPixels`，限制并发，必要时拆 worker。

常见坑：

| 写法 | 后果 |
| --- | --- |
| 忘记 `{ animated: true }` | 输出只剩第一帧 |
| 直接 `.gif()` 不给参数 | 默认接近无损，几乎压不下来 |
| 想靠 sharp 降帧率 | 没有这个能力，得用 ffmpeg 抽帧 |
| 只减色不去抖动 | 色带明显，体积也未必小 |
| 不设 `limitInputPixels` | 解压炸弹可以打满内存 |
| 同步处理大文件 | 事件循环和内存被占满，接口雪崩 |
| base64 返回大文件 | 响应多出约三分之一，容易超时 |
| 压缩后不校验帧数 | 输入损坏时可能只剩一帧 |
| 临时文件不清理 | 磁盘慢慢被写满 |
| 不比较原图大小 | 某些 GIF 越压越大 |

下一节做扫码登录，把二维码、轮询和一次性凭证串起来。

<!-- chapter-nav:start -->
---

← [11.10 用 Nest 实现 SSE 数据推送](10-用Nest实现SSE数据推送.md) · [返回教程目录](../../README.md) · [11.12 实现扫二维码登录](12-实现扫二维码登录.md) →
<!-- chapter-nav:end -->
