# 11.11 基于 sharp 实现 GIF 压缩工具

不知道你有没有需要压缩 GIF 的场景，我是经常用到。

公众号的图片最大支持 10M，但我录制出来的 GIF 经常超过 10M。

比如这样一张图：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/534f62e9f98a4d89ab5074b33e355b03~tplv-k3u1fbpfcp-watermark.image?)

在编辑器里上传，会提示超过 10M：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6488ca24bfc548f2a9d12be840328983~tplv-k3u1fbpfcp-watermark.image?)

这时候就需要压缩，不然文章发不了。

我在百度搜 GIF 压缩，找到了一个工具：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5a77546139604ab99b174650a17d3c89~tplv-k3u1fbpfcp-watermark.image?)

它确实能解决我的问题：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d9f0958bf3004e5f929067bc8930bbf9~tplv-k3u1fbpfcp-watermark.image?)

但是要花钱：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/abfb01d8086a400f923bdf9b5ca94ce5~tplv-k3u1fbpfcp-watermark.image?)

一年 148，对一个小工具来说挺贵。

但这是刚需，总不能不发文章。

于是去年年底我开了一年的会员：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ecb82df4b2464e58ac0003323c68bd4d~tplv-k3u1fbpfcp-watermark.image?)

最近发现有 npm 包可以做这件事，没必要买会员。

当时我的心情是这样的：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/56098a7eaefc43488e4917f3e5d6fd5a~tplv-k3u1fbpfcp-watermark.image?)

这个包就是 sharp，它用来处理各种图片：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fbb3d4cb491247b9a341561383cdded4~tplv-k3u1fbpfcp-watermark.image?)

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/006b0a681c464318849f695afefd71be~tplv-k3u1fbpfcp-watermark.image?)

它可以调整大小、旋转、调色、合成图片。

这些功能我用不到，我只关心 GIF 压缩。

看了文档，大概这样用：

`compress.mjs`

```js
import sharp from 'sharp';

await sharp('1.image.gif', {
  animated: true,
  limitInputPixels: false,
})
  .gif({ colours: 10 })
  .toFile('2.image.gif');
```

这段代码读取 `1.image.gif`，把颜色压到 10 种，再写到 `2.image.gif`。

先建一个临时项目，装上 sharp：

```bash
pnpm init
pnpm add sharp
```

【预期输出】

```text
+ sharp 0.34.x
```

这里生成 `package.json` 并安装 sharp。把 `compress.mjs` 和 `1.image.gif` 放在同一目录，再执行：

```bash
node compress.mjs
```

【预期输出】

```text
2.image.gif
```

这里会生成 `2.image.gif`，只有 2.7M：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/969d2190fe7b4b1282d6d2ed4d77e9d8~tplv-k3u1fbpfcp-watermark.image?)

要知道原来的 `1.image.gif` 有 21M：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ba702430da5a414bba766f271a3ddf82~tplv-k3u1fbpfcp-watermark.image?)

打开看看：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/558424b82d2d4f1b8211f6ce34139e6a~tplv-k3u1fbpfcp-watermark.image?)

没什么问题。

回过头看这段代码：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/26b6de2e70e2465c95e205c55773edfd~tplv-k3u1fbpfcp-watermark.image?)

`animated: true` 是读取所有帧。不写只读第一帧。

`limitInputPixels: false` 是不限制像素数。默认太大图片会报错。

然后是输出参数：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fe371950ef354b7eb302e86e00540b51~tplv-k3u1fbpfcp-watermark.image?)

`colours` 是颜色数量，默认 256。

色彩不丰富的图片，可以把 `colours` 设小一点。

把 `colours` 设成 2，图片就变成这样：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/035a108ea6e941728632fc5f42002ab1~tplv-k3u1fbpfcp-watermark.image?)

体积也更小：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cf5e6418996f435c8c237e97de3cb87f~tplv-k3u1fbpfcp-watermark.image?)

具体怎么设颜色数量和压缩力度，还是看需求。

总之，完全可以用 sharp 自己做 GIF 压缩，没必要买会员。

不过网页体验更好一点。我们也来写一个。

用 Vite 创建前端项目：

```bash
pnpm create vite-plus gif-compression-frontend --template react-ts
cd gif-compression-frontend
pnpm install
```

【预期输出】

```text
Scaffolding project in ./gif-compression-frontend...
Done.
```

这里生成一个 React + TypeScript 项目，开发服务默认跑在 `5173` 端口。

