import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { IPC_CHANNELS } from '@shared/ipc';

let mainWindow: BrowserWindow | null = null;
let isQuitting = false;

// 只认自己持有的引用，避免把 DevTools 等其它窗口当成主窗口 详见：https://www.electronjs.org/docs/latest/api/browser-window#windestroyed
export const isMainWindowExist = () =>
  mainWindow !== null && !mainWindow.isDestroyed();

// activate 时优先恢复已有窗口：最小化过就先还原，再显示并聚焦 详见：https://www.electronjs.org/docs/latest/api/browser-window#winshow
export const showMainWindow = () => {
  if (!mainWindow) return;
  // 页面还没加载完就 show 会先露出一个空白窗口，交给 ready-to-show 统一显示 详见：https://www.electronjs.org/docs/latest/api/web-contents#contentsisloading
  if (mainWindow.webContents.isLoading()) return;

  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
};

// 托盘、菜单、activate 都走这里：有窗口就显示，没有就重建，避免各写一份判断 详见：https://www.electronjs.org/docs/latest/api/browser-window#browserwindowgetallwindows
export const ensureMainWindow = async () => {
  if (isMainWindowExist()) return showMainWindow();

  await initWindow();
};

// 关闭到托盘只隐藏窗口，webContents 保留着，下次显示不用重新加载 详见：https://www.electronjs.org/docs/latest/api/browser-window#winhide
export const hideMainWindow = () => mainWindow?.hide();

// 退出流程开始后 close 不再拦截，否则 app.quit() 会被自己的防误关逻辑挡住 详见：https://www.electronjs.org/docs/latest/api/app#event-before-quit
export const markAppQuitting = () => {
  isQuitting = true;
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
  // 系统关闭按钮和页面里的关闭按钮都走这里：只收进托盘，真正退出由 before-quit 放行 详见：https://www.electronjs.org/docs/latest/api/browser-window#event-close
  win.on('close', (event) => {
    if (isQuitting) return;

    event.preventDefault();
    win.hide();
  });
  // 释放引用，否则 isMainWindowExist 会把已销毁的窗口当成还活着 详见：https://www.electronjs.org/docs/latest/api/browser-window#event-closed
  win.on('closed', () => {
    mainWindow = null;
  });
};

const createWinOptions = {
  width: 1200,
  height: 800,
  // 页面动态读取 package 的项目名 详见：https://www.electronjs.org/docs/latest/api/app#appgetname
  title: app.getName(),
  show: false,
  frame: false,
  transparent: true,
  webPreferences: {
    preload: path.join(__dirname, 'preload.cjs'),
    nodeIntegration: false,
    contextIsolation: true,
    sandbox: true,
  },
};

// 创建并加载主窗口，dev 走 Vite 服务，打包后走本地文件 详见：https://www.electronjs.org/docs/latest/api/structures/web-preferences
export const initWindow = async () => {
  // macOS 首次启动也会触发 activate，和初始化并发时复用已有窗口，避免开出第二个主窗口 详见：https://www.electronjs.org/docs/latest/api/app#event-activate-macos
  if (isMainWindowExist()) return mainWindow;

  const win = new BrowserWindow(createWinOptions);

  mainWindow = win;
  initWindowEvents(win);

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    await win.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    await win.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  return win;
};
