import { BrowserWindow, ipcMain, type IpcMainEvent } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc';

// 用消息来源反查窗口，多窗口时不会误操作到别的那一个 详见：https://www.electronjs.org/docs/latest/api/browser-window#browserwindowfromwebcontentswebcontents
const getWindow = (event: IpcMainEvent) =>
  BrowserWindow.fromWebContents(event.sender);

// 三个都是单向命令，用 on/send 即可，不需要 handle 的返回值 详见：https://www.electronjs.org/docs/latest/api/ipc-main#ipcmainonchannel-listener
export const initWindowIpc = () => {
  /* 窗口最小化 */
  ipcMain.on(IPC_CHANNELS.windowMinimize, (event) =>
    getWindow(event)?.minimize(),
  );
  /* 窗口最大化/还原 */
  ipcMain.on(IPC_CHANNELS.windowToggleMaximize, (event) => {
    const win = getWindow(event);
    if (!win) return;

    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  /* 窗口关闭 */
  ipcMain.on(IPC_CHANNELS.windowClose, (event) => getWindow(event)?.close());
};
