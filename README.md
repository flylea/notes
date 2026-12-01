# Personal Tech Lab

个人技术笔记与练手项目。

## 教程

| 教程 | 章节 | 状态 |
| --- | --- | --- |
| [Dart 语言](docs/dart/README.md) | 22 | 已完成审查 |
| [Flutter](docs/flutter/README.md) | 39 | 基础、两个项目与上线，两个项目可运行 |
| [Linux](docs/linux/README.md) | 22 | 从装机器到上线排错，含 80 张图 |
| [Shell](docs/shell/README.md) | 10 | 变量、循环、函数、重定向与实战脚本 |
| [Nginx](docs/nginx/01-走进Nginx世界.md) | 15 | 配置、反代、HTTPS、调优与故障排查 |

## 项目

| 目录 | 说明 |
| --- | --- |
| `apps/quote_card` | 名言卡片，Flutter 教程项目一 |
| `apps/library_app` | 图书馆应用，Flutter 教程项目二 |
| `apps/hello_flutter` | 早期练习 |
| `packages/` | 可复用包 |

## 检查

```bash
cd apps/quote_card && flutter analyze && flutter test
cd apps/library_app && flutter analyze && flutter test
```
