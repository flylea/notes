# 第 107 章 Nest 如何使用 multer 实现文件上传

上一章已经理解 multipart 报文和 multer 的分工。

这一章把文件上传接口逐个用熟。

单文件、多文件、多字段、未知字段，都要能接住。
最后再看文件应该放在哪。

![](../assets/0402-1-upload-routes.svg)

## 创建项目

终端

```bash
pnpm dlx @nestjs/cli@12 new nest-multer-upload \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

命令成功后会创建 `nest-multer-upload` 目录，终端显示项目安装完成。

![](../assets/67-multer-01.png)

安装 multer 的类型声明：

终端

```bash
cd nest-multer-upload
pnpm add -D @types/multer
```

安装完成后，`package.json` 的 `devDependencies` 中会出现 `@types/multer`。

## 在模块里设置默认选项

如果多个上传路由使用相同的目录和限制，不要在每条路由重复写 `FileInterceptor` 的 options。
可以在根模块里注册 `MulterModule`：

`nest-multer-upload/src/app.module.ts`

```ts
import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-node';
import { AppController } from './app.controller.js';

@Module({
  imports: [
    MulterModule.register({
      dest: './upload',
      limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
      },
    }),
  ],
  controllers: [AppController],
})
export class AppModule {}
```

路由上的拦截器选项优先级更高。
NestJS 12.0.4 起，路由和模块的 `limits` 会按字段合并：路由只写 `limits.fileSize` 时，模块里的 `limits.files` 仍然保留。

NestJS 12.5 起，路由选项里值为 `undefined` 或 `null` 的字段会被忽略，模块默认值继续生效。
某条路由想解除模块限制时，要显式写 `Infinity`。

配置来自环境变量时，使用 `registerAsync`：

```ts
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-node';

@Module({
  imports: [
    ConfigModule,
    MulterModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => ({
        dest: config.get<string>('MULTER_DEST') ?? './upload',
        limits: {
          fileSize: Number(config.get<string>('UPLOAD_MAX_BYTES') ?? 5_242_880),
        },
      }),
    }),
  ],
})
export class AppModule {}
```

`useFactory` 可以注入配置服务。
也可以写一个实现 `MulterOptionsFactory` 接口的类，再通过 `useClass` 交给 `MulterModule`，适合选项来自多个服务、需要复用的情况。

## 单文件上传：FileInterceptor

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

`FileInterceptor('aaa')` 只处理名为 `aaa` 的文件字段。
请求里的其他普通字段不会进入文件对象。

`dest: 'uploads'` 让 multer 把文件写进 `uploads` 目录。

普通字段仍由 `@Body()` 读取。

启动：

终端

```bash
pnpm start:dev
```

启动后终端出现 `Nest application successfully started`，项目根目录下会创建 `uploads` 目录。

![](../assets/67-multer-02.png)

另一种做法是让 Nest 直接托管前端静态文件：

![](../assets/67-multer-03.png)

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

`app.enableCors()` 允许 8080 端口的前端请求 3000 端口。
浏览器跨域请求时，先看服务端有没有放行这个来源。

![](../assets/67-multer-04.png)

启动静态服务：

终端

```bash
pnpm dlx http-server public -p 8080
```

终端会显示 `Available on:` 和本地地址 `http://127.0.0.1:8080`。

![](../assets/67-multer-05.png)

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

![](../assets/67-multer-06.png)

服务端收到文件对象，文件也进入 `uploads`：

![](../assets/66-multipart-03.png)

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

第二个参数是最大文件数。
超过 3 个，multer 会拒绝这次请求。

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

`FileList` 可以直接 `for...of`，不用先转成数组。
每个元素都是 `File`，可以直接 append。

每个文件都用同一个字段名 `bbb`。
服务端收到的是数组。

上传两个文件后，终端能看到两条文件记录：

![](../assets/67-multer-07.png)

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

数组声明每个字段的名字和最大数量。
`maxCount` 是上限，超过时 multer 会拒绝请求。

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

`avatar` 进 `aaa`，`photos` 进 `bbb`。
字段名必须和拦截器里的 `name` 完全一致。

