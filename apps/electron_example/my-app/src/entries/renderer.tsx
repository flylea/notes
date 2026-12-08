import { createRoot } from 'react-dom/client';
import App from '../renderer/app/App';
import '../renderer/styles/globals.css';
import '../renderer/styles/index.css';

createRoot(document.getElementById('root')!).render(<App />);
