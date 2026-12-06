# 04.02 Nest 如何使用 multer 实现文件上传

上一节先看了一次 multipart 请求的报文，也看到了 `FileInterceptor` 和 `@UploadedFile()` 的最小用法。
Nest 把解析和接收收进了一行装饰器，代码短了，但多了一个必须搞清楚的问题：文件是什么时候被收下的，校验又是什么时候跑的。

先认识三个东西，这一章的坑全绕着它们转。

拦截器（interceptor）是包在 handler（真正处理这个接口的方法）外面的执行层。
03.04 节讲过：它能读取进入 handler 前的上下文，也能修改返回结果。
`FileInterceptor` 只使用进入 handler 之前那一段：先把文件收下来，再交给后面的管道和 handler。

管道（Pipe）只处理传给 handler 的参数，格式不对就抛出异常。
`ParseFilePipe` 是专门检查上传文件的管道。

装饰器是写在方法或参数上的声明，比如 `@UseInterceptors(...)`、`@UploadedFile()`。
Nest 启动时读取这些声明，确定哪个方法需要拦截器、哪个参数需要管道（02.04 节讲过装饰器的基础）。

Nest 处理一个请求的顺序是固定的：

![图 04.02-1 拦截器与管道的先后顺序](../../assets/0402-1-interceptor-pipe-order.svg)

> **图 04.02-1** 文件先由拦截器收下，管道才开始校验；顺序决定了 buffer 是否还在。

这个顺序产生一个容易忽略的结果：文件已经收完、流已经关掉，Pipe 才开始校验。
因为 `FileInterceptor` 是拦截器，跑在前半段；`ParseFilePipe` 是管道，排在它后面。
后面的报错大多与这个先后关系有关。

## 两行装饰器背后是什么

### 两行装饰器能用，换成磁盘就报错

先看一个只收小图的版本。它用默认的 `memoryStorage`，并在 `@UploadedFile()` 上挂了 `ParseFilePipe` 和 `FileTypeValidator`，所以两行装饰器就能工作：

```ts
// src/upload/upload.types.ts
export type UploadedFile = {
  originalname: string;
  mimetype: string;
  size: number;
  path: string;
  buffer?: Buffer;
};
```

这个类型先放在 `upload.types.ts`，下面的控制器和 Service 都复用它。

```ts
import {
  ParseFilePipe,
  FileTypeValidator,
  UploadedFile as UploadedFileDecorator,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-node';
import type { UploadedFile } from './upload.types.js';

@Post()
@UseInterceptors(FileInterceptor('file'))
upload(
  @UploadedFileDecorator(
    new ParseFilePipe({
      validators: [
        new FileTypeValidator({
          fileType: /^image\/(png|jpeg|webp)$/,
        }),
      ],
    }),
  )
  file: UploadedFile,
) {
  return { name: file.originalname, size: file.size };
}
```

现在把 storage 换成 `diskStorage`，其他不动。文件边收边写临时盘，同一个请求会返回 422：

```text
Validation failed (file buffer is not available; file type validation could not be performed; ...)
```

报错写的是“buffer 不可用”，并没有说“类型不对”。原因不在 `diskStorage` 本身，而在 `FileTypeValidator`：它靠 `file.buffer` 读文件头，磁盘模式只留下 `file.path`，校验器拿不到内容，只能报错。

如果一开始就没挂 `ParseFilePipe`，换成 `diskStorage` 不会报这个错。控制器会正常拿到 `file.path`，只是后续代码不能再读 `file.buffer`。先分清“存储方式变了”和“校验器依赖 buffer”这两件事，再决定是改校验器，还是改存储。

文件落在哪、Pipe 能拿到什么、Service 该在哪一步接手，这三个问题由同一个顺序决定。
顺序理清了，报错就不用猜。

### 两行装饰器背后是一个拦截器

