import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '../shared/ipc';

export function registerIpcHandlers() {
  ipcMain.handle(IPC_CHANNELS.ping, () => 'pong');
}
