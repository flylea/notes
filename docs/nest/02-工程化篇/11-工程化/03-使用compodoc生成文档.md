# 11.03 使用 compodoc 生成文档

接口文档回答“外面能调什么”，回答不了“里面怎么拼起来”。半年后接手项目，打开 `src/` 看到几十个模块，想知道 `BookingsModule` 依赖了谁、`BookingsService` 有哪些方法，靠全局搜索很慢。

compodoc 从 TypeScript 源码和 JSDoc 注释生成离线文档站。它不替代 Swagger，补的是代码结构这一层。

> 环境对照 `@compodoc/compodoc` 2.0.0，Node `^20.19.0 || ^22.12.0 || >=24.0.0`，Nest 12 + ESM + `nodeNext`。

## 它和 Swagger 的分工

| | Swagger / OpenAPI | compodoc |
| --- | --- | --- |
| 对象 | HTTP 接口 | 源码结构 |
| 数据来源 | 装饰器 + schema | TypeScript AST + JSDoc |
| 消费者 | 前端、联调方、合作方 | 后端同事、接手的人 |
| 产物 | 可交互页面 + JSON | 静态 HTML + 依赖图 |

接口文档是契约，代码文档是地图。两者都从源码生成，但读的人关心的事情不同。

```mermaid
flowchart LR
    S[src 源码 + JSDoc] --> C[compodoc 解析 AST]
    C --> H[HTML 代码文档]
    C --> J[documentation.json]
    D[装饰器 + schema] --> W[Swagger]
    W --> F[前端 codegen]
```

上面这张图里，compodoc 不执行代码，只解析 AST。它不会告诉你某个方法对应哪条路由，路由信息归 Swagger。

![compodoc 文档覆盖率页](../../assets/1103-1-compodoc-ui.png)

