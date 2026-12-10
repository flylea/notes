import { app } from 'electron';
import { initIpcHandlers } from './ipc';
import { initModules } from './modules';
import { destroyTray, trayExists } from './modules/Tray';
import { ensureMainWindow, markAppQuitting } from './modules/winMain';
import { isMac } from './utils/platform';

// 退出整个应用，后续加托盘、清理缓存等逻辑时只改这里 详见：https://www.electronjs.org/docs/latest/api/app#appquit
export const quitApp = () => app.quit();

// 应用级事件和窗口创建解耦，窗口关掉后仍能靠 activate 重新拉起 详见：https://www.electronjs.org/docs/latest/api/app#instance-events
export const initAppEvents = () => {
  // 先打退出标记，窗口的 close 事件才知道这次要真的关，而不是收进托盘 详见：https://www.electronjs.org/docs/latest/api/app#event-before-quit
  app.on('before-quit', markAppQuitting);

  // 进程结束前销毁托盘，避免系统状态栏留下点不动的图标 详见：https://www.electronjs.org/docs/latest/api/app#event-will-quit
  app.on('will-quit', destroyTray);

  // 没有托盘时才按平台惯例退出，有托盘就留着进程，交给托盘菜单里的“退出”显式结束 详见：https://www.electronjs.org/docs/latest/api/app#event-window-all-closed
  app.on('window-all-closed', () => {
    if (!isMac() && !trayExists()) quitApp();
  });

  // 有窗口就复用并聚焦，没有才重建，避免出现第二个主窗口 详见：https://www.electronjs.org/docs/latest/api/app#event-activate-macos
  app.on('activate', () => void ensureMainWindow().catch(console.error));
};

// 等页面初始化完成后再注册 IPC 和建窗口，提前调用拿不到可用的 app 实例 详见：https://www.electronjs.org/docs/latest/api/app#appwhenready
export const initApp = async () => {
  await app.whenReady();

  // 先注册 handler 再建窗口，页面一加载就能调用，不会出现空窗期 详见：https://www.electronjs.org/docs/latest/api/ipc-main
  initIpcHandlers();
  await initModules();
};
