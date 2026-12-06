# 10.07 基于 Nginx 实现灰度系统

上一节的 `upstream` 里多写一行 `server`，Nginx 就会把请求轮询给两台机器。这是“同时上线两个版本”的基础设施。真正的灰度要可控：让一小部分人先用新版本，出问题时能在几分钟内改回来。

一个够用的灰度系统要回答四个问题：怎么分、会不会抖、怎么看、怎么退。Nginx 能干净地回答第一、第二和第四个；第三个要靠日志和指标。

## 三种分流方式

![灰度发布的分流比例](../../assets/1007-1-canary-traffic-split.png)

> **图 10.07-1** 灰度发布先让少数用户进入新版本，观察指标后再扩大比例；Nginx 用 map 或 split_clients 实现同样的分流。来源：[AppViewX](https://www.appviewx.com/blogs/canary-deployment-strategy-benefits-constraints-and-how-it-can-be-used-for-application-traffic-management/)

**按请求头指定**，最适合内部先试：

```nginx
map $http_x_gray $gray_flag {
    default 0;
    "1"     1;
}
```

上面这段让带 `X-Gray: 1` 的请求进入灰度，外部用户拿不到这个头，自然走老版本。优点是零风险、可精确指定人；缺点是覆盖面窄，只能验证功能对不对，验证不了真实流量下会不会崩。

**按 cookie 固定用户**，最适合对外放量：

```nginx
map $cookie_gray $gray_pool {
    default api_v1;
    "1"     api_v2;
}
```

上面这段让 `gray=1` 的用户后续所有请求都进 v2，刷新、跳转都不变。同一用户版本稳定，是灰度不抖的关键。

**按比例随机**，最适合真实流量验证：

```nginx
split_clients "${remote_addr}${http_user_agent}meeting-gray" $gray_bucket {
    10%     "1";
    *       "0";
}
```

上面这段对字符串做 murmur2 哈希，按百分比分桶。同一个输入永远落同一个桶，所以用 `$remote_addr` 做输入时，同一 IP 的用户会稳定命中同一侧。末尾的 `meeting-gray` 是盐，不同项目用不同的盐，避免同一 IP 在所有系统里都命中同一侧。

按 IP 分有个现实问题：同一公司出口 IP 相同，可能整栋楼一起进灰度；移动网络换基站又可能换 IP。真实项目更常见的输入是用户 ID。Nginx 拿不到登录用户 ID，需要后端在登录时下发一个稳定 cookie：

```ts
@Post('login')
@HttpCode(200)
async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
  const result = await this.auth.login(dto);
  res.cookie('uid', result.user.id, {
    maxAge: 365 * 24 * 3600 * 1000,
    sameSite: 'lax',
  });
  return result;
}
```

上面这段把用户 id 种成 cookie，Nginx 用 `$cookie_uid` 做哈希输入。未登录用户 `$cookie_uid` 为空，全部落默认分支，行为可预期。cookie 被清掉后哈希输入变了，用户可能从 v2 掉回 v1；如果新版本改了数据格式，这会出问题，所以“同一用户”比“同一设备”更稳。

## 接上 upstream 和两个版本

定义一个 map 把标记翻译成 upstream 组名，然后 `proxy_pass` 用变量：

```nginx
upstream api_v1 { server api:3000; keepalive 32; }
upstream api_v2 { server api-v2:3001; keepalive 32; }

map $gray_flag $api_pool {
    default api_v1;
    "1"     api_v2;
}

server {
    listen 80;

    location /api/ {
        proxy_pass http://$api_pool;

        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Gray-Flag $gray_flag;
    }
}
```

上面这段里，`proxy_pass` 带变量时，Nginx 不做 upstream keepalive 的连接复用，因为目标在运行期才确定。对 QPS 不高的管理后台无所谓，对高并发接口就是每次请求一次 TCP 握手。灰度期间 QPS 通常不高，可以先接受；发布结束后改回静态 `proxy_pass`。

两个版本用同一份代码的不同镜像 tag，端口错开：

```yaml
services:
  api:
    image: registry.example.net/meeting/meeting-booking-api:1.4.1
    environment:
      PORT: 3000
    expose: ["3000"]

  api-v2:
    image: registry.example.net/meeting/meeting-booking-api:1.4.2
    environment:
      PORT: 3001
      GRAY: "true"
    expose: ["3001"]
```

上面这段不给 v2 挂 `ports`，它只该被 Nginx 访问。`GRAY=true` 让应用知道自己在灰度副本里，可以关掉定时任务和消息消费者。两个版本同时消费会重复处理，这是灰度最常见的生产事故之一。

数据库连接池也要算总量。两个版本各 10 个连接，PostgreSQL `max_connections=100` 时最多 5 个版本，还没算迁移和运维连接。

## 观测、放量和回滚

灰度不配观测等于赌博。最小方案是让日志带上版本，并按版本聚合：

```nginx
log_format gray '$remote_addr [$time_local] "$request" $status '
                'rt=$request_time ua=$upstream_addr '
                'v=$upstream_http_x_app_version';
```

上面这段把后端返回的 `X-App-Version` 记进日志。应用侧用拦截器或中间件回写自己的版本，`v=` 就是真实镜像版本，不依赖你在 Nginx 里维护对照表。

放量节奏要提前写死，不要“看着好像还行”：

| 档位 | 流量比例 | 观察窗口 | 通过条件 |
| --- | --- | --- | --- |
| 内测 | 指定账号 | 半天到 1 天 | 功能验收通过，无新增 5xx |
| 小流量 | 5% | 30 分钟 | 5xx 不超过基线 + 0.2pp，P95 不超过基线 + 10% |
| 中流量 | 25% | 1 小时 | 同上，核心业务成功率不下降 |
| 大流量 | 50% | 2 小时 | 同上，无新增告警 |
| 全量 | 100% | 持续 24 小时 | 无异常后清理老版本 |

停止条件也要写死。5xx 超过基线 3 倍、P95 超过基线 50%、出现数据不一致、核心链路失败率上升、任何资金相关错误，任一命中立即回滚，不讨论。

观察窗口要覆盖至少一个业务波峰。凌晨 3 点放 50% 很安全，因为没人用；早上 9 点的 50% 才是真实考验。

回滚只需改分流规则，不用重新发版：

```bash
sed -i 's/10%/0%/' /etc/nginx/conf.d/gray.conf
docker exec meeting-web nginx -t
docker exec meeting-web nginx -s reload
```

上面三条命令把灰度比例改成 0。`reload` 是毫秒级，存量连接处理完就切换。回滚前先确认三件事：新版本的数据库写入是否兼容旧版本、缓存里的数据格式是否兼容、消息格式是否兼容。任一不满足，回滚 Nginx 也救不了，数据已经被写坏了。

所以灰度的完整生命周期是：先兼容（expand）→ 灰度 → 全量 → 清理（contract）。不是“先灰度，出问题回滚”。回滚还要演练：上线前在预发环境真做一次“放开 10% → 制造一个 500 → 回滚 → 确认指标恢复”，记录从决定回滚到指标恢复的耗时。没演练过的回滚，等于没有回滚。

## 按用户分流和流量镜像

前面用 `$cookie_uid` 做哈希输入，完整链路是“登录下发 cookie → Nginx 用 cookie 分桶”。Nginx 侧就是一行：

```nginx
split_clients "${cookie_uid}meeting-gray" $gray_bucket {
    10%     "1";
    *       "0";
}
```

上面这段让同一 uid 稳定命中同一侧。`split_clients` 按 hash 落在百分比区间里分桶，比例是确定的，不会每次请求重新掷骰子；百分比支持小数，不要求写成整数。小样本下实际人数会围绕 10% 波动，样本越小波动越明显，做 A/B 实验时要意识到这一点。

灰度至少有 10% 的真实用户在承担风险。更安全的做法是流量镜像：真实用户仍由 v1 服务，Nginx 把同一份请求再发一份给 v2，丢弃 v2 的响应，只看状态码和日志。

```nginx
location /api/ {
    mirror /mirror-api;
    mirror_request_body on;
    proxy_pass http://api_v1;
}

location = /mirror-api {
    internal;
    proxy_pass http://api_v2$request_uri;
    proxy_set_header Host $host;
    proxy_set_header X-Mirror: "1";
}
```

上面这段里，`internal` 保证外部打不到 `/mirror-api`，`mirror_request_body on` 让带 body 的请求也复制。镜像适合验证新版本在真实请求形态下会不会报错、变慢、OOM，不承担用户可见风险。

它有两个硬约束：只适合读接口，POST 镜像过去会让 v2 也写一次数据库，产生重复数据；v2 的副作用必须能通过 `X-Mirror: 1` 识别并跳过，比如发短信、扣库存、推消息。做不到这两点的接口，别镜像，老老实实灰度。

## checkpoint 与坑表

```bash
curl -sI http://127.0.0.1/api/health | grep -i x-app-version
# 【预期输出】x-app-version: 1.4.1

curl -sI -H 'X-Gray: 1' http://127.0.0.1/api/health | grep -i x-app-version
# 【预期输出】x-app-version: 1.4.2
```

上面这段验证默认流量走 v1，带标记走 v2。没有版本头时，先在应用侧加拦截器回写。

```bash
for i in $(seq 10); do
  curl -sI http://127.0.0.1/api/health | grep -i x-app-version
done | sort | uniq -c
```

上面这段验证按比例分流稳定。同一 IP 连续 10 次应该落在同一侧；如果每次都在变，说明用了 `random` 或输入里带了变化的值。

```bash
sed -i 's/10%/0%/' /etc/nginx/conf.d/gray.conf
docker exec meeting-web nginx -t && docker exec meeting-web nginx -s reload
curl -sI http://127.0.0.1/api/health | grep -i x-app-version
# 【预期输出】全部回到 1.4.1
```

上面这段验证回滚。先 `-t` 再 `reload`，配错了不要直接重载。

常见故障和恢复办法：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 同一用户刷新后版本跳来跳去 | 用随机数，或按 IP 分且 IP 在变 | 用用户 ID 或 cookie 做 hash 输入 |
| 灰度期间接口大面积 401 | 两版会话不共享 | JWT 用同一签名密钥 |
| 回滚后数据错乱 | 新版本写了旧版本不认识的数据 | 先 expand 再灰度，回滚前确认兼容 |
| 定时任务重复执行 | 两个版本都在跑 `@Cron` | 灰度副本用环境变量关掉消费者 |
| 数据库连接被打满 | 两版连接池叠加 | 按副本数算总量，必要时上 PgBouncer |
| `proxy_pass` 变量导致延迟上升 | 变量模式禁用 upstream keepalive | 灰度期接受，或换 OpenResty |
| 日志里分不出谁是新版本 | 没有版本头 | 应用返回 `X-App-Version`，日志记录 |
| 改了配置没生效 | 没 `-t`，或没 reload | `nginx -t && nginx -s reload` |

Nginx 原生灰度适合单机、两三个版本、按比例或按 cookie。需要多维分流、指标驱动放量、跨集群发布时，再换 Ingress、Argo Rollouts 这类工具。

<!-- chapter-nav:start -->
---

← [10.06 Nginx 的两个核心用法](06-Nginx的两个核心用法.md) · [返回教程目录](../../README.md) · [10.08 可直接使用的 Nginx 配置](08-可直接使用的Nginx配置.md) →
<!-- chapter-nav:end -->
