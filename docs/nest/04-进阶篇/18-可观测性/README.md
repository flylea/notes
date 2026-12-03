# 第 18 章 可观测性

> 第 4 部 · 7 节 · 约 8.5 学时 · 已写 6 节

## 这一章解决什么问题

会用日志、指标、追踪三件套定位线上问题。

## 知识地图

```mermaid
flowchart TD
  s1["18.01 OpenTelemetry与obs…"]
  s2["18.02 分布式追踪"]
  s3["18.03 指标与告警"]
  s4["18.04 结构化日志与日志聚合"]
  s5["18.05 错误监控与APM接入"]
  s6["18.06 生产规则SLO与Dashboard"]
  s7["18.07 CICD从GitHubAction…"]
  s1 --> s2
  s2 --> s3
  s3 --> s4
  s4 --> s5
  s5 --> s6
  s6 --> s7
```

## 验收清单

- [ ] 能接入 OpenTelemetry/Prometheus 并在一次故障演练里用 traceId 定位根因。
- [ ] 能不看笔记复述本章核心机制与取舍
- [ ] 本章的命令/示例能独立跑通，并留下自己的验证记录

## 节清单

- ✅ [18.01 OpenTelemetry与observability-SDK](01-OpenTelemetry与observability-SDK.md)
- ✅ [18.02 分布式追踪](02-分布式追踪.md)
- ✅ [18.03 指标与告警](03-指标与告警.md)
- ✅ [18.04 结构化日志与日志聚合](04-结构化日志与日志聚合.md)
- ✅ [18.05 错误监控与APM接入](05-错误监控与APM接入.md)
- ✅ [18.06 生产规则SLO与Dashboard](06-生产规则SLO与Dashboard.md)
- ⬜ 18.07 CICD从GitHubActions到发布（待写）

---

[← 第 17 章 可靠性工程](../17-可靠性工程/README.md) · [返回教程目录](../../README.md) · [第 19 章 HTTP、任务、事件与全栈交付 →](../../05-原理与求职篇/19-HTTP与全栈交付/README.md)