浏览器一次选四个文件，分别分配给两组字段：

![](../assets/67-multer-08.png)

后端分别拿到两组文件：

![](../assets/67-multer-09.png)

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

`AnyFilesInterceptor` 不看字段名。
请求里出现多少个文件字段，它就收多少个。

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

![](../assets/67-multer-10.png)

## 只接收文本字段时

有些表单只发送文本字段，不允许带文件。
用 `NoFilesInterceptor` 代替 `AnyFilesInterceptor`：

`nest-multer-upload/src/app.controller.ts`

```ts
import {
  Body,
  Controller,
  Post,
  UseInterceptors,
} from '@nestjs/common';
import { NoFilesInterceptor } from '@nestjs/platform-node';

@Controller()
export class AppController {
  @Post('text-form')
  @UseInterceptors(NoFilesInterceptor())
  handleMultipartText(@Body() body: Record<string, string>) {
    return body;
  }
}
```

它仍按 `multipart/form-data` 解析普通字段，但请求里只要出现文件 part，就抛出 `BadRequestException`。
适合“文本字段要用 multipart 编码，但业务不允许上传附件”的场景。

## 自己决定目录和文件名

`dest` 只能指定目录。
文件名由 multer 随机生成。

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

`destination` 决定目录。
回调第一个参数是错误，第二个参数才是最终目录。

目录建不出来时，把错误交给第一个参数，multer 会终止这次上传。

`filename` 决定文件名。
这里用时间戳、随机数和原文件名拼接。

`basename()` 去掉客户端传来的目录。
后面的正则只保留字母、数字、点、下划线和短横线。

![](../assets/67-multer-11.png)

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

![](../assets/67-multer-12.png)

`dest` 只能决定目录，文件名由 multer 随机生成；`diskStorage` 可同时控制目录和文件名，文件对象里出现 `destination`、`filename` 和 `path`，没有 `buffer`。

NestJS 12.2 起，如果 Pipe 拒绝文件（例如 `ParseFilePipe` 校验失败），处理方法不会执行，已经写入磁盘的文件会在错误响应发送后自动删除。
业务处理方法执行后抛错不在这个自动清理范围里，要在自己的 `try/finally` 或后续清理任务里删除文件。

## 为什么和 multer 这么像

Nest 的文件拦截器就是 multer 的封装。

multer 用 `single()` 处理单个文件：

![](../assets/67-multer-13.png)

`FileInterceptor` 内部也调用同样的方法：

![](../assets/67-multer-14.png)

multer 用 `array()` 处理同字段的多个文件：

![](../assets/67-multer-15.png)

`FilesInterceptor` 也一样：

![](../assets/67-multer-16.png)

另外两个拦截器分别对应 `fields()` 和 `any()`：

![](../assets/67-multer-17.png)

![](../assets/67-multer-18.png)

`@UploadedFile()` 和 `@UploadedFiles()` 只负责从 request 取文件：

![](../assets/67-multer-19.png)

串起来看，四个拦截器分别对应四个 multer 方法：

![](../assets/67-multer-20.png)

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

`transform()` 收到文件对象。
它和普通参数的 Pipe 一样，返回原值或抛异常。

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

`@UploadedFile()` 可以接收 Pipe。
传入类名时，Nest 会从容器里取实例。

文件进入 handler 之前，先执行 `FileSizeValidationPipe`。

![](../assets/67-multer-21.png)

上传一个超过 10 KB 的文件：

![](../assets/67-multer-22.png)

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

`ParseFilePipe` 依次调用 validator。
任何一个返回 `false`，整个请求就停在 400。

`MaxFileSizeValidator` 检查字节数。
`FileTypeValidator` 读取文件头，判断真实类型，不只看客户端声明的 MIME。

这里用默认的内存存储，`buffer` 还在，类型校验才能读到文件内容。
改用磁盘存储时，要自己确认 `buffer` 是否可用。

上传失败时返回 400：

![](../assets/67-multer-23.png)

错误消息可以自己改：

![](../assets/67-multer-24.png)

![](../assets/67-multer-25.png)

