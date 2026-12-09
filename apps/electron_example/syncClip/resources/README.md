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

托盘图标、模板文件等放子目录，例如 `resources/tray/`。打包时需要复制进应用：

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
