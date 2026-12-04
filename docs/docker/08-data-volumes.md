# 让数据活下来

第三章删掉容器，改过的页面跟着没了。网页没了可以重建，数据库里的订单没了就是事故。

这一章解决一件事：把该留的数据放到容器外面。

## 数据丢在哪

容器写文件，写在自己那层可写层里。这一层属于容器，`docker rm` 一删，层和里面的文件一起消失。

![可写层、命名卷、绑定挂载的落点](assets/08-1-where-data-lives.svg)

> **图 08-1** 可写层跟容器走，命名卷和绑定挂载留在宿主机上。

想留住数据，就得把某个目录从容器里“接”到外面。接法有两种：命名卷和绑定挂载。

## 命名卷：交给 Docker 管

先建一个卷：

```bash
docker volume create pgdata
docker volume ls
```

卷名在这台机器上唯一，换台机器要重新建。卷建在宿主机的 `/var/lib/docker/volumes/pgdata` 下，路径由 Docker 管，你不用记。

起数据库时挂上去：

```bash
docker run -d --name db \
  -e POSTGRES_PASSWORD=example \
  -v pgdata:/var/lib/postgresql/data \
  postgres:17
```

`-v 卷名:容器路径`，冒号左边是卷，右边是容器里的目录。Postgres 把数据写进 `/var/lib/postgresql/data`，写的内容实际落在卷里。

验证一次：

```bash
docker exec -it db psql -U postgres -c 'create table t(id int);'
docker rm -f db
docker run -d --name db2 -e POSTGRES_PASSWORD=example -v pgdata:/var/lib/postgresql/data postgres:17
docker exec -it db2 psql -U postgres -c '\dt'
```

> **判读** 最后一条能看到表 `t`，说明删掉旧容器后数据还在。看不到表，说明挂载点写错了，数据写进了可写层。

还有一种不落盘的挂载，叫 tmpfs，内容放在内存里，容器一停就消失。适合存临时文件、密钥文件，不适合存业务数据：

```bash
docker run --rm --tmpfs /tmp alpine sh -c 'echo hi > /tmp/x && cat /tmp/x'
```

看卷的详情：

```bash
docker volume inspect pgdata
```

`Mountpoint` 是它在宿主上的真实路径，`docker volume rm` 之前必须先删掉用它的容器。没人用的卷会一直占着磁盘，`docker volume ls --filter dangling=true` 能找到它们。

## 绑定挂载：用宿主的目录

命名卷的位置由 Docker 定，绑定挂载由你定：

```bash
mkdir -p /srv/pgdata
docker run -d --name db \
  -e POSTGRES_PASSWORD=example \
  -v /srv/pgdata:/var/lib/postgresql/data \
  postgres:17
```

区别在于路径写法：以 `/` 开头就是宿主目录，否则是卷名。

绑定挂载适合这些场景：配置文件放在项目里，改了要立刻生效；数据要用宿主上的工具备份；多个容器共用同一份文件。

它有个坑：权限。容器里的程序通常以非 root 用户跑，写宿主目录时权限不够，报 `Permission denied`。

```bash
sudo chown -R 999:999 /srv/pgdata
```

999 是 postgres 镜像里那个用户的 uid。换别的镜像，uid 可能不同，用 `docker exec db id` 查。

把卷想成插在容器上的 U 盘：容器换了，U 盘拔下来插到新容器上，东西还在。类比的边界在于，U 盘能随身带走，卷绑在这台机器上，换机器要重新准备。

## 备份与恢复

卷在宿主上，但路径藏在 `/var/lib/docker` 里，直接打包容易出错。标准做法是起一个临时容器，把卷和备份目录都挂进去：

```bash
docker run --rm \
  -v pgdata:/data \
  -v $(pwd):/backup \
  alpine tar czf /backup/pgdata.tgz -C /data .
```

这条命令干了三件事：挂上卷、挂上当前目录、用 alpine 里的 tar 打包。容器用完自动删。

恢复反过来：

```bash
docker run --rm \
  -v pgdata:/data \
  -v $(pwd):/backup \
  alpine sh -c 'rm -rf /data/* && tar xzf /backup/pgdata.tgz -C /data'
```

> **判读** 备份完成后，当前目录出现 `pgdata.tgz`，`ls -lh` 能看到大小。恢复后重启数据库，之前建的表都在。

数据库运行时直接拷文件可能拿到不一致的状态。生产环境用数据库自带的导出工具，或者先停库再备份。

## 验收题

**1.** `-v pgdata:/var/lib/postgresql/data` 和 `-v /srv/pgdata:/var/lib/postgresql/data` 有什么区别？

<details>
<summary>答案</summary>

前者用命名卷，路径由 Docker 管，在 `/var/lib/docker/volumes/pgdata` 下。后者用绑定挂载，路径是你指定的 `/srv/pgdata`。

命名卷更省心，删除要显式执行 `docker volume rm`。绑定挂载更灵活，能直接用宿主上的工具处理文件，但要自己管权限。
</details>

**2.** 为什么删了容器，卷里的数据还在？

<details>
<summary>答案</summary>

卷是独立于容器存在的存储对象，生命周期和容器无关。删容器只删可写层，卷不动。

要删卷，得先删掉所有使用它的容器，再 `docker volume rm pgdata`。这个设计是为了防止误删数据。
</details>
