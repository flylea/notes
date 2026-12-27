# 第 53 章 Compodoc 与 API 文档工具

## 从代码生成内部结构文档

打开会议室项目时，调用方需要的是接口地址和响应格式。
维护代码的人还要知道哪个模块导入了数据库、控制器依赖哪些服务，以及一个方法在哪里被调用。

这些关系写在 TypeScript 代码里，却不能只靠目录名称看出来。
Compodoc 会扫描 Nest 项目，把模块、控制器、Provider、依赖关系和注释整理成静态网页。

它面向维护代码的人；前面用 Swagger 生成的 OpenAPI 面向接口调用方。
两份文档的读者不同，不需要互相替代。

先创建项目：

```bash
pnpm dlx @nestjs/cli@12 new compodoc-demo --package-manager pnpm --skip-tests
```


```text
🚀  Successfully created project compodoc-demo
```

这段命令创建一个 Nest 12 项目。

*图 53-1：先用最小项目生成文档，观察源码、依赖关系和输出目录之间的关系。*
创建完成后，进入目录：

```bash
cd compodoc-demo
pnpm add -D @compodoc/compodoc@2.0.0
```


```text
+ @compodoc/compodoc 2.0.0
```

这里把 compodoc 装在开发依赖里。
它只在写文档和看依赖时用，线上运行不需要。

*图 53-2：Compodoc 读取 TypeScript 源码和 `tsconfig`，把生成结果写入独立静态目录。*

生成文档：

```bash
pnpm exec compodoc -p tsconfig.json -s -o
```


```text
Documentation generated in ./documentation
```

`-p` 指定 `tsconfig.json`，`-s` 启动静态服务，`-o` 自动打开浏览器。

第一次打开会看到项目 README：

![](../../assets/p1-114-01.png)

页面里的 README 就是项目根目录的 `README.md`：

![](../../assets/p1-114-02.png)

改一下 README，重新执行同一条命令：

![](../../assets/p1-114-03.png)

页面内容也跟着变了：

![](../../assets/p1-114-04.png)

Overview 上面是依赖图，下面是模块、controller 和 provider 的数量：

![](../../assets/p1-114-05.png)

再创建两个模块：

```bash
pnpm exec nest g resource aaa --no-spec
pnpm exec nest g resource bbb --no-spec
```


```text
CREATE src/aaa/aaa.module.ts
CREATE src/bbb/bbb.module.ts
```

`--no-spec` 让生成结果保持最小。
两个命令执行后，`src` 下会多出 `aaa` 和 `bbb` 两个目录。

![](../../assets/p1-114-06.png)

![](../../assets/p1-114-07.png)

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

`exports` 让别的模块能注入 `AaaService`。
只写 `providers` 时，它只在本模块内部可见。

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

这段代码把 `AaaModule` 放进 `imports`。
`BbbService` 接下来就能使用 `AaaService`。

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

构造器参数会被 Nest 自动注入。
这里没有 `new AaaService()`，实例由容器管理。

先启动项目：

```bash
pnpm start:dev
```


```text
[Nest] LOG [NestApplication] Nest application successfully started
```

看到 `Nest application successfully started`，说明模块依赖没问题。

![](../../assets/p1-114-08.png)

浏览器打开 `http://localhost:3000/bbb`，能看到 `This action returns all bbb`：

![](../../assets/p1-114-09.png)

现在重新生成 compodoc：

```bash
pnpm exec compodoc -p tsconfig.json -s -o
```


```text
Documentation generated in ./documentation
```

依赖图会显示 `AppModule` 引入 `AaaModule` 和 `BbbModule`，`AaaModule` 导出 `AaaService`：

![](../../assets/p1-114-10.png)

不同颜色代表 Module、Provider 和 Exports。
模块多起来以后，看依赖图比翻 `imports` 快。

点左侧 Modules，可以单独看每个模块：

![](../../assets/p1-114-11.png)

![](../../assets/p1-114-12.png)

![](../../assets/p1-114-13.png)

Controller、Service 和其他 class 也会列出来。
点进去能看到属性、方法和参数：

![](../../assets/p1-114-14.png)

![](../../assets/p1-114-15.png)

