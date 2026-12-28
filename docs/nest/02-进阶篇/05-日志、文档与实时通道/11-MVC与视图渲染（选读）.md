# MVC 与视图渲染（选读）

会议室 API 前面的章节一直返回 JSON，由前端负责渲染。

如果内部后台只需要一个可打印列表，也可以让服务器直接用模板输出 HTML。

Nest 的 MVC 模式把 Service 数据交给模板引擎，Controller 返回模板需要的模型。

![同一份业务数据可以序列化成 JSON，也可以交给模板渲染成 HTML](../../assets/0107-1-response-modes.svg)

*图 1：Controller 取得业务结果后，API 出口交给序列化器，页面出口交给模板引擎。*

## 当前项目为什么没有启用 MVC

`meeting-api` 使用 `NodeAdapter`，前后端分离，所有接口返回 JSON。

课程主线没有安装模板引擎，也不需要为了一个页面更换 HTTP 适配器。

如果只有少量固定 HTML，可以直接用 `@Header('Content-Type', 'text/html')` 返回转义后的字符串。

需要模板继承、循环和条件渲染时，再考虑 MVC 模板引擎。

Nest 的视图功能在 `@nestjs/platform-express` 上提供，会引入 Express 模板集成。

选择 Express 视图平台后，应用入口应使用同一种适配器，不能同时把 NodeAdapter 当成视图渲染器。

## 在独立页面应用中使用 Handlebars

如果项目决定用 Express 平台输出 HTML，先安装平台和 Handlebars。

```bash
pnpm add @nestjs/platform-express hbs
```

入口改成 `NestExpressApplication`，再设置视图目录和引擎。

```ts
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'node:path';
import { AppModule } from './app.module.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.setBaseViewsDir(join(process.cwd(), 'views'));
app.setViewEngine('hbs');
await app.listen(3000);
```

这段入口把模板目录设为项目根目录下的 `views`，并注册 Handlebars。

这是另一个 Adapter 选择，不是当前 `meeting-api` 的 `main.ts` 改动。

模板文件 `views/rooms.hbs` 接收 Controller 返回的对象。

```hbs
<h1>会议室</h1>
<ul>
  {{#each rooms}}
    <li>{{name}}（{{capacity}} 人）</li>
  {{/each}}
</ul>
```

模板里的双花括号会输出字符串，默认转义 HTML 特殊字符。

用户填写的会议室名称即使包含标签，也按文本显示，而不是直接成为 HTML。

控制器用 `@Render()` 指定模板，返回值就是模板模型。

```ts
@Get('rooms')
@Render('rooms')
roomsPage() {
  return { rooms: this.roomsService.findAll() };
}
```

这段处理器不返回 JSON，而是让模板引擎把 `rooms` 填进页面。

Service 仍然只负责业务查询，JSON API 与 HTML 页面可以调用同一个方法。

![MVC 把 Model 数据与 View 模板分开，Controller 只负责选择模板](../../assets/0351-1-json-vs-view.svg)

*图 2：Service 返回业务数据，API 通过序列化器输出 JSON，页面通过模板输出 HTML。*

## 模板安全和边界

不要把用户输入直接拼成 HTML 字符串，也不要为了排版关闭默认转义。

需要富文本时先经过白名单清洗，再只允许受控标签。

页面包含表单提交时同样要处理 CSRF、登录状态和输入校验。

HTML 页面和 JSON API 的错误响应格式不同，错误过滤器应按响应类型选择出口。

## 常见失败与恢复

启动时报找不到视图引擎时，检查是否安装了 `hbs`，以及应用是否确实使用 Express 平台。

模板不存在会返回 500，先检查 `setBaseViewsDir()` 的绝对路径和 `@Render()` 的文件名。

页面显示原始标签而不是格式时，不要直接把双花括号改成三花括号。

先确认值是否来自不可信用户，再决定是否需要白名单 HTML 清洗。

## 用控制器返回视图模型

MVC 模式里，控制器不再返回 JSON，而是把数据交给模板引擎生成 HTML。

```ts
import { Controller, Get, Render } from '@nestjs/common';

@Controller('pages')
export class PagesController {
  @Get('rooms')
  @Render('rooms')
  list(): { title: string; rooms: { name: string }[] } {
    return {
      title: '会议室列表',
      rooms: [{ name: '青松厅' }, { name: '海风厅' }],
    };
  }
}
```

上面这个控制器把 `rooms` 数据交给 `rooms.hbs` 模板，浏览器收到的是完整的 HTML 页面。

模板文件通常放在 `views/`，在入口文件里注册视图引擎和模板目录。

页面需要登录时仍然使用 Guard，只是未登录时重定向到登录页而不是返回 401 JSON。

表单提交要带上 CSRF 令牌，模板里把令牌放进隐藏字段，服务端在提交处理里校验。

如果直接把查询参数原样写进模板，攻击者可以注入脚本，模板引擎默认转义并不能覆盖所有场景。

用户上传的富文本必须先做白名单过滤，或者只渲染纯文本。

如果页面出现 `Failed to lookup view`，先检查模板文件名和 `@Render()` 的参数是否一致，再检查视图目录是否被配置文件正确读取。

选择 MVC 前要明确项目是否需要服务端渲染，纯 API 项目继续返回 JSON，避免为了一个页面引入整套模板依赖。

## 本章小结

MVC 适合确实需要服务端直接生成 HTML 的页面应用。

当前会议室主线继续使用 NodeAdapter 返回 JSON，视图渲染只作为独立场景。

模板默认转义用户内容，表单页面仍需认证、授权、CSRF 和输入校验。

## 参考链接

- [NestJS: MVC and Views](https://docs.nestjs.com/techniques/mvc)
- [Handlebars: HTML Escaping](https://handlebarsjs.com/guide/#html-escaping)
