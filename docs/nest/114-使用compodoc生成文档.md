# 11.03 使用 Compodoc 生成文档

Nest 项目会有很多模块，模块之间相互依赖，模块里有 controller、provider。

项目一大，模块关系就很难从目录里看出来。

这时候可以用 compodoc 生成一份文档，把依赖关系画出来。

compodoc 原本给 Angular 生成文档。Angular 和 Nest 的目录结构接近，所以它也能读 Nest 项目。

先创建项目：

```bash
pnpm dlx @nestjs/cli@12 new compodoc-demo --package-manager pnpm --skip-tests
```

【预期输出】

```text
🚀  Successfully created project compodoc-demo
```

这段命令创建一个 Nest 12 项目。创建完成后，进入目录：

```bash
cd compodoc-demo
pnpm add -D @compodoc/compodoc@2.0.0
```

【预期输出】

```text
+ @compodoc/compodoc 2.0.0
```

这里把 compodoc 装在开发依赖里。它只在写文档和看依赖时用，线上运行不需要。

生成文档：

```bash
pnpm exec compodoc -p tsconfig.json -s -o
```

【预期输出】

```text
Documentation generated in ./documentation
```

`-p` 指定 `tsconfig.json`，`-s` 启动静态服务，`-o` 自动打开浏览器。

第一次打开会看到项目 README：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/47df7a17e54349809f98ad9cae4eabdb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1246&h=670&s=56502&e=png&b=181818)

页面里的 README 就是项目根目录的 `README.md`：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6ff2612a4d6148ac9e34136364748ef6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2136&h=1438&s=299871&e=png&b=fdfdfd)

改一下 README，重新执行同一条命令：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/883e1471264d4254b17272f7179adb6c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1328&h=944&s=158651&e=png&b=1c1c1c)

页面内容也跟着变了：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/050755c00629402aacd7b6f27cc09aeb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1490&h=1040&s=115146&e=png&b=fdfdfd)

Overview 上面是依赖图，下面是模块、controller 和 provider 的数量：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bbd969ac7ee34156884f7c834475139c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2532&h=1336&s=207004&e=png&b=fdfdfd)

再创建两个模块：

```bash
pnpm exec nest g resource aaa --no-spec
pnpm exec nest g resource bbb --no-spec
```

【预期输出】

```text
CREATE src/aaa/aaa.module.ts
CREATE src/bbb/bbb.module.ts
```

`--no-spec` 让生成结果保持最小。两个命令执行后，`src` 下会多出 `aaa` 和 `bbb` 两个目录。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2eee91ece02a44b5a1f1311460ec052a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=776&h=412&s=100199&e=png&b=191919)

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a39fed6d77454a6fbcb68012fe9739de~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=780&h=360&s=88181&e=png&b=191919)

在 `AaaModule` 里导出 `AaaService`：

```ts
// src/aaa/aaa.module.ts
import { Module } from '@nestjs/common';
import { AaaService } from './aaa.service.js';
import { AaaController } from './aaa.controller.js';

@Module({
  controllers: [AaaController],
  providers: [AaaService],
  exports: [AaaService],
})
export class AaaModule {}
```

`exports` 让别的模块能注入 `AaaService`。只写 `providers` 时，它只在本模块内部可见。

然后让 `BbbModule` 引入 `AaaModule`：

```ts
// src/bbb/bbb.module.ts
import { Module } from '@nestjs/common';
import { BbbService } from './bbb.service.js';
import { BbbController } from './bbb.controller.js';
import { AaaModule } from '../aaa/aaa.module.js';

@Module({
  imports: [AaaModule],
  controllers: [BbbController],
  providers: [BbbService],
})
export class BbbModule {}
```

这段代码把 `AaaModule` 放进 `imports`。`BbbService` 接下来就能使用 `AaaService`。

在 `BbbService` 里注入：

```ts
// src/bbb/bbb.service.ts
import { Injectable } from '@nestjs/common';
import { AaaService } from '../aaa/aaa.service.js';

@Injectable()
export class BbbService {
  constructor(private readonly aaaService: AaaService) {}

  findAll() {
    return this.aaaService.findAll();
  }
}
```

构造器参数会被 Nest 自动注入。这里没有 `new AaaService()`，实例由容器管理。

先启动项目：

```bash
pnpm start:dev
```

【预期输出】

```text
[Nest] LOG [NestApplication] Nest application successfully started
```

看到 `Nest application successfully started`，说明模块依赖没问题。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f42bca5192534333a1ba14beea6418b9~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1534&h=614&s=275578&e=png&b=181818)

