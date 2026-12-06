# 第 22 章 HTTP、任务、事件与全栈交付

> 第 4 部 · 17 节 · 约 20.5 学时 · 已写 0 节

## 这一章解决什么问题

补齐 HTTP 协议细节、定时任务与事件驱动，并走通前后端交付。

## 知识地图

```mermaid
flowchart TD
  s1["22.01 Webhooks签名验签与防重放"]
  s2["22.02 API版本化与兼容策略"]
  s3["22.03 CookieSession与安全属性"]
  s4["22.04 HTTP压缩缓存头与传输优化"]
  s5["22.05 MVC与模板渲染"]
  s6["22.06 HTTPClient"]
  s7["22.07 i18n多语言API设计"]
  s8["22.08 文件存储"]
  s9["22.09 BullMQ任务队列"]
  s10["22.10 EventEmitter异步事件与…"]
  s11["22.11 React19与VitePlus项…"]
  s12["22.12 用shadcn/ui搭管理后台"]
  s13["22.13 TanStackQuery与API…"]
  s14["22.14 端到端认证：httpOnly Co…"]
  s15["22.15 Vite环境变量、代理与构建"]
  s16["22.16 实时看板SSE与WebSocket…"]
  s17["22.17 部署静态资源：Nginx与Dock…"]
  s1 --> s2
  s2 --> s3
  s3 --> s4
  s4 --> s5
  s5 --> s6
  s6 --> s7
  s7 --> s8
  s8 --> s9
  s9 --> s10
  s10 --> s11
  s11 --> s12
  s12 --> s13
  s13 --> s14
  s14 --> s15
  s15 --> s16
  s16 --> s17
```

上图先补 HTTP 与任务能力，再进入 React 19 前端和部署。后端接口契约没定稳就写页面，联调时会把时间耗在改字段上。

## 验收清单

- [ ] 能设计缓存/压缩/SSE，能用 cron 与事件解耦，并能交付 React 19 + Vite+ 前端。
- [ ] 能不看笔记复述本章核心机制与取舍
- [ ] 本章的命令/示例能独立跑通，并留下自己的验证记录

## 最容易卡住的地方

前后端分离后，认证最常见的失败是 Cookie 没带上。先看浏览器是否保存了 `httpOnly` Cookie，再查跨域配置和请求是否设置了 `credentials: include`。

## 节清单

- ⬜ 22.01 Webhooks 签名验签与防重放（待写）
- ⬜ 22.02 API 版本化与兼容策略（待写）
- ⬜ 22.03 CookieSession 与安全属性（待写）
- ⬜ 22.04 HTTP 压缩缓存头与传输优化（待写）
- ⬜ 22.05 MVC 与模板渲染（待写）
- ⬜ 22.06 HTTPClient（待写）
- ⬜ 22.07 i18n 多语言 API 设计（待写）
- ⬜ 22.08 文件存储（待写）
- ⬜ 22.09 BullMQ 任务队列（待写）
- ⬜ 22.10 EventEmitter 异步事件与 AsyncLocalStorage（待写）
- ⬜ 22.11 React19 与 VitePlus 项目骨架（待写）
- ⬜ 22.12 用 shadcn/ui 搭管理后台（待写）
- ⬜ 22.13 TanStackQuery 与 API 客户端（待写）
- ⬜ 22.14 端到端认证：httpOnly Cookie 与 JWT（待写）
- ⬜ 22.15 Vite 环境变量、代理与构建（待写）
- ⬜ 22.16 实时看板 SSE 与 WebSocket 联调（待写）
- ⬜ 22.17 部署静态资源：Nginx 与 Docker（待写）

---

[← 第 21 章 可观测性](../../04-进阶篇/21-可观测性/README.md) · [返回教程目录](../../README.md) · [第 23 章 框架原理与 AI 工程 →](../23-原理与AI/README.md)
