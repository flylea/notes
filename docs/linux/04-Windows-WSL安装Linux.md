# 第 4 章 Windows WSL 安装 Linux

## 4.1 Windows WSL 安装 Linux

WSL（Windows Subsystem for Linux）是微软为 Windows 提供的 Linux 子系统，允许在 Windows 上直接运行 Linux 用户态环境，使用 Bash、apt、gcc、Python、Node.js 等 Linux 工具。

需要先澄清一个常见误解：WSL1 使用兼容层翻译 Linux 系统调用，不是虚拟机；WSL2 则运行在一个轻量级虚拟机里，里面是真正的 Linux 内核。日常使用推荐 WSL2，但它仍然适合本地开发，不应该直接当作生产服务器。

## 4.2 WSL 的版本区别

| 特性 | WSL1 | WSL2 |
| --- | --- | --- |
| 内核架构 | 翻译系统调用，使用 Windows 内核 | 运行真实 Linux 内核的轻量虚拟机 |
| 文件访问 | 跨 Windows 与 Linux 目录访问较快 | Linux 内部文件访问较快，跨系统访问需要注意性能 |
| 启动速度 | 较快 | 略慢 |
| 容器支持 | 不支持 Linux 容器 | 可以运行 Linux 容器，通常通过 Docker Desktop 或 WSL 内的 Docker Engine |
| 系统资源占用 | 较少 | 稍高，可通过 `.wslconfig` 限制内存和 CPU |

推荐使用 WSL2。它和容器、开发工具、包管理器的兼容性更好；如果只是在 Windows 和 Linux 目录之间频繁读写文件，才需要单独评估 WSL1 或调整文件存放位置。

## 4.3 安装步骤（以 WSL2 为例）

### 4.3.1 前提条件

- 操作系统：Windows 11，或 Windows 10 22H2 及以上版本。Windows 10 已经结束常规支持，条件允许时建议升级到 Windows 11。
- 主板 BIOS/UEFI 已开启虚拟化（Intel VT-x 或 AMD-V）。任务管理器 → 性能 → CPU 中可以看到“虚拟化：已启用”。
- 建议先安装 Windows 更新，确保系统具备最新的 WSL 组件。

### 4.3.2 方法一：一键安装（推荐）

以管理员身份打开 PowerShell 或 Windows Terminal，执行：

```powershell
wsl --install
```

该命令会自动启用 WSL 所需组件、安装 WSL2 内核并安装默认的 Ubuntu 发行版。完成后重启系统。重启后 Ubuntu 会自动启动并要求创建 Linux 用户名和密码。

如果希望安装其他发行版，可以先查看可安装列表，再指定名称：

```powershell
wsl --list --online
wsl --install -d Debian
```

如果只是更新 WSL 内核或版本，可以执行：

```powershell
wsl --update
```

### 4.3.3 方法二：手动安装（适合定制需求）

1. 启用 WSL 功能和虚拟机平台：

```powershell
dism.exe /online /enable-feature /featurename:Microsoft-Windows-Subsystem-Linux /all /norestart
dism.exe /online /enable-feature /featurename:VirtualMachinePlatform /all /norestart
```

2. 重启电脑。
3. 下载并安装 WSL2 内核更新包，或直接执行 `wsl --update`。官方说明页面为 <https://learn.microsoft.com/windows/wsl/install-manual>。
4. 设置默认 WSL 版本为 WSL2：

```powershell
wsl --set-default-version 2
```

5. 从 Microsoft Store 安装 Linux 发行版，或使用命令行安装。安装完成后从开始菜单启动发行版，按提示创建普通用户。

## 4.4 常用命令速查表

| 命令 | 说明 |
| --- | --- |
| `wsl` | 启动默认 Linux 发行版 |
| `wsl --status` | 查看 WSL 状态、默认版本和内核信息 |
| `wsl --list --verbose` | 查看已安装的发行版和各自的 WSL 版本 |
| `wsl --list --online` | 查看可在线安装的发行版 |
| `wsl --set-version Ubuntu 2` | 将 Ubuntu 转换为 WSL2 |
| `wsl --set-default-version 2` | 将新安装发行版的默认版本设为 WSL2 |
| `wsl --install -d Debian` | 安装指定发行版 |
| `wsl --shutdown` | 关闭所有正在运行的 WSL 实例 |
| `wsl --update` | 更新 WSL 内核和组件 |
| `wsl -e bash` | 以 Bash 启动 Linux Shell |

在 Windows 中执行 `wsl --help` 可以查看当前系统版本的完整选项。

## 4.5 日常使用指南

### 4.5.1 访问 Windows 文件

在 WSL 中，Windows 磁盘通常挂载在 `/mnt/c`、`/mnt/d` 等目录：

```bash
cd /mnt/c/Users/你的用户名/Desktop
```

注意：在 `/mnt/c` 下进行大量文件读写、`npm install` 或 Git 操作可能比在 Linux 文件系统中慢，还可能遇到权限和换行符差异。项目代码通常放在 Linux 家目录（如 `~/projects`）中，开发体验更好。

### 4.5.2 访问 WSL 文件

在 Windows 文件资源管理器中，可以访问：

```text
\\wsl.localhost\Ubuntu\home\your_username
```

旧版 Windows 可能使用 `\\wsl$\Ubuntu\home\your_username`。也可以在资源管理器地址栏输入 `\\wsl.localhost` 查看当前可访问的发行版。

### 4.5.3 文件和换行符

Windows 常用 CRLF 换行，Linux 使用 LF。如果在两个系统之间编辑 Shell 脚本，可能遇到 `bad interpreter: /bin/bash^M` 一类错误。可用 `dos2unix` 转换，或让编辑器把文件保存为 LF：

```bash
dos2unix script.sh
```

## 4.6 配套推荐工具

| 工具 | 说明 |
| --- | --- |
| Windows Terminal | 多标签终端，支持 WSL、PowerShell 和 SSH |
| VS Code + WSL 扩展 | 在 Windows 上编辑，在 WSL 环境中运行和调试 |
| Git for Windows 或 WSL 内 Git | 统一选择一种即可，避免两个 Git 环境混用 |
| tmux / screen | 在 Linux 会话中管理多个终端窗口 |

## 4.7 卸载或重置 WSL

### 4.7.1 删除某个 Linux 发行版

`wsl --unregister` 会删除指定发行版及其内部所有文件，操作不可恢复；它不是“清空缓存”，也不是只删除启动菜单。

```powershell
wsl --list --verbose
wsl --unregister Ubuntu
```

执行前先把需要的文件从 WSL 复制到 Windows 或其他备份位置，并确认发行版名称完全一致。

### 4.7.2 关闭或重置 WSL

```powershell
# 停止所有正在运行的 WSL 实例，不删除数据
wsl --shutdown

# 如需重置某个发行版，先备份数据，再卸载后重新安装
wsl --unregister Ubuntu
wsl --install -d Ubuntu
```

如果不再使用 WSL 组件，可以在“设置 → 应用 → 已安装的应用”中找到 Windows Subsystem for Linux 并卸载，或在 PowerShell 中按 Windows 版本使用系统功能管理界面关闭相关功能。删除发行版前务必先备份重要数据。

---

[下一章：系统初始化配置](05-系统初始化配置.md)