> **图 11.03-1** compodoc 的文档覆盖率页，绿色表示已有注释，红色表示缺注释。来源：[compodoc](https://compodoc.app/guides/demo.html)

## 最小可用

先用 `pnpm dlx` 跑一次，不污染项目依赖：

```bash
pnpm dlx @compodoc/compodoc -p tsconfig.json -d docs/code
pnpm dlx @compodoc/compodoc -p tsconfig.json -d docs/code --serve --port 8080
```

第一条生成静态站到 `docs/code`，第二条起本地服务预览。打开页面后重点看四个地方：Overview 的模块和 Provider 统计、Modules 的依赖清单、Classes 的方法列表、Dependencies 的文件依赖图。

`-p` 指向的 tsconfig 必须覆盖 `src/**/*.ts`。很多项目根目录的 `tsconfig.json` 只有 references，compodoc 解析不到源文件，页面能开但列表全空。这种情况改传 `tsconfig.app.json`。

## 注释决定文档质量

compodoc 不会把装饰器翻译成人话。它只把 JSDoc 原样搬到页面上，所以文档质量取决于注释：

```ts
/**
 * 会议室预订服务。
 *
 * 负责创建、取消和审批预订，并保证同一会议室的时间段不重叠。
 * 冲突检测在数据库层用排他约束兜底，service 里的检查只为给出友好错误。
 */
@Injectable()
export class BookingsService {
  /**
   * 创建预订。
   *
   * @param dto 预订参数，时间必须是 ISO 8601 且在未来
   * @param user 当前登录用户
   * @returns 新预订记录
   * @throws ConflictException 时间段与已有预订重叠
   * @example
   * await service.create({ roomId, startTime, endTime }, user);
   */
  async create(dto: CreateBookingDto, user: AuthUser): Promise<Booking> {
    // ...
  }
}
```

类级注释说明职责边界，方法级注释写清参数、返回值和异常。`@throws` 尤其有用，读文档的人能直接看到失败语义，不用先读实现。

注释写“为什么”，不要写“做什么”。代码已经说明它在创建预订，注释应该补充代码里看不出来的约束：

```ts
// 差：把方法名翻译一遍
/** 创建预订。 */

// 好：说明冲突检测为什么有两层
/**
 * 创建预订。
 *
 * 冲突检测用“先查后写”和数据库排他约束双保险：
 * 查是为了友好报错，约束是为了并发下不双订。
 *
 * @throws ConflictException 时间段重叠
 */
```

判断标准很简单：删掉这段注释，接手的人会不会做错事。会，就保留；不会，就删掉。构造器、getter、简单的 setter 不需要注释，写了只是噪音。

靠自觉写注释，最后通常只剩 5% 覆盖率。两个能落地的约束：ESLint 开 `eslint-plugin-jsdoc` 的 `jsdoc/require-jsdoc`，只要求导出的类和方法；评审清单加一条“新公开方法要有一句话说明，有异常就写 `@throws`”。

## 配置、发布与巡检

把参数放进 `.compodocrc.json`，避免每次手敲：

```json
{
  "tsconfig": "tsconfig.app.json",
  "output": "docs/code",
  "name": "会议室预订系统（后端）",
  "theme": "material",
  "hideGenerator": true,
  "coverageTest": 60,
  "coverageTestThresholdFail": true,
  "disableGraph": false
}
```

`coverageTest: 60` 表示注释覆盖率低于 60% 时命令以非 0 退出，可以直接进 CI。`coverageTestThresholdFail: true` 让这个阈值真的变成失败，而不是只打印一行警告。阈值不要一上来定 90，先把公开方法补齐，再逐步提高。

在 `package.json` 里加三个脚本：

```json
{
  "scripts": {
    "docs:code": "compodoc -p tsconfig.app.json -d docs/code",
    "docs:code:serve": "compodoc -p tsconfig.app.json -d docs/code --serve --port 8080",
    "docs:code:json": "compodoc -p tsconfig.app.json -d docs/code --exportFormat json"
  }
}
```

`docs:code` 给 CI 用，`docs:code:serve` 本地预览，`docs:code:json` 额外导出 `documentation.json`。这份 JSON 可以拿来做统计，比如模块数、控制器数、未注释方法数，不必自己解析 HTML。

生成物是纯静态目录，和接口文档并列放到 Nginx：

```nginx
location /docs/api/  { alias /srv/api-docs/; }
location /docs/code/ { alias /srv/code-docs/; }
```

代码文档比接口文档敏感。接口文档泄露“有什么接口”，代码文档泄露内部类名、字段名和注释里的历史问题。只放内网，或者加 HTTP Basic / SSO，不要打进生产镜像又不设访问控制。

代码文档不必每次提交都发布，按天或合并到 main 触发就够。它不是契约，晚一天没关系；接口文档要跟着每次接口变更走。

## 坑与 checkpoint

compodoc 在 Nest 项目里最常见的坑是解析范围：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 页面能开但列表全空 | tsconfig 只有 references | 改传 `tsconfig.app.json` |
| 参数类型全是 `any` | `paths` 别名没解析 | 补全 tsconfig 的 `paths` |
| providers 里混入 mock | `*.spec.ts` 没排除 | `exclude` 加测试目录 |
| monorepo 里 libs 不出现 | include 范围不够 | 建 `tsconfig.docs.json` 覆盖所有包 |
| 注释覆盖率门禁总失败 | 阈值定太高 | 先 40–60，只卡公开方法 |
| 生成很慢 | 每次全量解析还带依赖图 | 只在 main 跑，或关掉 `disableGraph` |
| 文档里没有路由 | compodoc 不解析 Nest 路由装饰器 | 路由查 Swagger |

最后验证生成、覆盖率和 JSON：

```bash
pnpm docs:code && test -f docs/code/index.html && echo OK
grep -o 'BookingsController' docs/code/index.html | head -1
pnpm dlx @compodoc/compodoc -p tsconfig.app.json -d /tmp/compo-test --coverageTest 99
echo $?
pnpm docs:code:json
```

【预期输出】

```text
OK
BookingsController
Documentation coverage is 62%, below the threshold of 99%
1
```

前两行确认页面生成成功，第三、四行确认覆盖率门禁会失败。故意把阈值调到 99，是为了确认 CI 真的会拦住低覆盖，而不是只打印一行提示。

compodoc 负责“内部结构”，下一节换一个方向：让后端主动发消息，用 Node 发邮件，为邮箱验证码登录做准备。

<!-- chapter-nav:start -->
---

← [11.02 用 Scalar 与 Redoc 展示 API 文档](02-用Scalar与Redoc展示API文档.md) · [返回教程目录](../../README.md) · [11.04 Node 如何发邮件](04-Node如何发邮件.md) →
<!-- chapter-nav:end -->
