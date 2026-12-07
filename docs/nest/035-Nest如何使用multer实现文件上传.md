# 04.02 Nest 如何使用 multer 实现文件上传

上一节已经能把一个文件传到 Nest。

这一节先把文件上传接口用熟。

单文件、多文件、多字段、未知字段，都要能接住。最后再看文件应该放在哪。

![](./assets/0402-1-upload-routes.svg)

## 创建项目

终端

```bash
pnpm dlx @nestjs/cli@12 new nest-multer-upload \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

【预期输出】终端出现 `Successfully created project nest-multer-upload`。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/882bb2b261dc498e9c86eac064e9b71d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=928&h=658&s=268268&e=png&b=010101)

安装 multer 的类型声明：

终端

```bash
cd nest-multer-upload
pnpm add -D @types/multer
```

【预期输出】`package.json` 出现 `@types/multer`。

## 单文件上传

在 `AppController` 里加一个 `aaa` 路由：

`nest-multer-upload/src/app.controller.ts`

```ts
import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-node';

type UploadedFileInfo = {
  fieldname: string;
  originalname: string;
  mimetype: string;
  size: number;
  destination?: string;
  filename?: string;
  path?: string;
};

@Controller()
export class AppController {
  @Post('aaa')
  @UseInterceptors(FileInterceptor('aaa', { dest: 'uploads' }))
  uploadFile(
    @UploadedFile() file: UploadedFileInfo | undefined,
    @Body() body: { name?: string; age?: number },
  ) {
    if (!file) {
      throw new BadRequestException('aaa is required');
    }

    return {
      body,
      file: {
        originalname: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
        path: file.path,
      },
    };
  }
}
```

`FileInterceptor('aaa')` 只处理名为 `aaa` 的文件字段。请求里的其他普通字段不会进入文件对象。

`dest: 'uploads'` 让 multer 把文件写进 `uploads` 目录。

普通字段仍由 `@Body()` 读取。

启动：

终端

```bash
pnpm start:dev
```

【预期输出】终端出现 `Nest application successfully started`，项目里创建 `uploads` 目录。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3c4eb5949e5c4db58be3a5e609a9cfec~tplv-k3u1fbpfcp-watermark.image?)

参考里还演示了让 Nest 直接托管前端页面：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/753d11400bb24de990c88aed2747e5b7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1102&h=434&s=101648&e=png&b=1f1f1f)

这里换一种更接近实际开发的方式。

前端单独启动静态服务，所以先开 CORS：

`nest-multer-upload/src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.enableCors({ origin: 'http://localhost:8080' });
await app.listen(process.env.PORT ?? 3000);
```

`app.enableCors()` 允许 8080 端口的前端请求 3000 端口。浏览器跨域请求时，先看服务端有没有放行这个来源。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/880bed6b418146429c3ffefcf9fd122d~tplv-k3u1fbpfcp-watermark.image?)

启动静态服务：

终端

```bash
pnpm dlx http-server public -p 8080
```

【预期输出】终端显示 `Available on:` 和 `http://127.0.0.1:8080`。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/79133c8d30e24ac697a70f77a89beade~tplv-k3u1fbpfcp-watermark.image?)

创建上传页面：

`nest-multer-upload/public/index.html`

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>上传文件</title>
  </head>
  <body>
    <input id="fileInput" type="file" multiple />
    <script>
      const fileInput = document.querySelector('#fileInput');

      fileInput.onchange = async () => {
        const data = new FormData();
        data.set('name', '光');
        data.set('age', '20');
        data.set('aaa', fileInput.files[0]);

        const response = await fetch('http://localhost:3000/aaa', {
          method: 'POST',
          body: data,
        });

        console.log(await response.json());
      };
    </script>
  </body>
</html>
```

这段代码把普通字段和文件放进同一个 `FormData`。

浏览器会自动补上前面的 multipart 请求头。

浏览器打开 `http://localhost:8080`，选择一个文件：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e926c1cac43e4e7582582f3df856bc4b~tplv-k3u1fbpfcp-watermark.image?)

服务端收到文件对象，文件也进入 `uploads`：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f7c34f46db274df6bc550055de2135ae~tplv-k3u1fbpfcp-watermark.image?)

## 多文件上传

一个字段要传多个文件，把 `FileInterceptor` 换成 `FilesInterceptor`：

