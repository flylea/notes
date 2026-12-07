# 10.06 Nginx 的两个核心用法

Nginx 常做两件事。

托管静态资源。

给动态资源做反向代理。

Docker 里可以跑 Nginx。

先用官方镜像跑一个：

```bash
docker run -d \
  --name nginx1 \
  -p 81:80 \
  nginx:1.30-alpine
```

【预期输出】`docker ps` 里 `nginx1` 状态为 `Up`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-1.png)

浏览器访问 `http://localhost:81`。

【预期输出】看到 Nginx 欢迎页。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-2.png)

这个页面来自容器。

静态文件在 `/usr/share/nginx/html`。

先把整个目录复制出来：

```bash
docker cp nginx1:/usr/share/nginx/html ~/nginx-html
```

这里这条命令把容器里的静态目录复制到宿主机，方便修改。

【预期输出】本机出现 `~/nginx-html` 目录。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-5.png)

`docker cp` 用来在宿主机和容器之间复制文件。

在这个目录里加两个页面：

```bash
echo aaa > ~/nginx-html/aaa.html
echo bbb > ~/nginx-html/bbb.html
```

这里两个页面会作为静态文件，由 Nginx 直接返回。

再把目录复制回容器：

```bash
docker cp ~/nginx-html nginx1:/usr/share/nginx/html
```

这里目标目录已经存在时，`docker cp` 会把源目录放进目标目录里面。

目标目录已存在时，`docker cp` 会把源目录放进目标目录里面。

结果会变成 `/usr/share/nginx/html/nginx-html`。

先删掉旧目录，再复制：

确认容器名是 `nginx1` 后，再删除容器内的目录。

镜像还在，重建容器就能恢复默认文件。

```bash
docker exec nginx1 rm -rf /usr/share/nginx/html
docker cp ~/nginx-html nginx1:/usr/share/nginx/html
```

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-10.png)

访问：

```bash
curl http://localhost:81/aaa.html
```

【预期输出】`aaa`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-11.png)

为什么放到这个目录就能访问？

看主配置：

```bash
docker cp nginx1:/etc/nginx/nginx.conf ~/nginx-html
```

打开 `~/nginx-html/nginx.conf`。

里面有一行：

```nginx
include /etc/nginx/conf.d/*.conf;
```

这里 `include` 把 `conf.d` 下的站点配置读进主配置。

主配置管全局。

具体站点的路由放在 `conf.d`。

把子配置复制出来：

```bash
docker cp nginx1:/etc/nginx/conf.d ~/nginx-html
```

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-14.png)

`server` 表示一个虚拟主机。

一台 Nginx 可以服务多个域名和端口。

`location` 管路径。

默认配置里：

```nginx
location / {
    root /usr/share/nginx/html;
    index index.html;
}
```

`/aaa.html` 会去 `/usr/share/nginx/html/aaa.html` 找文件。

`location` 有四种常见写法。

先准备一份配置：

```nginx
# ~/nginx-html/conf.d/default.conf
server {
    listen 80;
    server_name _;

    location = /111/ {
        default_type text/plain;
        return 200 "111 success";
    }

    location /222 {
        default_type text/plain;
        return 200 $uri;
    }

    location ~ ^/333/bbb.*\.html$ {
        default_type text/plain;
        return 200 $uri;
    }

    location ~* ^/444/AAA.*\.html$ {
        default_type text/plain;
        return 200 $uri;
    }
}
```

这里 `server` 是站点外壳，`location` 按 URI 选择处理规则。

`conf.d` 里的文件由主配置 include，所以这里只写 `server`，不要再套 `http`。

复制进去：

```bash
docker cp ~/nginx-html/conf.d/default.conf \
  nginx1:/etc/nginx/conf.d/default.conf
docker exec nginx1 nginx -s reload
```

这里 `reload` 让新配置生效，不会中断已有连接。

【预期输出】没有输出；配置有误时会打印错误。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-17.png)

第一条是精确匹配。

只有 `/111/` 能中：

```bash
curl http://localhost:81/111/
```

【预期输出】`111 success`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-18.png)

`/111/abc` 就不中。

第二条是普通前缀匹配。

`/222` 开头的路径都能中：

```bash
curl http://localhost:81/222/abc
```

