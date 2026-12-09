import { app } from 'electron';
import { initIpcHandlers } from './ipc';
import { initModules } from './modules';
import {
  initWindow,
  isMainWindowExist,
  showMainWindow,
} from './modules/winMain';
import { isMac } from './utils/platform';

// 退出整个应用，后续加托盘、清理缓存等逻辑时只改这里 详见：https://www.electronjs.org/docs/latest/api/app#appquit
export const quitApp = () => app.quit(); 

// 应用级事件和窗口创建解耦，窗口关掉后仍能靠 activate 重新拉起 详见：https://www.electronjs.org/docs/latest/api/app#instance-events
export const initAppEvents = () => {
  // 所有窗口关闭时触发 详见：https://www.electronjs.org/docs/latest/api/app#event-window-all-closed
  app.on('window-all-closed', () => {
    if (!isMac()) quitApp(); // macOS 特殊处理逻辑，保留 Dock 进程；其它平台按常规退出
  });

  // 有窗口就复用并聚焦，没有才重建，避免出现第二个主窗口 详见：https://www.electronjs.org/docs/latest/api/app#event-activate-macos
  app.on('activate', () => {
    if (isMainWindowExist()) showMainWindow();
    else void initWindow().catch(console.error);
  });
};

// 等页面初始化完成后再注册 IPC 和建窗口，提前调用拿不到可用的 app 实例 详见：https://www.electronjs.org/docs/latest/api/app#appwhenready
export const initApp = async () => {
  await app.whenReady();

  // 先注册 handler 再建窗口，页面一加载就能调用，不会出现空窗期 详见：https://www.electronjs.org/docs/latest/api/ipc-main
  initIpcHandlers();
  await initModules();
};