创建过程会装依赖，终端输出类似这样：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ab409f4fc3724b30ad962140239eab2d~tplv-k3u1fbpfcp-watermark.image?)

装 antd 和请求库：

```bash
pnpm add antd @ant-design/icons axios
```

【预期输出】

```text
+ antd
+ @ant-design/icons
+ axios
```

这里装上传组件、图标和 axios。后面的上传和压缩都靠它们。

先改 `src/App.tsx`，确认 antd 能用：

`gif-compression-frontend/src/App.tsx`

```tsx
import { DatePicker } from 'antd';

function App() {
  return (
    <div>
      <DatePicker />
    </div>
  );
}

export default App;
```

这段代码只渲染一个日期选择器，用来确认 antd 样式加载正常。

启动开发服务：

```bash
pnpm dev
```

【预期输出】

```text
Local: http://localhost:5173/
```

终端出现 `Local: http://localhost:5173/`，说明前端起来了。

浏览器打开：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f3a83edc815544e28ec8795f8352b9b2~tplv-k3u1fbpfcp-watermark.image?)

antd 引入成功。

然后写上传文件的界面：

`gif-compression-frontend/src/App.tsx`

```tsx
import { InboxOutlined } from '@ant-design/icons';
import { message, Upload } from 'antd';
import type { UploadProps } from 'antd';

const { Dragger } = Upload;

const props: UploadProps = {
  name: 'file',
  action: 'http://localhost:3005/upload',
  onChange(info) {
    const { status } = info.file;
    if (status === 'done') {
      message.success(`${info.file.name} 文件上传成功`);
    } else if (status === 'error') {
      message.error(`${info.file.name} 文件上传失败`);
    }
  },
};

const App = () => (
  <Dragger {...props}>
    <p className="ant-upload-drag-icon">
      <InboxOutlined />
    </p>
    <p className="ant-upload-text">点击或拖拽文件到这个区域来上传</p>
  </Dragger>
);

export default App;
```

这里 `name` 要和后端 `FileInterceptor('file')` 的字段名一致。

`action` 是上传地址，antd 会用 POST 把文件发过去。

界面大概这样：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cd025c87d4eb44db962c184e6a7d2da0~tplv-k3u1fbpfcp-watermark.image?)

antd 发请求时会带上文件：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e619fef32305427f988e5c2f95a90d43~tplv-k3u1fbpfcp-watermark.image?)

再用 Nest 写后端接收。

创建项目：

```bash
pnpm dlx @nestjs/cli@12 new gif-compression-backend \
  --package-manager pnpm --skip-tests
cd gif-compression-backend
pnpm add sharp @nestjs/platform-node@^12.6.3
```

【预期输出】

```text
🚀  Successfully created project gif-compression-backend
```

这里创建 Nest 12 项目，装上 sharp 和 `NodeAdapter`。

改 `src/main.ts`，启用 CORS，端口改成 3005：

`gif-compression-backend/src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.enableCors({ origin: 'http://localhost:5173' });
await app.listen(3005);
```

这里用 Nest 12 的 `NodeAdapter`，只允许 5173 的前端跨域请求 3005。

跑起来：

```bash
pnpm start:dev
```

【预期输出】

```text
[Nest] LOG [NestApplication] Nest application successfully started
```

终端出现 `Nest application successfully started`，服务就起来了。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7fafdf617a144d24abc95c2aca3fbf94~tplv-k3u1fbpfcp-watermark.image?)

浏览器访问 `http://localhost:3005`，能看到 `Hello World!`：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e57f1de80ce843d19453c223eb3bd111~tplv-k3u1fbpfcp-watermark.image?)

然后加上传接口。

`FileInterceptor` 从 `@nestjs/platform-node` 导入：

`gif-compression-backend/src/app.controller.ts`

```ts
import {
  BadRequestException,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-node';

type UploadedFileInfo = {
  originalname: string;
  mimetype: string;
  size: number;
  path: string;
};

@Controller()
export class AppController {
  @Post('upload')
  @UseInterceptors(FileInterceptor('file', { dest: 'uploads' }))
  uploadFile(@UploadedFile() file: UploadedFileInfo | undefined) {
    if (!file) {
      throw new BadRequestException('file is required');
    }
    return file.path;
  }
}
```

这段代码提取 `file` 字段，把文件写进 `uploads` 目录，再返回服务端路径。

`dest` 是临时目录。文件名由 multer 随机生成，避免重名覆盖。

