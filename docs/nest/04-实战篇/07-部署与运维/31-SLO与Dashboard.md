# SLO 与 Dashboard

先从一条查询开始。

打开 Prometheus 的 Graph 页面，执行：

```promql
sum(rate(http_server_requests_total{http_response_status_class!="5xx"}[5m]))
/
sum(rate(http_server_requests_total[5m]))
```

在示例数据下，查询结果为 `0.9992`。

它表示过去 5 分钟，99.92% 的请求成功了。

这个数字比「服务很稳定」有用，因为它能比较、能告警、能算预算。

SLO 就是把「稳定」换成数字。

它不关心 CPU 多少、内存多少，只关心用户实际感受到的成功率和延迟。

先把三个容易混的词分开：

| 词 | 一句话 | 例子 |

| --- | --- | --- |

| SLI | 你实际测到的指标 | 过去 5 分钟成功率 99.95% |

| SLO | 你给自己定的目标 | 30 天成功率 ≥ 99.9% |

| SLA | 你对客户承诺、违约要赔的合同条款 | 99.9%，未达标按比例退款 |

SLO 是内部目标，通常比 SLA 更严，留出缓冲；SLA 是法律和商务承诺，不是工程指标。

把 SLA 直接当告警阈值，等于等赔钱才开始处理。

为什么不用「错误率 > 5%」直接告警？

因为错误率没有和「用户能忍多久」挂钩。

一个 1% 的错误率，持续一秒和持续一天，影响完全不同；一个 5% 的错误率，发生在一个没人用的后台接口和发生在下单主链路，优先级也完全不同。

SLO 把「比例」和「时间窗口」绑在一起，才让告警有资格叫「违约」。

错误预算可以想成手机流量套餐：一个月 30GB，今天多用一点，月底就少一点；快用完时，你会主动关掉视频、少刷短视频。

类比的边界在于，流量月底会清零，错误预算不会——它按滚动窗口计算，昨天烧掉的，今天仍然算数。

所以「月底再省」在 SLO 里行不通，必须每一天都看 burn rate。

## 99.9% 到底是多少时间

按 30 天算：

```text
30 天 = 43,200 分钟
99%    → 允许坏 432 分钟（7 小时 12 分）
99.9%  → 允许坏 43.2 分钟
99.95% → 允许坏 21.6 分钟
99.99% → 允许坏 4.32 分钟
```

每多一个 9，成本不是线性增加，而是指数级增加：要多副本、多可用区、自动故障转移、演练、值班。

先想清楚业务需不需要 99.99%，再决定花多少钱。

一个内部后台系统追求 99.99%，通常是把钱花在了错误的地方。

怎么选 9 的个数？

先看业务损失。

支付、登录这类主链路，掉一分钟就是真金白银，值得追 99.95%；内部报表、运营后台，掉一小时可以下午再修，99.9% 已经足够。

再看依赖：数据库、缓存、第三方支付任何一环只有 99.9%，上游不可能长期做到 99.99%，除非每一环都有降级。

最后看团队：没有 7×24 值班，就不要承诺 99.99%，否则告警没人接，SLO 变成一张空头支票。

允许坏的那部分时间，叫**错误预算（error budget）**。

预算没用完，可以正常发布；预算快用完，就冻结变更，先把稳定性补回来。

它把「发布」和「稳定」从互相拉扯变成同一笔账。

![图 18.06-1 错误预算与 burn rate](../../assets/1806-1-burn-rate.svg)

> **图 18.06-1** 蓝线是正常消耗，红线是事故发生后的燃烧速度。30 天 SLO 99.9% 只有 43.2 分钟预算，事故几个小时就能烧完。

## 先定义 SLI，再谈 SLO

SLI 必须能用一个查询算出来，否则就是口号。

最常用的两个：

**可用性 SLI**：成功请求数 ÷ 总请求数。

```promql
sum(rate(http_server_requests_total{http_response_status_class!="5xx"}[5m]))
/
sum(rate(http_server_requests_total[5m]))
```

**延迟 SLI**：在阈值内完成的请求比例。

下面算的是「500ms 内完成的比例」：

```promql
sum(rate(http_server_duration_bucket{le="500"}[5m]))
/
sum(rate(http_server_duration_count[5m]))
```

注意延迟 SLI 不是「P95 小于 500ms」，而是「至少 95% 的请求在 500ms 内完成」。

两者在数学上接近，但前者更容易和错误预算统一成「好请求占比」。

还有一个容易漏的点：SLI 要按「用户动作」算，不是按「所有 HTTP 请求」算。

健康检查、静态资源、探针每分钟几百次，会把真实业务的失败率稀释掉。

给这些请求单独的标签，或者在查询里排除。

SLI 还要能区分「成功」和「失败」的定义。

HTTP 200 不一定是成功：下单接口返回 200 但业务码是「库存不足」，对用户来说是失败。

反过来，404 对「查询不存在的资源」可能是正常结果。

