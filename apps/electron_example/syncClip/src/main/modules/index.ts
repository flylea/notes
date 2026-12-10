import { initWindow } from './winMain';
import { initTray } from './Tray';
import { initMenu } from './Menu';

let isInitialized = false;

// 模块初始化只跑一次，重复执行会创建第二个窗口、重复注册监听
export const initModules = async () => {
  if (isInitialized) return;

  await initWindow();
  initTray();
  initMenu();
  isInitialized = true;
};
