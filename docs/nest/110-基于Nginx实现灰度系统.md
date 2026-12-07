# 10.07 基于 Nginx 实现灰度系统

软件不是一次做到最终版本。

它要一个版本一个版本迭代。

新版本上线前会做验证。

验证过也不保证线上没问题。

所以公司上线新代码，一般先走灰度。

灰度就是把流量分成几份。

一份走新版本，一份走老版本。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第66章-1.png)

新版本先放 5%。

没问题放到 10%。

再放到 50%。

最后全量。

这样出问题时，影响面小。

灰度也能做 AB 实验。

产品想知道哪个方案有效，就把流量分成 A、B 两组。

那灰度怎么做？

很多公司用 Nginx。

Nginx 是反向代理。

用户请求先到它，再由它转给应用服务器。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第66章-2.png)

这一层叫网关层。

请求都从这里过，就能在这里决定走哪个版本。

先准备两个版本的代码。

创建项目：

```bash
npx @nestjs/cli@12.0.15 new gray-demo --package-manager pnpm --skip-tests
cd gray-demo
pnpm add @nestjs/platform-node@^12.6.3
```

`@nestjs/platform-node` 提供 `NodeAdapter`，项目入口要用它启动。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第66章-3.png)

入口用 `NodeAdapter`：

```ts
// src/main.ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(process.env.PORT ?? 3000);
```

`NodeAdapter` 接收 Node 请求，`listen` 的端口由 `PORT` 决定。

返回版本号：

```ts
// src/app.service.ts
import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHello() {
    return {
      version: '1.0',
      message: 'hello',
    };
  }
}
```

这里 `getHello` 返回对象，Nest 会自动序列化成 JSON。

启动：

```bash
pnpm start:dev
```

这里 `start:dev` 监听源码变化，适合本地调试。

访问：

```bash
curl http://localhost:3000
```

【预期输出】`{"version":"1.0","message":"hello"}`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第66章-5.png)

复制一份代码：

确认当前目录是 `gray-demo-v2` 后，再删除依赖目录。

删错了也能恢复：重新执行 `pnpm install`。

```bash
cp -R . ../gray-demo-v2
cd ../gray-demo-v2
rm -rf node_modules
pnpm install
```

这里复制目录后重新安装依赖，两个版本才能独立启动。

改版本号和端口：

```ts
// 片段：src/app.service.ts
getHello() {
  return {
    version: '2.0',
    message: 'hello',
  };
}
```

这里只改返回内容，接口路径不变。

```ts
// 片段：src/main.ts（节选）
await app.listen(3001);
```

这里把端口改成 3001，两个版本才能同时运行。

启动第二个版本：

```bash
pnpm start
```

访问：

```bash
curl http://localhost:3001
```

这里访问 3001，验证第二个版本已经启动。

【预期输出】`{"version":"2.0","message":"hello"}`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第66章-9.png)

现在有两个服务。

3000 是 1.0。

3001 是 2.0。

接下来让 Nginx 分流。

启动 Nginx：

```bash
docker run -d \
  --name gray-nginx \
  -p 82:80 \
  nginx:1.30-alpine
```

这里容器把宿主机 82 映射到容器 80，后面通过 82 访问网关。

【预期输出】`docker ps` 里 `gray-nginx` 状态为 `Up`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第66章-10.png)

访问：

```bash
curl http://localhost:82
```

【预期输出】Nginx 欢迎页。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第66章-12.png)

把配置复制出来：

```bash
docker cp gray-nginx:/etc/nginx/conf.d ~/gray-nginx-config
```

这里复制出来的是 Nginx 默认站点配置，接下来只改这个文件。

【预期输出】本机出现 `~/gray-nginx-config/default.conf`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第66章-13.png)

先配一个固定代理：

```nginx
server {
    listen 80;
    server_name _;

    location ^~ /api {
        rewrite ^/api/?(.*)$ /$1 break;
        proxy_pass http://192.168.1.6:3001;
    }
}
```

`rewrite` 先去掉 `/api` 前缀，`proxy_pass` 再转发到 Nest。

`192.168.1.6` 换成宿主机 IP。

`rewrite` 把 `/api/xxx` 和 `/api` 都改成 Nest 能匹配的路径。

`proxy_pass` 把请求转给 3001。

重建容器，挂载配置：

```bash
docker rm -f gray-nginx
docker run -d \
  --name gray-nginx \
  -p 82:80 \
  -v ~/gray-nginx-config:/etc/nginx/conf.d:ro \
  nginx:1.30-alpine
```

【预期输出】容器启动，`/etc/nginx/conf.d` 显示为挂载目录。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第66章-15.png)

访问：

```bash
curl http://localhost:82/api
```

【预期输出】`{"version":"2.0","message":"hello"}`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第66章-17.png)