旧代码里可能会看到 `message`。
Nest 12 已将它标记为废弃，新代码统一使用 `errorMessage`：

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

`errorMessage` 可以是字符串，也可以是函数。
函数能拿到文件信息，适合拼出更具体的提示。

字符串适合固定提示。
函数适合把文件名、实际大小带进消息。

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

`ParseFilePipe` 接收自定义 validator。
自定义类实现 `isValid()` 和 `buildErrorMessage()` 就能接进去。

validator 只关心规则，控制器不用写大小判断。

![](../assets/67-multer-26.png)

上传一个超限文件：

![](../assets/67-multer-27.png)

## 用 ParseFilePipeBuilder 组合常见校验

常见的大小与类型校验可以直接用 `ParseFilePipeBuilder` 拼起来。
它负责创建 validator，只需要传选项：

`nest-multer-upload/src/app.controller.ts`

```ts
import {
  Controller,
  HttpStatus,
  ParseFilePipeBuilder,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-node';

type UploadedFileInfo = {
  originalname: string;
  mimetype: string;
  size: number;
};

@Controller()
export class AppController {
  @Post('builder')
  @UseInterceptors(FileInterceptor('file'))
  uploadWithBuilder(
    @UploadedFile(
      new ParseFilePipeBuilder()
        .addFileTypeValidator({ fileType: 'jpeg' })
        .addMaxSizeValidator({ maxSize: 1000 })
        .build({
          errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
          fileIsRequired: false,
        }),
    )
    file: UploadedFileInfo | undefined,
  ) {
    return file
      ? {
          originalname: file.originalname,
          mimetype: file.mimetype,
          size: file.size,
        }
      : { skipped: true };
  }
}
```

`errorHttpStatusCode` 指定校验失败时的状态码，默认是 400。
`fileIsRequired` 默认是 `true`；设为 `false` 后，请求没有文件也能进入处理方法。

如果一组 validator 在多个路由复用，把它们放进单独文件并导出数组，再传给 `new ParseFilePipe({ validators })`，不要在每条路由重复构造。

## 解析阶段的数量和嵌套限制

`limits.fileSize` 控制单个文件大小，`limits.files` 控制文件数量，`limits.fields` 控制普通字段数量，`limits.parts` 控制文本字段与文件 part 的总数。
超限发生在解析阶段，路由方法不会收到请求。

NestJS 12.5 起，`limits.parts` 默认是 1000，与 Fastify 保持一致。
把 `limits.files` 或 `maxCount` 设置到 1000 以上时，如果 `parts` 没同步提高，请求仍会因为 part 总数超限而返回 400。
需要更高值就同时设置，或者设成 `Infinity` 解除限制。

NestJS 12.7 起，字段名可以形成嵌套对象或数组，例如 `user[address][city]`、`tags[2]`。
`fieldNestingDepth` 默认限制 5 层，`fieldArrayIndexLimit` 默认限制数组下标到 1000。
两个值都可以设为 `Infinity`。
这些默认值是应用层保护，避免一个请求构造超深对象或巨大数组。

## 生产里不把用户文件放在应用服务器

单机 demo 写到 `uploads` 就够了。
生产环境不行。

应用容器随时会重建，也可能同时跑多个副本。

本地文件系统是目录加文件，对象存储是 bucket 加 object：

![](../assets/67-multer-28.png)

对象存储里的对象由 id、内容和元数据组成。

控制台看到的“目录”只是按 key 前缀模拟出来的：

![](../assets/67-multer-29.png)

前端把文件传给应用服务器，应用服务器再传对象存储，这条路会多走一遍流量：

![](../assets/67-multer-30.png)

更常见的做法是浏览器直传：

![](../assets/67-multer-31.png)

临时地址由服务端签名，有效期很短：

![](../assets/67-multer-32.png)

## 用 RustFS 做本地对象存储

本地开发用 RustFS。
它提供 S3 兼容接口。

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

`9000` 是 S3 API 端口，`9001` 是控制台端口。
浏览器上传和 SDK 都走 9000，控制台只用来查看 bucket。

`<access-key>` 和 `<secret-key>` 换成自己的值。

