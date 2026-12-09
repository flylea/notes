import type { RouteObject } from 'react-router-dom';
import RootLayout from '@/layouts';
import HomePage from '@/pages/home';

// 路由表独立维护，布局和页面的对应关系集中在这里，不散落到组件里 详见：https://reactrouter.com/api/data-routers/createHashRouter
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <RootLayout />,
    children: [{ index: true, element: <HomePage /> }],
  },
];