项目交接时，这份文档能让人先看结构，再看代码。

compodoc 的命令行选项不少。
`--theme` 可以换主题：

```bash
pnpm exec compodoc -p tsconfig.json -s -o --theme postmark
```


```text
Documentation generated in ./documentation
```

可选主题有 `gitbook`、`laravel`、`original`、`material`、`postmark`、`readthedocs`、`stripe`、`vagrant`。

换主题后的页面：

![](../../assets/p1-114-16.png)

每次都把这些参数写全很麻烦。
可以在项目根目录新建 `.compodoc.json`：

```json
{
  "port": 8888,
  "theme": "postmark",
  "output": "docs/code",
  "name": "会议室预订系统（后端）"
}
```

这段配置固定了端口、主题、输出目录和项目名。
配置文件里的字段和命令行选项基本一一对应。

生成时用 `-c` 指定配置：

```bash
pnpm exec compodoc -p tsconfig.json -s -o -c .compodoc.json
```


```text
Documentation generated in docs/code
```

`-c` 读入 `.compodoc.json`。
执行后页面会使用配置里的端口、主题和名称。

![](../../assets/p1-114-17.png)

如果页面能打开，但模块和类全是空的，先看 `-p` 指向的 tsconfig。

Nest 12 根目录的 `tsconfig.json` 可能只有 project references。
compodoc 不展开 references，就找不到源码。

生成失败时，先看命令输出的报错，再检查 `include` 有没有覆盖到源码目录。

这种情况改传 `tsconfig.app.json`：

```bash
pnpm exec compodoc -p tsconfig.app.json -s -o
```


```text
Documentation generated in ./documentation
```

`tsconfig.app.json` 的 `include` 覆盖 `src/**/*.ts`，解析结果才完整。

生成静态文件时去掉 `-s`：

```bash
pnpm exec compodoc -p tsconfig.app.json -d docs/code
```


```text
Documentation generated in docs/code
```

`-d` 指定输出目录。
命令执行后，`docs/code/index.html` 就是入口。

代码文档会暴露内部类名、字段名和注释。
只放内网，或者加登录，不要直接挂到公网。

## Compodoc 与 Swagger/OpenAPI 的职责区别

两种文档经常都被叫作“项目文档”，但读者不同：

| 工具 | 读者 | 内容 | 是否描述 HTTP 行为 |
| --- | --- | --- | --- |
| Swagger/OpenAPI | 前端、接口调用方 | 路径、方法、参数、请求体、响应结构 | 是 |
| Compodoc | 后端开发者 | 模块、Controller、Provider、依赖图、注释 | 否 |

前端需要知道 `POST /api/bookings` 的字段与错误形状，看 OpenAPI。
新加入的后端开发者需要知道 `BookingsModule` 依赖哪些 Service、哪些模块导出了 Provider，看 Compodoc。

Compodoc 不执行代码，也不会验证某个路由是否真的可访问。
它解析 TypeScript 源码和 Nest 装饰器元数据，把静态结构变成可浏览的 HTML。
模块依赖关系写得乱，Compodoc 只会把这种乱画出来，不会替你修好。

## 安装和生成静态文件

把 Compodoc 放进开发依赖：

```bash
pnpm add -D @compodoc/compodoc@2.0.0
```

生成静态站点：

```bash
pnpm exec compodoc -p tsconfig.app.json -d docs/code
```

`-p` 指定解析源码使用的 tsconfig，`-d` 指定输出目录。
生成后 `docs/code/index.html` 是入口，整个目录可以直接放到内部静态服务器或对象存储，但不要公开发布。

Nest workspace 的 tsconfig 可能有 project references 或只包含部分目录。
Compodoc 不展开所有 references 时，结果页面会出现模块为空。
检查 `include` 是否包含 `apps/meeting-api/src` 和共享库的源码。

## 常用命令行参数

