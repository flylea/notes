# 第二十一章 实战案例 - DevOps

DevOps 强调开发与运维协作，把构建、测试和部署交给自动化流程完成。持续集成与持续部署 (CI/CD) 流水线负责执行这些步骤，Docker 镜像是在其中传递的交付物：测试环境验证过的镜像，就是最后部署到生产环境的镜像。

本章先用 GitLab CI 说明从提交代码到部署的流程，再介绍 GitHub Actions 和 Drone 的配置方法，接着讲如何在 IDE 中使用容器化的开发环境，最后给出 Go、Rust、数据库和微服务的完整示例。

## 版本说明

* GitHub Actions 示例使用主版本标签（如 `actions/checkout@v7`），生产流水线应固定到完整 commit SHA，理由见 21.2.3 节。
* 语言镜像和基础镜像使用次版本标签（如 `golang:1.27-alpine`、`rust:1.100-alpine`、`alpine:3.24`），数据库镜像使用主版本标签（如 `postgres:18-alpine`、`redis:8-alpine`）。
* 生产环境应固定到具体版本和摘要 (digest)，并定期更新以获得安全修复。

## 章节内容导航

* [DevOps 完整工作流](#s-21-1) — 用 GitLab CI 测试、构建和部署
* [GitHub Actions](#s-21-2) — 构建镜像并推送到 Registry
* [Drone](#s-21-3) — 部署 Drone 并运行第一条流水线
* [Drone Demo](#s-21-4) — 配套示例文件的用法
* [在 IDE 中使用 Docker](#s-21-5) — 用 Compose 运行开发容器
* [VS Code](#s-21-6) — 配置 Dev Containers
* [实战案例](#s-21-7) — Go、Rust、数据库与微服务的 Dockerfile 和 Compose 文件
* [本章小结](#s-21-8)

<a id="s-21-1"></a>

## 21.1 DevOps 完整工作流

本节用 GitLab CI 演示一个部署到 Kubernetes 的 DevOps 工作流。

### 21.1.1 工作流概览

1. **Code**：开发人员把代码推送到 GitLab，触发流水线。
2. **Test**：运行单元测试和集成测试。
3. **Build**：构建 Docker 镜像，推送到 GitLab Container Registry、Harbor 等镜像仓库。
4. **Deploy (Staging)**：把镜像部署到测试环境的 Kubernetes 集群。
5. **Verify**：人工或自动验证。
6. **Release (Production)**：审批后，把同一个镜像部署到生产环境。

### 21.1.2 关键配置示例

下面的配置覆盖第 2～4 步。

#### 1. Dockerfile 多阶段构建

编译在 `golang` 镜像中完成，最终镜像只包含二进制文件：

```dockerfile
# 构建阶段
FROM golang:1.27 AS builder
WORKDIR /app
COPY . .
# 关闭 CGO 以生成静态二进制；否则程序可能依赖 glibc，在 Alpine 中无法启动
RUN CGO_ENABLED=0 go build -o main .

# 运行阶段
FROM alpine:3.24
WORKDIR /app
COPY --from=builder /app/main .
CMD ["./main"]
```

#### 2. GitLab CI 配置

在仓库根目录创建 `.gitlab-ci.yml`：

```yaml
stages:
  - test
  - build
  - deploy

unit_test:
  stage: test
  image: golang:1.27
  script:
    - go test ./...

build_image:
  stage: build
  image: docker:29
  services:
    - docker:29-dind
  variables:
    DOCKER_TLS_CERTDIR: "/certs"
  script:
    - echo "$CI_REGISTRY_PASSWORD" | docker login "$CI_REGISTRY" -u "$CI_REGISTRY_USER" --password-stdin
    - docker build -t "$CI_REGISTRY_IMAGE:$CI_COMMIT_SHA" .
    - docker push "$CI_REGISTRY_IMAGE:$CI_COMMIT_SHA"

deploy_staging:
  stage: deploy
  image: dtzar/helm-kubectl:4.3
  environment: staging
  script:
    - kubectl config use-context path/to/agent/project:agent-name
    - kubectl set image deployment/myapp myapp="$CI_REGISTRY_IMAGE:$CI_COMMIT_SHA" -n staging
    - kubectl rollout status deployment/myapp -n staging --timeout=120s
  rules:
    - if: $CI_COMMIT_BRANCH == "develop"
```

运行前需要满足以下条件：

* `CI_REGISTRY` 开头的变量由 GitLab 预定义，项目要先启用 Container Registry。
* [Docker-in-Docker](https://docs.gitlab.com/ci/docker/docker_in_docker/) 要求 runner 以特权模式运行，并在构建容器与 `dind` 服务之间共享 `/certs/client`。特权模式的作业能够控制宿主机，自建 runner 只应运行可信代码。
* 部署作业通过 [GitLab agent for Kubernetes](https://docs.gitlab.com/user/clusters/agent/ci_cd_workflow/) 访问集群，不必把长期有效的集群令牌存入 CI 变量。应在 agent 配置的 `ci_access` 中授权本项目，把 `use-context` 的参数换成实际的 agent 路径和名称，并用 RBAC 限制它的权限。
* `staging` 命名空间中要先有名为 `myapp` 的 Deployment，并配置拉取项目镜像所需的 `imagePullSecrets`。

### 21.1.3 最佳实践

1. **一次构建，各环境共用**：镜像构建完成后，测试和生产环境都部署同一个镜像，不要重新构建。commit hash 标签便于追溯，按摘要引用还能防止标签被覆盖。
2. **配置分离**：用 ConfigMap 和 Secret 管理各环境的配置，不要写进镜像。
3. **避开 Docker Hub 拉取限额**：匿名拉取每 6 小时限 100 次，按 IPv4 地址或 IPv6 /64 子网计算，共用出口地址的作业容易遇到 `toomanyrequests` 错误，各类账户的限额见 [6.1.3 节](../01-入门篇/06-访问仓库.md#s-6-1)。流水线应先用访问令牌 (PAT) 登录 Docker Hub，再把常用基础镜像缓存到 Harbor 等仓库的代理项目中。
4. **GitOps**：把部署配置存入 Git，由集群内的 Argo CD 等工具同步。流水线只需提交新的镜像版本，不再需要访问集群的凭据。

<a id="s-21-2"></a>

## 21.2 GitHub Actions

[GitHub Actions](https://github.com/features/actions) 是 GitHub 内置的 CI/CD 工具，`job` 中的每个 `step` 都可以调用 Docker。本节只介绍与镜像构建有关的用法，完整语法和权限模型见[官方文档](https://docs.github.com/en/actions)。

### 21.2.1 最小可用示例

在仓库根目录创建 `.github/workflows/ci.yml`：

```yaml
name: CI

on:
  push:
  pull_request:

permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: docker/setup-buildx-action@v4
      - uses: docker/build-push-action@v7
        with:
          context: .
          push: false
          tags: local/test:ci
```

该工作流构建当前仓库的 Docker 镜像，但不推送到 Registry。

用于生产时还应收紧几处配置。下面是本书仓库中的一份[工作流示例](https://github.com/yeasy/docker_practice/blob/master/examples/validated/github-actions/validate.yml)：它把 `checkout` 固定到完整 commit SHA，不在工作区保留凭据，并校验所下载工具的 SHA-256：

```yaml
name: Validate container examples

on:
  push:
    branches:
      - master
  pull_request:

permissions:
  contents: read

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false

      - name: Install pinned validators
        env:
          KUBECONFORM_VERSION: "0.8.0"
          KUBECONFORM_SHA256: "9bc2bffbf71f261128533edaf912153948b7ff238f9a531ae6d34466ec287883"
          ACTIONLINT_VERSION: "1.7.12"
          ACTIONLINT_SHA256: "8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8"
        run: |
          mkdir -p "$RUNNER_TEMP/bin"
          curl -fsSL --retry 3 \
            "https://github.com/yannh/kubeconform/releases/download/v${KUBECONFORM_VERSION}/kubeconform-linux-amd64.tar.gz" \
            -o "$RUNNER_TEMP/kubeconform.tar.gz"
          echo "${KUBECONFORM_SHA256}  $RUNNER_TEMP/kubeconform.tar.gz" | sha256sum -c -
          tar xzf "$RUNNER_TEMP/kubeconform.tar.gz" -C "$RUNNER_TEMP/bin" kubeconform

          curl -fsSL --retry 3 \
            "https://github.com/rhysd/actionlint/releases/download/v${ACTIONLINT_VERSION}/actionlint_${ACTIONLINT_VERSION}_linux_amd64.tar.gz" \
            -o "$RUNNER_TEMP/actionlint.tar.gz"
          echo "${ACTIONLINT_SHA256}  $RUNNER_TEMP/actionlint.tar.gz" | sha256sum -c -
          tar xzf "$RUNNER_TEMP/actionlint.tar.gz" -C "$RUNNER_TEMP/bin" actionlint
          echo "$RUNNER_TEMP/bin" >> "$GITHUB_PATH"

      - name: Validate canonical examples
        run: python3 tools/test_examples.py --require-tools

```

### 21.2.2 构建并推送到 Registry

下面的工作流登录 GitHub Container Registry (GHCR)，构建镜像并推送：

```yaml
name: Build and Push

on:
  push:
    branches: [main]

permissions:
  contents: read
  packages: write

jobs:
  build-push:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7

      - uses: docker/login-action@v4
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - uses: docker/setup-buildx-action@v4

      - uses: docker/build-push-action@v7
        id: publish
        with:
          context: .
          push: true
          tags: ghcr.io/${{ github.repository }}:${{ github.sha }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
          provenance: mode=max
          sbom: true

      - name: Record the published image digest
        env:
          DIGEST: ${{ steps.publish.outputs.digest }}
        run: echo "$DIGEST" >> "$GITHUB_STEP_SUMMARY"
```

其中：

* `docker/login-action` 负责登录，除 GHCR 外还支持 Docker Hub、Amazon ECR 等 Registry。
* `cache-from` 和 `cache-to` 把构建缓存存入 GitHub Actions 缓存（`type=gha`），`mode=max` 会同时缓存中间阶段的层。
* 只用提交号标记镜像。多个构建若共用 `main` 标签，旧提交晚完成就会覆盖新镜像。工作流把[镜像摘要](https://github.com/docker/build-push-action#outputs)写入作业摘要，部署时按核实过的摘要引用镜像，例如 `ghcr.io/owner/app@sha256:…`。
* 镜像名只能使用小写字母。用户名、组织名或仓库名含大写字母时，不能直接使用 `github.repository`，可改用 `docker/metadata-action` 生成标签，它会自动转为小写。
* `provenance: mode=max` 和 `sbom: true` 把构建来源证明和软件物料清单 (SBOM) 附加到推送的镜像上；用 `load: true` 只加载到本地时[不会附加](https://docs.docker.com/build/ci/github-actions/attestations/)。`mode=max` 会记录构建参数的值，不要用构建参数传递密钥，应使用 `build-push-action` 的 `secrets` 输入。

### 21.2.3 最佳实践

* 把第三方 action 固定到完整 commit SHA。标签可以被移动，示例使用 `@v4`、`@v7` 只是为了便于阅读。也可以采用 GitHub 的[工作流锁文件](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles)，它会连同间接依赖一起记录 commit，采用后不必再在工作流中写 SHA。
* 默认只授予 `contents: read`，需要写入时再为相应的作业增加权限。
* Registry 密码、部署密钥等凭据通过 `secrets` 注入，不要写在工作流文件中。
* 构建多平台镜像时，先加入 `docker/setup-qemu-action`，再在 `build-push-action` 中设置 `platforms: linux/amd64,linux/arm64`。

如果某个步骤只需运行现成的镜像，可以使用 `docker://` 语法：

```yaml
- name: Run container step
  uses: docker://golang:1.27-alpine
  with:
    args: go version
```

<a id="s-21-3"></a>

## 21.3 Drone

Drone 是基于容器的 CI/CD 工具，流水线中的每个步骤都在单独的容器中运行。项目中加入 `.drone.yml` 后，每次向 Git 仓库推送代码，Drone 都会按该文件编译、测试和发布。本节以 GitHub 为例，Drone 也支持 GitLab、Gitea、Gogs 等代码托管平台。

Drone 的后续项目是 [Harness Open Source](https://github.com/harness/harness)，Drone 自身的代码保留在该仓库的 `drone` 分支。新项目选型时应一并评估两者。Docker Hub 上的 `drone/drone` 是[企业版](https://docs.drone.io/enterprise/)，年收入低于 100 万美元的组织可免费使用，具体条件以所用版本附带的许可证为准。

> 安全提示：Docker runner 挂载宿主机的 `/var/run/docker.sock` 后，流水线的控制能力接近宿主机 root。下面的配置只适合运行可信代码的单租户演示环境。生产环境应使用隔离的临时虚拟机或 Kubernetes runner，并为不同项目隔离密钥。

### 21.3.1 部署 Drone 并关联项目

GitHub 需要通过公网访问 Drone 来通知代码更新。准备一台安装了 Docker 的服务器，把域名（下文用 `drone.example.com`）解析到它，并开放 80 和 443 端口。

1. 在 GitHub 的 `Settings` > `Developer settings` > `OAuth Apps` 中新建应用，主页地址填 `https://drone.example.com`，回调地址填 `https://drone.example.com/login`，记下客户端 ID 和密钥。从 2027 年 1 月 5 日起，新注册的 OAuth 应用[只签发 8 小时后过期的令牌](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)，而 Drone 不会刷新 GitHub 令牌，过期后需要重新登录 Drone。
2. 把本书的 [`drone_docker-compose.yml`](https://github.com/yeasy/docker_practice/blob/master/21_case_devops/drone_docker-compose.yml) 复制到服务器并命名为 `compose.yaml`，把 [`drone_env.example`](https://github.com/yeasy/docker_practice/blob/master/21_case_devops/drone_env.example) 复制为同一目录下的 `.env`。
3. 在 `.env` 中填写域名、客户端 ID 和密钥。`DRONE_RPC_SECRET` 用 `openssl rand -hex 16` 生成；`DRONE_USER_FILTER` 填写允许登录的 GitHub 用户名或组织名，Drone 默认允许任何人注册。
4. 执行 `docker compose up -d`。Drone 会自动向 Let's Encrypt 申请证书。

然后在 GitHub 新建名为 `drone-demo` 的仓库，用 GitHub 账号登录 `https://drone.example.com`，在界面中激活该仓库。

### 21.3.2 编写项目源代码

初始化一个 Git 仓库，把 `username` 换成自己的 GitHub 用户名：

```bash
mkdir drone-demo
cd drone-demo
git init -b main
git remote add origin git@github.com:username/drone-demo.git
```

编写 `app.go`，程序只输出一行 `Hello World!`：

```go
package main

import "fmt"

func main() {
	fmt.Println("Hello World!")
}
```

编写 `.drone.yml`：

```yaml
kind: pipeline
type: docker
name: build

steps:
  - name: build
    image: golang:1.27-alpine
    pull: if-not-exists
    commands:
      - pwd
      - ls
      - go build -o app app.go
      - ./app

trigger:
  branch:
    - main
```

现在目录结构如下：

```
.
├── .drone.yml
└── app.go
```

### 21.3.3 推送项目源代码到 GitHub

```bash
git add .drone.yml app.go
git commit -m "test drone ci"
git push -u origin main
```

### 21.3.4 查看项目构建过程及结果

在 Drone 网站打开 `drone-demo` 仓库即可查看构建日志。构建成功时，`build` 步骤的日志末尾是 `./app` 输出的 `Hello World!`。

实际项目还可以在后续步骤中把构建产物上传到镜像仓库或对象存储，或部署到服务器。

<a id="s-21-4"></a>

## 21.4 Drone Demo

### 21.4.1 Demo 项目说明

本节列出 21.3 节用到的示例文件。示例程序用 Go 编写，运行后输出 `Hello World!`。

### 21.4.2 目录结构

* [`drone_demo.app.go`](https://github.com/yeasy/docker_practice/blob/master/21_case_devops/drone_demo.app.go)：示例程序，对应 `app.go`。
* [`drone_demo.drone.yml`](https://github.com/yeasy/docker_practice/blob/master/21_case_devops/drone_demo.drone.yml)：流水线配置，对应 `.drone.yml`。
* [`drone_docker-compose.yml`](https://github.com/yeasy/docker_practice/blob/master/21_case_devops/drone_docker-compose.yml)：Drone 服务端和 Docker runner 的 Compose 文件。
* [`drone_env.example`](https://github.com/yeasy/docker_practice/blob/master/21_case_devops/drone_env.example)：Compose 文件所需环境变量的模板，对应 `.env`。
* [`drone_gitignore`](https://github.com/yeasy/docker_practice/blob/master/21_case_devops/drone_gitignore)：对应 `.gitignore`，避免把含有密钥的 `.env` 提交到版本库。

### 21.4.3 如何使用

1. 按 [21.3.1 节](#s-21-3)部署 Drone 并激活 `drone-demo` 仓库。
2. 把示例文件复制到 `drone-demo` 仓库，并改为对应的文件名：

   ```bash
   cp drone_demo.app.go /path/to/drone-demo/app.go
   cp drone_demo.drone.yml /path/to/drone-demo/.drone.yml
   ```
3. 提交并推送到 `main` 分支，在 Drone 中查看构建结果。

<a id="s-21-5"></a>

## 21.5 在 IDE 中使用 Docker

本地开发通常要先安装语言工具链和系统依赖。也可以把它们放进容器，源码仍保存在本机，用 IDE 编辑。

### 21.5.1 适用场景

* 团队需要统一开发环境，如语言版本、系统依赖和编译工具链。
* 本机不便安装依赖，如操作系统不同或受公司策略限制。
* 项目依赖较重，如需要 `gcc`、数据库客户端或特定系统库。

依赖本机硬件（如在 macOS 上使用 GPU、访问 USB 设备）或对文件 I/O 延迟要求很高的项目不太适合这种方式。

### 21.5.2 最小可用模式：Docker Compose + 开发容器

下面以 Go 为例，运行一个长期存在的开发容器。

1. 在项目中创建 `compose.yaml`：

   ```yaml
   services:
     dev:
       image: golang:1.27
       working_dir: /work
       volumes:
         - ./:/work
       command: sleep infinity
   ```
2. 启动开发容器：

   ```bash
   docker compose up -d
   ```
3. 在容器中执行命令：

   ```bash
   docker compose exec dev go version
   docker compose exec dev go test ./...
   ```

这种方式不依赖特定的 IDE，但代码补全和调试需要另行配置远程解释器或语言服务，或者改用 [21.6 节](#s-21-6)的 Dev Containers。

### 21.5.3 目录挂载与权限建议

* 在 Linux 上，容器默认以 root 身份运行，在挂载目录中创建的文件也归 root 所有。可以在 Compose 中用 `user` 指定与宿主机一致的 UID 和 GID。Dev Containers 指定了非 root 的 `remoteUser` 时会自动对齐。
* 在 macOS 和 Windows 上，如果容器内的程序收不到文件变更通知，可以改用工具的轮询模式。在 Linux 上提示监听数量不足时，应调高宿主机的 `fs.inotify.max_user_watches`。

<a id="s-21-6"></a>

## 21.6 VS Code

VS Code 的 [Dev Containers](https://code.visualstudio.com/docs/devcontainers/containers) 扩展可以连接到容器，在其中编辑、补全和调试代码。本节用一个 Go 项目演示最小配置，带数据库的 Python 示例见 [21.7.5 节](#s-21-7)。

### 21.6.1 前置条件

* 安装 Docker Desktop，或在 Linux 上安装 Docker Engine。
* 在 VS Code 中安装 Dev Containers 扩展（`ms-vscode-remote.remote-containers`）。

### 21.6.2 最小示例：.devcontainer/devcontainer.json

在项目根目录创建 `.devcontainer/devcontainer.json`：

```json
{
  "name": "docker-practice-dev",
  "image": "golang:1.27",
  "workspaceFolder": "/work",
  "workspaceMount": "source=${localWorkspaceFolder},target=/work,type=bind",
  "customizations": {
    "vscode": {
      "extensions": [
        "golang.Go"
      ]
    }
  },
  "postCreateCommand": "go version"
}
```

在 VS Code 命令面板中选择 `Dev Containers: Reopen in Container`。VS Code 会拉取镜像并启动容器，之后终端中的命令都在容器内执行：

```bash
go test ./...
```

### 21.6.3 结合 Docker Compose（可选）

项目还依赖 PostgreSQL、Redis 等服务时，可以用 `dockerComposeFile` 指定 Compose 文件，一并启动这些服务。下面的配置使用 21.5.2 节的 `compose.yaml`：

```json
{
  "name": "compose-dev",
  "dockerComposeFile": "../compose.yaml",
  "service": "dev",
  "workspaceFolder": "/work"
}
```

`service` 是 VS Code 要连接的服务，必须与 Compose 文件中的服务名一致。

<a id="s-21-7"></a>

## 21.7 实战案例：Go/Rust/数据库/微服务

本节给出 Go、Rust、数据库和微服务的 Dockerfile 与 Compose 文件。除 21.7.4 节复用 21.7.1 节的 Gin 应用外，各案例相互独立。代码块上方标出文件路径；未另行说明时，命令在该案例的目录中执行。

### 21.7.1 Go 应用的最小化镜像构建

Go 程序可以编译成不依赖系统库的静态二进制，放进空白的 `scratch` 镜像就能运行。

#### 超小 Go Web 服务

**go-app/main.go：**

```go
package main

import (
	"fmt"
	"log"
	"net/http"
	"os"
)

// 构建时由 -ldflags "-X main.version=..." 写入
var version = "dev"

func healthHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	fmt.Fprintf(w, `{"status":"healthy","version":%q}`, version)
}

func helloHandler(w http.ResponseWriter, r *http.Request) {
	hostname, _ := os.Hostname()
	w.Header().Set("Content-Type", "application/json")
	fmt.Fprintf(w, `{"message":"Hello from %s","version":%q}`, hostname, version)
}

func main() {
	http.HandleFunc("/health", healthHandler)
	http.HandleFunc("/hello", helloHandler)
	http.HandleFunc("/", helloHandler)

	port := ":8080"
	log.Printf("Server starting on %s", port)

	if err := http.ListenAndServe(port, nil); err != nil {
		log.Fatalf("Server failed: %v", err)
	}
}
```

**go-app/go.mod：**

```
module github.com/example/go-app

go 1.27
```

这个程序只用标准库，不会生成 `go.sum`，Dockerfile 也就不复制它。

**go-app/Dockerfile：**

```dockerfile
# Stage 1: 构建阶段
FROM golang:1.27-alpine AS builder

WORKDIR /build

# 安装 CA 证书和时区数据，供运行阶段复制
RUN apk add --no-cache ca-certificates tzdata

COPY go.mod ./
COPY *.go ./

# 构建静态二进制，-ldflags="-w -s" 去除调试符号减小体积
RUN CGO_ENABLED=0 go build \
    -ldflags="-w -s -X main.version=1.0.0" \
    -o app .

# Stage 2: 运行阶段（scratch 镜像）
FROM scratch

# 复制 CA 证书（用于 HTTPS）
COPY --from=builder /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/

# 复制时区数据（用于时间处理）
COPY --from=builder /usr/share/zoneinfo /usr/share/zoneinfo

# 复制应用二进制
COPY --from=builder /build/app /app

EXPOSE 8080

# 使用绝对路径作为 ENTRYPOINT
ENTRYPOINT ["/app"]
```

这里没有写死 `GOARCH`，二进制与构建平台的架构一致。需要其他架构时，用 `docker build --platform` 指定。

**构建和测试：**

```bash
# 构建并运行
docker build -t go-app:1.0.0 .
docker run -d -p 127.0.0.1:8080:8080 --name go-demo go-app:1.0.0

# 测试应用
curl http://127.0.0.1:8080/health

# scratch 镜像里没有 shell 和 ls，用 docker export 在宿主机上查看文件
docker export go-demo | tar -tf - | grep -v '^usr/share/zoneinfo/'

# 查看镜像大小与各层
docker image ls go-app
docker history go-app:1.0.0

# 清理
docker rm -f go-demo
```

#### 带依赖的 Go 应用

**gin-app/main.go：**

```go
package main

import (
	"github.com/gin-gonic/gin"
	"log"
)

func main() {
	router := gin.Default()

	router.GET("/health", func(c *gin.Context) {
		c.JSON(200, gin.H{
			"status": "ok",
		})
	})

	router.GET("/api/users", func(c *gin.Context) {
		c.JSON(200, gin.H{
			"users": []string{"alice", "bob"},
		})
	})

	log.Fatal(router.Run(":8080"))
}
```

**gin-app/Dockerfile：**

```dockerfile
FROM golang:1.27-alpine AS builder

WORKDIR /src

# 先复制模块文件，依赖不变时可复用下载缓存
COPY go.mod go.sum ./
RUN go mod download

COPY . .

RUN CGO_ENABLED=0 go build -ldflags="-w -s" -o app .

# 最终镜像
FROM alpine:3.24

RUN apk add --no-cache ca-certificates tzdata

WORKDIR /app

COPY --from=builder /src/app .

EXPOSE 8080

CMD ["./app"]
```

首次构建前要生成 `go.mod` 和 `go.sum`，并把两者提交到版本库。本机没有 Go 时可以借用构建镜像：

```bash
docker run --rm -v "$PWD":/src -w /src golang:1.27-alpine \
    sh -c 'go mod init github.com/example/gin-app && go mod tidy'

docker build -t gin-app:1.0.0 .
docker run -d -p 127.0.0.1:8080:8080 --name gin-demo gin-app:1.0.0
curl http://127.0.0.1:8080/api/users
docker rm -f gin-demo
```

### 21.7.2 Rust 应用的最小化镜像构建

Rust 官方镜像的 Alpine 变体默认以 musl 为编译目标，生成的程序可以直接在 Alpine 中运行。

**rust-app/src/main.rs：**

```rust
use actix_web::{web, App, HttpResponse, HttpServer};

#[actix_web::main]
async fn main() -> std::io::Result<()> {
    println!("Starting server on 0.0.0.0:8080");

    HttpServer::new(|| {
        App::new()
            .route("/health", web::get().to(health))
            .route("/hello", web::get().to(hello))
    })
    .bind("0.0.0.0:8080")?
    .run()
    .await
}

async fn health() -> HttpResponse {
    HttpResponse::Ok().json(serde_json::json!({
        "status": "healthy"
    }))
}

async fn hello() -> HttpResponse {
    HttpResponse::Ok().json(serde_json::json!({
        "message": "Hello from Rust"
    }))
}
```

**rust-app/Cargo.toml：**

```toml
[package]
name = "rust-app"
version = "0.1.0"
edition = "2021"

[dependencies]
actix-web = "4.13"
serde_json = "1.0"
```

**rust-app/Dockerfile：**

```dockerfile
# Stage 1: 编译
FROM rust:1.100-alpine AS builder

RUN apk add --no-cache musl-dev

WORKDIR /src

COPY Cargo.* ./
COPY src ./src

# 构建优化的发布版本
RUN cargo build --release

# Stage 2: 运行镜像
FROM alpine:3.24

RUN apk add --no-cache ca-certificates

COPY --from=builder /src/target/release/rust-app /app

EXPOSE 8080

CMD ["/app"]
```

**构建和验证：**

```bash
docker build -t rust-app:0.1.0 .
docker run -d -p 127.0.0.1:8080:8080 --name rust-demo rust-app:0.1.0
curl http://127.0.0.1:8080/health
docker image ls rust-app
docker rm -f rust-demo
```

### 21.7.3 数据库容器化最佳实践

#### PostgreSQL 生产部署

**postgres/Dockerfile：**

```dockerfile
FROM postgres:18-alpine

# uuid-ossp、hstore、pg_trgm 等 contrib 扩展已随官方镜像提供，无需再用 apk 安装

# 初始化脚本只在数据目录为空时执行一次
COPY init-db.sh /docker-entrypoint-initdb.d/

# 初始化期间的临时服务器只监听 Unix 套接字，走 TCP 检查可避免过早判定为就绪
HEALTHCHECK --interval=10s --timeout=5s --start-period=40s --retries=3 \
    CMD pg_isready -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"
```

**postgres/init-db.sh：**

官方镜像会执行 `/docker-entrypoint-initdb.d/` 下的 `.sh` 脚本，因此应用用户的密码可以从环境变量注入，而不必写进 SQL；数据库 `myappdb` 已由入口脚本按 `POSTGRES_DB` 创建，初始化脚本中不要重复 `CREATE DATABASE`（否则首次初始化会因冲突而中止）。

```bash
#!/bin/bash
set -e

# :'app_password' 由 psql 负责加引号转义，密码中含单引号也不会破坏 SQL
psql -v ON_ERROR_STOP=1 -v app_password="$APP_DB_PASSWORD" \
    -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<'EOSQL'
-- 创建应用用户
CREATE USER appuser WITH PASSWORD :'app_password';

-- 创建扩展
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS hstore;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 创建表（UNIQUE 约束会自动建立索引，无需另建）
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    username VARCHAR(255) NOT NULL UNIQUE,
    email VARCHAR(255) NOT NULL UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 授予权限
GRANT CONNECT ON DATABASE :"DBNAME" TO appuser;
GRANT USAGE ON SCHEMA public TO appuser;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO appuser;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO appuser;
EOSQL
```

**postgres/compose.yaml：**

```yaml
services:
  postgres:
    build: .
    environment:
      POSTGRES_DB: myappdb
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}
      APP_DB_PASSWORD: ${APP_DB_PASSWORD:?set APP_DB_PASSWORD in .env}
      POSTGRES_INITDB_ARGS: "--encoding=UTF8 --locale=en_US.UTF-8"
    volumes:
      - postgres_data:/var/lib/postgresql
    ports:
      # 只暴露给本机调试；生产环境优先不发布数据库端口
      - "127.0.0.1:5432:5432"
    networks:
      - backend
    restart: unless-stopped
    logging:
      driver: "json-file"
      options:
        max-size: "10m"
        max-file: "3"

  # 备份服务
  backup:
    image: postgres:18-alpine
    depends_on:
      postgres:
        condition: service_healthy
    environment:
      PGPASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}
    volumes:
      - ./backups:/backups
    command:
      - sh
      - -c
      - |
        while true; do
          file=/backups/backup_$$(date +%Y%m%d_%H%M%S).sql
          if pg_dump -h postgres -U postgres -d myappdb > "$$file.tmp" &&
             test -s "$$file.tmp" && mv "$$file.tmp" "$$file"; then
            echo "Backup completed: $$file"
          else
            rm -f "$$file.tmp"
            echo "Backup failed" >&2
            exit 1
          fi
          sleep 86400
        done
    restart: unless-stopped
    networks:
      - backend

volumes:
  postgres_data:

networks:
  backend:
```

PostgreSQL 18 起，官方镜像的数据目录按主版本划分（如 `/var/lib/postgresql/18/docker`），数据卷要挂载到 `/var/lib/postgresql`。从旧的主版本升级时，应先用 `pg_dump` 或 `pg_upgrade` 迁移数据，不能直接复用旧数据卷。

在同一目录的 `.env` 中设置 `POSTGRES_PASSWORD` 和 `APP_DB_PASSWORD`，再启动：

```bash
docker compose up -d --build --wait
docker compose exec postgres psql -U postgres -d myappdb -c '\dt'
docker compose logs backup
```

**性能优化配置：**

以下数值只是示例，应根据实际内存、CPU 和存储调整，其中 `random_page_cost` 和 `effective_io_concurrency` 按 SSD 设置。

```yaml
services:
  postgres:
    image: postgres:18-alpine
    environment:
      POSTGRES_DB: myappdb
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}
    command:
      - "postgres"
      - "-c"
      - "max_connections=200"
      - "-c"
      - "shared_buffers=256MB"
      - "-c"
      - "effective_cache_size=1GB"
      - "-c"
      - "maintenance_work_mem=64MB"
      - "-c"
      - "checkpoint_completion_target=0.9"
      - "-c"
      - "wal_buffers=16MB"
      - "-c"
      - "default_statistics_target=100"
      - "-c"
      - "random_page_cost=1.1"
      - "-c"
      - "effective_io_concurrency=200"
      - "-c"
      - "work_mem=1310kB"
      - "-c"
      - "min_wal_size=1GB"
      - "-c"
      - "max_wal_size=4GB"
      - "-c"
      - "max_worker_processes=4"
      - "-c"
      - "max_parallel_workers_per_gather=2"
      - "-c"
      - "max_parallel_workers=4"
      - "-c"
      - "max_parallel_maintenance_workers=2"
    volumes:
      - postgres_data:/var/lib/postgresql
    ports:
      - "127.0.0.1:5432:5432"

volumes:
  postgres_data:
```

#### MySQL/MariaDB 部署

**mariadb/Dockerfile：**

```dockerfile
FROM mariadb:11

# 复制自定义配置
COPY my.cnf /etc/mysql/conf.d/custom.cnf

# 初始化脚本
COPY init.sql /docker-entrypoint-initdb.d/

EXPOSE 3306

# healthcheck.sh 由官方镜像提供，使用镜像自建的 healthcheck 账号，不需要写入 root 密码
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
    CMD healthcheck.sh --connect --innodb_initialized
```

**mariadb/init.sql：**

```sql
-- 在 MARIADB_DATABASE 指定的数据库中执行
CREATE TABLE users (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(255) NOT NULL UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

**mariadb/my.cnf：**

```ini
[mysqld]

# 性能优化
max_connections = 200
default_storage_engine = InnoDB
innodb_buffer_pool_size = 1GB
innodb_log_file_size = 256MB
query_cache_type = 0
query_cache_size = 0

# 日志配置
# 不设置 log_error，错误日志输出到标准错误，可用 docker logs 查看
slow_query_log = 1
slow_query_log_file = /var/log/mysql/slow.log
long_query_time = 2

# 复制配置
server_id = 1
log_bin = mysql-bin
binlog_format = ROW
```

初始化脚本没有 `USE` 语句，启动时必须用 `MARIADB_DATABASE` 指定数据库，否则会因 `No database selected` 退出：

```bash
docker build -t mariadb-demo:1.0.0 .
docker run -d --name mariadb-demo \
    -e MARIADB_ROOT_PASSWORD="$MARIADB_ROOT_PASSWORD" \
    -e MARIADB_DATABASE=myapp \
    mariadb-demo:1.0.0
```

#### Redis 缓存部署

**redis/Dockerfile：**

```dockerfile
FROM redis:8-alpine

# 配置文件含密码，不复制进镜像，运行时再挂载
CMD ["redis-server", "/usr/local/etc/redis/redis.conf"]

EXPOSE 6379

# redis.conf 启用了 requirepass，健康检查必须带认证，否则只会收到 NOAUTH 错误
# REDISCLI_AUTH 可避免把密码出现在进程参数中
HEALTHCHECK --interval=5s --timeout=3s --retries=5 \
    CMD sh -c 'REDISCLI_AUTH="$(awk "/^requirepass /{print \$2}" /usr/local/etc/redis/redis.conf)" redis-cli ping | grep -q PONG'
```

**redis/redis.conf：**

```
# 绑定地址
bind 0.0.0.0

# 端口
port 6379

# 密码保护（示例占位值，部署时替换；本文件不要提交到版本库）
requirepass your_secure_password

# 内存管理
maxmemory 512mb
maxmemory-policy allkeys-lru

# 持久化
save 900 1
save 300 10
save 60 10000

# AOF 持久化
appendonly yes
appendfsync everysec

# 日志
loglevel notice
logfile ""

# 客户端输出缓冲限制
client-output-buffer-limit normal 0 0 0
client-output-buffer-limit replica 256mb 64mb 60
client-output-buffer-limit pubsub 32mb 8mb 60
```

构建镜像，运行时以只读方式挂载配置文件：

```bash
$ docker build -t my-redis .
$ docker run -d --name redis \
    -v "$PWD/redis.conf:/usr/local/etc/redis/redis.conf:ro" \
    my-redis
```

### 21.7.4 微服务架构的 Docker Compose 编排

**三层微服务架构示例：**

> 示例通过环境变量传递密码。生产环境应改用 Compose secrets 或外部密钥系统，并避免把密码写入 `DATABASE_URL` 和 `REDIS_URL`。

API 直接使用 21.7.1 的 Gin 应用，`gin-app` 与 `webapp` 放在同一父目录下。它返回固定数据，不会真正连接数据库；换成自己的服务后，再从 `DATABASE_URL` 和 `REDIS_URL` 读取连接地址。

**webapp/compose.yaml：**

```yaml
services:
  # 前端：静态文件由 Nginx 提供
  frontend:
    image: nginx:1.30-alpine
    volumes:
      - ./frontend:/usr/share/nginx/html:ro
    networks:
      - frontend-network
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "-qO", "/dev/null", "http://127.0.0.1/"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 30s
      start_interval: 2s

  # API 服务：复用 21.7.1 的 gin-app
  api:
    build: ../gin-app
    environment:
      DATABASE_URL: postgresql://appuser:${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}@postgres:5432/myappdb
      REDIS_URL: redis://:${REDIS_PASSWORD:?set REDIS_PASSWORD in .env}@redis:6379
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    networks:
      - frontend-network
      - backend-network
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "-qO", "/dev/null", "http://127.0.0.1:8080/health"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 30s
      start_interval: 2s
    deploy:
      resources:
        limits:
          cpus: '1'
          memory: 512M
        reservations:
          cpus: '0.5'
          memory: 256M

  # PostgreSQL 数据库
  postgres:
    image: postgres:18-alpine
    environment:
      POSTGRES_DB: myappdb
      POSTGRES_USER: appuser
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}
    volumes:
      - postgres_data:/var/lib/postgresql
      - ./db/init.sql:/docker-entrypoint-initdb.d/init.sql:ro
    networks:
      - backend-network
    restart: unless-stopped
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U appuser -d myappdb"]
      interval: 10s
      timeout: 5s
      retries: 5

  # Redis 缓存
  redis:
    image: redis:8-alpine
    command: ["sh", "-c", "exec docker-entrypoint.sh redis-server --appendonly yes --requirepass \"$$REDIS_PASSWORD\""]
    environment:
      REDIS_PASSWORD: ${REDIS_PASSWORD:?set REDIS_PASSWORD in .env}
    volumes:
      - redis_data:/data
    networks:
      - backend-network
    restart: unless-stopped
    healthcheck:
      test: ["CMD-SHELL", "REDISCLI_AUTH=\"$$REDIS_PASSWORD\" redis-cli ping | grep -q PONG"]
      interval: 10s
      timeout: 5s
      retries: 5

  # Nginx 反向代理，唯一对外的入口
  nginx:
    image: nginx:1.30-alpine
    ports:
      - "127.0.0.1:8080:80"
    volumes:
      - ./nginx/default.conf:/etc/nginx/conf.d/default.conf:ro
    depends_on:
      frontend:
        condition: service_healthy
      api:
        condition: service_healthy
    networks:
      - frontend-network
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "-qO", "/dev/null", "http://127.0.0.1/health"]
      interval: 30s
      timeout: 10s
      retries: 3

volumes:
  postgres_data:
  redis_data:

networks:
  frontend-network:
  backend-network:
```

**webapp/nginx/default.conf：**

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

upstream frontend {
    server frontend:80;
}

upstream api {
    server api:8080;
}

server {
    listen 80;
    server_name localhost;
    client_max_body_size 100M;

    # 健康检查端点
    location = /health {
        access_log off;
        default_type text/plain;
        return 200 "OK\n";
    }

    # 前端应用
    location / {
        proxy_pass http://frontend;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # API 接口：proxy_pass 末尾不带 /，后端收到完整的 /api/... 路径
    location /api/ {
        proxy_pass http://api;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # 支持 WebSocket，普通请求不受影响
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
    }
}
```

这个文件以 `map`、`upstream` 和 `server` 开头，只能放在 `http` 块内，因此挂载到 `/etc/nginx/conf.d/default.conf`，由镜像自带的主配置引入。如果把它挂成 `/etc/nginx/nginx.conf`，Nginx 会报 `directive is not allowed here` 并拒绝启动。

**webapp/frontend/index.html：**

```html
<!doctype html>
<meta charset="utf-8">
<title>Demo</title>
<pre id="users">loading</pre>
<script>
  fetch("/api/users")
    .then((r) => r.text())
    .then((t) => { document.getElementById("users").textContent = t; });
</script>
```

**webapp/db/init.sql：**

```sql
-- 用户与数据库已由 POSTGRES_USER/POSTGRES_DB 创建，这里只放建表、索引等语句
CREATE TABLE users (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username TEXT NOT NULL UNIQUE
);
```

在 `webapp/.env` 中设置 `POSTGRES_PASSWORD` 和 `REDIS_PASSWORD`。两者会拼入连接 URL，含 `@`、`/`、`:` 等字符时需先做 URL 编码，示例中用字母和数字即可。然后启动并验证：

```bash
docker compose up -d --build --wait
curl http://127.0.0.1:8080/health
curl http://127.0.0.1:8080/api/users
# -v 会同时删除示例的数据卷
docker compose down -v
```

### 21.7.5 使用 VS Code Dev Containers

下面的示例用 Dev Containers 搭建带 PostgreSQL 和 Redis 的 Python 开发环境。三个文件都放在项目的 `.devcontainer/` 目录，项目根目录需要有 `requirements.txt`。

**.devcontainer/devcontainer.json：**

```json
{
  "name": "Python Dev Environment",
  "dockerComposeFile": "docker-compose.yml",
  "service": "app",
  "workspaceFolder": "/workspace",
  "remoteUser": "vscode",

  "customizations": {
    "vscode": {
      "extensions": [
        "ms-python.python",
        "charliermarsh.ruff"
      ],
      "settings": {
        "[python]": {
          "editor.formatOnSave": true,
          "editor.defaultFormatter": "charliermarsh.ruff"
        }
      }
    }
  },

  "postCreateCommand": "pip install --user -r requirements.txt",

  "forwardPorts": [8000, "postgres:5432", "redis:6379"],
  "portsAttributes": {
    "8000": {
      "label": "Application",
      "onAutoForward": "notify"
    }
  }
}
```

Python 扩展已[移除内置的检查和格式化设置](https://github.com/microsoft/vscode-python/wiki/Migration-to-Python-Tools-Extensions)，`python.linting.*` 和 `python.formatting.*` 不再生效，这里由 Ruff 扩展承担检查和格式化。

**.devcontainer/Dockerfile：**

```dockerfile
FROM mcr.microsoft.com/devcontainers/python:3.14

# 安装额外工具
RUN apt-get update && apt-get install -y --no-install-recommends \
    postgresql-client \
    redis-tools \
    && rm -rf /var/lib/apt/lists/*
```

**.devcontainer/docker-compose.yml：**

```yaml
services:
  app:
    build:
      context: .
      dockerfile: Dockerfile
    # 保持容器运行，等待编辑器连接
    command: sleep infinity
    environment:
      DATABASE_URL: postgresql://dev:dev@postgres:5432/myapp
      REDIS_URL: redis://redis:6379
    volumes:
      - ..:/workspace
    depends_on:
      - postgres
      - redis

  postgres:
    image: postgres:18-alpine
    environment:
      # 仅限本机 Dev Container 的一次性开发凭证，不要在任何共享/联网环境复用
      POSTGRES_USER: dev
      POSTGRES_PASSWORD: dev
      POSTGRES_DB: myapp
    volumes:
      - postgres_data:/var/lib/postgresql

  redis:
    image: redis:8-alpine

volumes:
  postgres_data:
```

<a id="s-21-8"></a>

## 本章小结

**流水线只构建一次镜像，各环境部署同一个镜像。**

* 用 commit hash 标识镜像版本，便于追溯；各环境的配置放在镜像之外。
* 第三方 action 固定到完整 commit SHA，流水线默认只授予读权限，密钥由平台的 Secret 注入。
* 能够访问 Docker socket 或以特权模式运行的 runner 可以控制宿主机，只应运行可信代码。
* 用 Compose 或 Dev Containers 运行开发容器，可以统一团队的工具链和系统依赖。
* 多阶段构建让 Go、Rust 应用的最终镜像只包含运行所需的文件；数据库镜像要配置数据卷、初始化脚本和健康检查。
