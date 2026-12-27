# 第十四章 部署 Kubernetes

Kubernetes 可以运行在本地主机（Ubuntu、Debian、RHEL、CentOS Stream、Fedora 等）上，也可以直接使用云服务（[腾讯云 TKE](https://cloud.tencent.com/product/tke)、[阿里云 ACK](https://cn.aliyun.com/product/ack)、[百度云](https://cloud.baidu.com/product/cce.html)等）。

本章以 Kubernetes 1.38 为准，介绍以下部署方式和管理工具；部分工具尚不支持 1.38，相应小节会注明其支持的版本。

* [使用 kubeadm 部署（CRI 使用 containerd）](#s-14-1)
  * Kubernetes 也支持 CRI-O 等符合 CRI 的运行时；本章以 containerd 为主。
* [使用 kubeadm 部署（使用 Docker）](#s-14-2)
* [在 Docker Desktop 使用](#s-14-3)
* [Kind - Kubernetes IN Docker](#s-14-4)
* [K3s - 轻量级 Kubernetes](#s-14-5)
* [一步步部署 Kubernetes 集群](#s-14-6)
* [可视化管理界面：Headlamp 与历史 Dashboard](#s-14-7)
* [Kubernetes 命令行 kubectl](#s-14-8)

企业生产环境中还有两个常见的部署工具：

* [**KubeKey**](https://github.com/kubesphere/kubekey)：KubeSphere 社区开源的集群部署工具，已通过 CNCF Kubernetes 一致性认证，支持在线和离线部署单节点、多节点及高可用集群。
* [**RKE2**](https://docs.rke2.io/)：SUSE Rancher 出品的安全加固型 Kubernetes 发行版，默认配置可通过大多数 CIS 基准检查，支持 SELinux，并默认定时创建 etcd 快照，适合对安全合规要求较高的场景。

<a id="s-14-1"></a>

## 14.1 使用 kubeadm 部署 Kubernetes

`kubeadm` 是官方的集群部署工具，用 `kubeadm init` 初始化控制平面，用 `kubeadm join` 把其他节点加入集群。

> **版本说明**：本节基于 Kubernetes 1.38 编写。Kubernetes 约每 4 个月发布一个新版本，安装和兼容性要求以 [kubeadm 安装文档](https://kubernetes.io/docs/setup/production-environment/tools/kubeadm/install-kubeadm/)和 [containerd 文档](https://containerd.io/docs/)为准。

### 14.1.1 安装 containerd

按[安装 Docker](../01-入门篇/03-安装Docker.md) 一章添加软件源，然后执行如下命令：

```bash
# debian 系

$ sudo apt install containerd.io

# rhel 系

$ sudo dnf install containerd.io
```

containerd 项目为 Kubernetes 1.37 推荐的版本是 2.3 或 2.4 系列，部署 1.38 时也不应使用更旧的系列。containerd 1.x 已停止维护，也不支持向 kubelet 上报 cgroup 驱动；kubelet 对这类旧运行时的兼容处理计划在 Kubernetes 1.39 移除。

### 14.1.2 配置 containerd

先生成默认配置文件：

```bash
$ sudo mkdir -p /etc/containerd
$ containerd config default | sudo tee /etc/containerd/config.toml > /dev/null
```

kubeadm 默认让 kubelet 使用 `systemd` cgroup 驱动，containerd 须与之一致。打开 `/etc/containerd/config.toml`，把 `runc` 选项中的 `SystemdCgroup` 由默认的 `false` 改为 `true`：

```toml
[plugins.'io.containerd.cri.v1.runtime'.containerd.runtimes.runc.options]
  SystemdCgroup = true
```

> **提示**：containerd 1.x 的对应路径是 `plugins."io.containerd.grpc.v1.cri"`。containerd 2.x 只在读取标有 `version = 2` 的旧配置文件时识别它，并自动转换。

其他内容通常可以保持不变。修改后重启 containerd：

```bash
$ sudo systemctl restart containerd
```

### 14.1.3 安装 **kubelet**、**kubeadm**、**kubectl**、**cri-tools**、**kubernetes-cni**

在每台机器上安装以下软件包。其中 `cri-tools` 提供 `crictl`，`kubernetes-cni` 提供基础 CNI 插件。

#### Ubuntu/Debian

```bash
$ K8S_MINOR="v1.38"

$ sudo apt-get update
$ sudo apt-get install -y ca-certificates curl gpg

$ sudo install -m 0755 -d /etc/apt/keyrings
$ curl -fsSL "https://pkgs.k8s.io/core:/stable:/${K8S_MINOR}/deb/Release.key" | sudo gpg --dearmor -o /etc/apt/keyrings/kubernetes-apt-keyring.gpg
$ sudo chmod a+r /etc/apt/keyrings/kubernetes-apt-keyring.gpg

$ echo "deb [signed-by=/etc/apt/keyrings/kubernetes-apt-keyring.gpg] https://pkgs.k8s.io/core:/stable:/${K8S_MINOR}/deb/ /" | sudo tee /etc/apt/sources.list.d/kubernetes.list > /dev/null

$ sudo apt-get update
$ sudo apt-get install -y kubelet kubeadm kubectl cri-tools kubernetes-cni

$ sudo apt-mark hold kubelet kubeadm kubectl
```

#### RHEL/CentOS Stream/Fedora

```bash
$ K8S_MINOR="v1.38"

# 将 SELinux 设为 permissive 模式
$ sudo setenforce 0
$ sudo sed -i 's/^SELINUX=enforcing$/SELINUX=permissive/' /etc/selinux/config

$ cat <<EOF | sudo tee /etc/yum.repos.d/kubernetes.repo
[kubernetes]
name=Kubernetes
baseurl=https://pkgs.k8s.io/core:/stable:/${K8S_MINOR}/rpm/
enabled=1
gpgcheck=1
repo_gpgcheck=1
gpgkey=https://pkgs.k8s.io/core:/stable:/${K8S_MINOR}/rpm/repodata/repomd.xml.key
exclude=kubelet kubeadm kubectl cri-tools kubernetes-cni
EOF

# 使用 DNF5 的系统（如 Fedora 41+）把最后一个参数换成 --setopt=disable_excludes=kubernetes
$ sudo dnf install -y kubelet kubeadm kubectl cri-tools kubernetes-cni --disableexcludes=kubernetes

$ sudo systemctl enable --now kubelet
```

`apt-mark hold` 和 `exclude` 用于防止系统更新时意外升级 Kubernetes。在执行 `kubeadm init` 或 `kubeadm join` 之前，kubelet 会不断重启，属于正常现象。

### 14.1.4 修改内核的运行参数

#### 加载内核模块并设置网络参数

```bash
$ cat <<EOF | sudo tee /etc/modules-load.d/k8s.conf
overlay
br_netfilter
EOF

$ sudo modprobe overlay
$ sudo modprobe br_netfilter

$ cat <<EOF | sudo tee /etc/sysctl.d/99-kubernetes-cri.conf
net.bridge.bridge-nf-call-iptables  = 1
net.ipv4.ip_forward                 = 1
net.bridge.bridge-nf-call-ip6tables = 1
EOF

# 应用配置

$ sudo sysctl --system
```

Kubernetes 本身只要求开启 `net.ipv4.ip_forward`。`br_netfilter` 模块和两项 `bridge-nf` 参数供 iptables 模式的 kube-proxy 处理 flannel 网桥上的流量，`overlay` 供 containerd 使用。RHEL 10 等发行版[不再附带 `br_netfilter`](https://github.com/flannel-io/flannel/blob/v0.29.0/Documentation/troubleshooting.md)，应去掉该模块和两项 `bridge-nf` 参数，并让 kube-proxy 使用 14.1.5 节的 nftables 模式。

#### cgroup v2 要求：必须

Kubernetes 自 v1.35 起弃用 cgroup v1，kubelet 在 cgroup v1 节点上默认拒绝启动。迁移期间确需使用 cgroup v1 时，可以在 kubelet 配置中设置 `failCgroupV1: false`。检查节点使用的版本：

```bash
$ stat -fc %T /sys/fs/cgroup/
```

输出 `cgroup2fs` 表示使用 cgroup v2，输出 `tmpfs` 表示使用 cgroup v1。RHEL 8 等默认使用 cgroup v1 的系统，建议升级到默认启用 cgroup v2 的版本。

#### 关闭 swap

kubelet 检测到 swap 时默认拒绝启动，通常直接关闭 swap：

```bash
$ sudo swapoff -a

# 如需永久禁用，可在 /etc/fstab 中注释 swap 对应行
```

如果要保留 swap，须在 kubelet 配置中设置 `failSwapOn: false`，并通过 `swapBehavior` 选择 `NoSwap`（默认，Pod 不使用 swap）或 `LimitedSwap`。

### 14.1.5 选择 kube-proxy 模式（可选）

kube-proxy 在 Linux 上默认使用 iptables 模式。节点内核不低于 5.13 时，也可以选用 nftables 模式：它自 Kubernetes 1.33 起稳定，更新 Service 规则更快，并将在后续版本中成为默认模式。IPVS 模式自 1.35 起弃用，按计划在 1.40 默认禁用、在 1.43 移除，新集群不应再选用。

要使用 nftables 模式，把集群配置写入 `kubeadm-config.yaml`：

```yaml
apiVersion: kubeadm.k8s.io/v1beta4
kind: InitConfiguration
nodeRegistration:
  criSocket: unix:///run/containerd/containerd.sock
---
apiVersion: kubeadm.k8s.io/v1beta4
kind: ClusterConfiguration
networking:
  podSubnet: 10.244.0.0/16
---
apiVersion: kubeproxy.config.k8s.io/v1alpha1
kind: KubeProxyConfiguration
mode: nftables
```

然后在下一节用 `sudo kubeadm init --config kubeadm-config.yaml` 代替带参数的命令。`--config` 不能与 `--pod-network-cidr`、`--cri-socket` 等参数混用。kubeadm 1.37 移除了 `v1beta3` 配置格式，旧文件须先用 1.31 至 1.36 版本的 `kubeadm config migrate` 转换为 `v1beta4`。

### 14.1.6 部署

先初始化控制平面节点，再加入工作节点。

#### 控制平面节点

```bash
$ sudo systemctl enable --now containerd

$ sudo kubeadm init \
      --pod-network-cidr 10.244.0.0/16 \
      --cri-socket unix:///run/containerd/containerd.sock
```

* `--pod-network-cidr` 须与 CNI 插件的配置一致，`10.244.0.0/16` 是 `flannel` 的默认网段，使用其他网络插件时请相应修改。
* kubeadm 默认从 `registry.k8s.io` 拉取控制平面镜像。无法访问时，可用 `--image-repository` 参数或配置文件中的 `imageRepository` 指向受信任的镜像仓库。

> 预检失败时，应按提示修复依赖、内核参数、swap 或运行时配置。确需忽略时，只用 `--ignore-preflight-errors` 指定单个检查项，不要设为 `all`。

执行成功会输出：

```bash
...
Your Kubernetes control-plane has initialized successfully!

To start using your cluster, you need to run the following as a regular user:

  mkdir -p $HOME/.kube
  sudo cp -i /etc/kubernetes/admin.conf $HOME/.kube/config
  sudo chown $(id -u):$(id -g) $HOME/.kube/config
...
Then you can join any number of worker nodes by running the following on each as root:

kubeadm join <CONTROL_PLANE_HOST>:6443 --token <TOKEN> \
    --discovery-token-ca-cert-hash sha256:<DISCOVERY_TOKEN_CA_CERT_HASH>
```

#### 工作节点

在另一台主机上重复 14.1.1 至 14.1.4 节的步骤，然后按提示加入集群：

```bash
$ sudo systemctl enable --now containerd

$ sudo kubeadm join <CONTROL_PLANE_HOST>:6443 \
    --token <TOKEN> \
    --discovery-token-ca-cert-hash sha256:<DISCOVERY_TOKEN_CA_CERT_HASH> \
    --cri-socket unix:///run/containerd/containerd.sock
```

其中 `<CONTROL_PLANE_HOST>`、`<TOKEN>` 和 `<DISCOVERY_TOKEN_CA_CERT_HASH>` 取自上一步 `kubeadm init` 的输出。

### 14.1.7 查看服务

用 `crictl` 查看节点上实际运行的容器：

```bash
$ sudo crictl --runtime-endpoint unix:///run/containerd/containerd.sock ps -a
```

控制平面节点上应有 `kube-apiserver`、`kube-scheduler`、`kube-controller-manager`、`etcd` 和 `kube-proxy`，工作节点上应有 `kube-proxy`。各组件的作用见 [13.3 架构设计](13-容器编排基础.md#s-13-3)。

### 14.1.8 使用

在控制平面节点上，按 `kubeadm init` 输出的提示把 `/etc/kubernetes/admin.conf` 复制到 `~/.kube/config`，然后执行 `kubectl get all -A` 查看已启动的服务。

部署 CNI 插件之前，CoreDNS 不会启动，节点也处于 `NotReady` 状态。`kubectl` 的用法见 [14.8 节](#s-14-8)。

### 14.1.9 部署 CNI

这里以 `flannel` 为例。先确认节点已分配 Pod 网段，默认每个节点从 `10.244.0.0/16` 中分得一个 `/24`：

```bash
$ kubectl get node -o yaml | grep -A1 CIDR
    podCIDR: 10.244.0.0/24
    podCIDRs:
    - 10.244.0.0/24
```

然后安装 `flannel`，其他版本见 [flannel 发布页](https://github.com/flannel-io/flannel/releases)：

```bash
$ kubectl apply -f https://raw.githubusercontent.com/flannel-io/flannel/v0.29.0/Documentation/kube-flannel.yml
```

### 14.1.10 控制平面节点默认不运行普通 Pod

kubeadm 会给控制平面节点添加 `NoSchedule` 污点。单节点集群要运行普通 Pod，需先移除该污点：

```bash
$ kubectl taint nodes --all node-role.kubernetes.io/control-plane-

# 恢复默认设置

$ kubectl taint nodes NODE_NAME node-role.kubernetes.io/control-plane:NoSchedule
```

<a id="s-14-2"></a>

## 14.2 使用 kubeadm 部署 Kubernetes：使用 Docker

Kubernetes 1.24 移除了内置的 `dockershim`，kubelet 不能再直接使用 Docker Engine。要继续以 Docker Engine 作为容器运行时，必须额外安装 `cri-dockerd`，并在部署时指定它的 CRI 套接字。

这种方式适合维护历史环境或有特殊需求的场景，新集群建议按 [14.1 节](#s-14-1) 使用 containerd。用 Docker 构建的镜像符合 OCI 标准，在 containerd 上可以直接运行。

> **版本说明**：本节基于 Kubernetes 1.38 和 cri-dockerd v0.4.11 编写。

### 14.2.1 安装 Docker

按[安装 Docker](../01-入门篇/03-安装Docker.md) 一章安装 Docker，并确认它使用 `systemd` cgroup 驱动，与 kubeadm 的默认设置一致：

```bash
$ docker info --format '{{.CgroupDriver}}'
systemd
```

如果输出 `cgroupfs`，在 `/etc/docker/daemon.json` 中设置 `"exec-opts": ["native.cgroupdriver=systemd"]` 并重启 Docker。

### 14.2.2 安装并配置 cri-dockerd

**cri-dockerd** 是 Docker Engine 与 kubelet 之间的 CRI (Container Runtime Interface) 适配层。以下步骤适用于各种使用 systemd 的 Linux 发行版，其他版本见 [cri-dockerd 发布页](https://github.com/Mirantis/cri-dockerd/releases)。

```bash
# arm64 机器请将 ARCH 设为 arm64
$ ARCH=amd64
$ cd "$(mktemp -d)"
$ curl -fsSLO https://github.com/Mirantis/cri-dockerd/releases/download/v0.4.11/cri-dockerd-0.4.11.${ARCH}.tgz
$ tar xzf cri-dockerd-0.4.11.${ARCH}.tgz
$ sudo install -o root -g root -m 0755 cri-dockerd/cri-dockerd /usr/local/bin/cri-dockerd

# 下载并安装同一版本的 systemd 单元文件

$ curl -fsSLO https://raw.githubusercontent.com/Mirantis/cri-dockerd/v0.4.11/packaging/systemd/cri-docker.service
$ curl -fsSLO https://raw.githubusercontent.com/Mirantis/cri-dockerd/v0.4.11/packaging/systemd/cri-docker.socket
$ sed -i -e 's,/usr/bin/cri-dockerd,/usr/local/bin/cri-dockerd,' cri-docker.service
$ sudo install -m 0644 cri-docker.service cri-docker.socket /etc/systemd/system/

# 启动 cri-dockerd

$ sudo systemctl daemon-reload
$ sudo systemctl enable --now cri-docker.socket

# 验证安装

$ cri-dockerd --version
```

### 14.2.3 安装 **kubelet**、**kubeadm**、**kubectl**

软件源和安装命令与 14.1.3 节相同。

### 14.2.4 修改内核的运行参数

内核模块、网络参数、cgroup v2 和 swap 的设置与 14.1.4 节相同。

### 14.2.5 选择 kube-proxy 模式（可选）

与 14.1.5 节相同，但配置文件中的 `criSocket` 应改为 `unix:///var/run/cri-dockerd.sock`。

### 14.2.6 部署

`kubeadm init` 和 `kubeadm join` 都要用 `--cri-socket` 指定 cri-dockerd，其余参数和输出见 14.1.6 节。

#### 控制平面节点

```bash
$ sudo kubeadm init --pod-network-cidr 10.244.0.0/16 \
      --cri-socket unix:///var/run/cri-dockerd.sock
```

#### 工作节点

在另一台主机上重复 14.2.1 至 14.2.4 节的步骤，然后加入集群：

```bash
$ sudo kubeadm join <CONTROL_PLANE_HOST>:6443 --token <TOKEN> \
    --discovery-token-ca-cert-hash sha256:<DISCOVERY_TOKEN_CA_CERT_HASH> \
    --cri-socket unix:///var/run/cri-dockerd.sock
```

其中 `<CONTROL_PLANE_HOST>`、`<TOKEN>` 和 `<DISCOVERY_TOKEN_CA_CERT_HASH>` 取自 `kubeadm init` 的输出。

### 14.2.7 查看服务

此时 Kubernetes 的容器由 Docker Engine 运行，可以直接用 `docker` 命令查看：

```bash
$ docker ps
```

应有的组件与 14.1.7 节相同。

### 14.2.8 使用

`kubectl` 的配置方法与 14.1.8 节相同。

### 14.2.9 部署 CNI

CNI 插件的部署方法与 14.1.9 节相同。

### 14.2.10 控制平面节点默认不运行普通 Pod

单节点集群移除污点的方法与 14.1.10 节相同。

<a id="s-14-3"></a>

## 14.3 在 Docker Desktop 使用

Docker Desktop 内置 Kubernetes，适合本地开发和测试。

### 14.3.1 启用 Kubernetes

在 Docker Desktop 设置页面进入 `Kubernetes`，启用后选择集群的创建方式：

* `kubeadm`：只支持单节点，Kubernetes 版本由 Docker Desktop 决定，4.80.0 起为 1.36.1。
* `kind`：支持多节点，可以选择 Kubernetes 版本，创建速度更快，但需要启用 containerd 镜像存储。它使用 `kindest/node` 镜像，已发布的最高版本是 1.37。

日常开发优先选择 `kind`。两种方式都还不支持 Kubernetes 1.38。

更改 Kubernetes 版本或节点数会重置集群，并删除其中的资源。

> 注意：控制平面镜像默认从 Docker Hub 拉取，例如 `docker.io/docker/desktop-*` 或 `docker.io/kindest/node:<tag>`。企业网络无法访问 Docker Hub 时，应通过 Docker Desktop 的 `KubernetesImagesRepository` 设置指定镜像仓库，所需镜像及标签可用 `docker desktop kubernetes images list`（Docker Desktop 4.44+）查看。

### 14.3.2 测试

```bash
$ kubectl version
$ kubectl config use-context docker-desktop
$ kubectl get nodes
```

节点状态为 `Ready` 表示 Kubernetes 已成功启动。

<a id="s-14-4"></a>

## 14.4 Kind - Kubernetes IN Docker

[Kind](https://kind.sigs.k8s.io/) (Kubernetes in Docker) 是用 Docker 容器作为节点运行本地 Kubernetes 集群的工具，最初用于测试 Kubernetes 本身，也适合本地开发和 CI。

> **版本说明**：本节基于 Kind v0.33.0 编写，它默认创建 Kubernetes 1.37.0 集群，另提供 1.34 至 1.36 的节点镜像，尚未提供 1.38 的镜像。各版本支持的镜像见 [Kind 发布记录](https://github.com/kubernetes-sigs/kind/releases)。

### 14.4.1 为什么选择 Kind

* **依赖少**：节点就是容器，只需要 Docker 环境，创建和删除都很快。
* **多集群**：可以在本地同时运行多个集群。
* **多版本**：可以指定 Kubernetes 版本进行测试。
* **多节点**：可以模拟包含多个控制平面的高可用集群。

### 14.4.2 安装 Kind

Kind 是单个二进制文件，放到 PATH 中即可使用。

#### macOS

```bash
brew install kind
```

#### Linux

```bash
# arm64 机器请下载 kind-linux-arm64
curl -Lo ./kind https://kind.sigs.k8s.io/dl/v0.33.0/kind-linux-amd64
chmod +x ./kind
sudo mv ./kind /usr/local/bin/kind
```

Windows 的安装方法见 [Kind 官方文档](https://kind.sigs.k8s.io/docs/user/quick-start/#installation)。

### 14.4.3 创建集群

最简单的创建方式：

```bash
kind create cluster
```

也可以指定集群名称和 Kubernetes 版本：

```bash
kind create cluster --name my-cluster --image kindest/node:v1.36.4
```

### 14.4.4 与集群交互

Kind 会自动将 kubeconfig 合并到 `~/.kube/config`，上下文名称为 `kind-<集群名称>`，默认的集群名称是 `kind`。

```bash
kubectl cluster-info --context kind-kind
kubectl get nodes --context kind-kind
```

### 14.4.5 高级用法：配置集群

创建一个 `kind-config.yaml` 来定制集群，例如映射端口到宿主机：

```yaml
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
nodes:
- role: control-plane
  extraPortMappings:
  - containerPort: 80
    hostPort: 8080
    listenAddress: "127.0.0.1"
    protocol: TCP
- role: worker
- role: worker
```

应用配置：

```bash
kind create cluster --name custom --config kind-config.yaml
```

### 14.4.6 删除集群

```bash
kind delete cluster

# 删除指定名称的集群
kind delete cluster --name my-cluster
kind delete cluster --name custom
```

<a id="s-14-5"></a>

## 14.5 K3s - 轻量级 Kubernetes

[K3s](https://k3s.io/) 是一个轻量级的 Kubernetes 发行版，由 Rancher Labs 发起，现为 CNCF 项目。它面向边缘计算、物联网、CI、ARM 等资源受限的环境，打包为一个不到 100 MB 的二进制文件，并通过了 CNCF 的一致性测试。

> **版本说明**：K3s 的版本号与 Kubernetes 对应。安装脚本默认安装 stable 通道的版本，对应 Kubernetes 1.37；1.38 只有预发布版本。安装其他版本时，可从 [K3s 发布记录](https://github.com/k3s-io/k3s/releases)中选定版本号，再设置 `INSTALL_K3S_VERSION` 环境变量。

### 14.5.1 核心特性

* **轻量级**：移除内置的存储驱动和云提供商插件，默认用 SQLite 存储数据，也支持 etcd、MySQL、MariaDB 和 PostgreSQL。
* **单一二进制**：API Server、Controller Manager、Scheduler、kubelet 和 kube-proxy 在同一个进程中运行。
* **开箱即用**：内置 containerd、Flannel、CoreDNS、Metrics Server、Traefik、ServiceLB、Local Path Provisioner 和 Helm Controller。
* **安全**：默认启用安全配置，组件之间使用 TLS 通信。

### 14.5.2 安装

#### 脚本安装

官方提供了安装脚本。下面的命令会下载脚本并直接交给 `sh` 执行；在生产环境中，建议先下载并审查脚本，再指定版本安装：

```bash
curl -sfL https://get.k3s.io | sh -
```

安装完成后，K3s 会配置好 `systemd` 服务并自动启动。

#### 查看状态

```bash
sudo k3s kubectl get nodes
```

输出类似：

```bash
NAME          STATUS   ROLES           AGE   VERSION
k3s-server    Ready    control-plane   1m    v1.37.4+k3s1
```

### 14.5.3 快速使用

除 `k3s kubectl` 外，也可以让 `kubectl` 使用 K3s 的配置文件。该文件默认只有 root 可读，需要以 root 身份执行，或先把它复制到自己的目录并修改属主。

```bash
## 指定 K3s 的配置文件

export KUBECONFIG=/etc/rancher/k3s/k3s.yaml

## 现在可以直接使用 kubectl

kubectl get pods -A
```

### 14.5.4 清理卸载

```bash
/usr/local/bin/k3s-uninstall.sh
```

<a id="s-14-6"></a>

## 14.6 一步步部署 Kubernetes 集群

### 14.6.1 概述

逐个安装 Kubernetes 组件，有助于理解集群的构成。这种方式通常用 systemd 管理各个组件的进程，本节介绍其中的要点。

kubeadm 的做法不同：只有容器运行时和 kubelet 由 systemd 管理，控制平面组件以静态 Pod 的形式运行。

### 14.6.2 Kubernetes 主要组件

* **控制平面节点**：etcd、kube-apiserver、kube-controller-manager、kube-scheduler。
* **工作节点**：容器运行时（如 containerd）、kubelet、kube-proxy。

各组件的作用见 [13.3 架构设计](13-容器编排基础.md#s-13-3)。

### 14.6.3 使用 systemd 管理 Kubernetes 服务

#### 服务单元文件

每个组件对应一个 `.service` 文件：

```
# 控制平面节点
/etc/systemd/system/etcd.service
/etc/systemd/system/kube-apiserver.service
/etc/systemd/system/kube-controller-manager.service
/etc/systemd/system/kube-scheduler.service

# 工作节点
/etc/systemd/system/containerd.service
/etc/systemd/system/kubelet.service
/etc/systemd/system/kube-proxy.service
```

#### 常用命令

```bash
# 启动服务
sudo systemctl start kubelet

# 停止服务
sudo systemctl stop kubelet

# 重启服务
sudo systemctl restart kubelet

# 查看服务状态
sudo systemctl status kubelet

# 设置开机自启
sudo systemctl enable kubelet
```

完整的部署过程可以参考 [Kubernetes The Hard Way](https://github.com/kelseyhightower/kubernetes-the-hard-way)。该教程面向学习，使用 Kubernetes 1.32，搭建的集群不适合直接用于生产。

### 14.6.4 推荐学习路径

1. 理解 Kubernetes 架构和各组件的作用
2. 准备 Linux 主机和网络
3. 签发各组件使用的证书，生成 kubeconfig
4. 依次部署 etcd、控制平面和工作节点，并编写 systemd 单元文件
5. 配置 Pod 网络，验证集群状态

<a id="s-14-7"></a>

## 14.7 可视化管理界面

[Kubernetes Dashboard](https://github.com/kubernetes-retired/dashboard) 曾是最常用的 Kubernetes Web 界面，如今项目已归档，不再维护。Kubernetes 官方文档建议改用 [Headlamp](https://headlamp.dev/)。本节中的 Dashboard 内容仅供维护或迁移存量环境时参考。

Dashboard 按节点、工作负载等类别列出集群资源，并显示 Pod 的状态和 CPU、内存用量。

### 14.7.1 推荐替代：Headlamp

Headlamp 是 Kubernetes SIG UI 维护的 Web 界面，可通过 Helm 安装：

```bash
$ helm repo add headlamp https://kubernetes-sigs.github.io/headlamp/
$ helm install headlamp headlamp/headlamp --namespace kube-system
```

用端口转发在本地访问，避免把管理界面暴露到公网：

```bash
$ kubectl -n kube-system port-forward svc/headlamp 4466:80
```

然后在浏览器打开 `http://localhost:4466`，按 14.7.4 节的方法登录。

### 14.7.2 历史 Dashboard 部署

Dashboard 7.0+ 版本仅支持通过 Helm 安装：

```bash
$ helm repo add kubernetes-dashboard https://kubernetes-retired.github.io/dashboard/

$ helm upgrade --install kubernetes-dashboard kubernetes-dashboard/kubernetes-dashboard \
  --create-namespace --namespace kubernetes-dashboard
```

### 14.7.3 访问 Dashboard

同样使用端口转发：

```bash
$ kubectl -n kubernetes-dashboard port-forward svc/kubernetes-dashboard-kong-proxy 8443:443
```

然后在浏览器打开 `https://localhost:8443` 即可访问。

### 14.7.4 登录

Headlamp 和 Dashboard 都可以用服务账户的令牌登录，能执行的操作取决于该账户的权限。下面为 Headlamp 创建只读账户并获取短期令牌；登录 Dashboard 时，把命名空间换成 `kubernetes-dashboard`，并更换账户名和绑定名，因为 ClusterRoleBinding 不分命名空间，不能重名。

```bash
$ kubectl create sa headlamp-readonly -n kube-system

$ kubectl create clusterrolebinding headlamp-readonly \
  --clusterrole=view \
  --serviceaccount=kube-system:headlamp-readonly

$ kubectl create token headlamp-readonly -n kube-system --duration=1h
```

将输出的令牌粘贴到登录页面即可登录。不要为这类账户绑定 `cluster-admin`。

<a id="s-14-8"></a>

## 14.8 Kubernetes 命令行 kubectl

[kubectl](https://kubernetes.io/docs/reference/kubectl/) 是 Kubernetes 的命令行客户端，基本用法为：

```bash
kubectl [command] [resource] [name] [flags]
```

其中 `command` 是操作命令（如 get、apply、delete），`resource` 是资源类型（如 pod、deployment、service），`name` 是资源名称（可选），`flags` 是各种选项参数。

### 14.8.1 get

显示一个或多个资源及其状态。

```bash
# 查看所有 Pod
$ kubectl get pods

# 查看指定命名空间中的 Deployment
$ kubectl get deployment -n kube-system

# 查看常用资源（不包括 ConfigMap、Secret 等）
$ kubectl get all

# 使用更详细的输出格式
$ kubectl get pods -o wide

# 输出为 YAML 格式
$ kubectl get pod my-pod -o yaml

# 根据标签选择资源
$ kubectl get pods -l app=nginx
```

### 14.8.2 describe

显示资源的配置、状态和相关事件，常用于排查问题。

```bash
# 查看特定 Pod 的详情
$ kubectl describe pod my-pod

# 查看 Node 的详情
$ kubectl describe node node-1

# 查看 Deployment 的详情
$ kubectl describe deployment nginx-deployment
```

### 14.8.3 apply

从文件或标准输入应用配置，创建或更新资源，是声明式管理的标准方式。

```bash
# 应用 YAML 文件
$ kubectl apply -f deployment.yaml

# 应用目录中的所有 YAML 文件
$ kubectl apply -f ./manifests/

# 从标准输入应用配置
$ cat deployment.yaml | kubectl apply -f -
```

### 14.8.4 create

从文件或标准输入创建资源。与 apply 不同，资源已存在时会报错。

```bash
# 创建资源
$ kubectl create -f pod.yaml

# 从标准输入创建
$ kubectl create -f - < deployment.yaml
```

### 14.8.5 delete

按名称、标签或清单文件删除资源。

```bash
# 按名称删除
$ kubectl delete pod my-pod

# 删除整个 Deployment（同时删除其管理的 Pod）
$ kubectl delete deployment nginx-deployment

# 按标签删除
$ kubectl delete pods -l app=nginx

# 从文件删除
$ kubectl delete -f deployment.yaml
```

### 14.8.6 logs

查看 Pod 中容器的日志。

```bash
# 查看 Pod 的日志
$ kubectl logs my-pod

# 查看 Pod 中特定容器的日志
$ kubectl logs my-pod -c container-name

# 实时跟踪日志（类似 tail -f）
$ kubectl logs -f my-pod

# 查看最近 100 行日志
$ kubectl logs my-pod --tail=100

# 查看容器上一次运行的日志（适用于崩溃后重启的容器）
$ kubectl logs my-pod --previous
```

### 14.8.7 exec

在运行中的容器内执行命令。

```bash
# 打开交互式 Shell
$ kubectl exec -it my-pod -- /bin/sh

# 在容器中执行命令
$ kubectl exec my-pod -- ls -la /app

# 指定 Pod 中的容器
$ kubectl exec -it my-pod -c container-name -- /bin/bash
```

### 14.8.8 port-forward

将本地端口转发到 Pod 的端口，不必对外暴露 Service 就能在本地访问。

```bash
# 将本地 8080 端口转发到 Pod 的 80 端口
$ kubectl port-forward pod/my-pod 8080:80

# 使用随机本地端口
$ kubectl port-forward pod/my-pod :80

# 通过 Service 选择 Pod
$ kubectl port-forward svc/my-service 8080:80
```

### 14.8.9 rollout

管理 Deployment、DaemonSet、StatefulSet 的滚动更新。其中暂停和继续只适用于 Deployment。

```bash
# 查看滚动更新状态
$ kubectl rollout status deployment/nginx-deployment

# 暂停滚动更新
$ kubectl rollout pause deployment/nginx-deployment

# 继续滚动更新
$ kubectl rollout resume deployment/nginx-deployment

# 查看更新历史
$ kubectl rollout history deployment/nginx-deployment

# 回滚到前一个版本
$ kubectl rollout undo deployment/nginx-deployment

# 回滚到特定版本
$ kubectl rollout undo deployment/nginx-deployment --to-revision=2
```

### 14.8.10 label

添加、修改或删除资源的标签。

```bash
# 为 Pod 添加标签
$ kubectl label pod my-pod env=production

# 修改已有标签
$ kubectl label pod my-pod env=staging --overwrite

# 删除标签
$ kubectl label pod my-pod env-

# 为多个资源添加标签
$ kubectl label pods -l app=nginx version=v1
```

### 14.8.11 annotate

添加、修改或删除资源的注解。注解存储任意元数据，不用于选择资源。

```bash
# 添加注解
$ kubectl annotate pod my-pod description="Production pod"

# 修改注解
$ kubectl annotate pod my-pod description="Staging pod" --overwrite

# 删除注解
$ kubectl annotate pod my-pod description-
```

### 14.8.12 edit

直接编辑集群中的资源。编辑器由 `KUBE_EDITOR` 或 `EDITOR` 环境变量指定。

```bash
# 编辑 Pod
$ kubectl edit pod my-pod

# 编辑 Deployment
$ kubectl edit deployment nginx-deployment
```

### 14.8.13 config

管理 kubectl 的配置文件（通常位于 `~/.kube/config`）。

```bash
# 查看当前配置
$ kubectl config view

# 切换上下文
$ kubectl config use-context my-cluster

# 查看所有上下文
$ kubectl config get-contexts

# 设置默认命名空间
$ kubectl config set-context --current --namespace=my-namespace
```

### 14.8.14 cluster-info

显示控制平面和集群服务的地址。

```bash
$ kubectl cluster-info
```

API Server 是否就绪可通过 `/readyz` 端点查看，它不反映 kube-scheduler 和 kube-controller-manager 的状态；kubeadm 集群可用 `kubectl get pods -n kube-system` 查看这些组件。旧的 `kubectl get componentstatuses` 自 1.19 起已弃用。

```bash
$ kubectl get --raw='/readyz?verbose'
```

### 14.8.15 version

显示 kubectl 客户端和 API Server 的版本。两者的次版本号最多相差 1。

```bash
# 显示版本
$ kubectl version

# 仅显示客户端版本
$ kubectl version --client

# 以 JSON 格式输出
$ kubectl version --output=json
```

### 14.8.16 api-versions

列出 API Server 支持的所有 API 版本，格式为 “组/版本”。

```bash
$ kubectl api-versions
```

### 14.8.17 explain

解释资源各字段的含义，编写 YAML 时常用。

```bash
# 查看 Pod 资源的字段说明
$ kubectl explain pod

# 查看 Pod 下 spec 字段的说明
$ kubectl explain pod.spec

# 查看具体字段的详细说明
$ kubectl explain pod.spec.containers
```

### 14.8.18 auth

检查用户权限，用于验证 RBAC 配置。

```bash
# 检查当前用户是否有权限执行操作
$ kubectl auth can-i create pods

# 检查特定用户的权限
$ kubectl auth can-i create pods --as=other-user
```

### 14.8.19 help

显示命令的帮助信息。

```bash
# 显示 kubectl 的一般帮助
$ kubectl help

# 显示特定命令的帮助
$ kubectl get --help
```

<a id="s-14-9"></a>

## 本章小结

**生产集群通常用 kubeadm 或成熟的发行版部署，本地开发和测试可以选用 Docker Desktop、Kind 或 K3s。**

| 部署方式                     | 适用场景     | 特点                     |
| ------------------------ | -------- | ---------------------- |
| **kubeadm + containerd** | 生产环境     | 官方的集群部署工具，需自行安装 CNI 插件 |
| **kubeadm + Docker**     | 维护历史环境   | 需额外安装 cri-dockerd      |
| **Docker Desktop**       | 本地开发     | 在设置页面启用，可选单节点或多节点      |
| **Kind**                 | 本地测试、CI  | 用容器作为节点，创建和删除快         |
| **K3s**                  | 边缘计算、物联网 | 单个二进制文件，资源占用少          |
| **手动部署**                 | 学习原理     | 用 systemd 逐个管理组件       |

集群建好后，日常操作使用 `kubectl`，需要图形界面时使用 Headlamp。

### 延伸阅读

* [容器编排基础](13-容器编排基础.md)：Kubernetes 核心概念
* [可视化管理界面](#s-14-7)：Headlamp 与历史 Dashboard 迁移参考
* [kubectl](#s-14-8)：命令行工具使用指南
