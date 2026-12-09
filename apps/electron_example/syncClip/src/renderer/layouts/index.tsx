import { Outlet } from 'react-router-dom';
import Header from './components/Header';
import Sidebar from './components/Sidebar';

// 布局只搭骨架，页面通过 Outlet 注入，切换路由时不重建侧边栏和头部 详见：https://reactrouter.com/api/components/Outlet
const RootLayout = () => {
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default RootLayout;