`FileInterceptor`、`MulterModule` 都从 `@nestjs/platform-node` 导入。
它本身不解析 multipart（04.01 节讲过报文结构），只把 multer 中间件包进 Interceptor：调用 `multer.single(fieldName)`，解析完把结果挂到请求上，再让 `@UploadedFile()` 取出来。

所以 04.01 节讲的 boundary、limits、storage 全部作数，Nest 只是换了挂载位置。
位置很关键：`FileInterceptor` 在管道之前就把活干完了，`@UploadedFile()` 上的 `ParseFilePipe` 要到管道阶段才开始工作。
也就是说：multer 早就把文件写完、关掉流了，Pipe 才开始检查大小和类型。

顺便把四个装饰器认全，它们分别对应 multer 的四个方法：

- `FileInterceptor(fieldName, options?)` → `.single()`，单文件。
- `FilesInterceptor(fieldName, maxCount?, options?)` → `.array()`，同字段多文件。
- `FileFieldsInterceptor([{ name, maxCount }], options?)` → `.fields()`，不同字段各收各的。
- `AnyFilesInterceptor(options?)` → `.any()`，不限字段名。

它们都来自 `@nestjs/platform-node`；而 `@UploadedFile()`、`@UploadedFiles()`、`ParseFilePipe` 来自 `@nestjs/common`。

## 内存还是磁盘，决定了 Pipe 能看见什么

两种存储引擎的差别不只是“存哪儿”，还决定了 `file` 对象上有没有 `buffer`。

| | memoryStorage（默认） | diskStorage |
| --- | --- | --- |
| 字节在哪 | `file.buffer`（Buffer） | `file.path`（临时文件） |
| 默认文件名 | 无 | 32 位随机串，无扩展名 |
| 内存占用 | 约等于文件大小 × 并发数 | 一个流的小缓冲 |
| 适合 | 小图、要先读内容再决定 | 大文件、视频、压缩包 |

Nest 默认用 `memoryStorage`。
所以上面那个“两行装饰器”的例子，文件其实一直在内存里，只是你没看见。

`memoryStorage` 在这里有一个直接好处：`FileTypeValidator` 能工作。
它判断类型时不看 `mimetype` 字段，读的是 `file.buffer` 的头几个字节，用来比对魔数（04.01 节讲过文件头）。
内存模式下 buffer 存在，校验器能读到内容；一旦换成 `diskStorage`，`file.buffer` 是 `undefined`，校验器拿不到内容，只能抛错。

把 storage 换成 `diskStorage`、其他不动，请求返回：

```json
{
  "message": "Validation failed (file buffer is not available; file type validation could not be performed; expected type is /^image\\/(png|jpeg|webp)$/)",
  "error": "Unprocessable Entity",
  "statusCode": 422
}
```

而同样用 `memoryStorage`，传一个内容是 `hello`、声明成 `image/png` 的文件，报的是另一句：

```json
{
  "message": "Validation failed (file type could not be detected from its content; expected type is /^image\\/(png|jpeg|webp)$/)",
  "error": "Unprocessable Entity",
  "statusCode": 422
}
```

两次都返回 422，但原因不同：前一条在读不到 buffer 时就停了，后一条读到了内容，只是魔数对不上。

两句错误要分开看：前一句是“无法检查”，后一句是“检查了，内容不对”。
前者是配置问题，后者才是业务拒绝。
生产环境把这两种混成一句，排查会很痛苦。

怎么选？三条路，按场景挑：

1. 只收小图（≤2 MB）：`memoryStorage` + `FileTypeValidator`。代码最少、校验最严，代价是并发上传时内存会涨。
2. 收大文件：`diskStorage`，类型校验自己写。落盘之后读文件头，放进 Service：就是 04.01 节的 `detectImageMime`。
3. 既要大文件又要统一校验：自定义 `FileValidator`。继承抽象类 `FileValidator`，在 `isValid(file)` 里按 `file.path` 读文件头，绕开对 `buffer` 的依赖。

