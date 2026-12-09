import started from 'electron-squirrel-startup';
import { initApp, initAppEvents, quitApp } from './app';

// Windows 通过 Squirrel 安装或更新时会带特殊参数启动，直接退出避免重复拉起界面 详见：https://www.npmjs.com/package/electron-squirrel-startup
if (started) quitApp();

// 事件先注册，window-all-closed 和 activate 才能在启动流程之外也响应 详见：https://www.electronjs.org/docs/latest/api/app#instance-events
initAppEvents();

// 顶层兜底，初始化失败时打印错误并退出，避免进程半启动卡住 详见：https://www.electronjs.org/docs/latest/api/app#appwhenready
void initApp().catch((error) => {
  console.error(error);
  quitApp();
});
