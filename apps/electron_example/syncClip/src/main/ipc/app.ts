import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc';

// 需要返回值，所以用 handle/invoke 这一对 详见：https://www.electronjs.org/docs/latest/api/ipc-main#ipcmainhandlechannel-listener
export const initAppIpc = () => {
  ipcMain.handle(IPC_CHANNELS.ping, () => 'pong');
};