`nest-multer-upload/src/app.controller.ts`

```ts
import {
  Body,
  Controller,
  Post,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-node';

type UploadedFileInfo = {
  originalname: string;
  size: number;
  path: string;
};

@Controller()
export class AppController {
  @Post('bbb')
  @UseInterceptors(FilesInterceptor('bbb', 3, { dest: 'uploads' }))
  uploadFiles(
    @UploadedFiles() files: UploadedFileInfo[],
    @Body() body: { name?: string; age?: number },
  ) {
    return {
      body,
      files: files.map((file) => ({
        originalname: file.originalname,
        size: file.size,
        path: file.path,
      })),
    };
  }
}
```

`FilesInterceptor` 比 `FileInterceptor` 多一个 `s`。

第二个参数是最大文件数。超过 3 个，multer 会拒绝这次请求。

前端把多个文件放进同一个字段：

`nest-multer-upload/public/upload-many.js`

```js
export async function uploadMany(files) {
  const data = new FormData();
  data.set('name', '光');
  data.set('age', '20');

  for (const file of files) {
    data.append('bbb', file);
  }

  const response = await fetch('http://localhost:3000/bbb', {
    method: 'POST',
    body: data,
  });

  if (!response.ok) {
    throw new Error(`upload failed: ${response.status}`);
  }
  return response.json();
}
```

`FileList` 可以直接 `for...of`，不用先转成数组。每个元素都是 `File`，可以直接 append。

每个文件都用同一个字段名 `bbb`。服务端收到的是数组。

上传两个文件后，终端能看到两条文件记录：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/94658887fadf4555ad96831b807e7161~tplv-k3u1fbpfcp-watermark.image?)

## 多个字段各自传文件

字段不止一个，用 `FileFieldsInterceptor`：

`nest-multer-upload/src/app.controller.ts`

```ts
import {
  Body,
  Controller,
  Post,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-node';

type UploadedFileInfo = {
  originalname: string;
  path: string;
};

@Controller()
export class AppController {
  @Post('ccc')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'aaa', maxCount: 2 },
        { name: 'bbb', maxCount: 3 },
      ],
      { dest: 'uploads' },
    ),
  )
  uploadFileFields(
    @UploadedFiles()
    files: { aaa?: UploadedFileInfo[]; bbb?: UploadedFileInfo[] },
    @Body() body: { name?: string; age?: number },
  ) {
    return {
      body,
      aaa: files.aaa?.map((file) => file.originalname) ?? [],
      bbb: files.bbb?.map((file) => file.originalname) ?? [],
    };
  }
}
```

数组声明每个字段的名字和最大数量。`maxCount` 是上限，超过时 multer 会拒绝请求。

`@UploadedFiles()` 返回一个对象，键就是字段名。

前端分别 append：

`nest-multer-upload/public/upload-fields.js`

```js
export async function uploadFields(avatar, photos) {
  const data = new FormData();
  data.set('name', '光');
  data.set('age', '20');
  data.append('aaa', avatar);

  for (const photo of photos) {
    data.append('bbb', photo);
  }

  const response = await fetch('http://localhost:3000/ccc', {
    method: 'POST',
    body: data,
  });

  if (!response.ok) {
    throw new Error(`upload failed: ${response.status}`);
  }
  return response.json();
}
```

`avatar` 进 `aaa`，`photos` 进 `bbb`。字段名必须和拦截器里的 `name` 完全一致。

浏览器一次选四个文件，分别分配给两组字段：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/205af2332049409c99314f874019dcca~tplv-k3u1fbpfcp-watermark.image?)

后端分别拿到两组文件：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a613787305044330a21da8819748e3a1~tplv-k3u1fbpfcp-watermark.image?)

## 不知道字段名时

字段名由前端临时决定，用 `AnyFilesInterceptor`：

`nest-multer-upload/src/app.controller.ts`

```ts
import {
  Body,
  Controller,
  Post,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-node';

type UploadedFileInfo = {
  fieldname: string;
  originalname: string;
  path: string;
};

@Controller()
export class AppController {
  @Post('ddd')
  @UseInterceptors(AnyFilesInterceptor({ dest: 'uploads' }))
  uploadAnyFiles(
    @UploadedFiles() files: UploadedFileInfo[],
    @Body() body: Record<string, string>,
  ) {
    return {
      body,
      files: files.map((file) => ({
        fieldname: file.fieldname,
        originalname: file.originalname,
        path: file.path,
      })),
    };
  }
}
```

