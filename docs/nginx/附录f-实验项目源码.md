# 附录 F 实验项目 nginx-lab 源码

这套笔记只保留 Markdown 与配图，实验项目不再作为散落文件放在仓库里。按照本附录在 `/tmp/nginx-lab` 建一次目录，后面的章节和实验都复用它。

## F.1 目录

```text
/tmp/nginx-lab/
├── api/
│   └── server.mjs
├── conf/
│   └── nginx.conf
└── site/
    ├── index.html
    └── assets/
        └── app.css
```

```bash
mkdir -p /tmp/nginx-lab/{api,conf,site/assets}
```

## F.2 api/server.mjs

```js
import http from "node:http";

const port = Number(process.env.PORT || 3000);
const name = process.env.INSTANCE_NAME || `api-${port}`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (url.pathname === "/healthz") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true, instance: name }));
    return;
  }

  if (url.pathname === "/api/hello") {
    const delay = Number(url.searchParams.get("delay") || 0);
    setTimeout(() => {
      res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({
        message: "hello from node",
        instance: name,
        clientIp: req.headers["x-real-ip"] || req.socket.remoteAddress,
        forwardedProto: req.headers["x-forwarded-proto"] || "http",
      }));
    }, delay);
    return;
  }

  res.writeHead(404, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ error: "not found" }));
});

server.listen(port, "127.0.0.1", () => {
  console.log(`${name} listening on http://127.0.0.1:${port}`);
});
```

## F.3 conf/nginx.conf

Linux 上用 `/etc/nginx/mime.types`；macOS Homebrew 改成 `/opt/homebrew/etc/nginx/mime.types`。

```nginx
worker_processes 1;
pid /tmp/nginx-lab.pid;
error_log /tmp/nginx-lab-error.log warn;

events {
    worker_connections 256;
}

http {
    include /etc/nginx/mime.types;
    default_type application/octet-stream;

    log_format lab '$remote_addr "$request" $status $body_bytes_sent '
                   'rt=$request_time urt=$upstream_response_time';
    access_log /tmp/nginx-lab-access.log lab;

    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;
    gzip_min_length 256;

    upstream notes_api {
        server 127.0.0.1:3000 max_fails=1 fail_timeout=3s;
        server 127.0.0.1:3001 max_fails=1 fail_timeout=3s;
    }

    server {
        listen 8080;
        server_name localhost;

        root /tmp/nginx-lab/site;
        index index.html;

        location / {
            try_files $uri $uri/ =404;
        }

        location /api/ {
            proxy_pass http://notes_api;
            proxy_http_version 1.1;
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
            proxy_connect_timeout 2s;
            proxy_read_timeout 5s;
        }

        location = /healthz {
            proxy_pass http://notes_api/healthz;
            proxy_set_header Host $host;
        }
    }
}
```

## F.4 site/index.html

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>nginx-lab</title>
    <link rel="stylesheet" href="/assets/app.css">
  </head>
  <body>
    <main>
      <p class="eyebrow">NGINX LAB</p>
      <h1>静态页已经由 Nginx 返回</h1>
      <p>打开接口验证反向代理：<a href="/api/hello">/api/hello</a></p>
      <p id="result">等待请求……</p>
    </main>
    <script>
      fetch("/api/hello")
        .then((response) => response.json())
        .then((data) => {
          document.querySelector("#result").textContent =
            `API 回应：${data.message}，实例：${data.instance}`;
        })
        .catch((error) => {
          document.querySelector("#result").textContent = `请求失败：${error}`;
        });
    </script>
  </body>
</html>
```

## F.5 site/assets/app.css

```css
:root {
  color: #10233f;
  background: #eef5ff;
  font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
}

body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
}

main {
  width: min(680px, calc(100% - 40px));
  padding: 48px;
  border: 1px solid #c7d8ee;
  border-radius: 20px;
  background: #fff;
  box-shadow: 0 18px 60px rgba(16, 35, 63, 0.1);
}

.eyebrow {
  margin: 0;
  color: #2563eb;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.18em;
}

h1 {
  margin: 12px 0 20px;
  font-size: clamp(28px, 5vw, 46px);
  line-height: 1.15;
}

p, a {
  font-size: 17px;
  line-height: 1.7;
}

#result {
  padding: 14px 16px;
  border-radius: 10px;
  background: #f1f7ff;
  color: #31527d;
}
```

## F.6 启动与停止

先启动两个 Node 实例，再启动 Nginx：

```bash
cd /tmp/nginx-lab
PORT=3000 INSTANCE_NAME=api-a node api/server.mjs &
PORT=3001 INSTANCE_NAME=api-b node api/server.mjs &
nginx -t -c /tmp/nginx-lab/conf/nginx.conf
nginx -c /tmp/nginx-lab/conf/nginx.conf
curl -I http://127.0.0.1:8080/
curl -s http://127.0.0.1:8080/api/hello
```

停止：

```bash
nginx -s quit -c /tmp/nginx-lab/conf/nginx.conf
kill %1 %2
```

如果 `nginx -t` 报 `unknown directive`，先确认配置里没有把 `root` 或 `proxy_pass` 放到 `server` 之外；如果报 `open() ... failed`，先确认 `/tmp/nginx-lab/site/index.html` 存在。
