# MVC 与视图渲染（选读）

会议室主线的接口一直返回 JSON，列表和表单由前端页面渲染。
如果只是给内部管理员做一个可打印的会议室清单，单独维护一个前端工程未必划算，让服务端直接用模板生成 HTML 更简单。

这一章不把 `meeting-api` 改成服务端渲染应用，只解释 Nest 怎样把同一个 Service 的数据交给模板引擎，以及视图出口和 JSON 出口在哪些地方会互相影响。

![同一份 Service 数据可以选择 JSON 或 HTML 出口](../../assets/0351-1-json-vs-view.svg)

*图 1：`RoomsService` 只负责查询会议室；API 控制器返回对象交给 `ResponseInterceptor` 包装成 JSON，页面控制器用 `@Render()` 把同一个模型交给模板引擎。*

## 用 NodeAdapter 渲染模板

`meeting-api` 使用的是 `@nestjs/platform-node` 的 `NodeAdapter`，它已经内置了视图渲染能力。
入口上可以调用 `app.setViewEngine()`、`app.setBaseViewsDir()` 和 `app.setLocal()`，控制器上可以使用 `@Render()`，不需要为了一个页面把整个应用换成 Express 适配器。

项目目前没有安装模板引擎，也没有 `views` 目录；这里以 Handlebars 为例，演示需要服务端页面时的接入方式。
先安装 Handlebars。

```bash
pnpm add handlebars
```

入口文件 `src/main.ts` 在创建应用之后、`listen()` 之前注册视图引擎和模板目录。
`NodeAdapter` 会根据引擎名称推导默认扩展名，`handlebars` 对应的扩展名是 `.hbs`，所以模板文件放在 `views/rooms.hbs`。

```ts
import { join } from 'node:path';
import Handlebars from 'handlebars';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter, type NestNodeApplication } from '@nestjs/platform-node';

const app = await NestFactory.create<NestNodeApplication>(AppModule, new NodeAdapter());

app.setViewEngine({
  engine: { handlebars: Handlebars },
  templates: join(process.cwd(), 'views'),
});
```

`templates` 指定模板根目录，这里用 `process.cwd()` 拼出项目根目录下的 `views`，所以启动应用时要在 `apps/nest_example` 目录下执行命令。
项目是 ESM，不能直接使用 CommonJS 的 `__dirname`；如果要以模块文件为基准定位模板，可以用 `fileURLToPath(new URL('../views', import.meta.url))`，使用前确认开发和构建后的目录层级一致。

`setViewEngine()` 里的引擎名 `handlebars` 决定默认扩展名，这里会推导成 `.hbs`。
如果以后显式设置 `viewExt`，模板文件名就要和它一致；本章没有传 `viewExt`，所以模板文件是 `views/rooms.hbs`。

新增页面控制器 `src/modules/pages/pages.controller.ts`，它和 API 控制器一样注入 `RoomsService`，只是返回值交给 `@Render('rooms')`。
为了能让页面控制器注入 `RoomsService`，再建一个小模块 `src/modules/pages/pages.module.ts`，把 `PagesModule` 加进 `AppModule` 的 `imports`。

```ts
import { Public } from '@nestjs/authentication';
import { Controller, Get, Render } from '@nestjs/common';
import { RoomsService } from '../rooms/rooms.service.js';

@Controller('pages')
export class PagesController {
  constructor(private readonly roomsService: RoomsService) {}

  @Public()
  @Get('rooms')
  @Render('rooms')
  async roomsPage() {
    const { items } = await this.roomsService.findAll({ page: 1, pageSize: 50 });
    return { title: '会议室列表', rooms: items };
  }
}
```

`@Public()` 只是让这个示例页面能打开：项目里的全局 `AuthorizationGuard` 会拒绝没有 `@Can()` 或 `@Public()` 的处理器。
管理页面真正上线时不能停在公开状态，需要接入登录会话，并在页面方法上声明 `@Can(AccountPolicy, 'authenticated')`。

