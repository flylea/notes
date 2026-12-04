# 让两个容器说上话

一个服务通常不只一个容器：接口一个，数据库一个，缓存一个。它们要互相访问。

第一次尝试多半会失败。接口里写 `localhost:5432`，连不上，因为 `localhost` 指的是接口自己那个容器，不是数据库。

## 默认网络：只能靠 IP

不指定网络时，容器接到默认的 `docker0` 网桥上，地址从 `172.17.0.0/16` 里分配。

```bash
docker run -d --name db -e POSTGRES_PASSWORD=example postgres:17
docker run -d --name app -e DB_HOST=db -p 3000:3000 myapp:0.2
docker logs app
```

> **判读** `app` 的日志里出现连接失败，报 `could not translate host name "db"` 或 `Name or service not known`。说明名字没解析出来。

默认网桥不带内嵌 DNS。它只转发外部域名，不认识容器名，两个容器只能用 IP 互访。IP 每次重建都会变，写死在配置里没法用。

![端口映射与容器互访](assets/09-1-bridge.svg)

> **图 09-1** 外部请求走宿主端口进来，容器之间走网桥，不用经过宿主端口。

## 建一个自定义网络

自己建一个网络，同一网络里的容器就能用名字互访：

```bash
docker network create appnet
docker run -d --name db --network appnet -e POSTGRES_PASSWORD=example postgres:17
docker run -d --name app --network appnet -e DB_HOST=db -p 3000:3000 myapp:0.2
```

先验证名字能解析：

```bash
docker exec app getent hosts db
```

![创建网络与查看网络列表](assets/09-2-network-create.png)

> **图 09-2** `docker network create` 之后，`docker network ls` 里能看到新建的网络。

> **判读** 输出一行，前面是 `db` 容器的 IP，后面是名字 `db`。有这一行，说明 DNS 生效；没有输出，说明两个容器不在同一个网络。

再验证端口能通：

```bash
docker exec app sh -c 'nc -zv db 5432 || echo fail'
```

镜像里不一定有 `nc`。没有就换一个带工具的小容器，接到同一个网络上测：

```bash
docker run --rm --network appnet alpine sh -c 'nc -zv db 5432'
```

> **判读** 输出里出现 `5432 open` 或 `succeeded`，说明端口通。连不上先看数据库起没起，`docker ps` 里它的状态是不是 `Up`。

把网络想成公司的内部分机：同一个楼里拨分机号就能通，不用记外线号码。类比的边界在于，分机号换了要重新发通讯录；容器重建后 IP 会变，但名字不变，所以按名字连才对。

## 只开该开的端口

数据库不需要对外。给它加 `-p 5432:5432`，等于把数据库暴露到公网，扫描器几分钟就能找到。

规则很简单：只有入口服务发布端口，内部服务不发布。

```bash
# 对外：只发布接口
docker run -d --name app --network appnet -p 8080:3000 myapp:0.2

# 内部：数据库不写 -p
docker run -d --name db --network appnet -e POSTGRES_PASSWORD=example postgres:17
```

真要本机调试数据库，把端口绑到回环地址，别绑到 `0.0.0.0`：

```bash
docker run -d --name db --network appnet -p 127.0.0.1:5432:5432 -e POSTGRES_PASSWORD=example postgres:17
```

这样只有服务器本机能连，公网连不上。

还有一层容易忽略：Docker 发布端口时会直接写 iptables 规则，宿主上的 `ufw deny 5432` 不一定挡得住。拿不准就绑 `127.0.0.1`，别指望防火墙。

容器起好了才发现网络漏了，不用重建，直接接上去：

```bash
docker network connect appnet app
docker network disconnect appnet app
```

接上之后，`getent hosts db` 立刻能解析。这条命令适合补漏，不适合当常规做法，启动时写清楚更好。

还有一种 `host` 网络，容器直接用宿主的网络栈，不再单独分配地址。端口不用映射，容器里监听 3000，宿主上就是 3000。代价是端口会和宿主上的程序抢，多个容器也不能都监听同一个端口。只在特殊场景用，日常选自定义网络。

## 看网络里有什么

```bash
docker network ls
docker network inspect appnet
```

`inspect` 的 `Containers` 段列出接在这个网络上的容器和它们的 IP。排查“为什么连不上”时，先确认两个容器都在这个段里。

## 验收题

**1.** 两个容器都用了 `--network appnet`，`app` 还是解析不到 `db`，可能是什么原因？

<details>
<summary>答案</summary>

先看 `docker network inspect appnet` 的 `Containers` 段，确认两个容器都在里面。有一个不在，说明启动时网络名写错，或者容器是后来重建的、忘了带 `--network`。

再看容器名。DNS 认的是 `--name` 后面那个名字，不是镜像名。`docker ps` 里名字对不上，解析就会失败。
</details>

**2.** 为什么数据库容器不要写 `-p 5432:5432`？

<details>
<summary>答案</summary>

写了就把 5432 暴露到宿主的全部网卡，公网能直接连。数据库端口暴露在公网上，弱口令和漏洞扫描很快会找上来。

接口容器需要对外，才发布端口。数据库只让同一网络里的容器访问，不发布。本机调试时绑 `127.0.0.1`。
</details>
