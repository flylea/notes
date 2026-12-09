import WindowControls from './WindowControls';

// 无边框窗口靠 header 当拖拽区，窗口按钮在 index.css 里单独设为 no-drag 详见：https://www.electronjs.org/docs/latest/tutorial/custom-window-interactions#draggable-region
const Header = () => {
  return (
    <header className="flex h-14 border-b px-2 items-center">
      <div className="flex items-center justify-end gap-1 w-full">
        <WindowControls />
      </div>
    </header>
  );
};

export default Header;
