# 05.02 编写第一个 Dockerfile

上节我们通过 Docker Desktop 从 Docker Hub 拉取了 Nginx 的镜像，并把它跑了起来。

跑这个镜像的时候指定了映射的端口、挂载的数据卷、环境变量等。

跑起来的容器就已经有可用的 Nginx 服务了。

那如果我们要自己制作一个这样的镜像，怎么做呢？

Docker 容器内就是一个独立的系统环境。想想如果在这样一个系统上，要安装 Nginx 服务，怎么做呢？

需要执行一些命令、复制一些文件进来，然后启动服务。

制作镜像自然也要进行这样的过程，不过可以自动化。

只要在 Dockerfile 里声明要做哪些事情，`docker build` 的时候就会根据这个 Dockerfile 来自动化构建出一个镜像来。

比如这样：

`docker-first/Dockerfile`

```dockerfile
FROM node:24-alpine

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

WORKDIR /app

COPY . .

RUN corepack enable \
  && corepack prepare pnpm@12.26.0 --activate \
  && pnpm add -g http-server@14.1.1

EXPOSE 8080

CMD ["http-server", "-p", "8080"]
```

这段 Dockerfile 用一个 Node 基础镜像跑静态文件服务。

这些指令的含义如下：

- `FROM`：基于一个基础镜像来修改。
- `WORKDIR`：指定当前工作目录。
- `COPY`：把容器外的内容复制到容器内。
- `EXPOSE`：声明当前容器要访问的网络端口，比如这里起服务会用到 8080。
- `RUN`：在容器内执行命令。
- `CMD`：容器启动的时候执行的命令。

我们先通过 `FROM` 继承了 Node 基础镜像，里面就有 Node、npm、Corepack 这些命令了。

通过 `WORKDIR` 指定当前目录。

然后通过 `COPY` 把 Dockerfile 同级目录下的内容复制到容器内，这里的 `.` 也就是 `/app` 目录。

之后通过 `RUN` 启用 Corepack，安装 pnpm，再用 pnpm 全局安装 `http-server`。

通过 `EXPOSE` 指定要暴露的端口。

`CMD` 指定容器跑起来之后执行的命令，这里就是执行 `http-server` 把服务跑起来。

把这个文件保存为 `Dockerfile`，然后在同级添加一个 `index.html`：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3bb70bf7afb14bb7af6ca6cdf1b72b29~tplv-k3u1fbpfcp-watermark.image?)

然后通过 `docker build` 就可以根据这个 Dockerfile 来生成镜像。

```bash
docker build -t aaa:ccc .
```

这段命令把当前目录作为构建上下文。

`aaa` 是镜像名，`ccc` 是镜像的标签。

【预期输出】每一步都显示 `DONE`，最后出现 `naming to docker.io/library/aaa:ccc`。如果停在下载基础镜像，先检查网络或 Docker Desktop 的代理。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/78b75cad62c14aa5bde5455b81fe817c~tplv-k3u1fbpfcp-watermark.image?)

`FROM` 是继承一个基础镜像，看输出也可以看出来，前面都是 Node 镜像的内容，会一层层下载下来。

最后才是本地的我们添加的那些。

这时你在 Desktop 的 Images 列表里就可以看到这个镜像了：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/29f516c1f3874802b3822e2b61d071d7~tplv-k3u1fbpfcp-watermark.image?)

然后执行 `docker run` 把这个镜像跑起来。用 Desktop 我们就直接点击 Run 按钮了：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/78eaea612f654aae896f8760a0b860de~tplv-k3u1fbpfcp-watermark.image?)

会让你输入这些内容：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e791bc3f1bbb4dc8bf8698c556618cb7~tplv-k3u1fbpfcp-watermark.image?)

是不是上节用 Nginx 镜像的感觉回来了？这次是我们自己 build 的镜像。

指定容器名、映射的端口、点击 Run：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/91c03c09b625413bbb3afde49c073572~tplv-k3u1fbpfcp-watermark.image?)

然后可以看到容器内的日志，服务启动成功了：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3ab0a16d25054400a07f53ac683d1c30~tplv-k3u1fbpfcp-watermark.image?)

当然，容器内打印的是 8080 端口，但在容器外要用映射的 8888 端口访问。

访问 `http://localhost:8888` 就可以看到我们在 HTML 里写的内容了：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/90d4381f765f4980be3bc24f523fc96d~tplv-k3u1fbpfcp-watermark.image?)

在容器内页打印了一条访问日志：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a2874fd653694bf1a3ca88edf058cce5~tplv-k3u1fbpfcp-watermark.image?)

如果页面打不开，先看两处：

```bash
docker ps --filter name=first-container
docker logs first-container
```

【预期输出】`STATUS` 是 `Up`，日志里有 `Available on`。如果端口被占用，把 `-p 8888:8080` 的宿主机端口换成 8889。

至此，我们写的第一个 Dockerfile 和 build 出的第一个镜像就跑成功了。

我们在 Files 里看看 `/app` 下是啥内容：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a3301630ab724feabdde84a9cc1fcc21~tplv-k3u1fbpfcp-watermark.image?)

