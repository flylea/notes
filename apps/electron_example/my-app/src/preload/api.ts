import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC_CHANNELS, type AppApi } from '@shared/ipc';

// 只暴露白名单方法，页面拿不到 ipcRenderer 本身 详见：https://www.electronjs.org/docs/latest/tutorial/ipc
const api: AppApi = {
  ping: () => ipcRenderer.invoke(IPC_CHANNELS.ping),
  window: {
    minimize: () => ipcRenderer.send(IPC_CHANNELS.windowMinimize),
    toggleMaximize: () => ipcRenderer.send(IPC_CHANNELS.windowToggleMaximize),
    close: () => ipcRenderer.send(IPC_CHANNELS.windowClose),
    // 返回取消函数，useEffect 卸载时才能移除监听，避免重复订阅 详见：https://www.electronjs.org/docs/latest/api/ipc-renderer#ipcrendereronchannel-listener
    onMaximizedChange: (callback) => {
      const listener = (_event: IpcRendererEvent, maximized: boolean) =>
        callback(maximized);

      ipcRenderer.on(IPC_CHANNELS.windowMaximizedChanged, listener);

      return () =>
        ipcRenderer.removeListener(
          IPC_CHANNELS.windowMaximizedChanged,
          listener,
        );
    },
  },
};

// 通过 contextBridge 挂到 window，渲染进程只能看到这一层受控 API 详见：https://www.electronjs.org/docs/latest/api/context-bridge#contextbridgeexposeinmainworldapikey-api
export const exposeApi = () => contextBridge.exposeInMainWorld('api', api);