| 参数 | 作用 | 示例 |
| --- | --- | --- |
| `-p, --tsconfig` | 指定 tsconfig | `-p tsconfig.app.json` |
| `-d, --output` | 输出目录 | `-d docs/code` |
| `-s, --serve` | 启动本地预览服务器 | `-s` |
| `-o, --open` | 生成后打开浏览器 | `-o` |
| `-r, --port` | 预览端口 | `-r 8080` |
| `-t, --theme` | 文档主题 | `-t postmark` |
| `-n, --name` | 站点名称 | `-n 会议室 API` |
| `-c, --config` | 读取配置文件 | `-c .compodoc.json` |
| `-w, --watch` | 监听源码变化重新生成 | 开发时使用 |
| `--disableGraph` | 不生成依赖图 | 大型项目无法布局时 |
| `--hideGenerator` | 隐藏底部生成器信息 | 内部文档按需 |

`-s` 是本地预览，不要把 `-s -o` 写进 CI。
CI 只生成静态文件，预览命令留给开发者本机。

## 使用配置文件固定项目约定

在项目根目录创建 `.compodoc.json`：

```json
{
  "name": "会议室预订系统 API",
  "port": 8080,
  "theme": "postmark",
  "output": "docs/code",
  "tsconfig": "apps/meeting-api/tsconfig.app.json",
  "watch": false,
  "disableGraph": false
}
```

生成时执行：

```bash
pnpm exec compodoc -c .compodoc.json
```

配置让生成结果可重复。
团队约定统一主题、名称与输出目录后，不需要每个人记住一长串选项。
配置文件可以提交到仓库，生成的 `docs/code` 不提交。

如果 JSON 里的字段与命令行重复，命令行覆盖配置。
遇到参数不生效时检查是否同时传了两份配置，以及 tsconfig 路径是否相对于当前工作目录。

## 用注释补充业务说明

Compodoc 会读取 TypeScript 的 JSDoc 注释。
给 Service 写清职责、边界和返回值，页面就能直接显示：

```ts
/**
 * 创建会议室预订。
 * 事务内检查时间冲突并写入 booked 状态。
 */
@Injectable()
export class BookingsService {
  /**
   * @param input 预订区间和会议室 ID
   * @returns 创建后的预订标识
   */
  async create(input: CreateBookingInput): Promise<Booking> {
    // ...
  }
}
```

注释解释“为什么这样做”和“调用者需要知道什么”，不要把实现过程逐行抄到 JSDoc 里。
Compodoc 会把整段注释展示出来，过时的注释比没有注释更糟。

模块级说明可以放在模块类上：

```ts
/**
 * 预订业务边界：接收 HTTP 请求，调用数据库事务和缓存失效。
 */
@Module({
  controllers: [BookingsController],
  providers: [BookingsService],
})
export class BookingsModule {}
```

## 用依赖图检查模块边界

Compodoc 的 Overview 页面会展示模块之间的依赖图。
看图时关注三个问题：

- `BookingsModule` 是否直接依赖了本应通过 Service 访问的数据库细节。
- 是否存在两个模块互相导入，形成循环依赖。
- `ConfigModule`、`DatabaseModule` 是否被每个业务模块重复配置。

依赖图是阅读工具，不是约束系统。
图中出现一条不理想的线，不代表代码运行错误，但提示模块边界可能变得难以维护。

对于大型项目，图的节点会很多，页面可能重叠或难以阅读。
可以加 `--disableGraph` 暂时关闭图，或者在模块和 Provider 命名上缩短名字。
不要为了图好看而把 Service 改名成无意义的缩写。

## 在 CI 和发布流程中生成文档

CI 生成静态文档的命令可以固定为：

```bash
pnpm install --frozen-lockfile
pnpm exec compodoc -p apps/meeting-api/tsconfig.app.json -d artifacts/code-docs
```

第一条命令锁定依赖，第二条命令生成文档产物。
CI 产物上传到内部制品库或内部静态站点，不要把 HTML 直接放到公开目录。

文档发布后会被搜索引擎或外部访问，代码文档会暴露内部类名、字段、注释和模块关系。
至少加内网访问控制和认证。
更稳妥的做法是只让团队成员在本地或 VPN 内生成查看。

## 生成失败与页面为空时检查什么

