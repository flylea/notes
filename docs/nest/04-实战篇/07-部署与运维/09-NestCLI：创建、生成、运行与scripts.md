# NestCLI：创建、生成、运行与 scripts

一个会议室后端最初只有一个 HTTP 应用时，标准 Nest 项目足够。

当定时任务需要独立进程、队列消费者需要单独扩缩容、多个部署单元要共享数据库契约时，继续把所有代码塞进一个 `src/` 会让启动入口和依赖边界变得模糊。

Nest CLI 提供标准模式和 workspace（monorepo）模式。

它用 `nest-cli.json` 描述项目、源码根目录、构建入口和输出，不需要自己发明一套多应用编译脚本。

![Nest CLI 工作区](../../assets/52-cli-workspace.png)

*图 52-1：工作区包含可独立运行的 applications 和只能被导入的 libraries（本教程自绘）。*

## 标准模式与 workspace 的区别

标准模式是 `nest new` 创建的默认结构：

```text
meeting-api/
  src/
    main.ts
    app.module.ts
  nest-cli.json
  package.json
  tsconfig.json
```

一个 `src`、一个 `main.ts`，适合单一应用。

所有模块通过 Nest 的模块系统共享，不需要跨应用构建。

workspace 模式把仓库分成多个 project：

- `type: "application"`：有 `main.ts`，可以 `nest start` 和 `nest build`，可以部署。

- `type: "library"`：有 `index.ts` 和模块，没有 `main.ts`，不能单独启动。

workspace 是有成本的：每个应用需要明确自己的入口、tsconfig 和依赖关系。

如果只有一个服务且没有独立部署需求，不必提前拆成 monorepo。

Nest CLI 可以在已有标准项目上通过添加项目自动转换为 workspace。

转换要求项目保持 Nest 的标准目录布局，转换时会移动 `src` 与 `test` 到 `apps/<project>` 下。

## 创建标准项目和常用生成命令

创建项目并安装依赖：

```bash
pnpm dlx @nestjs/cli@12 new meeting-api \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

`--package-manager pnpm` 使用 pnpm，`--skip-tests` 不生成测试文件，符合这套教程不引入自动化测试的边界。

进入目录，生成模块、控制器和 Service：

```bash
cd meeting-api
pnpm exec nest g module bookings
pnpm exec nest g controller bookings --flat --no-spec
pnpm exec nest g service bookings --flat --no-spec
```

生成 resource：

```bash
pnpm exec nest g resource rooms --no-spec
```

`resource` 会一起生成 Controller、Service、Module 和 DTO 等文件。

生成器只是脚手架，它不会自动按业务划分目录；执行后用 `tree` 或编辑器检查文件落点，再按项目约定移动。

`--flat` 表示不创建同名子目录；`--no-spec` 表示不创建 `.spec.ts` 测试文件。

不同命令参数略有差异，用 `pnpm exec nest g --help` 查看当前 CLI 支持的选项。

## 转换为 workspace 并添加 Worker 应用

在已有标准项目中添加第二个应用：

```bash
pnpm exec nest g app worker
```

命令会把原项目迁入 `apps/meeting-api/`，新应用放在 `apps/worker/`，并在根目录生成：

```text
meeting-api/
  apps/
    meeting-api/
      src/
      tsconfig.app.json
    worker/
      src/
      tsconfig.app.json
  libs/
  nest-cli.json
  package.json
  tsconfig.json
```

原项目成为默认应用（`root` 指向它），`nest start` 不带项目名时会启动它。

要明确启动某个应用：

```bash
pnpm exec nest start meeting-api --watch
pnpm exec nest start worker --watch
```

`worker` 通常是队列消费者或定时任务进程，不需要 `app.listen()`。

它仍然可以创建 Nest application context，或者只在入口里初始化模块，避免无意义的端口监听。

`nest g app` 不会替你决定 Worker 和 API 的代码边界。

不要把只属于 API 的 Controller 放进共享库，也不要在 Worker 里复制数据库连接代码。

## 创建共享库

企业会议室项目里，数据库和配置是多个运行时都需要的能力。

创建库：

```bash
pnpm exec nest g library database
pnpm exec nest g library config
```

生成器会询问库前缀，默认是 `@app`。

生成后的目录：

```text
libs/
  database/
    src/
      database.module.ts
      database.service.ts
      index.ts
    tsconfig.lib.json