控制器需要注入 `RoomsService`，所以还要一个导入了 `RoomsModule` 的模块把它登记为控制器。

```ts
import { Module } from '@nestjs/common';
import { RoomsModule } from '../rooms/rooms.module.js';
import { PagesController } from './pages.controller.js';

@Module({
  imports: [RoomsModule],
  controllers: [PagesController],
})
export class PagesModule {}
```

控制器里的 Service 调用和列表接口完全相同，页面不需要另写一套查询逻辑。
区别只在出口：`@Render('rooms')` 告诉 Nest 把返回的对象交给 `rooms.hbs` 渲染成 HTML，而不是序列化成 JSON。

`main.ts` 里有全局前缀 `api`，所以这个页面默认地址是 `/api/pages/rooms`；如果希望页面挂在 `/pages/rooms`，要在 `setGlobalPrefix()` 的排除规则里排除页面路由，或者把页面放到单独的入口应用里。

在项目根目录建 `views/rooms.hbs`，先按最自然的写法引用 `title` 和 `rooms`。

```hbs
<h1>{{title}}</h1>
<ul>
  {{#each rooms}}
    <li>{{name}}（{{capacity}} 人）</li>
  {{/each}}
</ul>
```

打开页面后如果发现标题位置是空白、列表也没有内容，先别怀疑 Handlebars 没装好。
问题出在 `ResponseInterceptor`：项目把它注册成了全局拦截器，它会先把控制器返回值包装成 `{ data: { title, rooms } }`，`@Render` 拿到的是拦截器处理后的对象。

模板里写 `{{title}}` 时，顶级作用域只有 `data` 一个字段，Handlebars 对不存在的字段输出空字符串而不是抛错，所以页面能打开，却看不到内容。

![NodeAdapter 渲染视图时，全局 ResponseInterceptor 也在链上](../../assets/0511-1-render-interceptor.svg)

*图 2：`ResponseInterceptor` 先执行，`@Render` 再渲染它的返回值；不处理时模板需要写 `data.` 前缀，处理方式是用元数据让页面路由跳过响应外壳。*

最快的临时办法是把模板改成 `{{data.title}}` 和 `{{#each data.rooms}}`。
这样能运行，但每个页面模板都要记住当前项目注册了一个全局响应包装器，以后接口外壳改成 `{ result }`，所有页面模板都要跟着改。

更清楚的做法是给页面路由加一个元数据标记，让 `ResponseInterceptor` 明确跳过这些路由；API 接口继续使用统一外壳，页面模板保持正常字段名。
先新增一个装饰器 `src/common/decorators/skip-envelope.decorator.ts`。

```ts
import { SetMetadata } from '@nestjs/common';

export const SKIP_ENVELOPE = 'skipEnvelope';

export const SkipEnvelope = () => SetMetadata(SKIP_ENVELOPE, true);
```

然后让 `ResponseInterceptor` 注入 `Reflector`，在拦截之前读取 `SKIP_ENVELOPE` 元数据。
方法上的元数据会覆盖类上的元数据，这一点和前面用 `Reflector` 读取守卫、角色标记的方式一致。

```ts
import { Reflector } from '@nestjs/core';
import { SKIP_ENVELOPE } from '../decorators/skip-envelope.decorator.js';

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<unknown> | StreamableFile> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_ENVELOPE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) {
      return next.handle();
    }

    return next.handle().pipe(
      map((payload: unknown): ApiResponse<unknown> | StreamableFile => {
        // 原有包装逻辑不变
      }),
    );
  }
}
```

再给 `roomsPage()` 加上 `@SkipEnvelope()`。
这时 `ResponseInterceptor` 直接返回 `next.handle()`，`@Render` 拿到原始 `{ title, rooms }`，前面按直觉写的 `{{title}}` 和 `{{#each rooms}}` 就能正常渲染。

