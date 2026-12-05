# 第 23 章 systemd 服务

在终端里启动 Node 服务，SSH 一断，进程就没了；服务器重启，它也不会自己回来。要让程序长期运行，就要把它交给 systemd。

systemd 是 Ubuntu 的 PID 1，负责启动系统、管理服务、收集日志。你写一个 unit 文件，告诉它：用哪个用户、在哪个目录、执行什么命令、退出后要不要重试。

`systemctl start` 让 PID 1 读取 unit 并执行 `ExecStart`，进程退出后由 `Restart` 决定是否重试。systemd 托管的是进程，不是脚本。

## 23.1 一个 unit 由三部分组成

最小的 service unit 有三段：`[Unit]` 描述服务和依赖，`[Service]` 定义怎么运行，`[Install]` 决定开机时挂到哪个 target。

假设应用放在 `/opt/notes-demo/current`，入口是 `server.js`，用 `deploy` 用户运行：

```ini
# /etc/systemd/system/notes-demo.service
[Unit]
Description=notes-demo API
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=deploy
Group=deploy
WorkingDirectory=/opt/notes-demo/current
Environment=NODE_ENV=production
Environment=PORT=3000
ExecStart=/usr/bin/node /opt/notes-demo/current/server.js
Restart=on-failure
RestartSec=2s
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

`After` 只表示启动顺序，不保证网络真的可用，所以还要 `Wants=network-online.target`。`User` 和 `Group` 决定权限，`WorkingDirectory` 决定相对路径从哪里算，`Environment` 提供变量。

`ExecStart` 写绝对路径，因为 systemd 不读 `deploy` 用户的 `.bashrc`，也不会加载 nvm。这里只写 `node`，服务可能找到另一个版本，甚至完全找不到。

`Restart=on-failure` 让异常退出后重试，`RestartSec=2s` 控制间隔。它不能修复代码错误或端口冲突，只会让同一个错误反复出现。看到服务不断重启，先停掉它，再看日志。

## 23.2 加载、启动和开机自启

写好 unit 后，先让 systemd 重新读取：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now notes-demo
systemctl status notes-demo --no-pager
curl -fsS http://127.0.0.1:3000/healthz
```

`daemon-reload` 重新读取 unit 文件，`enable --now` 同时设置开机自启和立即启动。`status` 看当前状态，`curl` 从本机验证端口真的能响应。

改了 unit 必须 `daemon-reload`，只改应用代码通常只要 `restart`：

| 改了什么 | 要做什么 |
|---|---|
| unit 文件、drop-in、`EnvironmentFile` | `daemon-reload`，再 `restart` |
| 应用代码、静态资源 | `restart` |
| 只改 Nginx 配置 | `nginx -t`，再 `reload` |

查看最终生效的配置：

```bash
systemctl cat notes-demo
systemctl show notes-demo -p MainPID -p ExecStart -p Environment
```

`systemctl cat` 会把主 unit 和 drop-in 合并后显示。多个配置文件同时存在时，以这里看到的最终结果为准，不要只看你编辑的那一个文件。`MainPID` 是主进程号，后面查 `/proc`、`ss` 和 `journalctl` 都会用到。

## 23.3 用 drop-in 覆盖配置

软件包自带的 unit 不要直接改。升级时文件会被覆盖，你的修改就丢了。正确做法是写一个 drop-in：

```bash
sudo systemctl edit notes-demo
```

这条命令会打开 `/etc/systemd/system/notes-demo.service.d/override.conf`。写入要覆盖的键：

```ini
[Service]
Environment=NODE_ENV=production
Environment=PORT=3000
```

保存后执行 `systemctl daemon-reload` 和 `systemctl restart notes-demo`。drop-in 只写要覆盖的键，其他内容仍来自原 unit。

同一个键在多个地方出现时，后面的值覆盖前面的值。拿不准时用 `systemctl cat` 看合并结果，不要猜。

## 23.4 日志从哪里看

systemd 把服务的标准输出和标准错误收进 journal：

```bash
journalctl -u notes-demo -n 50 --no-pager
journalctl -u notes-demo --since '10 minutes ago' --no-pager
journalctl -u notes-demo -f
```

第一条看最近 50 行，第二条按时间过滤，第三条持续跟随。`--no-pager` 让输出直接结束，不会停在 `less` 里。

应用如果把日志写进自己的文件，journal 里可能只有启动和退出信息。这时要去看应用配置的日志路径，不要只盯 journal。

## 23.5 服务反复重启时先停住

`Restart=on-failure` 遇到持续失败，会形成重启循环。先停止循环，再保留现场：

```bash
sudo systemctl stop notes-demo
systemctl status notes-demo --no-pager
journalctl -u notes-demo --since '30 minutes ago' --no-pager > /tmp/notes-demo.log
```

第一条停止服务，第二条看最后的退出状态，第三条把最近 30 分钟日志导出到 `/tmp`。确认不需要后再删除临时文件。

如果 `status` 里是 `203/EXEC`，先查 `ExecStart` 路径和文件权限；如果是 `200/CHDIR`，先查 `WorkingDirectory` 是否存在。下一章会把这些退出码逐个拆开。

上一章：[第 22 章 进程与信号](22-进程与信号.md) · 下一章：[第 24 章 服务起不来怎么查](24-服务起不来怎么查.md)
