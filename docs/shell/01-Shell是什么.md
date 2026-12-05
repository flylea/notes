# 第 1 章 Shell 是什么

Bash 是 Unix 和 Linux 上的一种 Shell，也就是命令行环境。大多数 Linux 发行版默认使用 Bash。

Shell 这个词的原意是“外壳”。它和 kernel（内核）相对：内核负责管理进程、内存和文件，Shell 是用户和内核之间的界面。

![图 1-1 终端、Shell 与内核的分工](assets/ch01-shell-layer.svg)

## 1.1 Shell 的三种含义

Shell 是一个程序，提供一个输入命令的环境。你打开终端后看到的命令行窗口，就是这样一个环境。它等待你从键盘输入命令，把命令交给系统执行，再把结果返回给你。这个环境也叫命令行界面（command line interface，CLI）。

Shell 也是一个命令解释器。你输入一行命令，Shell 先读懂它，再交给系统执行。Shell 还支持变量、条件判断和循环，所以你可以把多条命令写进一个文件，交给它一次执行。这个文件就是脚本（script）。

Shell 还是一个工具箱。它自带很多小命令，也负责调用系统里的其他程序。`ls`、`cd`、`echo` 这些名字，都是你通过 Shell 使用的工具。

后面说 Shell，通常指 Bash。Linux 上也有其他 Shell，但它们的命令环境和 Bash 大同小异。

## 1.2 当前用的是什么 Shell

先看当前账号的默认 Shell：

```bash
$ echo $SHELL
/bin/bash
```

【预期输出】

`$SHELL` 是一个环境变量，保存默认 Shell 的路径。这里的 `/bin/bash` 表示默认 Shell 是 Bash。

默认 Shell 不一定等于当前正在运行的程序。`ps` 可以看到当前进程，倒数第二行通常是正在使用的 Shell：

```bash
$ ps
  PID TTY          TIME CMD
 4467 pts/0    00:00:00 bash
 5379 pts/0    00:00:00 ps
```

【预期输出】

`CMD` 这一列显示 `bash`，说明当前会话运行的是 Bash。最后一个进程是 `ps` 自己。

系统里安装了哪些 Shell，可以查看 `/etc/shells`：

```bash
$ cat /etc/shells
/bin/sh
/bin/bash
/usr/bin/zsh
```

【预期输出】

不同系统的列表会不一样。常见的有 Bourne Shell（`sh`）、Bash（`bash`）、Z Shell（`zsh`）和 Fish（`fish`）。Bash 是目前 Linux 上最常见的默认 Shell。

想换默认 Shell，可以用 `chsh`。下面把默认 Shell 改成 Fish：

```bash
$ which fish
/usr/bin/fish
$ chsh -s /usr/bin/fish
```

【预期输出】

`which fish` 先找出 Fish 的路径，`chsh -s` 再把这个路径设为默认 Shell。修改后要重新登录才会生效。

## 1.3 从终端进入命令行

不带图形界面的服务器，登录后通常直接进入命令行。带图形界面的 Linux 发行版，需要先打开终端模拟器（terminal emulator）。GNOME 的终端程序是 `gnome-terminal`，KDE 的是 `konsole`，它们只是窗口程序，背后运行的还是 Shell。

进入命令行后，你会看到提示符：

```text
[user@hostname] $
```

提示符前面的 `user@hostname` 是用户名和主机名，最后的 `$` 表示可以输入命令。root 用户的提示符通常以 `#` 结尾，提醒你现在有管理员权限。

如果你的 Shell 不是 Bash，可以输入 `bash` 启动它：

```bash
$ bash
```

退出 Bash 用 `exit`，也可以按 `Ctrl + D`：

```bash
$ exit
```

先输入 `pwd`，它会显示当前目录：

```bash
$ pwd
/home/me
```

【预期输出】

如果输入 `pwe`，Shell 会告诉你找不到这个命令：

```bash
$ pwe
bash: pwe: command not found
```

【预期输出】

这条报错没有破坏任何东西。Shell 只是没有找到名为 `pwe` 的程序。

你已经能进入命令行、运行命令和退出 Shell。下一条要弄清楚的是：提示符后面的这一行，Shell 到底怎样拆成命令和参数。
