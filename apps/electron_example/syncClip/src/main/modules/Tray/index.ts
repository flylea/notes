import {Tray,Menu,nativeImage} from 'electron';

let tray:Tray|null = null;

export const initTray = () => {
  const iconPath = nativeImage.createFromPath('path/to/icon.png');
  tray = new Tray(iconPath);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show App',
      click: () => {
        // Logic to show the main window
      },
    },
    {
      label: 'Quit',
      click: () => {
        // Logic to quit the app
      },
    },
  ]);

  tray.setToolTip('My Electron App');
  tray.setContextMenu(contextMenu);
}