定义 SLI 时，把业务码一起纳入，别只看状态码。

否则你会得到一条「成功率 99.99%」的漂亮曲线，同时用户投诉不断。

## Burn rate：预算烧得多快

错误预算是一个月 43.2 分钟。

如果一小时就烧掉 14.4 分钟，按这个速度 3 小时就烧完一个月，必须立刻处理。

这个「消耗速度相对于预算」的倍数，就是 burn rate。

```promql
# 1 小时窗口的错误预算燃烧速度；SLO = 99.9%
(1 - (sum(rate(http_server_requests_total{http_response_status_class!="5xx"}[1h]))
      / sum(rate(http_server_requests_total[1h])))) / 0.001
```

只用一个长窗口，问题是反应慢：烧了 50 分钟才达到阈值，已经晚了。

只用一个短窗口，问题是太敏感：一次抖动就报警。

生产上常用「多窗口、多 burn rate」：长窗口看趋势，短窗口看是否仍在发生，两个都超过阈值才告警。

```yaml
# rules/slo.yml
groups:
  - name: slo-api
    rules:
      - alert: ApiErrorBudgetBurnFast
        expr: |
          (1 - (sum(rate(http_server_requests_total{http_response_status_class!="5xx"}[1h]))
                / sum(rate(http_server_requests_total[1h])))) / 0.001 > 14.4
          and
          (1 - (sum(rate(http_server_requests_total{http_response_status_class!="5xx"}[5m]))
                / sum(rate(http_server_requests_total[5m])))) / 0.001 > 14.4
        for: 2m
        labels:
          severity: page
        annotations:
          summary: "错误预算 1 小时燃烧速度超过 14.4 倍"
          runbook: "https://wiki.example.com/runbook/slo-burn"

      - alert: ApiErrorBudgetBurnSlow
        expr: |
          (1 - (sum(rate(http_server_requests_total{http_response_status_class!="5xx"}[6h]))
                / sum(rate(http_server_requests_total[6h])))) / 0.001 > 6
          and
          (1 - (sum(rate(http_server_requests_total{http_response_status_class!="5xx"}[30m]))
                / sum(rate(http_server_requests_total[30m])))) / 0.001 > 6
        for: 15m
        labels:
          severity: ticket
        annotations:
          summary: "错误预算 6 小时燃烧速度超过 6 倍"
```

为什么是 14.4 和 6？

它们来自「一个月预算在 1 小时 / 6 小时内烧掉多少」的换算，是 Google SRE Workbook 里常用的起点。

不是必须照抄，但比自己拍一个「错误率 > 5%」更有依据。

阈值不是拍脑袋，要从「可接受的发现时间」倒推。

1 小时烧 14.4 倍，意味着按这个速度两天多一点烧完一个月；如果你希望「严重事故 10 分钟内有人处理」，就用 1 小时窗口配 2 分钟 `for`，而不是等 6 小时窗口。

6 倍那档是「不急着叫人，但白天要处理」，所以配 15 分钟 `for` 和工单。

两档一个负责「救命」，一个负责「还债」，不要合并成一个。

## 错误预算怎么用

预算不是给老板看的数字，是发布规则的一部分。

可以提前约定三档：

| 剩余预算 | 发布策略 | 例外 |

| --- | --- | --- |

| > 50% | 正常发布 | 无 |

| 20%–50% | 正常发布，但需要回滚预案 | 高风险变更要评审 |

| < 20% | 冻结非修复类变更 | 事故修复、安全补丁 |

| 0% | 只允许回滚和修复 | 无 |

规则要写进发布流程，不能只写在文档里。

CI 可以在发布前查一次 SLO 接口，剩余预算低于阈值就要求人工审批；这比「大家自觉」可靠。

错误预算不是 KPI。

它不能拿来考核个人，否则大家会把 SLO 定得很低，或者把失败请求藏起来。

它的用途是「决定现在能不能发布」，不是「给团队打分」。

这条要在团队里说清楚，否则 SLO 会变成另一张报表。

## Dashboard 只放四行

面板不是越多越好。

值班的人打开 Dashboard，应该在 10 秒内回答四个问题：

1. **现在有没有违约**：SLO 当前值、剩余预算、burn rate；

2. **哪里坏了**：按路由的 QPS、5xx 比例、P95；

3. **为什么坏**：数据库连接池、Redis 延迟、事件循环延迟、下游接口耗时；

4. **影响了谁**：下单成功率、支付成功率这类业务指标，以及最近的发布标记。

对应的 PromQL：

```promql
# 每秒请求数
sum(rate(http_server_requests_total[5m]))

# 按路由的 5xx 比例
sum by (http_route) (rate(http_server_requests_total{http_response_status_class="5xx"}[5m]))
/
sum by (http_route) (rate(http_server_requests_total[5m]))

# 按路由的 P95
histogram_quantile(0.95, sum by (le, http_route) (rate(http_server_duration_bucket[5m])))
```

