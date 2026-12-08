import type { RouteObject } from 'react-router-dom';
import RootLayout from '@/renderer/layouts';
import HomePage from '@/renderer/pages/home';

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <RootLayout />,
    children: [{ index: true, element: <HomePage /> }],
  },
];
