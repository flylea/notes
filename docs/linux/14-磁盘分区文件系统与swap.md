# 第 14 章 磁盘分区、文件系统与 swap

第 5 章讲过文件在目录树里的位置，这一章往下走一层：目录树背后是哪块磁盘、哪个分区、什么文件系统。日常部署不一定天天分区，但磁盘满了、加了一块盘、想扩容量、内存不够要加 swap 时，这一章的内容就会用上。

## 14.1 本章目标

1. 能读懂 `lsblk`、`blkid`、`df -hT` 三张表，说清磁盘、分区、文件系统、挂载点的关系。
2. 能在虚拟机或测试盘上完成一次“分区 → 建文件系统 → 挂载 → 写 fstab”。
3. 能安全创建一个 swap 文件，并解释它和内存的区别。

## 14.2 先看清现状

```bash
lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS
df -hT
sudo blkid
```

`lsblk` 列的是块设备树：`disk` 是整块盘，`part` 是分区，`lvm` 是逻辑卷。`FSTYPE` 是分区上建的文件系统，`MOUNTPOINTS` 是它挂在目录树的哪个位置。

`df -hT` 从“已挂载的文件系统”角度看容量。它和 `lsblk` 的差别很重要：一块盘分了区、建了文件系统，但没挂载，`df` 里是看不到的。

`blkid` 输出每个文件系统的 UUID 和类型。`/etc/fstab` 里用 UUID 而不是 `/dev/sda1`，因为设备名可能变，UUID 不会。

![图 14-1 磁盘、分区、文件系统、挂载点四层](assets/ch14/ch14-disk-layers.svg)

图 14-1 一块盘从设备到目录要经过四层。结论：`df` 看的是文件系统，`lsblk` 看的是设备树，两者对不上时先查挂载。

## 14.3 分区表：MBR 与 GPT

分区表记录“这块盘分了几段、每段从哪到哪”。现在常见两种：

| 类型 | 最大磁盘 | 分区数 | 启动方式 | 现状 |
|---|---|---|---|---|
| MBR | 2 TiB | 4 个主分区 | 传统 BIOS | 老机器、兼容场景 |
| GPT | 很大 | 128 个起 | UEFI 为主 | 新机器默认 |

云厂商给你的系统盘通常已经分好区，不需要重分。要确认：

```bash
sudo parted -l
```

输出里的 `Partition Table:` 会写 `msdos`（即 MBR）或 `gpt`。

**分区是破坏性操作**。对已经有数据的分区做 `fdisk`、`parted` 写入，轻则分区表损坏，重则整盘数据不可读。练习请在本地虚拟机里加一块空盘，或者在云控制台挂一块临时云盘。

## 14.4 建文件系统

分区只是划出范围，里面还不能直接存文件。要在分区上建文件系统：

```bash
sudo mkfs.ext4 /dev/vdb1
```

`mkfs.ext4` 会写入超级块、inode 表、数据块位图。执行前它会确认设备名，因为这一步会清掉分区上原有的内容。

ext4 和 xfs 的选择：

| 文件系统 | 特点 | 适用 |
|---|---|---|
| ext4 | 通用、工具成熟、可缩容 | 系统盘、普通数据盘 |
| xfs | 大文件和大目录性能好，不能缩容 | 日志盘、数据盘 |

建完再确认：

```bash
sudo blkid /dev/vdb1
```

能看到 `TYPE="ext4"` 和新生成的 UUID。

## 14.5 挂载与 fstab

挂载就是把一个文件系统接到目录树的某个目录上：

```bash
sudo mkdir -p /mnt/data
sudo mount /dev/vdb1 /mnt/data
findmnt /mnt/data
```

`findmnt` 会显示源设备、文件系统类型、挂载选项。此时 `df -h` 里才会出现这块盘。

重启后挂载会消失，要写进 `/etc/fstab`：

```fstab
UUID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx  /mnt/data  ext4  defaults,nofail  0  2
```

- 用 `UUID=`，不要用 `/dev/vdb1`。
- `nofail` 表示这块盘不存在时系统仍能启动。数据盘建议加，系统盘不要加。
- 最后两列是 dump 和 fsck 顺序，普通数据盘写 `0 2`。

写完必须验证，**不要直接重启**：

```bash
sudo mount -a
findmnt /mnt/data
```

`mount -a` 会按 fstab 重新挂载所有条目。写错时它会立刻报错，而不是等到重启失败进救援模式。

![图 14-2 fstab 把设备 UUID 固定到挂载点](assets/ch14/ch14-fstab.svg)

图 14-2 `fstab` 用 UUID 把文件系统固定到挂载点。结论：设备名会变，UUID 不会；写完先 `mount -a` 验证。

## 14.6 LVM：把多块盘拼成一个池

LVM 多了一层抽象：物理卷（PV）→ 卷组（VG）→ 逻辑卷（LV）。好处是可以在线扩容、跨盘拼接。

