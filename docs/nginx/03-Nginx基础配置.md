# 第 3 章 Nginx 基础配置

> 先让 Nginx 告诉你配置有没有问题：
>
> ```bash
> nginx -t -c /tmp/nginx-lab/conf/nginx.conf
> ```
>
> 看到 `syntax is ok` 和 `test is successful` 只代表能加载，不代表请求会落到你想要的 `location`。本章要把“配置结构”和“请求匹配”分开看。

## 3.1 本章目标

1. 看懂 `main → events/http → server → location` 的层级。
2. 能解释 `root`、`location`、`try_files` 如何共同决定一个文件路径。
3. 能安全地修改配置、检查、reload，并从错误日志定位失败。

## 3.2 配置文件的层级

一个最小配置：

```nginx
worker_processes 1;

events {
    worker_connections 256;
}

http {
    include /opt/homebrew/etc/nginx/mime.types;
    default_type application/octet-stream;

    server {
        listen 8080;
        server_name localhost;
        root /tmp/nginx-lab/site;

        location / {
            try_files $uri $uri/ =404;
        }
    }
}
```

![图 3-1 Nginx 配置的层级](assets/ch03/ch03-config-tree.svg)

图 3-1 Nginx 配置的层级。结论：`http` 管全局 HTTP 行为，`server` 管一个监听地址和域名，`location` 管路径。

每一层都有自己的上下文。`worker_processes` 只能放在 main；`server` 必须放在 `http`；`location` 必须放在 `server` 或另一个 `location` 里。把指令放错层级，`nginx -t` 会直接报 `directive is not allowed here`。

## 3.3 指令、参数和继承

Nginx 配置的常见形式是：

```nginx
指令名 参数;
```

例如：

```nginx
listen 8080;
server_name localhost;
root /tmp/nginx-lab/site;
```

有些指令会从外层继承到内层，有些不会。最稳妥的判断方式是查官方文档的 Context 一栏，再用 `nginx -T` 看最终展开的配置：

```bash
nginx -T -c /tmp/nginx-lab/conf/nginx.conf
```

`-T` 会把 `include` 的文件一起打印出来，适合确认“我改的文件到底有没有被加载”。

## 3.4 location 怎么选

同一个请求可能匹配多个 `location`。优先级的实用记忆：

1. `location = /path`：精确匹配，命中就停。
2. `location ^~ /prefix/`：前缀匹配，命中后不再看正则。
3. `location ~ regex` / `~* regex`：正则匹配，按出现顺序。
4. `location /prefix/`：普通前缀，取最长匹配。

![图 3-2 请求路径的匹配顺序](assets/ch03/ch03-request-match.svg)

图 3-2 请求路径的匹配顺序。结论：能用精确匹配和普通前缀解决时，不要用一堆正则；正则越多，排错越难。

例如：

```nginx
location = /healthz {
    return 200 "ok\n";
}

location ^~ /static/ {
    root /srv/www;
}

location ~* \.(css|js|png)$ {
    expires 7d;
}
```

`/healthz` 会命中精确匹配；`/static/app.js` 会先命中 `^~`，不会再被后面的正则改写。

## 3.5 root、alias 与 try_files

`root` 把完整 URI 拼到目录后面：

```nginx
root /srv/www/site;
# /assets/app.css -> /srv/www/site/assets/app.css
```

`alias` 用目录替换 location 前缀：

```nginx
location /static/ {
    alias /srv/www/site/assets/;
}
# /static/app.css -> /srv/www/site/assets/app.css
```

`try_files` 按顺序尝试：

```nginx
location / {
    try_files $uri $uri/ =404;
}
```

这行的顺序是“先找文件，再找目录，最后返回 404”。SPA 需要显式回退：

```nginx
try_files $uri $uri/ /index.html;
```

## 3.6 reload 到底做了什么

![图 3-3 reload 时新旧 worker 的交替](assets/ch03/ch03-reload.svg)

图 3-3 reload 时新旧 worker 的交替。结论：reload 让新 worker 读取新配置，旧 worker 处理完现有连接后退出；它不是把进程杀死重来。

修改配置后的固定动作：

```bash
sudo nginx -t
sudo systemctl reload nginx
sudo systemctl status nginx --no-pager
```

`nginx -t` 失败时不要 reload。reload 只适用于配置变化；换二进制、换监听端口或加载新动态模块时，通常需要 restart。

## 3.7 卡住了

**现象 1：`nginx: [emerg] unknown directive`。**

先看指令拼写和上下文。常见是把 `proxy_pass` 放到了 `http` 外层，或把 `worker_connections` 放到了 `server`。

**现象 2：配置检查通过，页面还是旧内容。**

```bash
nginx -T | grep -n 'root\|server_name\|location'
```

确认实际加载的是哪个文件，再检查浏览器缓存和 `curl -H 'Cache-Control: no-cache'`。

**现象 3：`root` 写对了仍然 403。**

Nginx worker 用户需要对目录有执行权限，对文件有读权限。用 `namei -l /path/to/file` 看每一级目录权限。

## 3.8 自测

1. `http`、`server`、`location` 分别管什么？
2. `root` 和 `alias` 的路径拼接差别是什么？
3. `try_files $uri $uri/ /index.html` 的三个参数分别尝试什么？
4. 为什么不能只看 `nginx -t` 就认为请求会正确？
5. reload 和 restart 的适用场景有什么不同？

<details>
<summary>参考答案</summary>

1. `http` 管 HTTP 全局，`server` 管监听地址/域名，`location` 管 URI 路径。
2. `root` 拼完整 URI，`alias` 替换 location 前缀。
3. 同名文件、同名目录、SPA 的 `index.html` 回退。
4. `-t` 只检查语法和文件可加载，不验证匹配结果、权限、上游和缓存。
5. reload 适合配置变更；restart 适合二进制、端口、模块等需要重新初始化的情况。

</details>

## 3.9 官方文档

- [核心模块](https://nginx.org/en/docs/ngx_core_module.html)
- [HTTP 核心模块](https://nginx.org/en/docs/http/ngx_http_core_module.html)
- [Nginx 配置入门](https://docs.nginx.com/nginx/admin-guide/basic-functionality/managing-configuration-files/)