`@SkipEnvelope()` 要写在控制器方法上，而不是靠判断 `request.path.startsWith('/pages')`。
路径会受全局前缀、路由重命名和代理转发影响，用显式元数据把“这是页面、不是 API”写成声明，后来的人看控制器代码就能知道它为什么绕过统一响应。

这也是装饰器和反射在项目里的一个实际用途：把横切规则从字符串判断变成可读的元数据。

## 模板输出与页面安全

Handlebars 的双花括号 `{{ }}` 默认会对 HTML 特殊字符做转义。
用户把会议室名称改成 `<script>alert(1)</script>`，页面应该把它显示成一段普通文字，不会让脚本在浏览器里执行。

不要为了方便排版就把双花括号改成三花括号 `{{{ }}}`；确实需要展示富文本时，先在服务端用白名单清洗标签和属性，再交给模板渲染。

页面只要包含表单，就仍然要处理认证、授权、CSRF 和输入校验，不能因为返回的是 HTML 就跳过这些边界。
`submit` 表单仍然要走 Guard 和 Pipe，隐藏字段里放 CSRF 令牌，服务端验证来源和令牌。
未登录用户访问管理页面时，页面入口可以重定向到登录页，而 API 继续返回 401 JSON。

同一个路径不要同时承担“浏览器页面”和“JSON API”两种响应，页面控制器和 API 控制器分开，错误出口和状态码的含义才不会互相打架。

项目的 `AllExceptionsFilter` 返回的是 JSON 结构，页面请求出错时浏览器会收到一段 JSON 而不是友好的 HTML 错误页。
如果确实需要 HTML 错误页，在页面控制器所在的模块里加一个只处理页面路由的异常过滤器，或者在页面入口做前置检查并重定向。
不要为了让页面好看而改动 API 的错误格式。

`main.ts` 里生产环境会启用 Helmet 的默认 CSP，页面里直接写的内联脚本和内联样式可能被拦住；把脚本和样式放到静态资源文件，或者为页面配置 nonce/hash，不要为了一个页面把整个应用的 CSP 关掉。

## 常见失败与恢复

启动时报 `Cannot find module 'handlebars'`，先确认在 `apps/nest_example` 目录执行了 `pnpm add handlebars`。
再检查导入路径有没有写错。

如果启动正常、第一次打开页面时报 `Failed to lookup view "rooms" in views directory`，检查 `views/rooms.hbs` 是否真的存在、`templates` 指向的目录是不是项目根目录下的 `views`。
再确认引擎名 `handlebars` 和扩展名 `.hbs` 是否对应。

页面能打开但标题和列表都是空白，先查看 `ResponseInterceptor` 有没有正确注入 `Reflector`、页面方法上有没有 `@SkipEnvelope()`，再确认模板里用的是 `{{title}}` 而不是 `{{data.title}}`。
如果模板输出的是带花括号的原始文本，检查文件扩展名是不是写成了 `.html` 或 `.txt`，以及 `setViewEngine()` 是否在 `listen()` 之前调用。

页面上的会议室名称显示成了 `<script>` 标签文本，这是 Handlebars 默认转义在起作用，属于正常现象。
如果确实需要显示富文本，先检查输入是否经过白名单清洗，再确认模板只对清洗后的字段使用三花括号，绝不能对用户原始输入直接放开。

表单提交返回 403 或页面跳回登录页，先检查页面路由的授权策略和当前会话。
`meeting-api` 现有的认证使用 Bearer token，浏览器直接打开页面不会自动带 `Authorization` 头；服务端页面需要另外接 Cookie 会话或表单登录，再检查表单的 CSRF 令牌和 Cookie 的 `SameSite` 属性。

页面请求返回 JSON 错误，先确认出错的是不是页面路由；`AllExceptionsFilter` 是 API 的全局错误出口，页面错误页需要单独的处理路径。

视图渲染是可选能力，会议室 API 的主线仍然保持前后端分离。
继续往下读之前，可以回到 [深入篇](../../03-深入篇/README.md)，从装饰器、元数据和反射开始理解前面这些能力是怎样在框架内部串起来的。