第 2 条最常用，因为它顺手把“读魔数、算哈希、换正式路径”串成了一条线，代码只写一处。

## 配置该收到模块里

两行装饰器适合演示，不适合项目。
实际项目里 storage、limits、fileFilter 会被多个 Controller 共用，应该收进模块：

`MulterModule` 和 `FileInterceptor` 从 `@nestjs/platform-node` 导入，但 `diskStorage` 仍是 multer 自己的导出。示例工程只声明了 platform-node，所以要先把它和类型声明装成直接依赖：

```bash
pnpm add multer@2.5.0
pnpm add -D @types/multer@2.3.0
```

```ts
// src/upload/upload.module.ts
import { Module, UnsupportedMediaTypeException } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-node';
import { diskStorage } from 'multer';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

const ALLOWED = /^image\/(png|jpeg|webp)$/;

@Module({
  imports: [
    MulterModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        storage: diskStorage({
          destination: join(process.cwd(), 'storage', 'tmp'),
          filename: (_req, _file, cb) => cb(null, `${randomUUID()}.part`),
        }),
        limits: {
          fileSize: Number(config.get<string>('UPLOAD_MAX_BYTES')),
          files: 1,
          fields: 10,
          parts: 20,
        },
        fileFilter: (_req, file, cb) => {
          if (!ALLOWED.test(file.mimetype)) {
            cb(new UnsupportedMediaTypeException(`unsupported type: ${file.mimetype}`));
            return;
          }
          cb(null, true);
        },
      }),
    }),
  ],
})
export class UploadModule {}
```

`registerAsync` 的理由和 `ThrottlerModule.forRootAsync` 一样：配置来自 `ConfigService`，而它得等 `ConfigModule` 初始化完才可注入。
写成同步的 `register({...})`，就只能在模块加载时读 `process.env`，测试也没法替换。

`ConfigService.get` 有个必须记住的细节：它不做类型转换。
`.env` 里写 `UPLOAD_MAX_BYTES=5242880`，读出来是字符串，不会自动变成数字。
把字符串直接传给 multer，启动时会报错：

```text
[config] raw = "5242880" typeof = string
ERROR [ExceptionHandler] TypeError: Expected limits.fileSize to be a non-negative integer or Infinity
```

这段输出用于说明失败路径，复现时以本机日志为准。

multer 拿到字符串做断言失败，进程直接起不来。
报错看着像 multer 的锅，实际是自己少了一个 `Number()`。
同类问题在 `PORT`、`REDIS_TTL`、`MAX_CONNECTIONS` 上都会复现：数字型配置读出来必须转，或者在 `registerAs` 工厂里统一转。

另一个细节是合并规则。
Nest 12 的 multer 封装会把路由级 `FileInterceptor('file', { limits })` 与模块级默认值按 key 合并。
所以 Controller 里写 `limits: { fileSize: 1024 }`，模块里的 `files: 1` 依然生效。
“路由级配置覆盖模块级”这种直觉是错的，是合并。

## 落盘、验证与失败恢复

### 落盘只是开始

`diskStorage` 写出来的文件有两个特点：名字是 UUID + `.part`，位置在 `storage/tmp`。
它只是内容还没被确认的临时文件。
完整的收尾要四步：

```ts
// src/upload/upload.service.ts
import type { UploadedFile } from './upload.types.js';

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

@Injectable()
export class UploadService {
  private readonly filesDir = join(process.cwd(), 'storage', 'files');

  async finalize(file: UploadedFile): Promise<{ key: string; sha256: string; type: string }> {
    const type = await this.detect(file.path);            // 1. 读文件头定性
    const ext = type === undefined ? undefined : EXT[type];
    if (type === undefined || ext === undefined) {
      await rm(file.path, { force: true });               // 2. 不合格就地删掉
      throw new UnsupportedMediaTypeException('content does not look like an allowed image');
    }
    const sha256 = await this.hash(file.path);             // 3. 算内容指纹
    const day = new Date().toISOString().slice(0, 10);
    const key = `${day}/${sha256}.${ext}`;
    await mkdir(join(this.filesDir, day), { recursive: true });
    await rename(file.path, join(this.filesDir, key));     // 4. 原子改名到正式目录
    return { key, sha256, type };
  }
}
```