发布标记很值钱：同一张图上叠加一条竖线，标出「14:32 发布了 v1.4.2」，你就能一眼看出错误率是从发布前还是发布后开始涨的。

Grafana 的 annotations 可以从 CI 里通过 API 写入，不需要手工画。

四行的顺序不能乱。

第一行是「结论」，值班的人先看有没有违约；第二行是「定位」，按路由拆开，知道是哪个接口；第三行是「原因」，看依赖和资源；第四行是「影响」，看业务指标和发布。

很多人一上来就放 CPU、内存、GC，值班的人得先判断「这些数字高不高」，再倒推「有没有影响用户」，多花五分钟。

## 告警分级与 runbook

告警至少分两级：`page` 打电话，`ticket` 进工单或群消息。

分级的依据不是「重不重要」，而是「现在必须有人处理吗」。

数据库主从延迟 30 秒，可能只是同步慢，进工单；支付回调失败率 20%，每分钟都在丢钱，打电话。

每条 page 告警都要有 runbook。

runbook 至少包含：先看哪个 Dashboard、按哪个标签下钻、常见的三个原因、每个原因对应的回滚或扩容命令。

只写「请联系后端负责人」，等于没写。

同一类告警要能抑制。

比如「数据库不可用」触发后，所有「接口 5xx」都会跟着响，值班的人会收到几十条通知。

在 Alertmanager 里用 `inhibit_rules`，当高优先级告警存在时，抑制低优先级的衍生告警：

```yaml
inhibit_rules:
  - source_matchers: [severity="critical", alertname="DatabaseDown"]
    target_matchers: [severity="warning", alertname=~"Api.*"]
    equal: [cluster]
```

`equal` 保证只抑制同一个集群里的告警，别把另一个环境的也压掉。

抑制规则写错，比没有告警更危险，因为它会让你以为「没消息就是没问题」。

### SLO 文档怎么落

一个可执行的 SLO 文档，至少包含六项：服务名、用户动作（比如「创建预订」）、SLI 查询、目标（99.9% / 30 天）、错误预算策略、Owner。

六项缺一项，三个月后就没有人记得它为什么这么定。

文档放在代码仓库里，和告警规则一起 Review。

改了 SLO 要留 diff，不要只在 Grafana 上点一下。

Grafana 的 Dashboard 是展示层，仓库里的 YAML 才是真源；两者不一致时，以仓库为准。

文档还要写「不包含什么」。

比如「本 SLO 不覆盖文件上传」「不覆盖第三方支付回调延迟」，把边界写清楚，出事时才不会为「这算不算违约」争论。

边界之外的服务，用单独的 SLO 或单独的值班表。

## 验证：规则先过语法，再谈告警

```bash
# 本地有 promtool 时，先校验规则语法
promtool check rules rules/slo.yml

# 没有 promtool，就在 Prometheus 的 /rules 页面看规则是否加载
curl -s http://localhost:9090/api/v1/rules | jq '.data.groups[].rules[] | {name, state}'
```

`promtool` 未安装时，命令会提示 command not found；先安装 Prometheus 命令行工具，再检查规则语法。

规则加载后，可以临时把阈值调低，制造一次 `page` 告警，确认 Alertmanager 能收到、能分组、能发 resolved。

只验证「规则存在」不够，通知链路也要走一遍。

每季度做一次告警演练：随机挑一条 page 规则，从收到通知开始计时，看值班人多久能定位到根因、多久能回滚。

演练不是为了抓谁慢，是为了发现 runbook 缺了哪一步、权限少了哪一个、Dashboard 少哪张图。

没有演练的告警，第一次真正触发时一定会手忙脚乱。

## 四个坑

**SLO 定得太多**。

每个接口一个 SLO，最后没人看得过来。

先给一条核心链路定一个，跑三个月再扩。

**只测服务端**。

服务端返回 200，不代表用户拿到了；CDN、DNS、客户端网络都可能出问题。

有条件就补真实用户监控（RUM）或探针。

**用 CPU/内存当 SLO**。

资源指标是原因，不是结果。

CPU 80% 但用户正常，不算违约；CPU 30% 但请求全超时，就是违约。

**预算烧完还继续发布**。

错误预算的意义就是约束发布节奏。

预算见底时冻结变更，先把稳定性修回来，否则 SLO 只是一张墙上的海报。

> **Checkpoint**：把 1 小时窗口的 burn rate 阈值临时改成 `0.01`，触发一次 `page`，确认 Alertmanager 收到通知；再改回去，确认收到 resolved。只验证「能告警」不够，恢复链路也要走一遍。

下一节把代码从提交送到 VPS：CI 负责构建和检查，CD 负责发布和回滚，发布记录则反过来给 Dashboard 提供标记。

SLO 定好了，发布才有节奏；没有 SLO，发布只能靠感觉。

## 参考链接

- [NestJS 官方文档](https://docs.nestjs.com/)
