# 第 17 章 systemd 服务与定时任务

## 17.1 监控与限制进程资源

### 17.1.1 监控进程

除了前面提到的 `top` 和 `htop` 外，还有其他一些用于监控进程的工具：

```bash
# 实时显示进程资源使用情况
vmstat 1

# 显示系统负载和CPU使用情况
uptime

# 显示系统内存使用情况
free -h

# 显示 I/O 统计信息（sysstat 软件包提供）
iostat

# 显示监听端口（现代系统用 ss，不再依赖 netstat）
ss -tuln

# 显示当前系统资源限制
ulimit -a
```

![image.png](https://pic.code-nav.cn/course_picture/1612112932991139842/fNhLZRGlcPbLS2Hg.webp)

### 17.1.2 限制进程资源

`ulimit` 命令用于控制 Shell 及其启动的进程可以使用的资源：

```bash
# 查看当前限制
ulimit -a

# 设置最大可打开文件数
ulimit -n 4096

# 设置最大进程数
ulimit -u 1024

# 设置core文件大小
ulimit -c unlimited  # 允许生成core文件
ulimit -c 0          # 禁止生成core文件

# 限制内存使用（不是所有系统都支持）
ulimit -m 1024000    # 设置最大物理内存
```

![image.png](https://pic.code-nav.cn/course_picture/1612112932991139842/ZGfyrMREPOK3wU6H.webp)

对于系统级的资源限制，可以使用 systemd 的资源控制或 cgroups：

```bash
# 使用systemd限制服务资源（编辑服务文件）
[Service]
CPUQuota=50%
MemoryMax=2G

# 重新加载systemd配置
sudo systemctl daemon-reload

# 重启服务
sudo systemctl restart service_name
```

## 17.2 守护进程管理

守护进程是在后台运行的特殊进程，通常与终端无关，为系统提供各种服务。

### 17.2.1 守护进程特点

+ 与控制终端分离
+ 通常以 root 或特定服务账户运行
+ 在系统引导时启动
+ 持续运行直到系统关闭或被显式终止

### 17.2.2 创建简单的守护进程

使用 `nohup` 和重定向可以创建简单的守护进程：

```bash
#!/bin/bash
# 简单的监控脚本，每分钟检查一次网站可用性

nohup bash -c '
    while true; do
        timestamp=$(date "+%Y-%m-%d %H:%M:%S")
        if curl -fsS -o /dev/null --max-time 5 https://www.mianshiya.com; then
            echo "$timestamp - 面试鸭网站正常运行" >> /var/log/site_monitor.log
        else
            echo "$timestamp - 警告：面试鸭网站无法访问！" >> /var/log/site_monitor.log
            # 发送告警邮件或短信
        fi
        sleep 60
    done
' > /dev/null 2>&1 &

echo "监控守护进程已启动，PID: $!"
```

这种方式只适合临时脚本或实验，生产服务应写成 systemd 服务，由 systemd 负责开机启动、停止、重启和日志收集。

### 17.2.3 systemd 服务管理

现代 Linux 发行版大多使用 systemd 管理系统服务和守护进程：

```bash
# 查看所有系统服务
systemctl list-units --type=service

# 检查服务状态
systemctl status nginx

# 启动/停止/重启服务
systemctl start service_name
systemctl stop service_name
systemctl restart service_name

# 启用/禁用服务自启动
systemctl enable service_name
systemctl disable service_name

# 重新加载服务配置
systemctl reload service_name

# 查看服务日志
journalctl -u service_name
```

创建自定义 systemd 服务：

```bash
# 创建服务文件
sudo nano /etc/systemd/system/codefather-bot.service
```

服务文件内容示例：

```properties
[Unit]
Description=编程导航社区机器人
After=network.target

[Service]
User=yupi
WorkingDirectory=/opt/codefather/bot
ExecStart=/usr/bin/node /opt/codefather/bot/index.js
Restart=on-failure
RestartSec=10
SyslogIdentifier=codefather-bot
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

启用并启动服务：

```bash
sudo systemctl daemon-reload
sudo systemctl enable codefather-bot
sudo systemctl start codefather-bot
```

## 17.3 实用进程管理脚本

### 17.3.1 服务健康检查脚本

```bash
#!/bin/bash
# 服务健康检查脚本

# 要监控的 systemd 服务名；实际名称以 systemctl list-units 为准
SERVICES=("nginx" "mysql" "redis-server" "mongod")

# 日志文件
LOG_FILE="/var/log/service_health.log"
TIMESTAMP=$(date "+%Y-%m-%d %H:%M:%S")

echo "$TIMESTAMP - 开始健康检查" >> $LOG_FILE

# 检查每个服务
for service in "${SERVICES[@]}"; do
  if systemctl is-active --quiet "$service"; then
    echo "$TIMESTAMP - $service 运行正常" >> $LOG_FILE
  else
    echo "$TIMESTAMP - 警告：$service 未运行！尝试重启..." >> $LOG_FILE
    systemctl restart "$service"
    
    # 检查重启是否成功
    sleep 5
    if systemctl is-active --quiet "$service"; then
      echo "$TIMESTAMP - $service 重启成功" >> $LOG_FILE
    else
      echo "$TIMESTAMP - 错误：$service 重启失败！发送告警..." >> $LOG_FILE
      # 此处可添加发送邮件或短信的命令
    fi
  fi
done

echo "$TIMESTAMP - 健康检查完成" >> $LOG_FILE
```

### 17.3.2 资源使用监控与告警脚本

```bash
#!/bin/bash
# 资源使用监控脚本

# 告警阈值
CPU_THRESHOLD=90
MEM_THRESHOLD=85
DISK_THRESHOLD=90

# 获取当前资源使用率（vmstat 的第二组采样更接近当前值）
CPU_USAGE=$(LC_ALL=C vmstat 1 2 | awk 'NR==4 {printf "%d", 100 - $15}')
MEM_USAGE=$(LC_ALL=C free | awk '/^Mem:/ {printf "%d", $3/$2 * 100}')
DISK_USAGE=$(df -P / | awk 'NR==2 {gsub("%", "", $5); print $5}')

# 检查CPU使用率
if [ "$CPU_USAGE" -gt "$CPU_THRESHOLD" ]; then
  echo "警告：CPU使用率 ${CPU_USAGE}% 超过阈值 ${CPU_THRESHOLD}%"
  echo "前5个CPU使用率最高的进程："
  ps -eo pid,ppid,cmd,%cpu --sort=-%cpu | head -6
fi

# 检查内存使用率
if [ "$MEM_USAGE" -gt "$MEM_THRESHOLD" ]; then
  echo "警告：内存使用率 ${MEM_USAGE}% 超过阈值 ${MEM_THRESHOLD}%"
  echo "前5个内存使用率最高的进程："
  ps -eo pid,ppid,cmd,%mem --sort=-%mem | head -6
fi

# 检查磁盘使用率
if [ "$DISK_USAGE" -gt "$DISK_THRESHOLD" ]; then
  echo "警告：磁盘使用率 ${DISK_USAGE}% 超过阈值 ${DISK_THRESHOLD}%"
  echo "最大的5个目录："
  du -h /var | sort -hr | head -5
fi
```

## 17.4 使用 cron 定时备份

`cron` 是 Linux 系统中用于定期执行任务的标准工具：

```bash
# 编辑crontab
crontab -e

# 添加定时备份任务（每天凌晨3点）
0 3 * * * /path/to/backup_script.sh >> /var/log/backup.log 2>&1

# 每周日凌晨2点进行完整备份
0 2 * * 0 /path/to/full_backup_script.sh

# 每小时执行增量备份
0 * * * * /path/to/incremental_backup_script.sh
```

---

[下一章：软件包管理](18-软件包管理.md)
