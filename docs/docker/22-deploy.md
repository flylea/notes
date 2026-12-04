# 发布、回滚与演练

镜像在构建机上生成一次，服务器只做拉取和启动。这条规矩定下来，发布就能重复，回滚也有退路。

![从构建到上线](assets/22-1-build-to-deploy.svg)

> **图 22-1** 镜像只构建一次，服务器只拉取。

## 一次发布走五步

构建、扫描、推送、拉取、启动。前四步在构建机或 CI 上，最后一步在服务器上。

```bash
docker build -t [REGISTRY]/app:[TAG] .
docker scout cves [REGISTRY]/app:[TAG]
docker push [REGISTRY]/app:[TAG]
```

> **判读** 看到 `docker push` 最后一行给出 `digest: sha256:...`，说明镜像进了仓库，把这个摘要记下来；如果看到 `denied`，则说明没登录，或者账号没有这个仓库的写权限。

服务器这一侧：

```bash
docker login [REGISTRY]
docker compose pull
docker compose up -d
```

> **判读** 看到 `docker compose ps` 里 IMAGE 列换成新标签，STATUS 是刚启动的时间，说明换了版本。STATUS 还是几小时前，说明这个服务没变，`up -d` 跳过了它。

`docker compose up -d` 比的是配置和镜像。镜像摘要变了就重建容器，没变就原地不动。发布前先 `pull`，别让 `up -d` 拿本地旧镜像凑数。

### 用 digest 固定版本

`[TAG]` 是人起的名字，同一个 tag 可以反复推。digest 是镜像内容的哈希，内容不变，摘要不变。

```bash
docker pull [REGISTRY]/app@sha256:[DIGEST]
```

Compose 里直接写摘要：

```yaml
services:
  app:
    image: [REGISTRY]/app@sha256:[DIGEST]
```

生产环境用 digest，出了问题能确定当时跑的是哪一份。tag 留给人和日志看，两个都写进发布记录。

## 回滚是再发布一次

回滚就是把上一个能用的版本再发布一次。改 compose 里的 image，指回上一个 tag 或 digest：

```bash
# 先把 compose.yaml 里的 image 改回上一个 tag 或 digest
docker compose up -d
docker compose ps
docker compose images
```

旧镜像还在本地，`up -d` 只重建这一个服务，几秒就完成。本地被 `docker image prune` 清掉过，要先 `pull`，时间看网速。

> **判读** 看到 `docker compose ps` 的 IMAGE 列回到旧标签，容器 ID 也变了，说明真的重建过。容器 ID 没变，说明 compose 认为配置没变，回头检查 image 那一行。

发布记录写清三样：这次用的 digest、上一个 digest、回滚改哪一行。出事的时候没空翻聊天记录。

## 数据库迁移与备份

顺序是备份、迁移、切新版本、观察。回滚代码的时候，数据库不回滚。

迁移写成向前兼容：加列先允许空值，删列放到两个版本之后。这样旧代码和新库能一起跑，回滚不用动库。改字段类型、合并表这类操作不可逆，回滚只能从备份恢复，中间写入的数据会丢。

迁移脚本先在备份出来的库上跑一遍，看耗时。大表加索引要锁表，放在低峰期。

### 备份要演练过一次

第 08 章讲过备份命令，这里跑一遍恢复。备份文件落在容器外面，容器删了还在。

```bash
docker compose exec -T db pg_dump -U [USER] -Fc app > backup.dump
docker compose exec -T db createdb -U [USER] app_restore
docker compose exec -T db pg_restore -U [USER] -d app_restore < backup.dump
```

> **判读** 看到 `app_restore` 里的行数和源库对上，说明备份完整。数字差得多，回去查导出时间和写入时间，看备份有没有在写入中途跑。

演练记录三件事：备份文件多大、恢复花了多久、缺了什么。恢复时间决定故障时你能忍多久。

## 上线检查单

1. 镜像用 digest 固定，tag 只作标记。
2. 扫描结果里没有未处理的 critical。
3. 备份刚跑过，恢复演练过。
4. 迁移可逆，或者有备份兜底。
5. 上一个版本的镜像还在本地。
6. 健康检查通过，日志里能看到启动时间。
7. 回滚命令写在发布记录里。
8. 发布后盯十分钟错误率和延迟。

有一条没过就别发。检查单的价值在于拦住“这次应该没事”的侥幸。

## 单机 Compose 的边界

一台机器扛得住，Compose 是最省事的选择。出现这些信号，再考虑换 K8s：

- 一台机器放不下，服务要跨机器调度。
- 机器挂了，服务要自动跑到别的节点。
- 发布不能停服务，需要滚动更新。
- 多人同时发布，需要排队和权限。
- 流量波动大，要按负载自动扩缩容。

没到这一步就上 K8s，先压过来的是运维成本。分界线看节点数和发布频率，不看技术热度。

发布像给车队换零件：备件先备好，换的时候一次只动一辆。类比的边界在于，车可以停在路边换，线上发布停不了，回滚的路径要先铺好。

## 验收题

**1.** 生产环境为什么用 digest 固定版本，不用 tag？

<details>
<summary>答案</summary>

tag 可以重推，指向的内容会变。digest 跟内容绑定，拉到的就是当时那一份。回滚时按 digest 拉，不会拉错版本。

同一份镜像打两个标签，两个 tag 指向同一个 digest。内容改一个字，digest 立刻变，旧摘要拉不到新内容。
</details>

**2.** 回滚应用版本时，数据库要不要一起回滚？

<details>
<summary>答案</summary>

默认不回。迁移写成向前兼容，旧代码能读新库，回滚只换镜像。

不可逆的迁移只能从备份恢复，那段时间的写入会丢。所以改字段类型、删列这类迁移，先评估回滚代价，再排发布窗口。
</details>
