# 第十五章 Etcd 项目

etcd 是一个分布式键值数据库，常用于保存配置信息和实现服务发现，Kubernetes 也用它保存集群状态。本章介绍 etcd 的特点、安装、集群搭建和命令行工具。

> **版本说明：** 本章以 etcd 3.7 为准，示例使用 v3.7.5。etcd 项目同时维护最新的三个次版本，即 3.7、3.6 和 3.5；3.4 已于 2026 年 6 月停止维护。其他版本见 [etcd 发布页](https://github.com/etcd-io/etcd/releases)。

## 本章内容

* [简介](#s-15-1)
* [安装](#s-15-2)
* [集群](#s-15-3)
* [使用 etcdctl](#s-15-4)

<a id="s-15-1"></a>

## 15.1 简介

etcd 是 CoreOS 团队于 2013 年 6 月发起的开源项目，用 Go 语言实现，目标是构建一个高可用的分布式键值 (key-value) 数据库，供分布式系统共享配置和发现服务。它现为 CNCF 毕业项目，代码在 [github.com/etcd-io/etcd](https://github.com/etcd-io/etcd) 维护。

etcd 受到 [Apache ZooKeeper](https://zookeeper.apache.org/) 和 [doozer](https://github.com/ha/doozerd) 的启发，设计时重点考虑了四个方面：

* 简单：提供定义清晰的 [gRPC](https://github.com/grpc/grpc) API
* 安全：支持 TLS 加密，并可启用客户端证书认证
* 快速：基准测试可达每秒 10,000 次写入
* 可靠：用 Raft 一致性算法在多个节点间复制数据

*Apache ZooKeeper 是常用的分布式协调工具，doozer 是一个强一致的分布式数据库。*

[Raft](https://raft.github.io/) 通过选举主节点和复制日志来达成一致，由 Stanford 大学的 Diego Ongaro 和 John Ousterhout 提出，设计目标之一是比 Paxos 算法更容易理解。

etcd 集群通常由运行在不同节点上的多个成员组成，由 Raft 保证各成员的数据一致。图 15-1 以三个成员为例：得到多数票的成员成为主节点；写入的数据保存到多数成员的日志后才会提交。

![三个成员选举主节点并复制日志，node3 不可达时，node1 和 node2 仍构成多数，写入照常提交](../assets/images/raft.svg)

图 15-1：Raft 的主节点选举与日志复制

三个成员的多数是两个，因此一个成员不可用时，集群仍能选举主节点和提交写入。

<a id="s-15-2"></a>

## 15.2 安装

etcd 可以用编译好的二进制文件安装，也可以用 Docker 镜像运行；macOS 用户还可以通过 Homebrew 安装。

### 15.2.1 二进制文件方式下载

在 [etcd 发布页](https://github.com/etcd-io/etcd/releases/)可以下载编译好的二进制文件。例如，用 `curl` 下载压缩包并解压：

```bash
# arm64 机器请将文件名中的 amd64 换成 arm64
$ curl -L https://github.com/etcd-io/etcd/releases/download/v3.7.5/etcd-v3.7.5-linux-amd64.tar.gz -o etcd-v3.7.5-linux-amd64.tar.gz
$ tar xzvf etcd-v3.7.5-linux-amd64.tar.gz
$ cd etcd-v3.7.5-linux-amd64
```

解压后可以看到以下文件：

```bash
$ ls
Documentation README-etcdctl.md README-etcdutl.md README.md READMEv2-etcdctl.md etcd etcdctl etcdutl
```

其中 `etcd` 是服务程序，`etcdctl` 是命令行客户端，`etcdutl` 用于直接处理数据文件，其余是文档。把三个程序复制到系统可执行目录（例如 `/usr/local/bin/`）：

```bash
$ sudo cp etcd* /usr/local/bin/
```

etcd 默认用 `2379` 端口处理客户端请求，用 `2380` 端口与集群其他成员通信。启动 `etcd` 后，会输出类似如下的 JSON 日志（节选）：

```bash
$ etcd
...
{"level":"info",...,"msg":"serving peer traffic","address":"127.0.0.1:2380"}
{"level":"info",...,"msg":"serving client traffic insecurely; this is strongly discouraged!","traffic":"grpc+http","address":"127.0.0.1:2379"}
```

在另一个终端用 `etcdctl` 读写一个键值，检查服务是否正常：

```bash
$ etcdctl member list
8e9e05c52164694d, started, default, http://localhost:2380, http://localhost:2379, false

$ etcdctl put testkey "hello world"
OK

$ etcdctl get testkey
testkey
hello world
```

能读出刚写入的值，说明 etcd 已正常运行。

### 15.2.2 Docker 镜像方式运行

镜像名称为 `quay.io/coreos/etcd`。下面的命令启动单机实验用的 etcd，数据保存在 `etcd-data` 数据卷中，`2379` 和 `2380` 端口只映射到宿主机回环地址。

```bash
$ docker run \
-p 127.0.0.1:2379:2379 \
-p 127.0.0.1:2380:2380 \
--mount type=volume,source=etcd-data,destination=/etcd-data \
--name etcd-v3.7.5 \
quay.io/coreos/etcd:v3.7.5 \
/usr/local/bin/etcd \
--name s1 \
--data-dir /etcd-data \
--listen-client-urls http://0.0.0.0:2379 \
--advertise-client-urls http://127.0.0.1:2379 \
--listen-peer-urls http://0.0.0.0:2380 \
--initial-advertise-peer-urls http://127.0.0.1:2380 \
--initial-cluster s1=http://127.0.0.1:2380 \
--initial-cluster-token tkn \
--initial-cluster-state new
```

在另一个终端执行容器中的 `etcdctl`，确认服务正常：

```bash
$ docker exec etcd-v3.7.5 etcdctl member list
```

该示例未启用 TLS，只适用于单机实验。容器内的 `listen-*` 可以使用 `0.0.0.0` 监听所有网卡，但 `advertise-*` 必须填写客户端或其他节点 **实际可访问的地址**，不能写成 `0.0.0.0`。生产环境应启用 TLS 和客户端证书认证，并用防火墙限制访问来源。

### 15.2.3 macOS 中运行

```bash
$ brew install etcd

$ etcd

# 在另一个终端执行
$ etcdctl member list
```

<a id="s-15-3"></a>

## 15.3 集群

下面用 [Docker Compose](../02-进阶篇/11-DockerCompose.md) 在一台主机上启动 3 个成员的 etcd 集群。

编辑 `compose.yaml`（或 `docker-compose.yml`）文件：

```yaml
services:

  node1:
    image: quay.io/coreos/etcd:v3.7.5
    volumes:
      - node1-data:/etcd-data
    expose:
      - 2379
      - 2380
    networks:
      cluster_net:
        ipv4_address: 172.16.238.100
    command:
      - /usr/local/bin/etcd
      - --data-dir=/etcd-data
      - --name
      - node1
      - --initial-advertise-peer-urls
      - http://172.16.238.100:2380
      - --listen-peer-urls
      - http://0.0.0.0:2380
      - --advertise-client-urls
      - http://172.16.238.100:2379
      - --listen-client-urls
      - http://0.0.0.0:2379
      - --initial-cluster
      - node1=http://172.16.238.100:2380,node2=http://172.16.238.101:2380,node3=http://172.16.238.102:2380
      - --initial-cluster-state
      - new
      - --initial-cluster-token
      - docker-etcd

  node2:
    image: quay.io/coreos/etcd:v3.7.5
    volumes:
      - node2-data:/etcd-data
    networks:
      cluster_net:
        ipv4_address: 172.16.238.101
    expose:
      - 2379
      - 2380
    command:
      - /usr/local/bin/etcd
      - --data-dir=/etcd-data
      - --name
      - node2
      - --initial-advertise-peer-urls
      - http://172.16.238.101:2380
      - --listen-peer-urls
      - http://0.0.0.0:2380
      - --advertise-client-urls
      - http://172.16.238.101:2379
      - --listen-client-urls
      - http://0.0.0.0:2379
      - --initial-cluster
      - node1=http://172.16.238.100:2380,node2=http://172.16.238.101:2380,node3=http://172.16.238.102:2380
      - --initial-cluster-state
      - new
      - --initial-cluster-token
      - docker-etcd

  node3:
    image: quay.io/coreos/etcd:v3.7.5
    volumes:
      - node3-data:/etcd-data
    networks:
      cluster_net:
        ipv4_address: 172.16.238.102
    expose:
      - 2379
      - 2380
    command:
      - /usr/local/bin/etcd
      - --data-dir=/etcd-data
      - --name
      - node3
      - --initial-advertise-peer-urls
      - http://172.16.238.102:2380
      - --listen-peer-urls
      - http://0.0.0.0:2380
      - --advertise-client-urls
      - http://172.16.238.102:2379
      - --listen-client-urls
      - http://0.0.0.0:2379
      - --initial-cluster
      - node1=http://172.16.238.100:2380,node2=http://172.16.238.101:2380,node3=http://172.16.238.102:2380
      - --initial-cluster-state
      - new
      - --initial-cluster-token
      - docker-etcd

volumes:
  node1-data:
  node2-data:
  node3-data:

networks:
  cluster_net:
    driver: bridge
    ipam:
      driver: default
      config:
      -
        subnet: 172.16.238.0/24
```

用 `docker compose up -d` 启动集群，然后在任一成员的容器中执行 `etcdctl`，应能列出全部 3 个成员：

```bash
$ docker compose exec node1 etcdctl member list
daf3fd52e3583ff, started, node3, http://172.16.238.102:2380, http://172.16.238.102:2379, false
422a74f03b622fef, started, node1, http://172.16.238.100:2380, http://172.16.238.100:2379, false
ed635d2a2dbef43d, started, node2, http://172.16.238.101:2380, http://172.16.238.101:2379, false
```

最后一列表示该成员是否为学习者 (learner)，即只接收数据、不参与投票的成员。etcd 镜像中只有 `etcd`、`etcdctl` 和 `etcdutl` 三个程序，不含 Shell，因此不能登录容器操作。

查看三个成员的状态和主节点。在 JSON 输出中记下三个成员共同的 `cluster_id`，供 15.4 节备份前核对。

```bash
$ docker compose exec node1 etcdctl endpoint status --cluster -w table
$ docker compose exec -T node1 etcdctl endpoint status --cluster -w json
```

<a id="s-15-4"></a>

## 15.4 使用 etcdctl

`etcdctl` 是 etcd 的命令行客户端，通过网络访问运行中的 etcd 服务，默认连接 `127.0.0.1:2379`。发行包中的另一个工具 `etcdutl` 则直接处理磁盘上的数据文件。两者的分工如下：

| 工具        | 操作对象         | 用途                       |
| --------- | ------------ | ------------------------ |
| `etcdctl` | 运行中的 etcd 服务 | 读写键值、管理成员和权限、保存快照、在线整理碎片 |
| `etcdutl` | 数据目录或快照文件    | 查看快照信息、从快照恢复、离线整理碎片      |

etcd 3.6 起，`etcdctl` 移除了 `snapshot status` 和 `snapshot restore` 命令，须改用 `etcdutl`；环境变量 `ETCDCTL_API` 也不再使用。

`etcdctl` 的主要命令如下，具体参数可用 `etcdctl help <命令>` 查看：

| 类别    | 命令                                                                     |
| ----- | ---------------------------------------------------------------------- |
| 键值    | `get`、`put`、`del`、`txn`、`watch`、`compaction`                           |
| 租约与协调 | `lease`、`lock`、`elect`                                                 |
| 集群维护  | `member`、`endpoint`、`move-leader`、`alarm`、`defrag`、`downgrade`、`check` |
| 备份与复制 | `snapshot save`、`make-mirror`                                          |
| 权限    | `auth`、`user`、`role`                                                   |

常用的全局参数有：`--endpoints` 指定服务地址，`--cacert`、`--cert`、`--key` 指定 TLS 证书，`--user` 指定用户，`-w` 指定输出格式（如 `table`、`json`）。

### 15.4.1 数据库操作

本节沿用 15.3 节的三节点集群，以下命令在该集群的 Compose 目录中执行。`expose` 不把端口发布到宿主机，直接在宿主机执行 `etcdctl` 可能连到 15.2 节的单节点实例。因此，在 `node1` 容器中运行客户端。

etcd v3 的键空间是扁平的，没有目录。`/testdir/testkey` 只是一个包含 `/` 的普通键名，但可以按 `/testdir/` 这样的前缀批量读取或删除。

#### put

```bash
$ docker compose exec -T node1 etcdctl put /testdir/testkey "Hello world"
OK
```

#### get

获取指定键的值。例如：

```bash
$ docker compose exec -T node1 etcdctl put testkey hello
OK
$ docker compose exec -T node1 etcdctl get testkey
testkey
hello
```

常用选项：

* `--prefix` 获取以指定字符串开头的所有键
* `--sort-by` 指定排序字段（CREATE / KEY / MODIFY / VALUE / VERSION）
* `--order` 指定排序顺序（ASCEND / DESCEND）
* `--consistency` 指定一致性级别（`l` 线性一致，`s` 串行）

#### del

删除某个键，并输出删除的数量。例如：

```bash
$ docker compose exec -T node1 etcdctl del testkey
1
```

### 15.4.2 非数据库操作

#### watch

监测键的变化，每次变化都会输出事件类型、键和值。

例如，先运行 `watch`，再在另一个终端执行 `docker compose exec -T node1 etcdctl put testkey "Hello world"`：

```bash
$ docker compose exec -T node1 etcdctl watch testkey
PUT
testkey
Hello world
```

#### member

通过 `list`、`add`、`update`、`remove` 子命令列出、添加、更新、删除集群成员。

`member list` 的输出见 15.3 节。向多成员集群添加成员时，可以先用 `member add --learner` 以学习者 (learner) 身份加入，数据同步后再用 `member promote` 提升为正式成员。

#### snapshot

先对照 15.3 节核对成员名和地址，检查 JSON 输出中三个成员的 `cluster_id` 是否相同且属于目标集群。成员缺失或集群标识不符时，不要继续。

```bash
$ docker compose exec -T node1 etcdctl member list
$ docker compose exec -T node1 etcdctl endpoint status --cluster -w json
```

只选一个地址保存快照，再把快照复制到宿主机的新目录。用 15.2.1 节同版本的 `etcdutl` 在宿主机检查副本，试恢复到新数据目录。

```bash
$ dir=$(mktemp -d ./snapshot.XXXXXX) && \
  docker compose exec -T node1 etcdctl --endpoints=http://127.0.0.1:2379 snapshot save /etcd-data/backup.db && \
  docker compose cp node1:/etcd-data/backup.db "$dir/backup.db" && \
  etcdutl snapshot status "$dir/backup.db" -w table && \
  etcdutl snapshot restore "$dir/backup.db" --data-dir "$dir/etcd-restored"
```

恢复后用新目录启动 etcd。恢复多成员集群时，每个成员都要使用同一份快照，并分别指定 `--name`、`--initial-cluster` 和 `--initial-advertise-peer-urls`。

<a id="s-15-5"></a>

## 本章小结

**etcd 用 Raft 算法在多个成员间复制键值数据，为分布式系统提供强一致的配置存储和服务发现。**

| 概念          | 要点                                                          |
| ----------- | ----------------------------------------------------------- |
| **定位**      | 分布式键值数据库，Kubernetes 用它保存集群状态                                |
| **安装**      | 可使用二进制文件、Docker 镜像或 Homebrew；`2379` 端口服务客户端，`2380` 端口用于成员通信 |
| **集群**      | 建议配置 3 或 5 个投票成员。超过半数的投票成员可用时，集群才能写入                        |
| **键空间**     | 扁平结构，没有目录，可按前缀读取                                            |
| **etcdctl** | 访问运行中的服务：读写键值、管理成员、保存快照                                     |
| **etcdutl** | 直接处理数据文件：检查和恢复快照、离线整理碎片                                     |
| **安全**      | 生产环境应启用 TLS 和客户端证书认证                                        |

### 延伸阅读

* [容器编排基础](13-容器编排基础.md)：Kubernetes 如何使用 etcd
* [部署 Kubernetes](14-部署Kubernetes.md)：kubeadm 等工具会自动部署 etcd
