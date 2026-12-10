# resources

存放不经过 Vite 的打包资源。这里的内容不会被 `import` 进 React 代码。

## 应用图标

按平台放：

- `icon.icns`：macOS
- `icon.ico`：Windows
- `icon.png`：Linux 和窗口图标

文件就位后，在 `forge.config.mts` 的 `packagerConfig` 中设置：

```ts
packagerConfig: {
  asar: true,
  icon: './resources/icon',
},
```

## 运行时资源

托盘图标放 `resources/tray/`，文件名是固定约定，改名要同步改 `src/main/modules/Tray/index.ts`：

| 文件                  | 尺寸  | 用途                          |
| --------------------- | ----- | ----------------------------- |
| `trayTemplate.png`    | 16×16 | macOS 模板图，纯黑 + 透明背景 |
| `trayTemplate@2x.png` | 32×32 | macOS 高分屏                  |
| `tray.png`            | 32×32 | Windows / Linux 彩色图        |
| `tray@2x.png`         | 64×64 | Windows / Linux 高分屏        |

macOS 的模板图只读取 alpha 通道，颜色由系统按深浅色自动决定。把彩色图命名成 `Template` 会得到一个实心方块，不要这么做。

打包时需要复制进应用：

```ts
packagerConfig: {
  extraResource: ['./resources'],
},
```

读取时区分开发目录和 `process.resourcesPath`：

```ts
const base = app.isPackaged
  ? process.resourcesPath
  : path.join(app.getAppPath(), 'resources');
```

页面里使用的图片、字体不要放这里，放 `src/renderer/assets/`，由 Vite 处理。
