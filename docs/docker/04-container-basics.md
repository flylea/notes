# 容器的日常操作

网页起来以后，每天打交道的就是四件事：看它还在不在、看它说了什么、进去看看、不用了收掉。

这一章把四条路子走一遍，再讲一个容易忽略的问题：磁盘被谁吃了。

## 看状态

```bash
docker ps
docker ps -a
```

`docker ps` 只列正在跑的。`docker ps -a` 列全部，包括已经退出的。

![docker ps -a 的输出](assets/04-1-ps.png)

> **图 04-1** `docker ps -a` 列出全部容器，最后一列是名字和启动命令。截图里的容器名和你的不同，列的结构一样。

找不到自己的容器时先加 `-a`，很多情况下它已经退出了，只是你没注意。

容器多了，按名字找比翻列表快：

```bash
docker ps -a --filter name=web
```

列太宽看不清，只留关心的几列：

```bash
docker ps -a --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
```

> **判读** 三列：名字、状态、端口。状态写 `Up 5 minutes` 是在跑；写 `Exited (0)` 是正常退出；写 `Exited (1)` 是报错退出，数字是程序自己给的。

## 看日志

```bash
docker logs --tail 50 web
docker logs -f web
```

`--tail 50` 看最后 50 行。`-f` 持续盯着，有新日志就滚出来，按 `Ctrl+C` 退出。

日志来源是容器的标准输出，也就是程序平时打印在终端里的那些字。nginx 把访问日志也接到了标准输出，所以刷新一次网页，这里就多一行。

> **判读** 每访问一次网页，日志里多一行，带访问者的 IP、时间、状态码 `200`。一行都没有，说明请求根本没到容器，回去看端口和安全组。

## 进容器

第三章用 `exec` 改过页面。它更大的用处是排查：

```bash
docker exec -it web sh
ls /usr/share/nginx/html
cat /etc/nginx/conf.d/default.conf
```

进去以后，`ls`、`cat`、`ps` 这些基本命令可用，`vim`、`curl` 通常没有。要联网测试，在服务器上装工具，别在容器里装。

容器跑的是精简系统，装进去的东西下次重建就没了。要长期用的工具，装在服务器上。

还有一个命令叫 `docker attach`，它接到容器的主进程上，不是新开一个。主进程退出，你的终端跟着断，容器也停了。日常排查用 `exec`，别用 `attach`。

## 停、启、删

```bash
docker stop web
docker start web
docker rm web
```

![容器退出后的状态](assets/04-2-exit.png)

> **图 04-2** 在交互式容器里执行 `exit`，容器随之结束，`docker ps -a` 里状态变成 `Exited`。

`stop` 先请程序自己退出，等 10 秒还没退，再强制结束。这 10 秒是留给程序保存数据、关闭连接的。

`start` 把停掉的容器重新拉起来，里面的文件、配置都还在。

`rm` 只能删已经停掉的容器。运行中的要加 `-f` 强制删，等于不给程序收尾的机会。生产环境养成先 stop 再 rm 的习惯。

![容器的四个状态和对应命令](assets/04-3-lifecycle.svg)

> **图 04-3** 创建、运行、暂停、退出四个状态，`rm` 只能删退出状态的容器。

## 磁盘被谁吃了

镜像和容器都占磁盘，跑一阵子会攒下不少。

```bash
docker system df
```

> **判读** 四行：Images、Containers、Local Volumes、Build Cache。`RECLAIMABLE` 列是能清出来的空间。这几行数字里，Build Cache 和悬空镜像通常最大。

清理按名字来，别用 `docker system prune -a`。那条命令会把所有没在用的镜像删掉，包括你明天要用的基础镜像，重拉要等很久。

```bash
docker ps -a --filter status=exited
docker rm [容器名]
```

容器像租来的房子：退租时房里的东西清空，房子本身还在（镜像）。类比的边界在于，房子的押金（磁盘空间）不退，除非你主动去清。

## 验收题

**1.** `docker ps` 看不到容器，`docker ps -a` 看到它，状态是 `Exited (1)`。下一步做什么？

<details>
<summary>答案</summary>

看日志：`docker logs --tail 100 [容器名]`。退出码 1 表示程序自己报错退了，原因通常在最后几行。

日志看不出线索时，用同一个镜像起一个临时容器手工执行启动命令：`docker run --rm -it [镜像] sh`。报错会直接打在终端上。
</details>

**2.** 服务器 `curl 127.0.0.1:8080` 通，手机访问 `http://[VPS_IP]:8080` 不通。问题在哪？

<details>
<summary>答案</summary>

大概率在云服务器的安全组。Docker 只负责服务器到容器这一段，公网到服务器这一段由安全组和防火墙管。

依次查：安全组是否放行 8080、服务器防火墙规则、`ss -lntp | grep 8080` 的监听地址是不是 `0.0.0.0`。绑到 `127.0.0.1` 时只有本机能访问。
</details>