`AnyFilesInterceptor` 不看字段名。请求里出现多少个文件字段，它就收多少个。

每个文件对象里的 `fieldname` 仍会告诉你它来自哪个字段。

前端用四个不同字段名发文件：

`nest-multer-upload/public/upload-any.js`

```js
export async function uploadAny(files) {
  const data = new FormData();
  data.set('name', '光');
  data.set('age', '20');
  data.set('aaa', files[0]);
  data.set('bbb', files[1]);
  data.set('ccc', files[2]);
  data.set('ddd', files[3]);

  const response = await fetch('http://localhost:3000/ddd', {
    method: 'POST',
    body: data,
  });

  if (!response.ok) {
    throw new Error(`upload failed: ${response.status}`);
  }
  return response.json();
}
```

这段代码故意用了四个字段名。

后端不关心字段名，只把文件都收进数组。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ecb670f0f7c74247ae5d28ed67ba3b22~tplv-k3u1fbpfcp-watermark.image?)

## 自己决定目录和文件名

`dest` 只能指定目录。文件名由 multer 随机生成。

要自己控制，改用 `diskStorage`：

`nest-multer-upload/src/storage.ts`

```ts
import { mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { diskStorage } from 'multer';

export const storage = diskStorage({
  destination(_request, _file, callback) {
    const target = join(process.cwd(), 'my-uploads');
    try {
      mkdirSync(target, { recursive: true });
      callback(null, target);
    } catch (error) {
      callback(error as Error, '');
    }
  },
  filename(_request, file, callback) {
    const stamp = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const name = basename(file.originalname).replace(
      /[^\p{L}\p{N}._-]/gu,
      '_',
    );
    callback(null, `${file.fieldname}-${stamp}-${name}`);
  },
});
```

`destination` 决定目录。回调第一个参数是错误，第二个参数才是最终目录。

目录建不出来时，把错误交给第一个参数，multer 会终止这次上传。

`filename` 决定文件名。这里用时间戳、随机数和原文件名拼接。

`basename()` 去掉客户端传来的目录。后面的正则只保留字母、数字、点、下划线和短横线。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6a9c49812e6347ea85448ef02c47ecf6~tplv-k3u1fbpfcp-watermark.image?)

把 storage 放进拦截器：

`nest-multer-upload/src/app.controller.ts`

```ts
import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-node';
import { storage } from './storage.js';

type UploadedFileInfo = {
  originalname: string;
  path: string;
};

@Controller()
export class AppController {
  @Post('eee')
  @UseInterceptors(FileInterceptor('file', { storage }))
  uploadWithStorage(@UploadedFile() file: UploadedFileInfo) {
    return {
      originalname: file.originalname,
      path: file.path,
    };
  }
}
```

上传后，文件名会变成自定义格式，`file.path` 里能看到完整路径。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b18c4423b6f944588a6ed526493d98d0~tplv-k3u1fbpfcp-watermark.image?)

## 为什么和 multer 这么像

Nest 的文件拦截器就是 multer 的封装。

multer 用 `single()` 处理单个文件：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/70f7d2696cf74b92bc7717cb97e56b54~tplv-k3u1fbpfcp-watermark.image?)

`FileInterceptor` 内部也调用同样的方法：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0ec1738c231b404f987188d0a889d8d7~tplv-k3u1fbpfcp-watermark.image?)

multer 用 `array()` 处理同字段的多个文件：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d4c8d3a72bf5409b9063e63a4bab4b82~tplv-k3u1fbpfcp-watermark.image?)

`FilesInterceptor` 也一样：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2cf97274ab374920ae7ad7cef44c3782~tplv-k3u1fbpfcp-watermark.image?)

另外两个拦截器分别对应 `fields()` 和 `any()`：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f718fcfe8b1a40c983afcf6819374eb9~tplv-k3u1fbpfcp-watermark.image?)

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/88bfd8c8b8f54580b58c424d663465eb~tplv-k3u1fbpfcp-watermark.image?)

`@UploadedFile()` 和 `@UploadedFiles()` 只负责从 request 取文件：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/99c9bc9118334a67b02ec3f988e6ea3d~tplv-k3u1fbpfcp-watermark.image?)

