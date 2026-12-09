import { Maximize2, Minimize2, Minus, X } from 'lucide-react';
import { useState } from 'react';
import Icon from '@/components/ui/Icon';
import { useIpcEvent } from '@/hooks/useIpcEvent';
import { windowControls } from '@/lib/window';

// 最大化状态以主进程事件为准，图标和 aria-label 才不会和真实窗口状态脱节 详见：https://www.electronjs.org/docs/latest/api/web-contents#webcontentssendchannel-args
const WindowControls = () => {
  const [maximized, setMaximized] = useState(false);

  // 订阅主窗口状态，系统级最大化/还原也能同步到按钮 详见：https://www.electronjs.org/docs/latest/api/ipc-renderer#ipcrendereronchannel-listener
  useIpcEvent(windowControls.onMaximizedChange, setMaximized);

  return (
    <div className="window-controls flex items-center gap-1">
      <button
        type="button"
        aria-label="最小化"
        onClick={windowControls.minimize}
        className="w-4 h-4 rounded-full flex items-center justify-center bg-green-500 cursor-pointer group"
      >
        <Icon
          icon={Minus}
          className="icon size-3 text-green-700 opacity-0 group-hover:opacity-100 transition-opacity duration-200"
        />
      </button>

      <button
        type="button"
        aria-label={maximized ? '还原' : '最大化'}
        onClick={windowControls.toggleMaximize}
        className="w-4 h-4 rounded-full flex items-center justify-center bg-yellow-500 cursor-pointer group"
      >
        <Icon
          icon={maximized ? Minimize2 : Maximize2}
          className="icon size-3 text-yellow-700 opacity-0 group-hover:opacity-100 transition-opacity duration-200"
        />
      </button>

      <button
        type="button"
        aria-label="关闭"
        onClick={windowControls.close}
        className="w-4 h-4 rounded-full flex items-center justify-center bg-red-500 cursor-pointer group"
      >
        <Icon
          icon={X}
          className="icon size-3 text-red-700 opacity-0 group-hover:opacity-100 transition-opacity duration-200"
        />
      </button>
    </div>
  );
};

export default WindowControls;
