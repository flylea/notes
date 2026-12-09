import { initAppIpc } from './app';
import { initWindowIpc } from './window';

// IPC 注册统一入口，新增领域时只在这里挂一行 详见：https://www.electronjs.org/docs/latest/tutorial/ipc
export const initIpcHandlers = () => {
  initAppIpc();
  initWindowIpc();
};