前端上传地址保持 `http://localhost:3005/upload`，请求一下：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1956716d40b84b81b8fc46d74717b753~tplv-k3u1fbpfcp-watermark.image?)

提示上传成功，服务端也打印了文件信息：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/85560f4437134a878f38d6c5870d4896~tplv-k3u1fbpfcp-watermark.image?)

`uploads` 目录里能看到这个文件：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dd39a9a51a554bbea2148e7fe52468cc~tplv-k3u1fbpfcp-watermark.image?)

用浏览器打开，就是刚上传的 GIF：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/530b9987a7d9417792668927fc61fd4e~tplv-k3u1fbpfcp-watermark.image?)

上传成功后，前端就能拿到服务端路径：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7179b1164b514fcd8c5f192d410ba3c0~tplv-k3u1fbpfcp-watermark.image?)

命令行也能验证：

```bash
curl -s -F 'file=@1.image.gif' http://localhost:3005/upload
```

这里返回 `uploads/` 下面的一串文件名。记下它，下一步压缩要用。

【预期输出】

```text
uploads/8f3c1a9b2d4e
```

然后实现压缩接口：

`gif-compression-backend/src/app.controller.ts`

```ts
import {
  BadRequestException,
  Controller,
  Get,
  ParseIntPipe,
  Query,
  Res,
} from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import { existsSync } from 'node:fs';
import sharp from 'sharp';

@Controller()
export class AppController {
  @Get('compression')
  async compression(
    @Query('path') filePath: string,
    @Query('color', ParseIntPipe) color: number,
    @Query('effort', ParseIntPipe) effort: number,
    @Res() response: NodeResponse,
  ) {
    if (!existsSync(filePath)) {
      throw new BadRequestException('文件不存在');
    }

    const data = await sharp(filePath, {
      animated: true,
      limitInputPixels: false,
    })
      .gif({ colours: color, effort })
      .toBuffer();

    response.setHeader('Content-Type', 'image/gif');
    response.setHeader(
      'Content-Disposition',
      'attachment; filename="dest.gif"',
    );
    response.end(data);
  }
}
```

这里接收 `path`、`color`、`effort` 三个查询参数。

`ParseIntPipe` 把字符串转成数字。传 `abc` 会直接返回 400。

`effort` 是 GIF 的压缩力度，范围 1 到 10。数值越高，压缩越慢，文件通常越小。

这段代码调 sharp 压缩，再把二进制写进响应：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/afb256bd73dc479c8978477a4dbe607f~tplv-k3u1fbpfcp-watermark.image?)

先传一个不存在的路径：

```bash
curl -s 'http://localhost:3005/compression?path=uploads/nope&color=10&effort=7'
```

这里会返回 400 和 `文件不存在`。说明检查生效了。

【预期输出】

```json
{"message":"文件不存在","error":"Bad Request","statusCode":400}
```

页面上能看到这条报错：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/260fce890e1749a19d65ccdf676dc953~tplv-k3u1fbpfcp-watermark.image?)

服务端也收到了参数：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/28ee09d44a1f4d148cbaeb529788e28b~tplv-k3u1fbpfcp-watermark.image?)

再传真实路径：

```bash
curl -s -o dest.gif -w '%{http_code} %{size_download}\n' \
  'http://localhost:3005/compression?path=uploads/8f3c1a9b2d4e&color=10&effort=7'
```

这里会返回状态码和下载字节数，当前目录多出一个 `dest.gif`。

【预期输出】

```text
200 2748312
```

换成存在的路径后，接口返回 `success`：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a8d438617d364fd1857dced1be249a26~tplv-k3u1fbpfcp-watermark.image?)

服务端也确认找到了文件：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/87e16f47a1ed4d7b92a0afbd6c2bf26b~tplv-k3u1fbpfcp-watermark.image?)

压缩后的文件会直接下载：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5a3d7046afee4724b453590ed269928e~tplv-k3u1fbpfcp-watermark.image?)

浏览器访问接口，也会直接下载压缩后的文件：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/96ede0c962514ba086287a3cfde2d17b~tplv-k3u1fbpfcp-watermark.image?)

接下来把前端表单补上。

`gif-compression-frontend/src/App.tsx`

表单的代码大概是这些：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6d394163b762486cbdebc2ae5dc4f4fa~tplv-k3u1fbpfcp-watermark.image?)

