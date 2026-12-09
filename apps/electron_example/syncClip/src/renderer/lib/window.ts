// 组件不直接碰 window.api，统一从这里进，替换实现或加日志只改一处 详见：https://www.electronjs.org/docs/latest/tutorial/ipc
export const windowControls = {
  minimize: () => window.api.window.minimize(),
  toggleMaximize: () => window.api.window.toggleMaximize(),
  close: () => window.api.window.close(),
  onMaximizedChange: window.api.window.onMaximizedChange,
};