串起来看，四个拦截器分别对应四个 multer 方法：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/13e71610bb544aa3bfa3660c1e89f588~tplv-k3u1fbpfcp-watermark.image?)

## 用 Pipe 校验文件

文件大小、类型都可以在 Pipe 里检查。

先写一个最小的大小 Pipe：

`nest-multer-upload/src/file-size-validation.pipe.ts`

```ts
import {
  ArgumentMetadata,
  HttpException,
  HttpStatus,
  Injectable,
  PipeTransform,
} from '@nestjs/common';

type UploadedFileInfo = {
  size: number;
};

@Injectable()
export class FileSizeValidationPipe implements PipeTransform {
  transform(
    value: UploadedFileInfo | undefined,
    _metadata: ArgumentMetadata,
  ) {
    if (!value || typeof value.size !== 'number') {
      throw new HttpException('文件不能为空', HttpStatus.BAD_REQUEST);
    }
    if (value.size > 10 * 1024) {
      throw new HttpException('文件大于 10 KB', HttpStatus.BAD_REQUEST);
    }
    return value;
  }
}
```

`transform()` 收到文件对象。它和普通参数的 Pipe 一样，返回原值或抛异常。

没有文件时也返回 400，不让空值掉进后面的判断。

文件大于 10 KB 时，直接抛 400。

把它放进 `@UploadedFile()`：

`nest-multer-upload/src/app.controller.ts`

```ts
import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-node';
import { FileSizeValidationPipe } from './file-size-validation.pipe.js';

type UploadedFileInfo = {
  originalname: string;
  size: number;
};

@Controller()
export class AppController {
  @Post('small')
  @UseInterceptors(FileInterceptor('aaa', { dest: 'uploads' }))
  uploadSmallFile(
    @UploadedFile(FileSizeValidationPipe) file: UploadedFileInfo,
  ) {
    return {
      originalname: file.originalname,
      size: file.size,
    };
  }
}
```

`@UploadedFile()` 可以接收 Pipe。传入类名时，Nest 会从容器里取实例。

文件进入 handler 之前，先执行 `FileSizeValidationPipe`。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4192a44fd2bd4116ba72c6f5b84ca935~tplv-k3u1fbpfcp-watermark.image?)

上传一个超过 10 KB 的文件：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/503b8d783e364a1d86f4e54dcae7a74a~tplv-k3u1fbpfcp-watermark.image?)

## 用 ParseFilePipe 校验

大小和类型校验很常见，Nest 已经封装好了。

`nest-multer-upload/src/app.controller.ts`

```ts
import {
  Controller,
  FileTypeValidator,
  MaxFileSizeValidator,
  ParseFilePipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-node';

type UploadedFileInfo = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer?: Buffer;
};

@Controller()
export class AppController {
  @Post('fff')
  @UseInterceptors(FileInterceptor('aaa'))
  uploadWithPipe(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({
            maxSize: 1000,
            errorMessage: '文件不能超过 1000 字节',
          }),
          new FileTypeValidator({ fileType: 'image/jpeg' }),
        ],
      }),
    )
    file: UploadedFileInfo,
  ) {
    return {
      originalname: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
    };
  }
}
```

`ParseFilePipe` 依次调用 validator。任何一个返回 `false`，整个请求就停在 400。

`MaxFileSizeValidator` 检查字节数。`FileTypeValidator` 读取文件头，判断真实类型，不只看客户端声明的 MIME。

这里用默认的内存存储，`buffer` 还在，类型校验才能读到文件内容。改用磁盘存储时，要自己确认 `buffer` 是否可用。

上传失败时返回 400：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e3399d79b81e413d8afbeab48e1e9b58~tplv-k3u1fbpfcp-watermark.image?)

错误消息可以自己改：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eb21c5bd18524ad682bb1963447a1213~tplv-k3u1fbpfcp-watermark.image?)

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e3c9e71974a24148872514e620c68491~tplv-k3u1fbpfcp-watermark.image?)

参考截图用了 `message`。Nest 12 里这个字段已经标记为废弃，新代码用 `errorMessage`：

`nest-multer-upload/src/app.controller.ts`

