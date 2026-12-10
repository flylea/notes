import { app, Menu } from 'electron';
import { isMac } from '../../utils/platform';
import { ensureMainWindow } from '../winMain';

// 用 role 拿系统标准菜单，复制粘贴、撤销、全屏这些不用自己实现 详见：https://www.electronjs.org/docs/latest/api/menu-item#roles
const template: Electron.MenuItemConstructorOptions[] = [
  // macOS 第一项必须是应用菜单，否则“关于/退出”会跑到 File 里 详见：https://www.electronjs.org/docs/latest/api/menu#macos-application-menu
  ...(isMac() ? [{ role: 'appMenu' as const }] : []),
  {
    label: '文件',
    submenu: [
      {
        label: '显示主窗口',
        accelerator: 'CmdOrCtrl+Shift+O',
        click: () => void ensureMainWindow(),
      },
      { type: 'separator' },
      { role: 'quit', label: '退出' },
    ],
  },
  { role: 'editMenu', label: '编辑' },
  { role: 'viewMenu', label: '视图' },
  { role: 'windowMenu', label: '窗口' },
  {
    label: '帮助',
    submenu: [
      { label: `关于 ${app.getName()}`, click: () => app.showAboutPanel() },
    ],
  },
];

// 菜单必须在 app ready 之后设置，过早调用拿不到 macOS 的菜单栏 详见：https://www.electronjs.org/docs/latest/api/menu#menusetapplicationmenumenu
export const initMenu = () => {
  // 关于面板的名字和版本同样读 package.json，避免和窗口标题对不上 详见：https://www.electronjs.org/docs/latest/api/app#appsetaboutpaneloptionsoptions
  app.setAboutPanelOptions({
    applicationName: app.getName(),
    applicationVersion: app.getVersion(),
  });

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
};
