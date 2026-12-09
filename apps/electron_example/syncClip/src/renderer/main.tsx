import { createRoot } from 'react-dom/client';
import App from './App';
import { APP_NAME } from '@/lib/app';
import './styles/globals.css';
import './styles/index.css';

// HTML 不写死 title，启动时用 package.json 的名字填充 详见：https://developer.mozilla.org/zh-CN/docs/Web/API/Document/title
document.title = APP_NAME;

// 渲染进程唯一入口：只挂载 React 和样式，不在这里写业务 详见：https://react.dev/reference/react-dom/client/createRoot
createRoot(document.getElementById('root')!).render(<App />);