```

库通过 `index.ts` 对外导出公开 API：

```ts
// libs/database/src/index.ts
export * from './database.module.js';
export * from './database.service.js';
```

应用导入：

```ts
import { DatabaseModule } from '@app/database';

@Module({
  imports: [DatabaseModule],
})
export class AppModule {}
```

ESM 项目里 TypeScript 配置把路径映射到源码入口，导入的包名不带 `.js`，而库内部相对导入仍要带 `.js`。

共享库应满足三点：

1. 不依赖某个具体应用的 `.env` 文件路径。

2. 不在导入时启动服务器或打开长连接；连接生命周期放在模块 Provider 中。

3. 只导出稳定接口，不把内部实现细节都从 `index.ts` 暴露出去。

`database` 库可以导出 Prisma 8 客户端与 `DatabaseModule`；`config` 库导出配置校验；`contracts` 库放跨应用共享的类型和常量。

应用自身的业务模块留在各自 `apps/`。

## `nest-cli.json` 的关键字段

workspace 的配置大致如下：

```json
{
  "$schema": "https://json.schemastore.org/nest-cli",
  "collection": "@nestjs/schematics",
  "sourceRoot": "apps/meeting-api/src",
  "compilerOptions": {
    "deleteOutDir": true,
    "builder": "rspack",
    "tsConfigPath": "apps/meeting-api/tsconfig.app.json"
  },
  "monorepo": true,
  "root": "apps/meeting-api",
  "generateOptions": {
    "spec": false
  },
  "projects": {
    "meeting-api": {
      "type": "application",
      "root": "apps/meeting-api",
      "entryFile": "main",
      "sourceRoot": "apps/meeting-api/src",
      "compilerOptions": {
        "tsConfigPath": "apps/meeting-api/tsconfig.app.json"
      }
    },
    "worker": {
      "type": "application",
      "root": "apps/worker",
      "entryFile": "main",
      "sourceRoot": "apps/worker/src",
      "compilerOptions": {
        "tsConfigPath": "apps/worker/tsconfig.app.json"
      }
    },
    "database": {
      "type": "library",
      "root": "libs/database",
      "entryFile": "index",
      "sourceRoot": "libs/database/src",
      "compilerOptions": {
        "tsConfigPath": "libs/database/tsconfig.lib.json"
      }
    }
  }
}
```

常改字段：

| 字段 | 作用 | 注意事项 |

| --- | --- | --- |

| `sourceRoot` | 默认项目源码目录 | library 也有自己的 `sourceRoot` |

| `compilerOptions.builder` | 构建器 `tsc`、`swc` 或 `rspack` | workspace 默认常用 Rspack |

| `deleteOutDir` | 构建前删除输出目录 | 避免旧产物残留 |

| `tsConfigPath` | 构建使用的 tsconfig | 必须匹配项目 |

| `assets` | 复制非 TS 文件 | 文件必须位于 `src` |

| `generateOptions.spec` | 是否生成测试文件 | 本教程设为 `false` |

| `projects` | 工作区项目表 | 不要手工改成错误类型 |

workspace 里项目级 `compilerOptions` 不会与顶层合并，项目配置会替换对应字段。

复制资源时要检查具体应用的配置，不要以为顶层 `assets` 会自动继承。

## 构建、启动和脚本

在各项目之间切换命令：

```bash
pnpm exec nest start meeting-api --watch
pnpm exec nest build meeting-api --prod
pnpm exec nest start worker --watch
pnpm exec nest build worker --prod
```

`nest build` 读取项目 tsconfig，生成到该项目的输出目录。

Rspack 构建可能生成单个 bundle；`tsc` 构建输出与源文件对应的 JS。

选择构建器时先确认运行时加载方式和调试需求，不要在生产镜像里同时保留两套产物。

把常用命令写入 `package.json`：

```json
{
  "scripts": {
    "start:api:dev": "nest start meeting-api --watch",
    "start:worker:dev": "nest start worker --watch",
    "build:api": "nest build meeting-api --prod",
    "build:worker": "nest build worker --prod",
    "typecheck": "tsc -p apps/meeting-api/tsconfig.app.json --noEmit"
  }
}
```

脚本名要和 CI、部署脚本一致。

不要在本地跑 `pnpm build:api`、线上却运行 `nest build meeting-api`，两边参数不同会导致产物不同。

![Nest CLI 构建流程](../../assets/52-cli-build-flow.png)

*图 52-2：项目名决定入口、tsconfig 与构建输出，部署镜像只复制需要的 dist（本教程自绘）。*

## 静态资源、生成器和环境

如果项目需要复制 GraphQL 文件、模板或本地配置到产物：

```json
{
  "compilerOptions": {
    "assets": [
      { "include": "**/*.graphql", "watchAssets": true }
    ]
  }
}
```

`assets` 的 `include` 是相对于项目的 glob；`exclude` 可以排除文件，`outDir` 可以指定输出位置。

不要把 `.env`、密钥文件、上传目录放进 `assets`，构建产物不应包含秘密。

生成器默认配置可以统一写在 `nest-cli.json`：

```json
{
  "generateOptions": {
    "spec": false,
    "flat": true
  }
}
```

这会让团队生成的 Service 默认没有测试文件和额外子目录。

`flat: true` 只有团队确实采用扁平模块结构时才合理，不要为了少建目录而牺牲可读性。

库内部的路径别名只在 TypeScript 编译阶段解析。

运行时启动器必须使用 `nest start <app>` 或项目构建后的入口，不要直接用 `node dist/main.js` 绕开构建器的模块解析。

## 参数速查与失败检查

| 任务 | 命令 |

| --- | --- |

| 新建标准项目 | `nest new <name>` |

| 生成模块 | `nest g module <name>` |

| 生成 Controller | `nest g controller <name> --no-spec` |

| 生成 Service | `nest g service <name> --no-spec` |

| 生成 Resource | `nest g resource <name> --no-spec` |

| 添加应用 | `nest g app <name>` |

| 添加库 | `nest g library <name>` |

| 启动指定应用 | `nest start <project> --watch` |

| 构建指定应用 | `nest build <project>` |

常见失败：

- `nest start` 启动了错误的项目：检查 `nest-cli.json` 的 `root`，或者在命令里显式带项目名。

- Worker 启动后开始监听端口：检查 Worker 的 `main.ts` 是否调用了 `app.listen()`，独立 Worker 是否需要 HTTP 服务器。

- `Cannot find module '@app/database'`：检查 `tsconfig.json` 的 `paths`、库是否从 `index.ts` 导出、启动命令是否使用构建器。

- 构建后缺少模板或 GraphQL 文件：把资源加入 `assets`，不要放在 `src` 外。

- 修改了 `nest-cli.json` 但脚本没有生效：检查 `package.json` 是否覆盖了构建命令，以及项目级 `tsconfig` 是否指向旧路径。

- 共享库改动没有出现在产物：重新执行对应应用的构建；workspace 不会自动把库的 dist 复制到应用目录，构建器会解析依赖。

## 在会议室项目中的位置

会议室系统可以把 `meeting-api` 和 `worker` 放在同一个 workspace：

```text
apps/
  meeting-api/    HTTP API
  worker/         队列消费与报表导出