`RUSTFS_CORS_ALLOWED_ORIGINS` 填前端页面的来源。
这里的前端跑在 8080；换成 Vite 时，改成 Vite 输出的地址。

创建 bucket：

终端

```bash
export AWS_ACCESS_KEY_ID="<access-key>"
export AWS_SECRET_ACCESS_KEY="<secret-key>"
aws s3 mb s3://nest-upload \
  --endpoint-url http://localhost:9000
```

创建成功后，终端会显示 `make_bucket: nest-upload`。

安装 S3 SDK：

终端

```bash
pnpm add @aws-sdk/client-s3 @aws-sdk/s3-request-presigner @nestjs/config
```

安装完成后，这三个依赖会写入 `package.json` 的 `dependencies`。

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

`presignPut()` 只签名，不传文件。
它返回的 URL 让浏览器自己发 PUT，Nest 不接触文件字节。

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

`S3_CLIENT` 和 `S3_BUCKET` 也要导出。
下一节的分片服务会直接注入这两个 token。

`nest-multer-upload/.env`

```bash
S3_ENDPOINT=http://localhost:9000
S3_REGION=us-east-1
S3_ACCESS_KEY=<access-key>
S3_SECRET_KEY=<secret-key>
S3_BUCKET=nest-upload
```

`S3_ENDPOINT` 会写进预签名 URL，浏览器必须能访问这个地址。
在 Docker 里跑 RustFS 时，`localhost` 指的是运行浏览器的这台电脑。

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

`key` 由服务端生成。
客户端只拿得到签名后的地址，不能自己指定 bucket 里的路径。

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

`ConfigModule.forRoot()` 读取 `.env`。
`isGlobal: true` 让其他模块不用重复导入配置模块。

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

这三步对应三个时机：选完文件要地址，拿到地址传字节，传完让服务端确认。
任何一步失败，都要把错误交给调用方处理。

`PUT` 直接发往 `presign.url`，不要再拼后端地址。

小文件、需要立即裁剪或解析的文件，仍可以走 Nest 中转。

普通图片和附件走预签名直传。
大文件还要分片，下一节展开。

## 内容检查不要只停在魔数

魔数证明“文件开头像某种格式”，不能证明整个文件安全。
一个文件可以拥有合法 PNG 头，后面夹带脚本、超大解码尺寸或损坏的数据块；PDF 可以内嵌 JavaScript 和外部链接；Office 压缩包可能包含宏。

如果服务器只把文件当二进制保存和转发，大小与魔数检查能降低一部分风险。
如果文件会被浏览器解析、交给图片库解码或第三方工具处理，还要做结构校验。

图片可以用图像库解码，检查宽高与像素总量，超过上限就拒绝，再重新编码为 PNG、JPEG 或 WebP。
重新编码会丢弃元数据和夹带内容，也能挡住动画炸弹和畸形解码器输入。
PDF 应隔离预览或转成图片；压缩包要限制解压后的总大小和文件数，防止 Zip Slip 与压缩炸弹。

文件类型至少要看文件头。
PNG 以 `89 50 4E 47 0D 0A 1A 0A` 开头，JPEG 以 `FF D8 FF` 开头，PDF 以 `%PDF-` 开头，WebP 的前 4 个字节是 `RIFF`，第 8 到第 12 个字节是 `WEBP`：

```ts
function startsWithBytes(buffer: Buffer, bytes: number[]) {
  return bytes.every((byte, index) => buffer[index] === byte);
}

export function detectFileType(buffer: Buffer) {
  if (
    startsWithBytes(buffer, [
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ])
  ) {
    return { mimeType: 'image/png', extension: 'png' };
  }
  if (startsWithBytes(buffer, [0xff, 0xd8, 0xff])) {
    return { mimeType: 'image/jpeg', extension: 'jpg' };
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: 'webp' };
  }
  if (startsWithBytes(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return { mimeType: 'application/pdf', extension: 'pdf' };
  }
  return null;
}
```

这个函数只返回白名单里的类型。
要接收 Excel 或压缩包，需要按格式继续补魔数和结构检查，不能只用扩展名替代白名单。