```ts
import {
  Controller,
  MaxFileSizeValidator,
  ParseFilePipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-node';

type UploadedFileInfo = {
  originalname: string;
  size: number;
};

@Controller()
export class AppController {
  @Post('limited')
  @UseInterceptors(FileInterceptor('aaa'))
  uploadLimited(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({
            maxSize: 1000,
            errorMessage: '文件不能超过 1000 字节',
          }),
        ],
      }),
    )
    file: UploadedFileInfo,
  ) {
    return {
      originalname: file.originalname,
      size: file.size,
    };
  }
}
```

`errorMessage` 可以是字符串，也可以是函数。函数能拿到文件信息，适合拼出更具体的提示。

字符串适合固定提示。函数适合把文件名、实际大小带进消息。

也可以自己写 validator：

`nest-multer-upload/src/my-file.validator.ts`

```ts
import { FileValidator } from '@nestjs/common';

type FileInfo = {
  originalname: string;
  mimetype: string;
  size: number;
};

function isFileInfo(value: unknown): value is FileInfo {
  return (
    typeof value === 'object' &&
    value !== null &&
    'originalname' in value &&
    typeof value.originalname === 'string' &&
    'mimetype' in value &&
    typeof value.mimetype === 'string' &&
    'size' in value &&
    typeof value.size === 'number'
  );
}

export class MyFileValidator extends FileValidator<
  Record<string, never>,
  FileInfo
> {
  constructor() {
    super({});
  }

  isValid(file?: FileInfo | FileInfo[] | Record<string, FileInfo[]>): boolean {
    if (!isFileInfo(file)) {
      return false;
    }
    return file.size <= 10 * 1024;
  }

  buildErrorMessage(file: unknown): string {
    const name = isFileInfo(file) ? file.originalname : 'unknown';
    return `文件 ${name} 大小超出 10 KB`;
  }
}
```

`isValid()` 返回 `false`，`ParseFilePipe` 就会调用 `buildErrorMessage()`。

在控制器里使用：

`nest-multer-upload/src/app.controller.ts`

```ts
import {
  Controller,
  ParseFilePipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-node';
import { MyFileValidator } from './my-file.validator.js';

type UploadedFileInfo = {
  originalname: string;
  mimetype: string;
  size: number;
};

@Controller()
export class AppController {
  @Post('custom-validator')
  @UseInterceptors(FileInterceptor('aaa'))
  uploadWithCustomValidator(
    @UploadedFile(
      new ParseFilePipe({
        validators: [new MyFileValidator()],
      }),
    )
    file: UploadedFileInfo,
  ) {
    return {
      originalname: file.originalname,
      size: file.size,
    };
  }
}
```

`ParseFilePipe` 接收自定义 validator。自定义类实现 `isValid()` 和 `buildErrorMessage()` 就能接进去。

validator 只关心规则，控制器不用写大小判断。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fe54b13c46c644648d512d1d7a695d51~tplv-k3u1fbpfcp-watermark.image?)

上传一个超限文件：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f92f91e62e20429f8385ecfa94f46cbe~tplv-k3u1fbpfcp-watermark.image?)

## 生产里不把用户文件放在应用服务器

单机 demo 写到 `uploads` 就够了。生产环境不行。

应用容器随时会重建，也可能同时跑多个副本。

本地文件系统是目录加文件，对象存储是 bucket 加 object：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c42affeadb6d4d7885ba4223fe8b6b49~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=954&h=656&s=50009&e=png&b=fefdfd)

对象存储里的对象由 id、内容和元数据组成。

控制台看到的“目录”只是按 key 前缀模拟出来的：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/20e190a20da341198e36f7e45060d1b1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=742&h=356&s=19427&e=png&b=ffffff)

前端把文件传给应用服务器，应用服务器再传对象存储，这条路会多走一遍流量：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b363bfe995714131b0f25dea6ad18822~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1302&h=302&s=29501&e=png&b=ffffff)

更常见的做法是浏览器直传：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d4a4d64a83884b6c8670c4ed09ccd716~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=842&h=514&s=38047&e=png&b=ffffff)

临时地址由服务端签名，有效期很短：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a4b44d3c76ae4c1ca38230fd09f5770e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1778&h=936&s=296704&e=png&b=fefefe)

## 用 RustFS 做本地对象存储

本地开发用 RustFS。它提供 S3 兼容接口。

终端