```bash
sudo pvcreate /dev/vdb /dev/vdc
sudo vgcreate data-vg /dev/vdb /dev/vdc
sudo lvcreate -L 100G -n data-lv data-vg
sudo mkfs.ext4 /dev/data-vg/data-lv
```

扩容：

```bash
sudo lvextend -L +20G /dev/data-vg/data-lv
sudo resize2fs /dev/data-vg/data-lv
```

xfs 用 `xfs_growfs /mnt/data`，而且只能扩不能缩。

![图 14-3 LVM 的 PV、VG、LV 三层](assets/ch14/ch14-lvm.svg)

图 14-3 LVM 在磁盘和文件系统之间加了一层卷管理。结论：扩容先扩 LV，再扩文件系统，两步都做才算完成。

云盘扩容的常见顺序是：控制台扩容云盘 → `growpart /dev/vda 2` 扩分区 → `resize2fs` 或 `xfs_growfs` 扩文件系统。少做一步，`df` 都不会变。

## 14.7 swap：内存不够时的缓冲

swap 是磁盘上的一块空间，内存紧张时内核把不常用的页换出去。它不能替代内存，只是避免进程被直接杀掉。

创建 2G swap 文件：

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
free -h
```

写进 fstab：

```fstab
/swapfile  none  swap  sw  0  0
```

几个要点：

- 权限必须是 `600`，否则 `mkswap` 会拒绝。
- `fallocate` 在部分文件系统上生成的 swap 文件可能有空洞，改用 `dd if=/dev/zero of=/swapfile bs=1M count=2048` 更稳。
- `swappiness` 控制换出倾向，`sysctl vm.swappiness` 查看，数据库机器通常调低。
- 用了 swap 不代表性能没问题。`vmstat 1` 里 `si`、`so` 持续大于 0，说明已经在频繁换页，先查内存泄漏。

![图 14-4 swap 文件与内存页的交换](assets/ch14/ch14-swap.svg)

图 14-4 内存压力大时，内核把冷页换到 swap。结论：swap 是缓冲，不是扩容；持续换页说明内存真的不够。

## 14.8 检查点

**检查点 1**：确认新盘已挂载。

```bash
findmnt /mnt/data
df -h /mnt/data
```

预期能看到设备、文件系统类型和容量。只有 `lsblk` 有、`findmnt` 没有，说明没挂载。

**检查点 2**：fstab 没有语法错误。

```bash
sudo mount -a
```

预期无输出。报错就按提示的行号检查 UUID 和挂载点。

**检查点 3**：swap 已启用。

```bash
swapon --show
free -h
```

预期 `swapon --show` 列出 `/swapfile`，`free -h` 的 Swap 行不为 0。

## 14.9 常见错误

| 现象 | 先查什么 | 命令 | 常见原因 |
|---|---|---|---|
| `df` 看不到新盘 | 是否挂载 | `findmnt` | 只分区没 mount |
| 重启后挂载消失 | fstab | `cat /etc/fstab` | 没写或 UUID 写错 |
| 开机进救援模式 | fstab 条目 | 控制台查看报错 | 数据盘不存在且没写 `nofail` |
| 扩容后容量没变 | 分区和文件系统 | `lsblk`、`df -h` | 只扩了云盘，没扩分区/文件系统 |
| swap 启用失败 | 权限与格式 | `ls -l /swapfile`、`mkswap` | 权限不是 600 或文件有空洞 |

## 14.10 命令表

| 命令 | 作用 | 关键参数 | 危险点 |
|---|---|---|---|
| `lsblk` | 看设备树 | `-f` 显示文件系统 | 无 |
| `blkid` | 看 UUID | 指定分区 | 无 |
| `mkfs.ext4` | 建文件系统 | `-L` 卷标 | 清空分区数据 |
| `mount` | 挂载 | `-a` 按 fstab 全部挂载 | 挂载点必须存在 |
| `lvextend` | 扩逻辑卷 | `-L +20G` | 扩完还要扩文件系统 |
| `swapon` | 启用 swap | `--show` 查看 | 权限与文件格式 |

## 14.11 自测

1. `lsblk` 能看到一块盘，`df` 看不到，最可能是什么原因？
2. fstab 为什么用 UUID 而不是 `/dev/vdb1`？
3. LVM 扩容要改哪两层？
4. `mount -a` 为什么比直接重启安全？
5. swap 文件权限为什么必须是 600？

## 14.12 延伸阅读

- Ubuntu 磁盘与分区：<https://ubuntu.com/server/docs/installation>
- LVM 管理：<https://sourceware.org/lvm2/>
- ext4 文档：<https://www.kernel.org/doc/html/latest/filesystems/ext4/>

上一章：[第 13 章 软件包与运行时：把“能跑”变成“可重复”](13-软件包与运行时.md) · 下一章：[第 15 章 日志系统](15-日志系统.md)