- `No files were found` 或模块列表为空：检查 `-p` 的 tsconfig 路径和 `include`，workspace 要覆盖 `apps/` 与 `libs/`。
- 依赖图不完整：检查 `paths`、项目引用和 Compodoc 是否读取到共享库。
- 页面只有 README：确认源码文件在 tsconfig 的 `include` 中，且不是只导出了类型声明。
- 中文乱码：确认 HTML 模板编码和终端 locale；文本文件统一 UTF-8。
- 输出目录越积越大：生成前清理旧产物，或在脚本里用新的临时目录。
- 修改注释后页面没变：重新执行生成命令；`-w` 才会自动监听。

Compodoc 不负责校验代码能否构建。
生成前先运行 TypeScript 类型检查和 `nest build`，构建失败时文档中的依赖关系可能只是半成品。

## 与 API 文档配合使用

会议室的文档可以分成两套入口：

- `/docs/api`：面向调用方的 OpenAPI/Swagger，说明接口契约。
- `docs/code/index.html`：面向后端开发者的 Compodoc，说明模块和类关系。

不要把 Compodoc 当成接口文档发给前端；页面里没有真实的请求路径示例，也不反映运行时校验。
反过来，Swagger 也无法告诉你一个 Service 被哪些模块注入。

## 常用命令速查

| 任务 | 命令 |
| --- | --- |
| 生成静态文档 | `pnpm exec compodoc -p tsconfig.app.json -d docs/code` |
| 本地预览 | `pnpm exec compodoc -p tsconfig.app.json -s -o` |
| 指定配置 | `pnpm exec compodoc -c .compodoc.json` |
| 指定端口 | `pnpm exec compodoc -p tsconfig.app.json -s -r 8080` |
| 监听模式 | `pnpm exec compodoc -p tsconfig.app.json -w` |
| 关闭依赖图 | `pnpm exec compodoc -p tsconfig.app.json --disableGraph` |

## 把 Compodoc 接入开发脚本

把 Compodoc 命令放在 `package.json` 的开发脚本里：

```json
{
  "scripts": {
    "docs:code": "compodoc -c .compodoc.json"
  }
}
```

开发者需要理解模块时运行一次，生成的静态站点只在内部分享。
正文里的 `README.md` 继续用于项目介绍，Compodoc 不替代 README，也不替代 Swagger。

## 从一个真实模块读懂文档

先准备一个带依赖的模块：

```ts
// src/rooms/rooms.module.ts
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [RoomsController],
  providers: [RoomsService],
  exports: [RoomsService],
})
export class RoomsModule {}
```

```ts
// src/rooms/rooms.service.ts
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

@Injectable()
export class RoomsService {
  constructor(private readonly database: DatabaseService) {}

  findAll() {
    return this.database.db.orm.public.Room.select().all();
  }
}
```

生成文档后，在模块页面可以依次检查：

- `imports` 中是否有 `DatabaseModule`；
- `controllers` 是否只包含 HTTP 入口 `RoomsController`；
- `providers` 是否包含 `RoomsService`；
- `exports` 是否只导出跨模块需要的 Service；
- 依赖图是否从 `RoomsModule` 连到 `DatabaseModule`。

这些信息和你阅读源码得到的结果应该一致。
如果不一致，通常是 tsconfig 没包含文件、Compodoc 缓存了旧结果，或装饰器元数据没有被正确解析。
先删除输出目录再生成一次。

## 生成一个最小项目并比较前后变化

在新项目里先运行一次文档生成：

```bash
pnpm dlx @nestjs/cli@12 new compodoc-demo   --package-manager pnpm   --skip-tests   --no-observe   --skills none
cd compodoc-demo
pnpm add -D @compodoc/compodoc@2.0.0
pnpm exec compodoc -p tsconfig.app.json -d docs/code
```

此时页面只有根模块和默认 Controller。
新增资源：

```bash
pnpm exec nest g resource rooms --no-spec
```

再生成一次，页面中会出现 `RoomsModule`、`RoomsController` 和 `RoomsService`，依赖图也会多出节点。
这里的作用是观察工具如何从文件系统推导结构，不是为了验证生成器本身。

如果新增的文件没有出现在文档中，检查：

