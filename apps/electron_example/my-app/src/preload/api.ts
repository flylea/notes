import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, type AppApi } from '../shared/ipc';

const api: AppApi = {
  ping: () => ipcRenderer.invoke(IPC_CHANNELS.ping),
};

export function exposeApi() {
  contextBridge.exposeInMainWorld('api', api);
}