请求先到 Nginx，再到 Nest。

现在只是固定代理。

要做灰度，先定义两组上游：

```nginx
upstream api_v1 {
    server 192.168.1.6:3000;
}

upstream api_v2 {
    server 192.168.1.6:3001;
}
```

这里两个 upstream 各指向一个版本，名字会在 `map` 里使用。

再按 cookie 选组：

```nginx
map $cookie_version $api_pool {
    default api_v1;
    "2.0"   api_v2;
}
```

`map` 按 cookie 的 `version` 值选 upstream，默认走 1.0。

完整配置放在 `default.conf`：

```nginx
# ~/gray-nginx-config/default.conf
map $cookie_version $api_pool {
    default api_v1;
    "2.0"   api_v2;
}

upstream api_v1 {
    server 192.168.1.6:3000;
}

upstream api_v2 {
    server 192.168.1.6:3001;
}

server {
    listen 80;
    server_name _;

    location ^~ /api {
        rewrite ^/api/?(.*)$ /$1 break;
        proxy_pass http://$api_pool;
    }
}
```

这段只写 `map`、`upstream` 和 `server`。

文件挂到 `/etc/nginx/conf.d` 后，主配置会把它 include 到 `http` 块里。

再写一层 `http`，会变成 `http` 套 `http`，Nginx 会报错。

`map` 比在 `location` 里写 `if` 稳定。

Nginx 官方也建议少用 `if`。

这里用 cookie，不额外解析参数。

先检查配置：

```bash
docker exec gray-nginx nginx -t
```

【预期输出】`configuration file /etc/nginx/nginx.conf test is successful`。

再 reload：

```bash
docker exec gray-nginx nginx -s reload
```

【预期输出】没有输出。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第66章-19.png)

不带 cookie 访问：

```bash
curl http://localhost:82/api
```

【预期输出】`{"version":"1.0","message":"hello"}`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第66章-20.png)

带上 `version=2.0`：

```bash
curl -H 'Cookie: version=2.0' http://localhost:82/api
```

【预期输出】`{"version":"2.0","message":"hello"}`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第66章-22.png)

这样流量就分开了。

还有一个问题。

cookie 谁写？

公司里一般有灰度配置系统。

它按比例给第一次访问的用户写 cookie。

这叫流量染色。

可以用 Nest 写一个入口：

```ts
// src/app.controller.ts
import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'node:http';

@Controller()
export class AppController {
  @Get('gray')
  gray(@Res({ passthrough: true }) res: Response) {
    const version = Math.random() < 0.2 ? '2.0' : '1.0';
    res.setHeader('Set-Cookie', `version=${version}; Path=/; Max-Age=86400`);
    return { version };
  }
}
```

这里用随机数决定 cookie，第一次请求后浏览器会固定到同一个版本。

访问一次后，浏览器会带上 cookie。

后面所有请求都走同一个版本。

20% 的用户进 2.0。

80% 的用户留在 1.0。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第66章-26.png)

完整链路：

1. 用户第一次请求。
2. 灰度入口按比例返回 `Set-Cookie`。
3. Nginx 读取 cookie。
4. `map` 选出 upstream。
5. 请求进对应版本。

后端按 cookie 选服务。

前端也可以读同一个 cookie，决定展示哪套 UI。

两边的版本判断要一致。

常见失败：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 所有人都在 1.0 | cookie 没带上 | 看浏览器 Application 面板 |
| 刷新后版本乱跳 | 按请求随机，没有固定 | 用 cookie 固定用户 |
| 2.0 请求 404 | `rewrite` 路径写错 | 看 Nest 实际收到的 URI |
| 502 | Nginx 连不到宿主机端口 | 确认监听 `0.0.0.0`，IP 正确 |
| 改了配置不生效 | 没挂载，或没 reload | `nginx -T` 看合并结果 |
| `map` 不认 | 放错层级 | `map` 必须在 `http` 层 |
| 灰度用户数据错乱 | 两版数据库结构不兼容 | 先做兼容迁移，再放量 |

灰度只控流量。

数据库迁移、缓存格式、消息格式还要单独保证兼容。

放量前先让老代码能读新数据。

## 参考链接

- [Nginx map](https://nginx.org/en/docs/http/ngx_http_map_module.html)
- [Nginx upstream](https://nginx.org/en/docs/http/ngx_http_upstream_module.html)
- [Nginx rewrite](https://nginx.org/en/docs/http/ngx_http_rewrite_module.html)

<!-- chapter-nav:start -->
---

← [10.06 Nginx 的两个核心用法](./109-Nginx的两个核心用法.md) · [返回教程目录](./README.md) · [10.08 可直接使用的 Nginx 配置](./111-可直接使用的Nginx配置.md) →
<!-- chapter-nav:end -->