浏览器打开 `http://localhost:3000/bbb`，能看到 `This action returns all bbb`：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/19bb581382514a4db7fcb7830c89794a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=812&h=248&s=24966&e=png&b=ffffff)

现在重新生成 compodoc：

```bash
pnpm exec compodoc -p tsconfig.json -s -o
```

【预期输出】

```text
Documentation generated in ./documentation
```

依赖图会显示 `AppModule` 引入 `AaaModule` 和 `BbbModule`，`AaaModule` 导出 `AaaService`：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4e2f65a59f4e4a9a86b34c8748fdfe92~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1548&h=1284&s=140377&e=png&b=ffffff)

不同颜色代表 Module、Provider 和 Exports。模块多起来以后，看依赖图比翻 `imports` 快。

点左侧 Modules，可以单独看每个模块：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ee7548ad946641d68d96ab273d9ec054~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2334&h=1004&s=171232&e=png&b=fdfdfd)

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5167be109f8245faa4d533cd6ac35a7d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2160&h=1098&s=162601&e=png&b=fdfdfd)

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4141dce1360f4286b660ec150a552529~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2378&h=1086&s=181131&e=png&b=fdfdfd)

Controller、Service 和其他 class 也会列出来。点进去能看到属性、方法和参数：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4b50a3f4efb44fed8f058b495c584d68~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2206&h=1260&s=173584&e=png&b=fdfdfd)

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a58345f247864d2ab8af833aba937b64~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1800&h=1322&s=195763&e=png&b=fdfdfd)

项目交接时，这份文档能让人先看结构，再看代码。

compodoc 的命令行选项不少。`--theme` 可以换主题：

```bash
pnpm exec compodoc -p tsconfig.json -s -o --theme postmark
```

【预期输出】

```text
Documentation generated in ./documentation
```

可选主题有 `gitbook`、`laravel`、`original`、`material`、`postmark`、`readthedocs`、`stripe`、`vagrant`。

换主题后的页面：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/799ce8ea459d449a80b007a1c72fa83f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2266&h=1250&s=211864&e=png&b=fdfdfd)

每次都把这些参数写全很麻烦。可以在项目根目录新建 `.compodoc.json`：

```json
{
  "port": 8888,
  "theme": "postmark",
  "output": "docs/code",
  "name": "会议室预订系统（后端）"
}
```

这段配置固定了端口、主题、输出目录和项目名。配置文件里的字段和命令行选项基本一一对应。

生成时用 `-c` 指定配置：

```bash
pnpm exec compodoc -p tsconfig.json -s -o -c .compodoc.json
```

【预期输出】

```text
Documentation generated in docs/code
```

`-c` 读入 `.compodoc.json`。执行后页面会使用配置里的端口、主题和名称。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eaefa079eef24d669f77f20db59edb4e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1558&h=1170&s=120468&e=png&b=fcfcfc)

如果页面能打开，但模块和类全是空的，先看 `-p` 指向的 tsconfig。

Nest 12 根目录的 `tsconfig.json` 可能只有 project references。compodoc 不展开 references，就找不到源码。

生成失败时，先看命令输出的报错，再检查 `include` 有没有覆盖到源码目录。

这种情况改传 `tsconfig.app.json`：

```bash
pnpm exec compodoc -p tsconfig.app.json -s -o
```

【预期输出】

```text
Documentation generated in ./documentation
```

`tsconfig.app.json` 的 `include` 覆盖 `src/**/*.ts`，解析结果才完整。

生成静态文件时去掉 `-s`：

```bash
pnpm exec compodoc -p tsconfig.app.json -d docs/code
```

【预期输出】

```text
Documentation generated in docs/code
```

`-d` 指定输出目录。命令执行后，`docs/code/index.html` 就是入口。

代码文档会暴露内部类名、字段名和注释。只放内网，或者加登录，不要直接挂到公网。

## 参考链接

- [compodoc 官方文档](https://compodoc.app/)
- [compodoc 命令行选项](https://compodoc.app/guides/options.html)
- [Nest 官方文档：Module](https://docs.nestjs.com/modules)

<!-- chapter-nav:start -->
---

← [11.02 用 Scalar 与 Redoc 展示 API 文档](./113-用Scalar与Redoc展示API文档.md) · [返回教程目录](./README.md) · [11.04 Node 如何发邮件](./115-Node如何发邮件.md) →
<!-- chapter-nav:end -->
