# 第 21 章 可观测性

> 第 4 部 · 7 节 · 约 8.5 学时 · 已写 6 节

## 这一章解决什么问题

会用日志、指标、追踪三件套定位线上问题。

## 知识地图

```mermaid
flowchart TD
  s1["21.01 OpenTelemetry与obs…"]
  s2["21.02 分布式追踪"]
  s3["21.03 指标与告警"]
  s4["21.04 结构化日志与日志聚合"]
  s5["21.05 错误监控与APM接入"]
  s6["21.06 生产规则SLO与Dashboard"]
  s7["21.07 CICD从GitHubAction…"]
  s1 --> s2
  s2 --> s3
  s3 --> s4
  s4 --> s5
  s5 --> s6
  s6 --> s7
```

上图从埋点、追踪、指标、日志一路走到 SLO 和发布。排障时也要按这个顺序找证据：先看整体指标，再看单条 trace，最后翻日志。

## 验收清单

- [ ] 能接入 OpenTelemetry/Prometheus 并在一次故障演练里用 traceId 定位根因。
- [ ] 能不看笔记复述本章核心机制与取舍
- [ ] 本章的命令/示例能独立跑通，并留下自己的验证记录

## 节清单

- ✅ [21.01 OpenTelemetry 与 observability-SDK](01-OpenTelemetry与observability-SDK.md)
- ✅ [21.02 分布式追踪](02-分布式追踪.md)
- ✅ [21.03 指标与告警](03-指标与告警.md)
- ✅ [21.04 结构化日志与日志聚合](04-结构化日志与日志聚合.md)
- ✅ [21.05 错误监控与 APM 接入](05-错误监控与APM接入.md)
- ✅ [21.06 生产规则 SLO 与 Dashboard](06-生产规则SLO与Dashboard.md)
- ⬜ 21.07 CICD 从 GitHubActions 到发布（待写）

---

[← 第 20 章 可靠性工程](../20-可靠性工程/README.md) · [返回教程目录](../../README.md) · [第 22 章 HTTP、任务、事件与全栈交付 →](../../05-原理与求职篇/22-HTTP与全栈交付/README.md)
