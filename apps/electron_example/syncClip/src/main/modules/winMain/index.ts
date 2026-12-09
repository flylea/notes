import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { IPC_CHANNELS } from '@shared/ipc';

let mainWindow: BrowserWindow | null = null;

// 只认自己持有的引用，避免把 DevTools 等其它窗口当成主窗口 详见：https://www.electronjs.org/docs/latest/api/browser-window#windestroyed
export const isMainWindowExist = () =>
  mainWindow !== null && !mainWindow.isDestroyed();

// activate 时优先恢复已有窗口：最小化过就先还原，再显示并聚焦 详见：https://www.electronjs.org/docs/latest/api/browser-window#winshow
export const showMainWindow = () => {
  if (!mainWindow) return;

  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
};

// 窗口生命周期事件集中在这里，主进程是最大化状态的唯一来源 详见：https://www.electronjs.org/docs/latest/api/browser-window#instance-events
const initWindowEvents = (win: BrowserWindow) => {
  // 页面窗口加载完成后展示，避免出现闪动现象 详见：https://www.electronjs.org/docs/latest/api/browser-window#using-the-ready-to-show-event
  win.once('ready-to-show', () => win.show());

  // 状态变化主动推给渲染进程，省得页面自己轮询 详见：https://www.electronjs.org/docs/latest/api/browser-window#event-maximize
  const sendMaximizedState = () =>
    win.webContents.send(
      IPC_CHANNELS.windowMaximizedChanged,
      win.isMaximized(),
    );

  win.on('maximize', sendMaximizedState);
  win.on('unmaximize', sendMaximizedState);
  // 释放引用，否则 isMainWindowExist 会把已销毁的窗口当成还活着 详见：https://www.electronjs.org/docs/latest/api/browser-window#event-closed
  win.on('closed', () => {
    mainWindow = null;
  });
};

// 创建并加载主窗口，dev 走 Vite 服务，打包后走本地文件 详见：https://www.electronjs.org/docs/latest/api/structures/web-preferences
export const initWindow = async () => {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    // 页面加载前窗口就有正确标题，取值同样是 package.json 的 productName/name 详见：https://www.electronjs.org/docs/latest/api/app#appgetname
    title: app.getName(),
    show: false,
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  mainWindow = win;
  initWindowEvents(win);

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    win.webContents.openDevTools({ mode: 'detach' });
    await win.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    await win.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  return win;
};