MIME 类型以服务端检测结果为准并写入数据库。
下载时 `Content-Type` 用白名单值，`Content-Disposition` 默认 `attachment`，同时设置 `X-Content-Type-Options: nosniff`，禁止浏览器把上传内容猜成 HTML。

## 写入失败、清理与归属授权

文件字段写错时，`@UploadedFile()` 会得到 `undefined`，接口返回 400。
先核对前端 `form.append('file', file)` 和后端 `FileInterceptor('file')` 的字段名是否一致。

文件过大返回 413 时，依次检查 `limits.fileSize`、模块默认值和 Nginx 的 `client_max_body_size`。
文件头不在白名单里返回 415，不要通过前端改扩展名绕过。
校验失败后仍会留下磁盘临时文件时，要检查 Nest 版本和错误发生在解析阶段还是业务处理阶段。

上传中断或数据库写入失败会留下临时文件或孤儿文件。
临时文件使用唯一后缀，失败时立刻删除；进程崩溃留下的旧文件由后台清理任务按时间删除。
数据库记录和文件本体不在同一个事务里，删除接口要记录状态并允许重试。

保存文件时使用服务端生成的随机名字，原始文件名只放数据库展示字段。
先写临时文件，再用 `rename` 改成最终名字，最后写数据库元数据：

```ts
import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const detected = detectFileType(file.buffer);
if (!detected) {
  throw new BadRequestException('unsupported file type');
}

const storedName = `${randomUUID()}.${detected.extension}`;
const finalPath = resolve(uploadDir, storedName);
const tempPath = `${finalPath}.${randomUUID()}.tmp`;

await mkdir(uploadDir, { recursive: true });
await writeFile(tempPath, file.buffer, { mode: 0o600 });
await rename(tempPath, finalPath);
```

拼接后还要确认最终路径仍在 `uploadDir` 内。
数据库写入失败时删除已经落盘的文件，避免留下没有记录的孤儿文件。

附件要记录所有者和所属业务对象，例如会议室附件同时记录 `ownerId` 和 `roomId`。
下载、替换、删除前检查当前用户是否有对应权限；`ownerId` 从登录身份取得，不能信请求体里的值。
不存在返回 404，存在但无权访问返回 403。

删除时先在数据库标记 `deleting` 或 `deletedAt`，事务提交后再删物理文件。
先删文件而数据库失败会出现指向空文件的记录；先删数据库而物理文件失败会留下孤儿文件。
两种失败都要能被后台核对任务发现并补偿。

单机本地磁盘只适合练习。
多副本部署时，实例 A 保存的文件在实例 B 上不存在，应改用共享存储或对象存储。
私有对象存储仍然需要服务端生成短期签名、检查用户归属，不能把 bucket 设成公共读。

## 本章小结

Nest 用 `FileInterceptor`、`FilesInterceptor`、`FileFieldsInterceptor`、`AnyFilesInterceptor` 和 `NoFilesInterceptor` 把不同形态的 multipart 请求接住。
文件大小限制在解析阶段设置，不能用进入 Controller 后的判断代替。

原文件名、扩展名和 MIME 都来自客户端。
服务端要生成存储名、限制文件大小与数量，并用魔数和结构校验确认内容。
校验失败的磁盘文件由 Nest 12.2 及以后版本在响应后清理，业务处理失败时仍需主动删除临时文件。

单机练习可以写本地磁盘。
生产多副本、多容器部署要使用对象存储或共享存储，并让 Nest 只负责鉴权、签名和元数据。

下一章把文件切成固定大小的分片，分别上传后由服务端合并成完整文件。

## 参考链接

- [Nest 文件上传与流式响应](https://docs.nestjs.com/http/file-upload)
- [multer](https://www.npmjs.com/package/multer)
- [AWS S3 预签名 URL](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)
- [RustFS Docker 安装](https://docs.rustfs.com/zh/installation/container/docker)
- [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)

---

← [第 106 章 multipart 报文与 multer 的作用](106-multipart报文与multer的作用.md) · [返回教程目录](../README.md) · [第 108 章 大文件分片上传](108-大文件分片上传.md) →