```bash
docker run -d --name rustfs \
  --restart unless-stopped \
  -p 9000:9000 \
  -p 9001:9001 \
  -v rustfs-data:/data \
  -e RUSTFS_ACCESS_KEY="<access-key>" \
  -e RUSTFS_SECRET_KEY="<secret-key>" \
  -e RUSTFS_ADDRESS=":9000" \
  -e RUSTFS_CONSOLE_ADDRESS=":9001" \
  -e RUSTFS_CONSOLE_ENABLE=true \
  -e RUSTFS_CORS_ALLOWED_ORIGINS="http://localhost:8080" \
  rustfs/rustfs:1.0.7 \
  /data
```

`9000` 是 S3 API 端口，`9001` 是控制台端口。浏览器上传和 SDK 都走 9000，控制台只用来查看 bucket。

`<access-key>` 和 `<secret-key>` 换成自己的值。

`RUSTFS_CORS_ALLOWED_ORIGINS` 填前端页面的来源。这里的前端跑在 8080；换成 Vite 时，改成 Vite 输出的地址。

创建 bucket：

终端

```bash
export AWS_ACCESS_KEY_ID="<access-key>"
export AWS_SECRET_ACCESS_KEY="<secret-key>"
aws s3 mb s3://nest-upload \
  --endpoint-url http://localhost:9000
```

【预期输出】终端显示 `make_bucket: nest-upload`。

安装 S3 SDK：

终端

```bash
pnpm add @aws-sdk/client-s3 @aws-sdk/s3-request-presigner @nestjs/config
```

【预期输出】三个依赖写入 `package.json`。

`nest-multer-upload/src/storage/storage.service.ts`

```ts
import { Inject, Injectable } from '@nestjs/common';
import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const S3_CLIENT = Symbol('S3_CLIENT');
export const S3_BUCKET = Symbol('S3_BUCKET');

@Injectable()
export class StorageService {
  constructor(
    @Inject(S3_CLIENT) private readonly client: S3Client,
    @Inject(S3_BUCKET) private readonly bucket: string,
  ) {}

  async presignPut(key: string, contentType: string, expiresIn = 600) {
    return getSignedUrl(
      this.client,
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: contentType,
      }),
      { expiresIn },
    );
  }

  async head(key: string) {
    return this.client.send(
      new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }
}
```

`presignPut()` 只签名，不传文件。它返回的 URL 让浏览器自己发 PUT，Nest 不接触文件字节。

`head()` 在上传完成后核对对象是否真的存在。

`nest-multer-upload/src/storage/storage.module.ts`

```ts
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { S3Client } from '@aws-sdk/client-s3';
import {
  S3_BUCKET,
  S3_CLIENT,
  StorageService,
} from './storage.service.js';

@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: S3_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const accessKeyId = config.get<string>('S3_ACCESS_KEY');
        const secretAccessKey = config.get<string>('S3_SECRET_KEY');
        if (!accessKeyId || !secretAccessKey) {
          throw new Error('S3_ACCESS_KEY and S3_SECRET_KEY are required');
        }

        return new S3Client({
          region: config.get<string>('S3_REGION') ?? 'us-east-1',
          endpoint: config.get<string>('S3_ENDPOINT'),
          forcePathStyle: true,
          credentials: { accessKeyId, secretAccessKey },
        });
      },
    },
    {
      provide: S3_BUCKET,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        config.get<string>('S3_BUCKET') ?? 'nest-upload',
    },
    StorageService,
  ],
  exports: [S3_CLIENT, S3_BUCKET, StorageService],
})
export class StorageModule {}
```

RustFS 走 path-style 地址，所以 `forcePathStyle: true`。

`S3_CLIENT` 和 `S3_BUCKET` 也要导出。下一节的分片服务会直接注入这两个 token。

`nest-multer-upload/.env`

```bash
S3_ENDPOINT=http://localhost:9000
S3_REGION=us-east-1
S3_ACCESS_KEY=<access-key>
S3_SECRET_KEY=<secret-key>
S3_BUCKET=nest-upload
```

`S3_ENDPOINT` 会写进预签名 URL，浏览器必须能访问这个地址。在 Docker 里跑 RustFS 时，`localhost` 指的是运行浏览器的这台电脑。

控制器只做三件事：校验参数、生成 key、签名。

`nest-multer-upload/src/upload/presign.controller.ts`