这段 `finalize` 按四步收尾：读文件头定性、删不合格文件、算哈希、原子改名到正式目录。任何一步失败，都别把临时文件留在盘上。

第 2 步很容易漏。
`ParseFilePipe` 校验失败时，较新的 Nest 12 会自动清理已落盘的文件；但你自己在 Service 里抛的错，它管不着。
少写一步 `rm`，`storage/tmp` 里就会留下一个 `.part`：字节落盘了、请求返回 415、文件永远留在那儿。
上传目录的垃圾就是这么攒出来的，还得靠定时任务扫 mtime 清。

第 4 步的 `rename` 有一个物理限制：只能在同一块卷内原子完成。
`storage/tmp` 和 `storage/files` 如果在容器里挂了两个 volume，`rename` 会抛 `EXDEV: cross-device link not permitted`。
要么把两者放在同一个挂载点下，要么退化成“复制 + 删除”：但那样不再原子，中途崩溃会留半个文件。
选前者，路径规划时就把 `storage/` 当成整体挂。

用内容哈希做文件名还有个副作用：天然去重。
两个用户传同一张图，落到同一个 key，数据库两条记录指向同一个对象，存储只花一份钱。
代价是删除要引用计数，或者干脆不删：图片资源通常按生命周期整体清理，不做单条删除。

### 真跑一遍

以下输出来自早先 Nest 12.4.0、multer 2.5.0 的运行记录，没有在 12.6.3 复跑。

```bash
pnpm start:dev
# [Nest] LOG [NestApplication] Nest application successfully started +0ms

# 1. 正常上传，同时带一个文本字段
curl -s -w " [%{http_code}]\\n" \
  -F "file=@fixtures/pixel.png;type=image/png" \
  -F "caption=活动海报" \
  http://localhost:3000/api/uploads
# {"key":"2026-11-06/c414cd0e...ce77.png","sha256":"c414cd0e...ce77",
#  "type":"image/png","name":"pixel.png","size":70,"caption":"活动海报"} [201]
```

正常上传会同时返回文件 key、哈希、类型、原文件名、大小和文本字段。后面的失败用例都用同一个接口。

```bash
# 2. 内容与声明不符
curl -s -w " [%{http_code}]\\n" -F "file=@fixtures/fake.png;type=image/png" http://localhost:3000/api/uploads
# {"message":"content does not look like an allowed image: image/png",
#  "error":"Unsupported Media Type","statusCode":415} [415]

# 3. 没带文件
curl -s -w " [%{http_code}]\\n" -X POST http://localhost:3000/api/uploads
# {"message":"File is required","error":"Unprocessable Entity","statusCode":422} [422]

# 4. 类型不在白名单，在 fileFilter 阶段就被拒
curl -s -w " [%{http_code}]\\n" -F "file=@fixtures/fake.png;type=text/plain" http://localhost:3000/api/uploads
# {"message":"unsupported type: text/plain","error":"Unsupported Media Type","statusCode":415} [415]

# 5. 超过 5 MB
head -c 6291456 /dev/zero > /tmp/big.png
curl -s -w " [%{http_code}]\\n" -F "file=@/tmp/big.png;type=image/png" http://localhost:3000/api/uploads
# {"message":"File too large","error":"Payload Too Large","statusCode":413} [413]
```

第二条到第五条分别覆盖内容不符、缺文件、白名单外类型和超限。四个状态码对应四种失败原因，前端可以精确分支。
注意第 3 条：字段缺失返回的是 422 而不是 400，因为 `errorHttpStatusCode` 设成了 422，`ParseFilePipe` 对“文件不存在”和“文件不合格”一视同仁。
想区分，就在 Pipe 里用 `exceptionFactory`，或者在 handler 开头手写 `if (!file) throw new BadRequestException()`。

