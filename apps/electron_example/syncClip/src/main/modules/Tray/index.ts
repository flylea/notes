import { app, Menu, Tray, nativeImage } from 'electron';
import { resourcePath } from '../../utils/path';
import { isMac } from '../../utils/platform';
import { ensureMainWindow, hideMainWindow } from '../winMain';

let tray: Tray | null = null;

// macOS 必须用 Template 图，否则深色模式下看不清；其它平台用彩色图 详见：https://www.electronjs.org/docs/latest/api/native-image#template-image
const getTrayIcon = () => {
  const file = isMac() ? 'trayTemplate.png' : 'tray.png';
  const image = nativeImage.createFromPath(
    resourcePath('resources', 'tray', file),
  );
  if (image.isEmpty()) console.warn(`[tray] 图标不存在：${file}`);
  // 文件名带 Template 会自动识别，这里再显式设置一次，以后改名也不会失效 详见：https://www.electronjs.org/docs/latest/api/native-image#imagename
  if (isMac()) image.setTemplateImage(true);
  return image;
};

// 托盘没建起来时不能把窗口关光，否则进程会变成没有入口的后台进程 详见：https://www.electronjs.org/docs/latest/api/tray
export const trayExists = () => tray !== null;

// 托盘只创建一次，重复创建会在菜单栏出现两个图标 详见：https://www.electronjs.org/docs/latest/api/tray
export const initTray = () => {
  if (tray) return;

  const icon = getTrayIcon();
  // 图标读不到就跳过创建，交给 window-all-closed 按平台惯例退出 详见：https://www.electronjs.org/docs/latest/api/tray#new-trayimage
  if (icon.isEmpty()) return;

  tray = new Tray(icon);
  tray.setToolTip(app.getName());
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '显示主窗口', click: () => void ensureMainWindow() },
      { label: '隐藏主窗口', click: hideMainWindow },
      { type: 'separator' },
      { label: '退出', click: () => app.quit() },
    ]),
  );

  // Windows / Linux 单击图标直接唤回窗口，macOS 交给系统菜单 详见：https://www.electronjs.org/docs/latest/api/tray#event-click
  if (!isMac()) tray.on('click', () => void ensureMainWindow());
};

// 退出前销毁，避免托盘图标残留在系统里 详见：https://www.electronjs.org/docs/latest/api/tray#traydestroy
export const destroyTray = () => {
  tray?.destroy();
  tray = null;
};