```ts
import {
  BadRequestException,
  Body,
  Controller,
  Post,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { StorageService } from '../storage/storage.service.js';

type PresignBody = {
  filename: string;
  contentType: string;
  size: number;
};

const MAX_BYTES = 20 * 1024 * 1024;

@Controller('uploads')
export class PresignController {
  constructor(private readonly storage: StorageService) {}

  @Post('presign')
  async presign(@Body() body: PresignBody) {
    if (
      typeof body.filename !== 'string' ||
      !body.filename ||
      typeof body.contentType !== 'string' ||
      !body.contentType
    ) {
      throw new BadRequestException('filename and contentType are required');
    }
    if (
      !Number.isInteger(body.size) ||
      body.size <= 0 ||
      body.size > MAX_BYTES
    ) {
      throw new BadRequestException(`size must be 1..${MAX_BYTES}`);
    }

    const key = `uploads/${randomUUID()}`;
    const url = await this.storage.presignPut(key, body.contentType);

    return {
      key,
      url,
      expiresIn: 600,
      originalName: body.filename.slice(0, 255),
    };
  }

  @Post('complete')
  async complete(@Body() body: { key: string }) {
    if (
      typeof body.key !== 'string' ||
      !body.key.startsWith('uploads/') ||
      body.key.includes('..')
    ) {
      throw new BadRequestException('invalid key');
    }

    const head = await this.storage.head(body.key).catch(() => undefined);
    if (!head) {
      throw new BadRequestException('object not found');
    }
    if ((head.ContentLength ?? 0) > MAX_BYTES) {
      throw new BadRequestException('file too large');
    }

    return {
      key: body.key,
      size: head.ContentLength,
      type: head.ContentType,
    };
  }
}
```

`key` 由服务端生成。客户端只拿得到签名后的地址，不能自己指定 bucket 里的路径。

客户端文件名不参与路径，避免 `../` 跳出 bucket。

`complete` 去对象存储查一次，不只听前端说“我传完了”。

把上传控制器和存储模块接进根模块：

`nest-multer-upload/src/app.module.ts`

```ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { PresignController } from './upload/presign.controller.js';
import { StorageModule } from './storage/storage.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    StorageModule,
  ],
  controllers: [AppController, PresignController],
})
export class AppModule {}
```

`ConfigModule.forRoot()` 读取 `.env`。`isGlobal: true` 让其他模块不用重复导入配置模块。

`StorageModule` 导出 `StorageService`，`PresignController` 才能注入它。

`PresignController` 必须写进 `controllers`，路由才会注册。

前端先要签名，再直传，最后确认：

`nest-multer-upload/web/src/upload-presigned.ts`

```ts
export async function uploadPresigned(file: File) {
  const presignResponse = await fetch('http://localhost:3000/uploads/presign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: file.name,
      contentType: file.type || 'application/octet-stream',
      size: file.size,
    }),
  });
  if (!presignResponse.ok) {
    throw new Error(`presign failed: ${presignResponse.status}`);
  }

  const presign = (await presignResponse.json()) as {
    key: string;
    url: string;
  };
  const putResponse = await fetch(presign.url, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  if (!putResponse.ok) {
    throw new Error(`put failed: ${putResponse.status}`);
  }

  const completeResponse = await fetch('http://localhost:3000/uploads/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: presign.key }),
  });
  if (!completeResponse.ok) {
    throw new Error(`complete failed: ${completeResponse.status}`);
  }
  return completeResponse.json();
}
```

这三步对应三个时机：选完文件要地址，拿到地址传字节，传完让服务端确认。任何一步失败，都要把错误交给调用方处理。

`PUT` 直接发往 `presign.url`，不要再拼后端地址。

小文件、需要立即裁剪或解析的文件，仍可以走 Nest 中转。

普通图片和附件走预签名直传。大文件还要分片，下一节展开。

## 参考链接

- [Nest 文件上传](https://docs.nestjs.com/http/file-upload)
- [multer](https://www.npmjs.com/package/multer)
- [AWS S3 预签名 URL](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)
- [RustFS Docker 安装](https://docs.rustfs.com/zh/installation/container/docker)

<!-- chapter-nav:start -->
---

← [04.01 multipart 报文与 multer 的作用](./034-multipart报文与multer的作用.md) · [返回教程目录](./README.md) · [04.03 大文件分片上传](./036-大文件分片上传.md) →
<!-- chapter-nav:end -->
