# 镜像怎么管

第 06 章构建的镜像只留在本机。换台机器、换个人，就得重新构建一次。镜像进了仓库，构建机、CI 和服务器都从同一个地方取，版本才对得上。

这一章讲三件事：名字怎么起，标签怎么定，仓库怎么管。

![从构建机到仓库再到服务器的流向](assets/15-1-registry.svg)

> **图 15-1** 镜像只构建一次，仓库是唯一来源。

## 镜像名字有三段

完整名字是 `[REGISTRY]/[项目]:[TAG]`。`docker image ls` 里显示的 `myapp:0.1`，省掉了仓库地址。

```bash
docker build -t myapp:0.1 .
docker tag myapp:0.1 [REGISTRY]/[项目]:0.1
docker push [REGISTRY]/[项目]:0.1
```

`docker build -t` 给的短名字只在本机有效。推之前要补全地址，`docker tag` 干的就是这件事。

三段各有含义：

- `[REGISTRY]` 决定推到哪，常见值有 `ghcr.io` 和 `harbor.example.com`。
- `[项目]` 是仓库里的路径，习惯写成 `团队/服务名`。
- `[TAG]` 是同一仓库下的版本标记，一个仓库可以有很多个。

省略 `[REGISTRY]` 时，Docker 默认用 Docker Hub。省略 `[TAG]` 时，默认 `latest`。这两条默认值都是麻烦的来源。

> **判读** `docker push` 结尾出现一行 `digest: sha256:...`，说明各层传完，仓库记下了这次推送；如果只看到 `Layer already exists` 就结束，说明这层内容仓库里早有，属于正常。

## latest 的坑

`latest` 只是一个普通标签，没有“最新”的意思。谁最后推，它就指向谁。

`docker pull [REGISTRY]/[项目]:latest` 今天拉到的内容和下个月拉到的可能不同。中间没人推过，内容不变；有人推过一次，内容就换了。

服务器重启后执行 `docker compose up -d`，Docker 会比对标签对应的 digest。digest 变了，容器就重建一遍。出问题时，你没法从这个标签倒推线上跑的是哪次提交。

共享的开发环境用 `latest` 省事，服务器上不要用。服务器只认带版本号的标签。

## 语义化标签加短哈希

一个标签要同时回答两个问题：这是哪个版本，这是哪次提交。

```bash
TAG=1.4.0
SHA=$(git rev-parse --short HEAD)
docker build \
  -t [REGISTRY]/[项目]:$TAG \
  -t [REGISTRY]/[项目]:$TAG-$SHA .
```

`1.4.0` 给人看，写进发布记录。`1.4.0-9f2c1ab` 给机器看，写进部署文件。想知道线上代码是哪一版，看后半段就够。

补丁版本加一，`1.4.1` 顶替 `1.4.0`。标签推上去之后当只读处理，不覆盖重推。内容变了，版本号跟着变。

## digest 固定

标签会移动，digest 不会。digest 是镜像内容的哈希，内容差一位，digest 就变。

```bash
docker pull [REGISTRY]/[项目]@sha256:[DIGEST]
docker image inspect [REGISTRY]/[项目]:1.4.0 --format '{{index .RepoDigests 0}}'
```

部署文件里写 digest，拉到的就是那一份内容，后来的推送影响不到它。审计和回滚都用得上。

> **判读** `docker image inspect` 输出里带 `@sha256:`，说明镜像来自仓库并带 digest；如果只有本地短名字、`RepoDigests` 是空数组，说明它从没推过仓库。

digest 的代价是可读性。部署文件里写 `1.4.0-9f2c1ab`，旁边用注释补上 digest，两边都顾到。

## 私有仓库的登录与推送

公司项目不放 Docker Hub。常见选择有 GHCR 和 Harbor。

GHCR 用个人访问令牌登录，令牌要有 `write:packages` 权限：

```bash
echo "$CR_PAT" | docker login ghcr.io -u [USER] --password-stdin
docker push ghcr.io/[USER]/[项目]:1.4.0
```

`--password-stdin` 从标准输入读密码，密码不进 shell 历史。写成 `-p 密码` 会留在 `~/.bash_history` 里。

> **判读** 登录成功打印 `Login Succeeded`；如果打印 `denied: permission_denied`，说明令牌权限不够，或者用户名和令牌对不上。

Harbor 的流程一样，地址换成自己的域名：

```bash
docker tag [REGISTRY]/[项目]:1.4.0 harbor.example.com/team/[项目]:1.4.0
docker push harbor.example.com/team/[项目]:1.4.0
```

Harbor 能在项目上配保留规则和扫描规则，规则存在服务端，比人记规矩可靠。

## 保留策略与团队约定

仓库会一直长。每天推十个标签，一年就是三千多个，存储和拉取列表都变慢。

保留策略管这件事。两条规则够用：每个仓库留最近 N 个正式标签，按前缀清理临时构建。

```bash
for t in $(curl -s -H "Authorization: Bearer $TOKEN" \
  "https://[REGISTRY]/v2/[项目]/tags/list" | jq -r '.tags[]' | grep '^preview-'); do
  curl -s -X DELETE -H "Authorization: Bearer $TOKEN" \
    "https://[REGISTRY]/v2/[项目]/manifests/$t"
done
```

这段只删 `preview-` 开头的标签，正式版本不动。第一次跑之前，把 `DELETE` 换成 `echo` 看一遍清单。

Harbor 有界面化的保留规则。GHCR 目前靠自己写脚本，或者让流水线定时删。

拉取凭据放服务器上，不写进 `compose.yaml`：

```yaml
services:
  app:
    image: [REGISTRY]/[项目]:1.4.0
```

compose 文件通常进 git，写了密码等于公开。登录状态存在 `~/.docker/config.json`，服务器上执行一次 `docker login` 就够，拉取时自动带上。

仓库像小区的快递柜：包裹只放一份，谁要谁来取，取到的都是同一件。类比的边界在于，快递柜里的包裹会被取走，镜像不会，标签被覆盖后旧内容照样占着存储。

团队约定写进 README，三条就够：

```text
标签规则：<主版本>.<次版本>.<补丁>-<git 短哈希>
latest：只用于本地和共享开发环境，不推生产
保留：正式标签永久保留，preview- 只留 7 天
```

## 验收题

**1.** 服务器上的 compose 文件写的是 `:latest`，某天重启后行为变了，怎么查？

<details>
<summary>答案</summary>

先看容器实际用的镜像 digest：`docker inspect --format '{{.Image}}' 容器名`。再和仓库里各标签的 digest 对比，就能找到这次拉的是哪一次推送。

根因是标签会移动。两个时间点拉同一个标签，拿到的内容可能不同。改成带短哈希的标签或 digest 之后，重启才会稳定复现同一份镜像。
</details>

**2.** 为什么把仓库密码写进 `compose.yaml` 是危险的？

<details>
<summary>答案</summary>

compose 文件一般随代码进 git。密码写进去，等于发给每个能读仓库的人，历史记录里也删不干净。

正确做法是在服务器上执行一次 `docker login`，凭据存在 `~/.docker/config.json`。compose 文件里只留镜像地址。
</details>
