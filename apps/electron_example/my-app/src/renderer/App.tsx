import { RouterProvider } from 'react-router-dom';
import { router } from '@/router';

// 应用只负责挂路由，页面和布局的对应关系都交给路由表 详见：https://reactrouter.com/api/data-routers/RouterProvider
const App = () => <RouterProvider router={router} />;

export default App;
