# 第 19 章 实时通信、GraphQL 与全文检索

> 第 4 部 · 17 节 · 约 20.5 学时 · 已写 0 节

## 这一章解决什么问题

补齐三种“非 REST”的接口形态：WebSocket、GraphQL、全文检索。

## 知识地图

```mermaid
flowchart TD
  s1["19.01 什么时候需要WebSocket"]
  s2["19.02 用Node.js手写WebSock…"]
  s3["19.03 WebSocket鉴权、房间与断线…"]
  s4["19.04 GraphQL的N+1与DataL…"]
  s5["19.05 Nest如何开发WebSocket…"]
  s6["19.06 Redis+WebSocket实时…"]
  s7["19.07 WebSocket的面试题"]
  s8["19.08 GraphQL快速入门"]
  s9["19.09 Nest如何开发GraphQL服务"]
  s10["19.10 Kafka消息中间件和Rabbit…"]
  s11["19.11 GraphQL的面试题"]
  s12["19.12 为什么要用Elasticsearc…"]
  s13["19.13 什么是Kubernetes"]
  s14["19.14 Elasticsearch和Pos…"]
  s15["19.15 Node里操作Elasticsea…"]
  s16["19.16 Nest集成Elasticsear…"]
  s17["19.17 部署一套Kubernetes环境"]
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

上图把 WebSocket、GraphQL、消息中间件、检索和 Kubernetes 分成几段。先完成一种接口形态的最小闭环，再进入下一段。

## 验收清单

- [ ] 能按场景选型并写出最小可用实现。
- [ ] 能不看笔记复述本章核心机制与取舍
- [ ] 本章的命令/示例能独立跑通，并留下自己的验证记录

## 最容易卡住的地方

WebSocket 断线后，客户端和服务器对“在线”的判断会短暂不一致。鉴权失败时不要反复重连；先区分 token 过期、网络断开和服务重启，再决定刷新凭证还是退避重试。

## 节清单

- ⬜ 19.01 什么时候需要 WebSocket（待写）
- ⬜ 19.02 用 Node.js 手写 WebSocket 协议（待写）
- ⬜ 19.03 WebSocket 鉴权、房间与断线重连（待写）
- ⬜ 19.04 GraphQL 的 N+1 与 DataLoader（待写）
- ⬜ 19.05 Nest 如何开发 WebSocket 服务（待写）
- ⬜ 19.06 Redis+WebSocket 实时外卖员距离（待写）
- ⬜ 19.07 WebSocket 的面试题（待写）
- ⬜ 19.08 GraphQL 快速入门（待写）
- ⬜ 19.09 Nest 如何开发 GraphQL 服务（待写）
- ⬜ 19.10 Kafka 消息中间件和 RabbitMQ 有什么区别（待写）
- ⬜ 19.11 GraphQL 的面试题（待写）
- ⬜ 19.12 为什么要用 Elasticsearch 做全文检索（待写）
- ⬜ 19.13 什么是 Kubernetes（待写）
- ⬜ 19.14 Elasticsearch 和 PostgreSQL 如何配合（待写）
- ⬜ 19.15 Node 里操作 Elasticsearch（待写）
- ⬜ 19.16 Nest 集成 Elasticsearch（待写）
- ⬜ 19.17 部署一套 Kubernetes 环境（待写）

---

[← 第 18 章 微服务与分布式架构](../18-微服务/README.md) · [返回教程目录](../../README.md) · [第 20 章 可靠性工程 →](../20-可靠性工程/README.md)