双击 `index.html`，可以看到这就是我们 build 镜像的时候 `COPY` 进去的文件。

但是我们想修改静态文件怎么办呢？

进入容器内改太麻烦，不如把这个 `/app` 目录设置为挂载点。

这样改下 Dockerfile：

`docker-first/2.Dockerfile`

```dockerfile
FROM node:24-alpine

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

WORKDIR /app

COPY . .

RUN corepack enable \
  && corepack prepare pnpm@12.26.0 --activate \
  && pnpm add -g http-server@14.1.1

VOLUME ["/app"]

EXPOSE 8080

CMD ["http-server", "-p", "8080"]
```

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/694c7d53c1f64ef4972cb1beda771ba8~tplv-k3u1fbpfcp-watermark.image?)

然后重新 build 出一个镜像来：

```bash
docker build -t aaa:ddd -f 2.Dockerfile .
```

因为现在不是默认的 `Dockerfile` 了，需要用 `-f` 指定 Dockerfile 的文件名。

【预期输出】构建结束，`docker images` 里同时有 `aaa:ccc` 和 `aaa:ddd`。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b16cdc1821fe4f1e8d0f2d3827832c52~tplv-k3u1fbpfcp-watermark.image?)

构建完之后再 run 一下这个新镜像：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cd9d4f456c7c4554a7cedf33a0ee15a7~tplv-k3u1fbpfcp-watermark.image?)

这次我把桌面目录作为数据卷挂载到 `/app` 目录了：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/10602e44e26f4e019c26276ac59947ca~tplv-k3u1fbpfcp-watermark.image?)

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/432ed7adea09434a9055134b95899c5e~tplv-k3u1fbpfcp-watermark.image?)

容器跑起来后可以看到确实挂载上去了，也标识为了 mount：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bd2ca0036d214d5c991da9d67ea08cd8~tplv-k3u1fbpfcp-watermark.image?)

浏览器访问下：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/464690f71f7e46b79b300ba16416a725~tplv-k3u1fbpfcp-watermark.image?)

在 Inspect 这里也可以看到挂载的目录：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f681b0ce058d48e4b9c0e374bdb03d18~tplv-k3u1fbpfcp-watermark.image?)

有人会问，就算不在 Dockerfile 里指定 `VOLUME`，我还是可以 `docker run` 的时候通过 `-v` 挂载数据卷呀。

那我为啥还要指定 `VOLUME`？

在 Dockerfile 里指定 `VOLUME` 之后，如果你 `docker run` 的时候没有带 `-v`，那会放在一个临时的目录里。

比如我直接点击 Run，不设置参数：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/45e670e6bf204940a427ad320fb1b404~tplv-k3u1fbpfcp-watermark.image?)

`docker` 会随机给它生成一个名字。

还会随机生成一个目录作为数据卷挂载上去：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2e5e60a80cab49a595ae9aa7cc083881~tplv-k3u1fbpfcp-watermark.image?)

Inspect 可以看到这时候的路径是一个临时的目录：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/42c87675dbf64458a343c3f349eb736a~tplv-k3u1fbpfcp-watermark.image?)

这样就算你删了容器，数据也可以在这里找回。

设想下，如果你跑了个 MySQL 容器，存了很多数据，但是跑容器的时候没指定数据卷。有一天，你把容器删了，所有数据都没了，可不可怕？

为了避免这种情况，MySQL 的 Dockerfile 里是必须声明 volume 的。这样就算你没通过 `-v` 指定数据卷，将来也可以找回数据。

在镜像详情可以看到 MySQL 的 Dockerfile，确实声明了 `VOLUME`：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1f8305a1fec941b58a29d40fe46ae6c0~tplv-k3u1fbpfcp-watermark.image?)

这样就能保证数据不丢失。

如果构建时提示 `http-server: not found`，先在容器里确认全局 bin 路径：

```bash
docker run --rm --entrypoint sh aaa:ccc -c 'command -v http-server'
```

【预期输出】输出一个以 `/pnpm` 开头的路径。没有输出时，检查 `PNPM_HOME` 和 `PATH` 是否都设置了。

构建失败时先看第一个报错，不要从最后一行 `ERROR` 往回猜。

## 参考链接

- [Dockerfile reference](https://docs.docker.com/reference/dockerfile/)
- [docker build](https://docs.docker.com/reference/cli/docker/buildx/build/)
- [Docker volumes](https://docs.docker.com/engine/storage/volumes/)
- [NuggetsBooklet：你的第一个 Dockerfile](https://github.com/flylea/NuggetsBooklet/blob/master/Nest%20%E9%80%9A%E5%85%B3%E7%A7%98%E7%B1%8D/40.%20%E4%BD%A0%E7%9A%84%E7%AC%AC%E4%B8%80%E4%B8%AA%20Dockerfile.md)

<!-- chapter-nav:start -->
---

← [05.01 镜像、容器、卷与网络的区别](./042-镜像容器卷与网络的区别.md) · [返回教程目录](./README.md) · [05.03 Nest 项目如何编写 Dockerfile](./044-Nest项目如何编写Dockerfile.md) →
<!-- chapter-nav:end -->
