# 入门篇：从认识 NestJS 到可登录的会议室 API

这一篇回答四个问题：NestJS 是什么，后端开发有哪些通用概念，NestJS 的核心对象怎样合作，以及怎样从零写出一个能登录的会议室 API。

第 1 章先说明 NestJS 是什么。

第 2 章补齐客户端、服务端、HTTP、JSON、CRUD、DTO、Entity、ORM、MVC、认证与授权这些后端基础。

第 3 章沿一条请求认识 Controller、Service、Module、Provider、依赖注入、AOP 和请求管线。

第 4 章开始创建 `meeting-api`，后面把会议室接口、内存 CRUD 和认证流程逐步写进同一个项目。

开始时只需要读懂 TypeScript 的类、构造器、模块导入和基本终端命令。

不需要数据库、Docker、SQL 或 ORM。

遇到 Linux、Shell 或 TypeScript 的前置知识时，章节会按需给出同级教程入口。

## 学习顺序

### 认识 NestJS 与后端基础

1. [什么是 NestJS](./01-什么是NestJS.md)
2. [后端基础概念](./02-后端基础概念.md)
3. [一条请求看懂 Nest 核心概念](./03-一条请求看懂Nest核心概念.md)

读完后，你能说清 NestJS 在 Node.js 上的位置，也能解释 HTTP、JSON、DTO、Entity、VO、DAO、Repository、ORM、MVC、认证、授权和 Token 这些常见名词。

### 创建项目并写出第一条会议室接口

4. [创建第一个 NestJS 项目](./04-创建第一个NestJS项目.md)
5. [Controller 与路由](./05-Controller与路由.md)
6. [请求参数与响应](./06-请求参数与响应.md)

读完后，你能把方法和路径映射到控制器方法，读取路径、查询和请求体，并用状态码与响应头表达结果。

### 把业务逻辑和对象组织起来

7. [Service 与依赖注入](./07-Service与依赖注入.md)
8. [Module 与 Provider](./08-Module与Provider.md)

读完后，你能把会议室规则移到 Service，理解构造器注入和容器创建对象的过程，并用 Module 组织 Controller、Service 和配置 Provider。

### 在请求管线上处理访问、输入和错误

9. [Guard 与访问控制](./09-Guard与访问控制.md)
10. [Pipe 与输入校验](./10-Pipe与输入校验.md)
11. [Interceptor、ExceptionFilter 与错误恢复](./11-Interceptor、ExceptionFilter与错误恢复.md)

读完后，你能解释 Guard、Interceptor、Pipe 和 ExceptionFilter 的执行位置，使用 Zod 在运行时校验请求，用 Interceptor 记录耗时，并把不同失败转换成统一响应。

### 完成一条完整业务闭环

12. [实战：内存版会议室 CRUD](./12-实战：内存版会议室CRUD.md)
13. [实战：注册、登录、Token 与受保护接口](./13-实战：注册、登录、Token与受保护接口.md)

读完后，你会有一个可以启动、调用和验证的会议室 API，并能完成注册、登录、令牌刷新、当前用户查询和受保护接口访问。

## 读法

第 1、2、3 章先建立概念，不要求立刻写完整项目。

第 4 章创建项目以后，每章都只在前一章代码上增加当前需要的一层。

命令用于观察请求进入了哪一层。

状态码不符合预期时，先按对应章节的失败分支检查路由、Guard、Schema、Service 和异常过滤器。

内存数据会在应用重启后恢复为初始值。

读完这一篇后，进入 [进阶篇](../02-进阶篇/README.md)，继续使用同一个会议室项目。