【预期输出】`/222/abc`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-20.png)

`$uri` 是当前请求路径。

第三条是正则匹配：

```nginx
location ~ ^/333/bbb.*\.html$ {
```

`~` 表示正则匹配，并且区分大小写。

`~` 区分大小写。

```bash
curl http://localhost:81/333/bbb-demo.html
```

【预期输出】`/333/bbb-demo.html`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-21.png)

换成大写就匹配不到：

```bash
curl -i http://localhost:81/333/BBB-demo.html
```

【预期输出】`404 Not Found`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-23.png)

`~*` 不区分大小写：

```nginx
location ~* ^/444/AAA.*\.html$ {
```

这里 `~*` 也是正则匹配，但不区分大小写。

```bash
curl http://localhost:81/444/aaa-demo.html
```

【预期输出】`/444/aaa-demo.html`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-25.png)

还有高优先级前缀 `^~`：

```nginx
server {
    listen 80;
    server_name _;

    location ~ ^/444 {
        default_type text/plain;
        return 200 "regex";
    }

    location ^~ /444 {
        default_type text/plain;
        return 200 "high";
    }
}
```

`^~` 命中后跳过正则，所以 `/444` 返回 `high`。

【预期输出】访问 `/444` 返回 `high`。

优先级是：

```text
= > ^~ > ~ / ~* > 普通前缀
```

这个顺序来自 Nginx `location` 文档，见文末链接。

前面用 `return` 返回字符串。

返回文件用 `alias`：

```nginx
location /222 {
    alias /usr/share/nginx/html;
}

location ~ ^/333/bbb.*\.html$ {
    alias /usr/share/nginx/html/bbb.html;
}
```

`root` 和 `alias` 只差路径拼接。

```nginx
location /222 {
    root /dddd;
}
```

请求 `/222/xxx/yyy.html`，会找 `/dddd/222/xxx/yyy.html`。

```nginx
location /222 {
    alias /dddd;
}
```

这里 `root` 保留匹配到的前缀，`alias` 会把前缀替换掉。

请求同样路径，会找 `/dddd/xxx/yyy.html`。

`root` 保留匹配到的前缀。

`alias` 去掉匹配到的前缀。

这就是第一个核心用法：静态文件托管。

主配置在 `/etc/nginx/nginx.conf`。

子配置在 `/etc/nginx/conf.d`。

默认静态目录是 `/usr/share/nginx/html`。

第二个核心用法是反向代理。

先分清正向和反向。

代理用户请求，方向一致，是正向代理。

代理服务器处理请求，方向相反，是反向代理。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-31.png)

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-32.png)

创建一个 Nest 服务：

```bash
npx @nestjs/cli@12.0.15 new nest-app --package-manager pnpm --skip-tests
cd nest-app
pnpm add @nestjs/platform-node@^12.6.3
```

`@nestjs/platform-node` 提供 `NodeAdapter`，入口文件要用它创建应用。

入口文件：

```ts
// src/main.ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.setGlobalPrefix('api');
await app.listen(process.env.PORT ?? 3000);
```

`NodeAdapter` 负责接收 Node 请求，`setGlobalPrefix('api')` 给路由加前缀。

启动：

```bash
pnpm start:dev
```

【预期输出】`Nest application successfully started`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-35.png)

访问：

```bash
curl http://localhost:3000/api
```

【预期输出】`Hello World!`。

给 Nginx 加一条反向代理：

```nginx
location ^~ /api {
    proxy_pass http://192.168.1.6:3000;
}
```

这里 `proxy_pass` 把 `/api` 开头的请求转给宿主机上的 Nest。

把 `192.168.1.6` 换成宿主机 IP。

复制并 reload：

```bash
docker cp ~/nginx-html/conf.d/default.conf \
  nginx1:/etc/nginx/conf.d/default.conf
docker exec nginx1 nginx -s reload
```

访问：

```bash
curl http://localhost:81/api
```

【预期输出】`Hello World!`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-38.png)

请求先到 Nginx，再到 Nest。

多这一层能做什么？

能改请求头：

```nginx
location ^~ /api {
    proxy_set_header X-Gateway nginx;
    proxy_pass http://192.168.1.6:3000;
}
```

