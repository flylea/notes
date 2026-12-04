# 让第二次构建变快

第六章那个镜像只有几十行代码，构建几秒。真实项目有几百个依赖，第一次构建几分钟，改一行代码再构建，又是几分钟。

慢在重复劳动：每次构建都重新装一遍依赖。Docker 本来能省掉这一步，前提是命令的顺序写对。

## 先量一次

用第六章的 Dockerfile 改一版，加上依赖：

```dockerfile
FROM node:22-slim
WORKDIR /app
COPY . .
RUN npm ci --omit=dev
CMD ["node", "server.js"]
```

构建一次，记下时间：

```bash
time docker build -t myapp:0.2 .
```

再改一行 `server.js`，构建一次，再记时间。

> **判读** 两次耗时差不多，都在重新装依赖。`docker build` 的输出里每一行末尾写着 `DONE 3.2s` 这样的耗时，`RUN npm ci` 那行每次都不是 `CACHED`。

目标是第二次构建时，`npm ci` 那行显示 `CACHED`。

## 缓存怎么判定

构建时，每条指令都会算一个指纹：父层内容、指令文本、这条指令用到的文件内容。指纹和上次一样，就直接复用上次的结果，输出 `CACHED`。

不一样，就重新执行这条指令，并且它后面的所有指令全部重来。

![构建缓存的判定方式](assets/07-1-build-cache.svg)

> **图 07-1** 父层、指令文本、输入文件都没变才复用；一变，这一层和后面全部重建。

关键在最后一句：缓存是链式的，前面断了，后面全断。

第六章那份 Dockerfile 里，`COPY . .` 把代码、配置、依赖清单一起拷进去。改一行代码，`COPY` 的指纹变了，`RUN npm ci` 跟着失效。

## 把变化慢的挪到前面

修法是把“很少变的东西”放前面，“经常变的东西”放后面：

```dockerfile
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
CMD ["node", "server.js"]
```

依赖清单单独拷一次，先装依赖，再拷代码。

改代码时，`package.json` 没变，`COPY package*.json` 命中缓存，`RUN npm ci` 也命中，只有最后的 `COPY . .` 重建。几秒钟就完。

改依赖时，`package.json` 变了，`npm ci` 才会重跑。这符合预期：依赖变了，本来就该重装。

> **判读** 第二次构建的输出里，`RUN npm ci` 那行结尾是 `CACHED`。整体耗时比第一次少一大截，差距取决于依赖有多少。

把构建想成备菜：耐放的先切，现炒的最后下锅。类比的边界在于，菜会坏，缓存不会坏，但会失效；只要有一环的输入变了，这一环和它后面全部作废。

## 上下文越小越快

构建开始前，Docker 要把上下文打包发给构建器。目录里有 `node_modules`、`.git`、日志，打包就慢，传输也慢。

用 `.dockerignore` 排除：

```text
node_modules
.git
*.log
.env
coverage
```

量一下上下文大小，前后对比：

```bash
du -sh .
```

> **判读** 加 `.dockerignore` 之前，几百 MB；加上之后，通常降到几 MB。构建开头那句 `Sending build context to Docker daemon` 后面的数字会明显变小。

`.dockerignore` 只影响发送给构建器的内容，不影响磁盘上的文件。

## 还有两种更快的办法

第一种，构建时挂一个包缓存目录，让 npm 的下载内容留在构建机本地：

```dockerfile
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev
```

这个目录不进入镜像，只在构建期间可用，下次构建继续用。适合依赖多、下载慢的项目。

第二种，把 `COPY` 和 `RUN` 合并，减少层数：

```dockerfile
RUN apt-get update && apt-get install -y curl && rm -rf /var/lib/apt/lists/*
```

清理必须和安装写在同一条 `RUN` 里。分两条写，删除动作只会让后一层少几个文件，前一层的文件还在。

## 验收题

**1.** 第二次构建时，`COPY . .` 显示 `CACHED`，正常吗？

<details>
<summary>答案</summary>

正常，前提是上下文里没有任何文件变化。`COPY` 的指纹由被拷贝文件的内容算出，内容全一样就命中缓存。

改一个文件，这行就会重建，并且它后面的 `CMD` 也会跟着重建。`CMD` 重建不花时间，真正花时间的是 `RUN`。
</details>

**2.** 为什么不能在 `RUN apt-get install` 之后单独写一条 `RUN rm -rf /var/lib/apt/lists/*`？

<details>
<summary>答案</summary>

层是叠加的。安装那一层已经把文件写进去了，后面那层删除，只是在上层记了一笔“这些文件看不见”，下层的体积一点没少。

要在同一条 `RUN` 里用 `&&` 连起来，安装和清理发生在同一层，体积才真的降下来。
</details>