- 文件是否位于 `src` 下；
- `tsconfig.app.json` 的 `include` 是否覆盖新目录；
- 生成命令是否使用了旧的 `tsconfig.json` 而不是应用的 `tsconfig.app.json`；
- 是否打开旧的静态文件，浏览器缓存了上次页面。

## 用 `exclude` 控制文档范围

Compodoc 可以使用 tsconfig 的 `exclude` 排除大型生成目录和测试夹层。
文档配置只影响解析，不会改变应用构建。

```json
{
  "compilerOptions": {
    "baseUrl": "./"
  },
  "include": ["apps/meeting-api/src/**/*", "libs/**/*"],
  "exclude": [
    "node_modules",
    "dist",
    "apps/meeting-api/src/generated/**/*.spec.ts"
  ]
}
```

不要把共享库完全排除：`DatabaseModule` 和 `ConfigModule` 是理解业务模块依赖的关键。
排除生成的客户端代码或第三方目录即可。

如果只想看某个业务模块，可以另建一个只用于文档的 tsconfig，但不要修改应用实际构建用的 tsconfig，否则类型检查和发布构建可能偏离。

## 浏览器中阅读文档的顺序

第一次打开 Compodoc，可以按这个顺序阅读：

1. **Overview**：项目名称、README、模块数量和依赖图。
2. **Modules**：每个模块的 imports、controllers、providers、exports。
3. **Controllers**：路由处理器和参数装饰器。
4. **Injectables**：Service 与依赖构造函数。
5. **Graph**：模块之间的关系图。

Compodoc 的 Controller 页面不是 Swagger 测试器，没有“Try it out”按钮。
它列出的是 TypeScript 方法和装饰器元数据，适合确认代码结构与模块边界。

## 让文档命令与项目脚本一致

在 `package.json` 增加脚本：

```json
{
  "scripts": {
    "docs:code": "compodoc -p apps/meeting-api/tsconfig.app.json -d docs/code",
    "docs:code:serve": "compodoc -p apps/meeting-api/tsconfig.app.json -s -o"
  }
}
```

`docs:code` 给 CI 使用，`docs:code:serve` 给本地预览。
不要把 `-o` 加进 CI 命令，因为在没有图形界面的构建机上打开浏览器会失败，甚至阻塞任务。

如果 workspace 里有多个应用，分别生成：

```bash
pnpm exec compodoc -p apps/meeting-api/tsconfig.app.json -d docs/code/api
pnpm exec compodoc -p apps/worker/tsconfig.app.json -d docs/code/worker
```

Worker 的文档与 API 文档分开，读者能快速知道哪个应用包含哪些消费者和定时任务。

## 文档内容的安全边界

Compodoc 会输出全部注释、类的成员和方法签名。
以下内容不应该出现在共享文档中：

- 环境变量名与密钥示例；
- 内部管理接口的敏感路径；
- 个人姓名、手机号和客户数据；
- 未公开的算法细节和安全绕过步骤；
- 内部服务器地址和凭据。

注释中如果必须写安全说明，只写原则，不写实际密钥。
文档目录不要放到公开 GitHub Pages；内部团队使用时加认证、VPN 或至少放到需要登录的内部站点。

## 在会议室项目中的位置

后端文档生成后，新成员可以快速看出 `BookingsModule` 依赖 `DatabaseModule` 和 `RoomsModule`，但真正调用接口时仍然看 OpenAPI 和真实响应。
两者一起构成文档层：

```text
docs/
  api/        OpenAPI 规范与 Swagger UI
  code/       Compodoc 静态站点（不提交生成物）
  architecture/ 业务架构说明
```

生成物和源码注释要保持同步：修改模块边界或 Service 职责时更新 JSDoc，发布前重新生成文档。
不要把旧 HTML 提交到仓库后长期不更新。

## 本章小结

读完并跑过本章示例后，你应该能用 Compodoc 生成内部代码文档，并与面向调用方的 OpenAPI 文档分工。

需要记住的边界是：自动文档不能弥补缺失的类型和注释。


## 参考链接

- [compodoc 官方文档](https://compodoc.app/)
- [compodoc 命令行选项](https://compodoc.app/guides/options.html)
- [Nest 官方文档：Module](https://docs.nestjs.com/modules)
