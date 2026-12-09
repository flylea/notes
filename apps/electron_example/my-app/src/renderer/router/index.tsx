import { createHashRouter } from 'react-router-dom';
import { routes } from './routes';

// Electron 用 file:// 加载页面，hash 路由不需要服务端回退，刷新也不会 404 详见：https://reactrouter.com/api/data-routers/createHashRouter
export const router = createHashRouter(routes);