```tsx
import { useState } from 'react';
import { InboxOutlined } from '@ant-design/icons';
import { Button, Form, Input, message, Upload } from 'antd';
import type { UploadProps } from 'antd';
import axios from 'axios';

const { Dragger } = Upload;

type CompressValues = {
  color?: number;
  effort?: number;
};

const App = () => {
  const [filePath, setFilePath] = useState('');
  const [fileName, setFileName] = useState('');

  const compress = async (values: CompressValues) => {
    const response = await axios.get('http://localhost:3005/compression', {
      params: {
        color: values.color ?? 256,
        effort: values.effort ?? 7,
        path: filePath,
      },
      responseType: 'arraybuffer',
    });

    const blob = new Blob([response.data], { type: 'image/gif' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    message.success('压缩成功');
  };

  const props: UploadProps = {
    name: 'file',
    action: 'http://localhost:3005/upload',
    onChange(info) {
      if (info.file.status === 'done') {
        setFilePath(info.file.response ?? '');
        setFileName(info.file.name);
        message.success(`${info.file.name} 文件上传成功`);
      } else if (info.file.status === 'error') {
        message.error(`${info.file.name} 文件上传失败`);
      }
    },
  };

  return (
    <Form style={{ width: 500, margin: '50px auto' }} onFinish={compress}>
      <Form.Item label="颜色数量" name="color">
        <Input placeholder="默认 256" />
      </Form.Item>
      <Form.Item label="压缩力度" name="effort">
        <Input placeholder="默认 7，范围 1 到 10" />
      </Form.Item>
      <Form.Item>
        <Dragger {...props}>
          <p className="ant-upload-drag-icon">
            <InboxOutlined />
          </p>
          <p className="ant-upload-text">点击或拖拽文件到这个区域来上传</p>
        </Dragger>
      </Form.Item>
      <Form.Item>
        <Button type="primary" htmlType="submit">
          压缩
        </Button>
      </Form.Item>
    </Form>
  );
};

export default App;
```

这里用 `filePath` 保存上传接口返回的路径，用 `fileName` 保存下载时的文件名。

提交时把三个参数发给压缩接口，`responseType` 设成 `arraybuffer`。

拿到二进制后，用 `Blob` 和 `URL.createObjectURL` 生成下载链接。

`link.download` 指定文件名，`link.click()` 触发下载。

三个参数都能拿到：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1faf57685f884ac0a38e4ccf9db97bce~tplv-k3u1fbpfcp-watermark.image?)

整个流程跑通：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2ddffc405b3d48808f43b0e7512a5c1d~tplv-k3u1fbpfcp-watermark.image?)

拿最开始那个 21M 的文件试，压缩后是 2.7M。

和付费网站压缩的结果差不多：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5b2acf5de1f34d89bfade7eb3da7516a~tplv-k3u1fbpfcp-watermark.image?)

更重要的是，不用再交会员费。

流程可以画成一张图：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/03dc4ab868a04400a8f7e0aa1a8cccf5~tplv-k3u1fbpfcp-watermark.image?)

前端上传文件，后端返回路径。前端再带着路径和压缩参数请求压缩接口，后端返回二进制文件。

有几点要注意。

`path` 直接来自前端，不能原样信任。生产环境要限制在固定目录内，防止 `../../etc/passwd` 这类路径穿越。

`color` 和 `effort` 也要限制范围。`colours` 超出 2 到 256，sharp 可能报错。`effort` 超出 1 到 10，也会报错。

GIF 没有 `compressionLevel` 参数。控制压缩力度的是 `effort`，不要照搬 PNG 的参数。

本地 `uploads` 只适合临时文件。压缩完就删，不要长期保存。

生产环境把临时文件放 RustFS 这类 S3 兼容对象存储。上传返回对象 key，压缩时从对象存储读，结果再写回去，并给临时对象设置过期时间。

## 参考链接

- [sharp 官方文档](https://sharp.pixelplumbing.com/)
- [sharp GIF 输出参数](https://sharp.pixelplumbing.com/api-output#gif)
- [Nest 官方文档：File upload](https://docs.nestjs.com/http/file-upload)
- [Ant Design Upload](https://ant.design/components/upload-cn)

<!-- chapter-nav:start -->
---

← [11.10 用 Nest 实现 SSE 数据推送](./121-用Nest实现SSE数据推送.md) · [返回教程目录](./README.md) · [11.12 实现扫二维码登录](./123-实现扫二维码登录.md) →
<!-- chapter-nav:end -->
