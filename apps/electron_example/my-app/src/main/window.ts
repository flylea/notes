import { BrowserWindow } from 'electron';
import path from 'node:path';

export function createMainWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false,
    frame:false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });
  
  // 设置加载完成后展示，避免出现窗口闪动现象
  win.once('ready-to-show', () => {
    win.show();
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    win.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
     win.webContents.openDevTools({ mode: "detach" });
  } else {
    win.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  return win;
}