这里 `proxy_set_header` 在转发前加一个请求头。

在 Nest 里读：

```ts
import { Controller, Get, Headers } from '@nestjs/common';

@Controller()
export class AppController {
  @Get()
  index(@Headers('x-gateway') gateway?: string) {
    return {
      gateway: gateway ?? null,
      port: process.env.PORT ?? '3000',
    };
  }
}
```

`@Headers` 读取 `x-gateway`，返回值里带上端口，方便观察请求落到哪台。

重新构建并启动：

```bash
pnpm build
pnpm start:prod
```

直接访问 Nest：

```bash
curl http://localhost:3000/api
```

【预期输出】`{"gateway":null,"port":"3000"}`。

通过 Nginx 访问：

```bash
curl http://localhost:81/api
```

【预期输出】`{"gateway":"nginx","port":"3000"}`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-40.png)

反向代理可以透明地改请求和响应。

还能做负载均衡。

再启动两个 Nest 实例：

```bash
PORT=3001 pnpm start
PORT=3002 pnpm start
```

这里两个实例共用同一份代码，只靠 `PORT` 区分。

【预期输出】两个终端分别打印监听 `3001`、`3002`。

配置 upstream：

```nginx
upstream nest_server {
    server 192.168.1.6:3001;
    server 192.168.1.6:3002;
}

server {
    listen 80;
    server_name _;

    location ^~ /api {
        proxy_pass http://nest_server;
    }
}
```

这里 `upstream` 里的 server 是后端实例，`proxy_pass` 指向组名。

刷新 `http://localhost:81/api` 多次。

【预期输出】`port` 会在 `3001` 和 `3002` 之间轮换。

```json
{"gateway":null,"port":"3001"}
{"gateway":null,"port":"3002"}
```

这里两次响应分别来自 3001 和 3002，说明轮询生效。

默认策略是轮询。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-45.png)

四种常见策略：

| 策略 | 写法 | 用途 |
| --- | --- | --- |
| 轮询 | 默认 | 每台依次分 |
| 权重 | `weight=2` | 性能不同按比例分 |
| IP 哈希 | `ip_hash` | 同一访客固定一台 |
| 响应时间 | `fair` | 需要额外模块 |

加权重：

```nginx
upstream nest_server {
    server 192.168.1.6:3001 weight=2;
    server 192.168.1.6:3002;
}
```

【预期输出】大约每 3 次请求，2 次到 3001，1 次到 3002。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-47.png)

按 IP 固定：

```nginx
upstream nest_server {
    ip_hash;
    server 192.168.1.6:3001;
    server 192.168.1.6:3002;
}
```

【预期输出】同一台机器连续访问，总是落到同一个实例。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第65章-49.png)

负载均衡能解决多实例分发。

会话共享、缓存、数据库连接池仍要单独处理。

常见失败：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 修改配置没变化 | 没复制进容器，或没 reload | `docker exec nginx1 nginx -T` |
| `location` 不生效 | 优先级判断错 | 按 `= > ^~ > 正则 > 前缀` 排 |
| 静态文件 404 | `root`、`alias` 拼接错 | 看实际查找路径 |
| `/api` 502 | Nginx 容器连不到宿主机 | 用宿主机 IP，确认端口监听 `0.0.0.0` |
| header 丢了 | `proxy_set_header` 写在错误层级 | 放进对应 `location` |
| 上传 413 | `client_max_body_size` 太小 | 按业务调大 |
| 灰度或负载不均 | `ip_hash` 受代理层 IP 影响 | 看真实客户端 IP 链 |

静态托管和反向代理掌握后，Nginx 的大半日常用法就够了。

下一节用这层代理做灰度发布。

## 参考链接

- [Nginx location](https://nginx.org/en/docs/http/ngx_http_core_module.html#location)
- [Nginx proxy_pass](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_pass)
- [Nginx upstream](https://nginx.org/en/docs/http/ngx_http_upstream_module.html)

<!-- chapter-nav:start -->
---

← [10.05 搭建私有 Docker 镜像仓库](./108-搭建私有Docker镜像仓库.md) · [返回教程目录](./README.md) · [10.07 基于 Nginx 实现灰度系统](./110-基于Nginx实现灰度系统.md) →
<!-- chapter-nav:end -->
