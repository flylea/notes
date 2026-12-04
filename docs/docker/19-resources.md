# 资源给多少

不写限制的容器能用掉整台机器。一个内存泄漏的进程会把宿主内存吃光，内核开始杀进程，先死的不一定是它。

这一章先讲四个参数的语义，再给一套先量后设的流程。数字从压测里来，不从直觉里来。

![cgroup 限制与实测值的关系](assets/19-1-resources.svg)

> **图 19-1** 先量出峰值，再按峰值加余量设上限。

## 四个参数各管什么

| 参数 | 管什么 | 写法 |
| --- | --- | --- |
| `--memory` | 容器能用的内存上限 | `--memory 512m` |
| `--memory-swap` | 内存加 swap 的总量 | `--memory-swap 1g` |
| `--cpus` | CPU 时间配额，可带小数 | `--cpus 1.5` |
| `--cpuset-cpus` | 绑定到哪几个核 | `--cpuset-cpus 0,1` |

前两个落到 cgroup 的内存控制。`--memory` 写的是 `memory.max`，用量到顶就触发 OOM。`--memory-swap` 写的是内存与 swap 的总和，减掉 `--memory` 才是 swap 的额度。

两个都写、数值相同，容器就没有 swap 可用。只写 `--memory` 时，swap 额度默认等于内存上限，总可用是上限的两倍。这个默认值容易忽略，量峰值时看到数字翻倍，先查这里。

后两个管 CPU，方向不同。`--cpus 1.5` 限总量，一秒里最多用 1.5 秒 CPU 时间，落在两个核上各占 75%。`--cpuset-cpus 0,1` 圈定范围，只准用 0 号和 1 号核，总量不设。

```bash
docker run -d --name app \
  --memory 512m --memory-swap 1g \
  --cpus 1.5 --cpuset-cpus 0,1 \
  -p 3000:3000 [REGISTRY]/app:[TAG]
```

四个一起写，边界才完整。只写内存，CPU 能吃到宿主满载；只写 CPU，内存能涨到宿主上限。

compose 里写在 `deploy.resources` 下，单机 `docker compose up` 也认这几个字段：

```yaml
services:
  app:
    image: [REGISTRY]/app:[TAG]
    deploy:
      resources:
        limits:
          cpus: "1.5"
          memory: 512m
```

`limits` 是硬边界。`reservations` 是软性下限，单机上只作提示，不拦超用。两个都写时，先看 `limits`。

## 先量，再设

数字从用量来。`docker stats` 给出实时值：

```bash
docker stats --no-stream --format "table {{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}"
```

`MemUsage` 显示当前用量和上限，中间一个斜杠。没设上限的容器，上限那半边写的是宿主内存，看着很大，实际没有保护。

只看常态不够，要看峰值。压测容器用 `--network host`，才连得到宿主上的端口：

```bash
docker run --rm --network host node:22-slim \
  npx autocannon -c 50 -d 60 http://127.0.0.1:3000/
```

并发 50、持续 60 秒，够看出内存会不会一直往上走。压测期间多取几次 `docker stats`，记下最高值。

> **判读** 看到用量从 80 MiB 涨到 260 MiB 后横住，就说明有峰值、没有泄漏。如果看到数字一路涨到接近上限，则说明每轮请求都在留东西，先查连接池和缓存，再谈设多少限制。

峰值之外还要看曲线形状。方波形的服务，峰值就是稳定值，加一点余量就够。锯齿形的是 GC 或批量任务，峰谷差很大，上限要按齿顶算。

## 退出码 137 与 swap 的取舍

```bash
docker inspect -f '{{.State.ExitCode}} {{.State.OOMKilled}}' app
```

> **判读** 看到 `137 true`，就说明进程收到 SIGKILL，并且由 OOM 触发。如果看到 `137 false`，则说明进程同样死于强杀，但原因在别处，可能有人执行了 `docker kill`，或者 `docker stop` 等满 10 秒后补的那一刀。

137 是 128 加 9，9 号信号是 SIGKILL。这个数字只说明进程死于强杀，不说明谁下的手。`OOMKilled` 才把 OOM 和别的原因分开。

swap 让容器在峰值时多撑一会儿，代价是那段时间的延迟变高。数据库、缓存这类对延迟敏感的服务，直接 OOM 比拖进 swap 更好，把 `--memory-swap` 设成和 `--memory` 一样。批处理任务可以留一点，跑慢点没关系。

文件描述符另有一个开关，和内存无关，顺手记一笔：`--ulimit nofile=1024:1024`，前一个是软限，后一个是硬限。

## 余量按什么比例

经验做法是按峰值的 1.2 到 1.3 倍设上限，也就是留 20%～30% 的余量。这是经验值，不同团队取值不一样，写进文档比留在脑子里可靠。

余量覆盖三类波动：突发流量、定时任务、GC 前后的堆差。压测只覆盖你想到的场景，线上总有意料之外的一段。低于峰值设限，平时没事，一次促销就 137。

上限也可以分两步走。第一版按 1.3 倍设，观察一周，看 `container_memory_working_set_bytes` 的曲线贴着上限多远。长期只用六成，往下调；经常顶到九成，往上加。

改限制不用重建容器：

```bash
docker update --memory 768m --memory-swap 1536m app
```

`docker update` 能改内存和 CPU 配额，改完立刻生效。往下调时别低于当前用量，进程会当场 OOM。

给容器定资源像给房间定面积：先量家具占多少，再留出走动的空间。类比的边界在于，房间量小了只是挤，内存设小了进程直接被杀，没有商量的余地。

## 验收题

**1.** 容器退出码是 137，`OOMKilled` 却是 `false`，说明什么？

<details>
<summary>答案</summary>

137 来自 9 号信号，也就是 SIGKILL。OOM 会发这个信号，`docker kill` 也会，`docker stop` 超时后的强制终止同样会。

`OOMKilled` 为 `false`，排除 OOM。按时间线查：`docker events --since 1h --filter container=app` 里如果有 `kill` 事件，看是谁发的。再确认 `--stop-timeout` 是不是太短，应用来不及收尾就被强杀。

内存够用，别急着加上限。加上限解决不了这个问题，反而会掩盖真正的原因。

</details>

**2.** 接口服务压测峰值 300 MiB，`--memory` 设多少，理由是什么？

<details>
<summary>答案</summary>

按 1.2 到 1.3 倍算，360 MiB 到 390 MiB，取整设 384m 或 400m。留出的部分给突发流量和堆波动。

设完观察一周。曲线长期在六成以下，可以降到 350m 左右；经常顶到九成，加到 450m。调整的依据是实测曲线，不是这一次压测的数字。

同时把 `--memory-swap` 写成和 `--memory` 相同，避免峰值时拖进 swap，延迟飙高更难查。

</details>