libs/
  database/       Prisma 8 客户端与事务封装
  config/         环境变量 Schema
  contracts/      事件载荷、领域类型与常量
```

API 和 Worker 使用同一份 Prisma 契约，但分别启动、分别部署、分别设置并发。

共享库保持无状态；连接在各自进程内建立，不能把一个 Prisma 客户端实例跨进程共享。

当只有 API 一个应用时，没有必要为了这套目录提前转换成 workspace。

等到“需要独立进程”成为真实需求，再执行转换，减少无意义的构建复杂度。

## Worker 入口与优雅退出

独立 Worker 不需要公开端口，通常创建 application context：

```ts
// apps/worker/src/main.ts
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module.js';

const app = await NestFactory.createApplicationContext(WorkerModule, {
  logger: ['error', 'warn', 'log'],
});

let closing = false;
async function shutdown(signal: string): Promise<void> {
  if (closing) return;
  closing = true;
  console.log(`worker received ${signal}, closing`);
  await app.close();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
```

`createApplicationContext()` 不创建 HTTP 监听器，适合消费者和定时任务。

它不会自动监听进程信号，所以要在入口注册 `SIGTERM`、`SIGINT` 并调用 `app.close()`；`app.close()` 会触发模块的关闭钩子，让队列消费者停止接新任务并释放数据库连接。

不要用 `process.exit(0)` 在尚未完成 `app.close()` 前退出。

容器平台发送 `SIGTERM` 后通常还会等待一段时间；如果 Worker 不响应信号，平台最终会强杀进程，导致正在处理的任务重复。

API 与 Worker 的模块依赖要分开：

```ts
// apps/worker/src/worker.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@app/config';
import { DatabaseModule } from '@app/database';
import { BookingExpiryConsumer } from './booking-expiry.consumer.js';

@Module({
  imports: [ConfigModule, DatabaseModule],
  providers: [BookingExpiryConsumer],
})
export class WorkerModule {}
```

Worker 不导入 `BookingsController`，API 不导入队列消费者。

共享的数据库模块提供连接，业务消费者留在 Worker 应用中，避免打包时把不必要代码带进镜像。

## 共享库的导出边界

一个库不应该把所有内部文件都暴露。

推荐在 `index.ts` 只导出模块和公开类型：

```ts
// libs/database/src/index.ts
export { DatabaseModule } from './database.module.js';
export { DatabaseService } from './database.service.js';
export type { DatabaseTransaction } from './database.types.js';
```

应用只通过 `@app/database` 导入这些符号。

内部工具、SQL 片段和连接实现如果不需要被外部使用，就不要从入口导出，否则其他应用会依赖内部细节。

库内部的 Provider 仍遵循 Nest 作用域。

一个 `DatabaseModule` 在 API 进程中建立一次连接池；Worker 进程中也会建立自己的连接池。

不要在库文件顶层写：

```ts
const db = createClient(...)
```

顶层副作用会在导入时执行，破坏配置注入、进程隔离和关闭流程。

连接应放在 `DatabaseService` 构造函数或异步 Provider 中，由模块生命周期管理。

## 生成器参数怎么选

常用的 `nest g` 参数：

```bash
pnpm exec nest g module bookings
pnpm exec nest g controller bookings --flat --no-spec
pnpm exec nest g service bookings --flat --no-spec
pnpm exec nest g resource rooms --no-spec
pnpm exec nest g library audit --prefix @meeting
```

| 参数 | 作用 | 适用情况 |

| --- | --- | --- |

| `--flat` | 不为组件创建同名子目录 | 模块目录已经存在 |

| `--no-spec` | 不生成测试文件 | 本教程统一不引入测试 |

| `--dry-run` | 只显示将要生成的文件 | 先确认落点再执行 |

| `--prefix` | 库的导入别名 | 例如 `@meeting/audit` |

| `--project` | 在指定 workspace 应用中生成 | 避免生成到默认应用 |

`--dry-run` 对大型工作区很有用。

资源生成器可能创建很多文件，先看清单，避免生成到错误的应用或覆盖已有目录。

生成后的 Controller 路径、模块导入与真实业务不一定一致。

要检查它是否使用相对导入的 `.js` 后缀、是否创建了不需要的测试文件和 DTO；教程主线的生成命令都带 `--no-spec`。

## 资源文件与构建输出

workspace 中的每个应用都有自己的 `tsconfig.app.json`。

要复制非 TypeScript 文件，例如邮件模板或 PDF 资源，在对应应用的 `nest-cli.json` 项目配置中声明：

```json
{
  "projects": {
    "meeting-api": {
      "type": "application",
      "root": "apps/meeting-api",
      "sourceRoot": "apps/meeting-api/src",
      "compilerOptions": {
        "assets": ["**/*.hbs"],
        "watchAssets": true
      }
    }
  }
}
```

文件必须放在 `sourceRoot` 下才会被收集。

模板文件放在 `src/modules/notifications/templates/`，构建后会跟随输出。

上传文件、`.env`、证书私钥和数据库备份不属于代码资产，不能通过 `assets` 复刻进镜像。

构建 API 和 Worker：

```bash
pnpm run build:api
pnpm run build:worker
```

线上镜像可以按应用拆成两个 Dockerfile 或一个带 target 的多阶段 Dockerfile。

构建阶段执行同一个 lockfile 安装依赖，运行阶段只复制对应应用的产物和运行时依赖。

API 镜像启动 `main.js`，Worker 镜像启动 Worker 的 `main.js`，两者不共享进程。

## 在部署脚本里固定项目名

构建脚本应该把项目名写清楚：

```json
{
  "scripts": {
    "build": "pnpm run build:api && pnpm run build:worker",
    "build:api": "nest build meeting-api --prod",
    "build:worker": "nest build worker --prod",
    "start:api": "node dist/apps/meeting-api/main.js",
    "start:worker": "node dist/apps/worker/main.js"
  }
}
```

不同构建器输出目录可能不同，先用 `ls dist` 确认实际路径，再把启动命令写进脚本。

若 Rspack 把输出合并为一个文件，文件路径可能是 `dist/apps/meeting-api/main.js`；使用 `tsc` 时目录结构通常更接近源目录。

不要假设本地 `nest start --watch` 的入口就是生产入口。

生产脚本必须基于 `nest build` 产物，并在健康检查、退出信号和日志配置上与部署章节一致。

## 工作区中的常见误判

- 认为库可以独立运行：library 没有 `main.ts`，也没有服务器生命周期。

- 把 API 的 Controller 放进库：库只应包含共享能力，HTTP 入口留在应用。

- 在库中读取 `process.env`：配置由应用注入，库只接收已校验的配置对象。

- 认为 `pnpm` 的 workspace 协议和 Nest workspace 是一回事：Nest workspace 是 `nest-cli.json` 的应用/库模型，pnpm workspace 负责依赖安装和链接；两者可以同时使用，但职责不同。

- 在根目录直接运行 `nest build` 却不指定项目：它会使用默认应用，可能只构建 API，Worker 没有更新。

- 导入库时漏掉 `.js`：库内相对导入遵循 ESM，包名导入由路径映射解析，不要混用两套规则。

## 什么时候值得拆成 Workspace

满足下列任意两项时，workspace 才有明显收益：

- API、Worker 或后台任务需要独立部署、独立扩缩容。

- 两个运行时共享数据库契约、配置校验或事件类型。

- 团队需要统一构建参数和生成器默认值。

- 共享库有清晰的公开接口，而不是把一堆工具函数塞进应用。

如果只有一个 HTTP 服务，所有逻辑在一个进程内通过模块导入更快、更简单。

拆 workspace 后，每个 CI 步骤、构建命令和镜像都要知道项目名；没有真实边界会增加维护成本。

## 命令找不到项目时检查名字和路径

Workspace 命令里的项目名来自 `nest-cli.json`，不是目录显示名称：

```bash
pnpm exec nest info
pnpm exec nest build meeting-api
pnpm exec nest start meeting-api --watch
```

`nest info` 会列出识别到的项目与源码根目录。

如果命令提示找不到项目，先核对 `projects.meeting-api.root` 和 `sourceRoot` 是否指向真实目录。

## 本章小结

读完并跑过本章示例后，你应该能用 Nest CLI 管理 workspace、library、构建和脚本，并理解生成文件的作用。

需要记住的边界是：CLI 只生成骨架，不会替你设计模块边界。

## 参考链接

- [NestJS 官方文档：CLI Overview](https://docs.nestjs.com/cli/overview)

- [NestJS 官方文档：Workspaces](https://docs.nestjs.com/cli/workspaces)

- [NestJS 官方文档：Libraries](https://docs.nestjs.com/cli/libraries)

- [NestJS 官方文档：CLI properties](https://docs.nestjs.com/cli/monorepo#cli-properties)
