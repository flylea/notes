import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/globals.css';
import './styles/index.css';

// 渲染进程唯一入口：只挂载 React 和样式，不在这里写业务 详见：https://react.dev/reference/react-dom/client/createRoot
createRoot(document.getElementById('root')!).render(<App />);