落盘结果也确认一下：

```bash
find storage/files -type f
# storage/files/2026-11-06/c414cd0e...ce77.png
ls storage/tmp
# （空）
```

正式目录里只有校验通过的文件，临时目录已经清空。下面三个坑都不在 multer 本身，但都会让上传失败。

## 三个会浪费半天的坑

第一个：`tsx` 下构造器注入拿到 `undefined`。

这个问题和 multer 无关，但第一次用 `tsx` 跑 Nest 就会撞上。
tsx 底层是 esbuild，它不实现 `emitDecoratorMetadata`。Nest 靠反射拿到的构造参数类型是空的，DI 不知道要注入谁。
表现是：

```text
TypeError: Cannot read properties of undefined (reading 'finalize')
```

两种解法：显式注入 `constructor(@Inject(UploadService) private readonly uploads: UploadService) {}`，参数装饰器不依赖元数据；或者改用 `nest start` / `tsc` 编译，或换 SWC（支持产出元数据）。
生产环境本来就走 `nest build`，所以这只在本地热跑时出现。
知道原因，看到 `undefined` 就不会去怀疑模块没导入。

第二个：`fileType` 传字符串和传正则是两种语义。

`fileType: 'image/png'` 是精确匹配 MIME，`fileType: /^image\//` 是前缀匹配。
两者都不看扩展名。
想更严就用 `{ fileType: /^image\/(png|jpeg|webp)$/ }`，别把 `skipMagicNumbersValidation` 设成 `true` 去“绕过 buffer 错误”：那等于关掉内容检查，只信客户端声明。

`FileTypeValidator` 还有两个选项：`fallbackToMimetype`（魔数识别失败时退回声明的 MIME）和 `overrideMimeType`（用识别结果覆盖 `file.mimetype`）。
前者让校验变松，后者让后续代码拿到实际类型；两者都只在能读到内容时才有效。

第三个：字段名必须和前端一字不差。

`FileInterceptor('file')` 只接 `name="file"` 的那一段。
前端写成 `avatar`，`@UploadedFile()` 就是 `undefined`，然后 Pipe 报 422“File is required”：看着像前端没传，实际是名字不匹配。
调试时先用 `curl -F "file=@..."` 确认服务端，再去查前端。

## 照这张表挑写法

| 需求 | 写法 |
| --- | --- |
| 单文件 | `@UseInterceptors(FileInterceptor('file'))` + `@UploadedFile()` |
| 多文件同字段 | `FilesInterceptor('files', 9)` + `@UploadedFiles()` |
| 多文件不同字段 | `FileFieldsInterceptor([{ name: 'cover', maxCount: 1 }])` |
| 校验大小/类型 | `ParseFilePipeBuilder().addMaxSizeValidator().addFileTypeValidator().build()` |
| 全局默认配置 | `MulterModule.registerAsync({ useFactory })` |
| 静态访问 | `app.useStaticAssets(dir, { prefix: '/files/' })` |

`useStaticAssets` 要留意两点：目录传绝对路径（`join(process.cwd(), 'storage', 'files')`），否则工作目录一变就 404；再用 `setHeaders` 给响应补 `X-Content-Type-Options: nosniff`，防止浏览器把图片当 HTML 执行。
更稳的做法是走对象存储的预签名 URL，静态目录只留给本地开发。

下一节处理另一种上传：文件大到一次传不完，或者网络一断就得从头再来。
分片上传把“一次请求”拆成“一组请求”，幂等、断点续传、合并时机这些新问题会一起冒出来。


<!-- chapter-nav:start -->
---

← [04.01 multipart 报文与 multer 的作用](01-multipart报文与multer的作用.md) · [返回教程目录](../../README.md) · [04.03 大文件分片上传](03-大文件分片上传.md) →
<!-- chapter-nav:end -->
