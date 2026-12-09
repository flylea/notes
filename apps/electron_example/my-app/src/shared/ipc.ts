// 通道名和 API 类型只在这里定义，三个进程共用一份，改错会直接类型报错 详见：https://www.electronjs.org/docs/latest/tutorial/ipc
export const IPC_CHANNELS = {
  ping: 'ping',
  windowMinimize: 'window:minimize',
  windowToggleMaximize: 'window:toggle-maximize',
  windowClose: 'window:close',
  windowMaximizedChanged: 'window:maximized-changed',
} as const;

export interface WindowApi {
  minimize: () => void;
  toggleMaximize: () => void;
  close: () => void;
  onMaximizedChange: (callback: (maximized: boolean) => void) => () => void;
}

export interface AppApi {
  ping: () => Promise<string>;
  window: WindowApi;
}
